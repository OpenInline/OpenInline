import type { Gap } from "./fim";

export interface Snapshot extends Gap {
  scope: string;
}
type Generate = (signal: AbortSignal, progress: (text: string) => void) => Promise<string>;
interface Job {
  origin: Snapshot;
  abort: AbortController;
  result: Promise<string>;
  preview: string;
  settled: boolean;
  expiry?: NodeJS.Timeout;
  orphan?: NodeJS.Timeout;
}

export type Reuse = "fresh" | "stream" | "cache";

// A single slot keeps memory bounded. The caller owns a lease, not the
// underlying request: VS Code cancels the previous token before asking again.
export class Session {
  private job?: Job;
  private lease = 0;

  get available() {
    return !!this.job;
  }

  clear() {
    this.lease++;
    if (!this.job) return;
    clearTimeout(this.job.orphan);
    clearTimeout(this.job.expiry);
    this.job.abort.abort();
    this.job = undefined;
  }

  private start(origin: Snapshot, generate: Generate) {
    const abort = new AbortController();
    const job: Job = { origin, abort, preview: "", settled: false, result: Promise.resolve("") };
    this.job = job;
    job.result = generate(abort.signal, (text) => {
      job.preview = text;
    })
      .then((text) => {
        job.preview = text;
        job.settled = true;
        if (this.job === job) {
          job.expiry = setTimeout(() => this.clear(), 15_000);
          job.expiry.unref();
        }
        return text;
      })
      .catch((error) => {
        const cancelled = abort.signal.aborted;
        if (this.job === job) this.clear();
        if (!cancelled) throw error;
        return "";
      });
    return job;
  }

  matches(now: Snapshot) {
    const job = this.job;
    if (!job) return false;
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
    let job = this.job;
    let typed = "";
    if (job) {
      const old = job.origin;
      typed = now.left.slice(old.left.length);
      if (!this.matches(now)) {
        this.clear();
        job = undefined;
        typed = "";
      }
    }
    record(job ? (job.settled ? "cache" : "stream") : "fresh");
    const active = job ?? this.start(now, generate);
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
            if (lease === this.lease) this.clear();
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
