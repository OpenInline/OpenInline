import type { Gap } from "./fim";

export interface Snapshot extends Gap {
  scope: string;
  // Exact revisits require an unchanged document version unless we have
  // both sides of the entire file. Omit this key to disable history.
  historyVersion?: number;
}
type Generate = (signal: AbortSignal, progress: (text: string) => void) => Promise<string>;
interface Job {
  reusable: boolean;
  origin: Snapshot;
  abort: AbortController;
  result: Promise<string>;
  preview: string;
  settled: boolean;
  expiry?: NodeJS.Timeout;
  orphan?: NodeJS.Timeout;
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
    const i = this.recent.indexOf(job);
    if (i !== -1) this.recent.splice(i, 1);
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
    clearTimeout(job.orphan);
    if (!job.reusable || !job.settled || !job.preview || job.origin.historyVersion === undefined) {
      clearTimeout(job.expiry);
      job.abort.abort();
      return;
    }
    this.recent.unshift(job);
  }

  clear() {
    for (const job of this.recent) clearTimeout(job.expiry);
    this.recent = [];
    this.lease++;
    if (!this.job) return;
    clearTimeout(this.job.orphan);
    clearTimeout(this.job.expiry);
    this.job.abort.abort();
    this.job = undefined;
  }

  private start(origin: Snapshot, generate: Generate, reusable: boolean) {
    if (this.recent.length >= 4) this.remove(this.recent[3]!);
    const abort = new AbortController();
    const job: Job = {
      reusable,
      origin,
      abort,
      preview: "",
      settled: false,
      result: Promise.resolve(""),
    };
    this.job = job;
    job.result = generate(abort.signal, (text) => {
      job.preview = text;
    })
      .then((text) => {
        job.preview = text;
        job.settled = true;
        if (this.job === job) {
          job.expiry = setTimeout(() => this.remove(job), 15_000);
          job.expiry.unref();
        }
        return text;
      })
      .catch((error) => {
        const cancelled = abort.signal.aborted;
        if (this.job === job) this.move();
        if (!cancelled) throw error;
        return "";
      });
    return job;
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
    signal: AbortSignal,
    generate: Generate,
    record: (kind: Reuse) => void = () => {},
    reuse = true,
  ): Promise<string> {
    if (signal.aborted) return "";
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
    record(job ? (job.settled ? "cache" : "stream") : "fresh");
    const active = job ?? this.start(now, generate, reuse);
    clearTimeout(active.orphan);
    const lease = ++this.lease;
    let stop!: () => void;
    const cancelled = new Promise<string>((resolve) => {
      stop = () => {
        resolve("");
        if (lease !== this.lease || active.settled) return;
        if (!reuse) {
          this.clear();
          return;
        }
        // Give useful partial text one short handoff window. Jobs with no
        // text get only a brief grace period for identical re-requests.
        active.orphan = setTimeout(
          () => {
            if (lease === this.lease) this.move();
          },
          active.preview ? 80 : 12,
        );
      };
      signal.addEventListener("abort", stop, { once: true });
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
