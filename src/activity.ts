import type { CompletionDetails } from "./details";

interface Attempt {
  started: number;
  model: string;
  language: string;
  details: CompletionDetails;
}

// Copy only display fields. In particular a paused row must not follow an
// in-flight request when its outcome changes.
function snapshot({ started, model, language, details }: Attempt) {
  return {
    started,
    model,
    language,
    outcome: details.outcome,
    source: details.sourceLabel,
    reason: details.reason,
    lookup: details.lookup,
    elapsed: Math.round(details.elapsedMs),
  };
}

export type ActivityRow = ReturnType<typeof snapshot>;

export class ActivityHistory {
  private readonly attempts: Attempt[] = [];
  private frozen?: ActivityRow[];
  private limit = 0;

  get paused() {
    return this.frozen !== undefined;
  }

  resize(limit: number) {
    this.limit = limit;
    this.attempts.splice(limit);
    this.frozen?.splice(limit);
  }

  start(model: string, language: string, details: CompletionDetails) {
    if (!this.limit) return;
    this.attempts.unshift({ started: Date.now(), model, language, details });
    if (this.attempts.length > this.limit) this.attempts.pop();
  }

  rows(): readonly ActivityRow[] {
    return this.frozen ?? this.attempts.map(snapshot);
  }

  pause() {
    this.frozen ??= this.attempts.map(snapshot);
  }

  resume() {
    this.frozen = undefined;
  }

  clear() {
    this.attempts.length = 0;
    this.resume();
  }
}
