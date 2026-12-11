import type { Gap } from "./fim";

export interface Snapshot extends Gap {
  scope: string;
  // Exact revisits require an unchanged document version unless we have
  // both sides of the entire file. Omit this key to disable history.
  historyVersion?: number;
}

type Generate = (
  signal: AbortSignal,
  progress: (text: string) => void,
  markDispatched: () => void,
) => Promise<string>;

interface Job {
  reusable: boolean;
  origin: Snapshot;
  controller: AbortController;
  result: Promise<string>;
  preview: string;
  dispatched: boolean;
  settled: boolean;
  expiry?: NodeJS.Timeout;
  handoffTimer?: NodeJS.Timeout;
}

export type Reuse = "fresh" | "stream" | "cache";

// VS Code cancels the previous token before asking again. A lease lets the
// next caller take over a compatible stream.
export class Session {
  private job?: Job;
  private lease = 0;
  private recent: Job[] = [];

  get available() {
    return !!this.job?.reusable || this.recent.length > 0;
  }

  private remove(job: Job) {
    const index = this.recent.indexOf(job);
    if (index !== -1) this.recent.splice(index, 1);
    clearTimeout(job.handoffTimer);
    if (this.job === job) this.job = undefined;
    clearTimeout(job.expiry);
  }

  // Cancel the active request on movement. Keep up to four settled results
  // for exact revisits, each with its original expiry.
  move() {
    this.lease++;
    if (!this.job) return;
    const job = this.job;
    this.job = undefined;
    clearTimeout(job.handoffTimer);
    if (!job.reusable || !job.settled || !job.preview || job.origin.historyVersion === undefined) {
      clearTimeout(job.expiry);
      job.controller.abort();
      return;
    }
    this.recent.unshift(job);
  }

  clear() {
    for (const job of this.recent) clearTimeout(job.expiry);
    this.recent = [];
    this.lease++;
    if (!this.job) return;
    clearTimeout(this.job.handoffTimer);
    clearTimeout(this.job.expiry);
    this.job.controller.abort();
    this.job = undefined;
  }

  private start(origin: Snapshot, generate: Generate, reusable: boolean) {
    if (this.recent.length >= 4) this.remove(this.recent[3]!);

    const job: Job = {
      reusable,
      origin,
      controller: new AbortController(),
      preview: "",
      dispatched: false,
      settled: false,
      result: Promise.resolve(""),
    };
    this.job = job;
    job.result = this.run(job, generate);
    return job;
  }

  private async run(job: Job, generate: Generate) {
    const { signal } = job.controller;
    try {
      const result = await generate(
        signal,
        (text) => {
          job.dispatched = true;
          job.preview = text;
        },
        () => {
          job.dispatched = true;
        },
      );
      if (signal.aborted) return "";

      job.preview = result;
      job.settled = true;
      if (this.job === job) {
        job.expiry = setTimeout(() => this.remove(job), 15_000);
        job.expiry.unref();
      }
      return result;
    } catch (error) {
      // Evict a failed job without turning the failure into a cancellation.
      if (this.job === job) this.remove(job);
      if (!signal.aborted) throw error;
      return "";
    }
  }

  matches(now: Snapshot) {
    return this.compatible(now) || !!this.previous(now);
  }

  private previous(now: Snapshot) {
    return this.recent.find(
      ({ origin }) =>
        origin.historyVersion === now.historyVersion &&
        origin.scope === now.scope &&
        origin.left === now.left &&
        origin.right === now.right,
    );
  }

  private compatible(now: Snapshot) {
    const job = this.job;
    if (!job?.reusable) return false;
    const old = job.origin;
    const typed = now.left.slice(old.left.length);
    return (
      now.scope === old.scope &&
      now.right === old.right &&
      now.left.startsWith(old.left) &&
      job.preview.startsWith(typed) &&
      !(job.settled && typed === job.preview)
    );
  }

  async suggest(
    now: Snapshot,
    caller: AbortSignal,
    generate: Generate,
    record: (kind: Reuse) => void = () => {},
    reuse = true,
  ): Promise<string> {
    if (caller.aborted) return "";
    if (!reuse) this.clear();
    if (!this.compatible(now)) {
      this.move();
      const hit = this.previous(now);
      if (hit) {
        this.recent.splice(this.recent.indexOf(hit), 1);
        this.job = hit;
      }
    }

    const job = this.job;
    const typed = job ? now.left.slice(job.origin.left.length) : "";
    const kind = job?.settled ? "cache" : "stream";
    record(job ? kind : "fresh");

    const active = job ?? this.start(now, generate, reuse);
    clearTimeout(active.handoffTimer);
    const lease = ++this.lease;

    // An editor cancellation allows a brief handoff. Moving or clearing the
    // session releases the caller even if a provider is still awaiting a key.
    const signal = AbortSignal.any([caller, active.controller.signal]);
    let stop!: () => void;
    const cancelled = new Promise<string>((resolve) => {
      stop = () => {
        resolve("");
        if (lease !== this.lease || active.settled) return;
        if (!reuse) {
          this.clear();
          return;
        }
        // Only hand off an existing stream. A cancelled lookup or key read
        // must never start a new network request during the grace period.
        if (!active.dispatched) {
          this.move();
          return;
        }

        active.handoffTimer = setTimeout(
          () => {
            if (lease === this.lease) this.move();
          },
          active.preview ? 80 : 12,
        );
      };
      if (signal.aborted) stop();
      else signal.addEventListener("abort", stop, { once: true });
    });

    try {
      const text = await Promise.race([active.result, cancelled]);
      if (signal.aborted || lease !== this.lease || !text.startsWith(typed)) return "";
      return text.slice(typed.length);
    } finally {
      signal.removeEventListener("abort", stop);
      if (!reuse && lease === this.lease) this.clear();
    }
  }
}
