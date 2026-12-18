import { cacheLimits, type EconomyMode } from "./economy";
import type { Gap, StopReason } from "./fim";

export interface Snapshot extends Gap {
  scope: string;
  // Exact revisits require an unchanged document version unless we have
  // both sides of the entire file. Omit this key to disable history.
  historyVersion?: number;
  // Only exact visits to the same version and cursor may cross editor changes.
  revisitKey?: string;
}

type Generate = (
  signal: AbortSignal,
  progress: (text: string) => void,
  markDispatched: () => void,
  stopped: (reason: StopReason) => void,
) => Promise<string>;

const prefixWaitMs = 8;
const prefixCooldownMs = 300;
const firstTextGraceMs = 12;
const streamingGraceMs = 80;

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
  wakePrefixWait?: () => void;
  detached?: boolean;
  stopReason?: StopReason;
  resume?: { typed: number; version: number; cursor: number };
}

export type Reuse = "fresh" | "stream" | "cache";

// The same stream can end normally for the model but leave nothing to
// insert for the caller that took it over while typing.
export type CompletionReason = StopReason | "exhausted" | "mismatch";

// VS Code cancels the previous token before asking again. A lease lets the
// next caller take over a compatible stream.
export class Session {
  constructor(private readonly mode: () => EconomyMode = () => "off") {}
  private job?: Job;
  private lease = 0;
  private recent: Job[] = [];
  private lastHandoffWait = -Infinity;

  get available() {
    return !!this.job?.reusable || this.recent.length > 0;
  }

  private remove(job: Job) {
    job.wakePrefixWait?.();
    const index = this.recent.indexOf(job);
    if (index !== -1) this.recent.splice(index, 1);
    clearTimeout(job.handoffTimer);
    if (this.job === job) this.job = undefined;
    clearTimeout(job.expiry);
  }

  // A stream can change hands at the same cursor. An exhausted remainder
  // after typing, however, says nothing about the answer at the original gap.
  discardResult(current: Snapshot) {
    const job = this.job;
    if (!job?.settled) return false;
    const { scope, left, right } = job.origin;
    if (scope !== current.scope || left !== current.left || right !== current.right) return false;

    this.remove(job);
    return true;
  }

  // Cancel the active request on movement. Keep bounded settled results
  // for exact revisits, each with its original expiry.
  move() {
    this.lease++;
    if (!this.job) return;
    const job = this.job;
    this.job = undefined;
    job.wakePrefixWait?.();
    clearTimeout(job.handoffTimer);
    if (!job.reusable || !job.settled || !job.preview || job.origin.historyVersion === undefined) {
      clearTimeout(job.expiry);
      job.controller.abort();
      return;
    }
    this.recent.unshift(job);
  }

  switchEditor() {
    this.move();
    for (const job of [...this.recent]) {
      job.resume = undefined;
      if (job.origin.revisitKey) job.detached = true;
      else this.remove(job);
    }
  }

  // Remember only a position that actually received a nonempty offer. Use
  // the existing job's lifetime and text, never a second copy of the file.
  offered(current: Snapshot, cursor: number) {
    const job = this.job;
    if (!job?.settled || !job.reusable || current.historyVersion === undefined) return;
    const typed = current.left.length - job.origin.left.length;
    if (typed <= 0 || typed >= job.preview.length || !this.compatible(current)) return;

    job.resume = { typed, version: current.historyVersion, cursor };
  }

  // A request at another cursor can shift the reader's start. Restore the
  // boundary only. The new snapshot still has to match before we reuse text.
  resumePrefixLength(cursor: number, version: number) {
    for (const { origin, resume } of this.recent) {
      if (resume?.cursor === cursor && (resume.version === 0 || resume.version === version)) {
        return origin.left.length + resume.typed;
      }
    }
  }

  matchesPrefix(remaining: number, edit: string) {
    const job = this.job;
    return (
      !!job?.settled &&
      edit.length < remaining &&
      remaining <= job.preview.length &&
      job.preview.startsWith(edit, job.preview.length - remaining)
    );
  }

  // Restore the read boundary only. A fresh read must still match both
  // sides of the cached insertion after switching editors.
  revisitPrefixLength(key: string) {
    const hit = this.recent.find((job) => job.detached && job.origin.revisitKey === key);
    return hit?.origin.left.length;
  }

  discardDetached() {
    for (const job of [...this.recent]) {
      if (job.detached) this.remove(job);
    }
  }

  clear() {
    this.lastHandoffWait = -Infinity;
    for (const job of this.recent) clearTimeout(job.expiry);
    this.recent = [];
    this.lease++;
    if (!this.job) return;
    this.job.wakePrefixWait?.();
    clearTimeout(this.job.handoffTimer);
    clearTimeout(this.job.expiry);
    this.job.controller.abort();
    this.job = undefined;
  }

  private start(origin: Snapshot, generate: Generate, reusable: boolean) {
    const historyLimit = cacheLimits(this.mode()).count;
    if (this.recent.length >= historyLimit) this.remove(this.recent[historyLimit - 1]!);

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
          if (text) job.wakePrefixWait?.();
        },
        () => {
          job.dispatched = true;
        },
        (reason) => {
          job.stopReason = reason;
        },
      );
      if (signal.aborted) return "";

      job.preview = result;
      job.settled = true;
      if (this.job === job) {
        job.expiry = setTimeout(() => this.remove(job), cacheLimits(this.mode()).lifetime);
        job.expiry.unref();
      }
      return result;
    } catch (error) {
      // Evict a failed job without turning the failure into a cancellation.
      if (this.job === job) this.remove(job);
      if (!signal.aborted) throw error;
      return "";
    } finally {
      job.wakePrefixWait?.();
    }
  }

  // The previous caller has already cancelled. Never prolong its orphan timer,
  // delay a known mismatch or start new work while waiting for the first chunk.
  waitForPrefix(current: Snapshot, caller: AbortSignal, time = performance.now()) {
    const job = this.job;
    if (!job?.handoffTimer || job.wakePrefixWait || job.preview || job.settled || caller.aborted) {
      return;
    }
    const origin = job.origin;
    if (
      origin.scope !== current.scope ||
      origin.right !== current.right ||
      current.left.length !== origin.left.length + 1 ||
      !current.left.startsWith(origin.left)
    ) {
      return;
    }

    if (time - this.lastHandoffWait < prefixCooldownMs) return;
    this.lastHandoffWait = time;
    return new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        caller.removeEventListener("abort", finish);
        job.wakePrefixWait = undefined;
        resolve();
      };
      const timer = setTimeout(finish, prefixWaitMs);
      job.wakePrefixWait = finish;
      caller.addEventListener("abort", finish, { once: true });
    });
  }

  matches(current: Snapshot) {
    return this.compatible(current) || !!this.previous(current);
  }

  private previous(current: Snapshot) {
    if (!this.recent.length) return;
    const exact = this.recent.find(
      ({ origin, detached }) =>
        (detached
          ? !!current.revisitKey && origin.revisitKey === current.revisitKey
          : origin.historyVersion === current.historyVersion && origin.scope === current.scope) &&
        origin.left === current.left &&
        origin.right === current.right,
    );
    if (exact || current.historyVersion === undefined) return exact;

    // Whole-file snapshots compare all text. For a bounded view we also
    // require the version that saw the offer, even after a one-key undo.
    return this.recent.find(
      ({ origin, resume, preview, detached }) =>
        resume &&
        !detached &&
        resume.version === current.historyVersion &&
        origin.scope === current.scope &&
        origin.right === current.right &&
        current.left.length === origin.left.length + resume.typed &&
        current.left.startsWith(origin.left) &&
        current.left.endsWith(preview.slice(0, resume.typed)),
    );
  }

  private compatible(current: Snapshot) {
    const job = this.job;
    if (!job?.reusable) return false;
    const origin = job.origin;
    const typed = current.left.slice(origin.left.length);
    return (
      current.scope === origin.scope &&
      current.right === origin.right &&
      current.left.startsWith(origin.left) &&
      job.preview.startsWith(typed) &&
      !(job.settled && typed === job.preview)
    );
  }

  async suggest(
    current: Snapshot,
    caller: AbortSignal,
    generate: Generate,
    record: (kind: Reuse) => void = () => {},
    reuse = true,
    onFinish?: (reason: CompletionReason) => void,
  ): Promise<string> {
    if (caller.aborted) return "";
    if (!reuse) this.clear();
    if (!this.compatible(current)) {
      this.move();
      const hit = this.previous(current);
      if (hit) {
        this.recent.splice(this.recent.indexOf(hit), 1);
        if (hit.detached) hit.origin = current;
        hit.detached = false;
        this.job = hit;
      }
    }

    const job = this.job;
    const typed = job ? current.left.slice(job.origin.left.length) : "";
    const kind = job?.settled ? "cache" : "stream";
    record(job ? kind : "fresh");

    const active = job ?? this.start(current, generate, reuse);
    clearTimeout(active.handoffTimer);
    active.handoffTimer = undefined;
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
          active.preview ? streamingGraceMs : firstTextGraceMs,
        );
      };
      if (signal.aborted) stop();
      else signal.addEventListener("abort", stop, { once: true });
    });

    try {
      const text = await Promise.race([active.result, cancelled]);
      if (signal.aborted || lease !== this.lease) return "";

      if (!text.startsWith(typed)) {
        // A later chunk can make the filter withdraw a provisional prefix.
        onFinish?.(!text && active.stopReason ? active.stopReason : "mismatch");
        return "";
      }

      const remainder = text.slice(typed.length);
      if (typed && !remainder.trim()) onFinish?.("exhausted");
      else if (active.stopReason) onFinish?.(active.stopReason);
      return remainder;
    } finally {
      signal.removeEventListener("abort", stop);
      if (!reuse && lease === this.lease) this.clear();
    }
  }
}
