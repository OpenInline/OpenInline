import type { CompletionReason, Reuse } from "./session";
import type { failureStatus } from "./transport";

const sources: Record<Reuse, string> = {
  fresh: "New request",
  stream: "Reused stream",
  cache: "Cached suggestion",
};

const stops: Record<CompletionReason, string> = {
  exhausted: "Already typed or accepted",
  mismatch: "Suggestion no longer matches the typed prefix",
  repetition: "Repeated text or a copy of preceding code",
  suffix: "Overlap with text after the cursor",
  line: "Line boundary",
  block: "Block boundary",
  sentence: "Sentence boundary",
  marker: "Completion marker",
  limit: "Output limit",
  filter: "Local text filter",
  server: "Server finished",
};

// A late callback can finish its own record without replacing a newer one.
// Only fixed labels, timing and the numeric HTTP status can reach the UI.
export class CompletionDetails {
  private started = performance.now();
  private elapsed?: number;
  source?: Reuse;
  stop?: CompletionReason;
  lookup?: string;

  recordLookup(ms: number, found: boolean) {
    if (this.elapsed !== undefined) return;
    this.lookup =
      (found ? "Related code found" : "No related code") + " in " + ms.toFixed(1) + " ms";
  }

  outcome:
    | "Pending"
    | "Offered"
    | "Cancelled"
    | "Dismissal cooldown"
    | "Recent empty result"
    | "Cursor moved"
    | "Bulk edit or blank lines"
    | "End of Go function"
    | "Recently dismissed"
    | "Go scope or duplicate"
    | "Unknown Go member"
    | "No insertion"
    | "File ineligible"
    | "Guard choices reused"
    | ReturnType<typeof failureStatus> = "Pending";

  get elapsedMs() {
    return this.elapsed ?? performance.now() - this.started;
  }

  finish() {
    this.elapsed = this.elapsedMs;
    if (this.outcome === "Pending") this.outcome = "Cancelled";
  }

  get sourceLabel() {
    return this.source && sources[this.source];
  }

  get reason() {
    if (this.stop === "server" && this.outcome === "No insertion") {
      return "Server returned no usable text";
    }
    return this.stop && stops[this.stop];
  }

  describe() {
    const parts: string[] = [this.outcome];
    if (this.sourceLabel) parts.push(this.sourceLabel);
    if (this.reason) parts.push(this.reason);
    if (this.lookup) parts.push(this.lookup);
    if (this.elapsed !== undefined) parts.push(Math.round(this.elapsed) + " ms");
    return parts.join(" · ");
  }
}
