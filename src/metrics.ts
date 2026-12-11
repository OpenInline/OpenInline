import type { StopReason } from "./fim";
import { SessionPrice } from "./pricing";
import type { Reuse } from "./session";
function push(samples: number[], ms: number) {
  samples.push(ms);
  if (samples.length > 100) samples.shift();
}
export class Metrics {
  readonly price = new SessionPrice();
  calls = 0;
  fresh = 0;
  stream = 0;
  cache = 0;
  cancelled = 0;
  debounced = 0;
  errors = 0;
  contextMs = 0;
  networkMs = 0;
  bytes = 0;
  offered = 0;
  accepted = 0;
  acceptedChars = 0;
  withDefinitions = 0;
  generatedChars = 0;
  offeredChars = 0;
  lookupHits = 0;
  lookupTimeouts = 0;
  abortedBeforeText = 0;
  abortedAfterText = 0;
  timeouts = 0;
  httpErrors = 0;
  authErrors = 0;
  invalidResponses = 0;
  private readonly stops: Record<StopReason, number> = {
    marker: 0,
    line: 0,
    suffix: 0,
    block: 0,
    sentence: 0,
    repetition: 0,
    limit: 0,
    server: 0,
  };
  private readonly timings = {
    fresh: [] as number[],
    cache: [] as number[],
    stream: [] as number[],
    first: [] as number[],
  };
  first(ms: number) {
    push(this.timings.first, ms);
  }
  stopped(reason: StopReason) {
    this.stops[reason]++;
  }
  private readonly samples: number[] = [];
  offer(ms: number, kind: Reuse = "fresh", chars = 0) {
    this.offered++;
    this.offeredChars += chars;
    push(this.samples, ms);
    push(this.timings[kind], ms);
  }
  percentile(fraction: number, values = this.samples) {
    const ordered = [...values].sort((a, b) => a - b);
    return ordered[Math.ceil(ordered.length * fraction) - 1];
  }
  summary() {
    return Object.entries(this)
      .filter(([, v]) => typeof v === "number")
      .map(([k, v]) => k + " " + Math.round(v))
      .join(" · ");
  }
  html(enabled: boolean) {
    const percent = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(1) + "%" : "—");
    const latency = (p: number) =>
      this.samples.length ? this.percentile(p)!.toFixed(1) + " ms" : "—";
    const median = (values: number[]) =>
      values.length ? this.percentile(0.5, values)!.toFixed(1) + " ms" : "—";
    const rows = [
      ["First text from server (median)", median(this.timings.first)],
      ["New suggestion (median)", median(this.timings.fresh)],
      ["Reused stream (median)", median(this.timings.stream)],
      ["Cached suggestion (median)", median(this.timings.cache)],
      ["Median latency", latency(0.5)],
      ["P95 latency", latency(0.95)],
      [
        "Session price estimate (USD)",
        this.price.pricedRequests && !this.price.receipts
          ? "Usage unavailable"
          : "$" +
            this.price.usd.toFixed(6) +
            (this.price.receipts < this.price.pricedRequests ? " (partial)" : ""),
      ],
      ["Priced requests with usage", this.price.receipts + " / " + this.price.pricedRequests],
      ["Suggestions", this.offered],
      ["Accepted in full", this.accepted],
      ["Acceptance rate", percent(this.accepted, this.offered)],
      ["Accepted characters", this.acceptedChars],
      ["Eligible requests", this.calls],
      ["New requests", this.fresh],
      ["Cache hits", this.cache],
      ["Reused streams", this.stream],
      ["Cancelled during typing delay", this.debounced],
      ["Cancellations after eligibility checks", this.cancelled],
      ["Eligible cancellation rate", percent(this.cancelled, this.calls)],
      ["Errors", this.errors],
      ["Request timeouts", this.timeouts],
      ["Authentication errors", this.authErrors],
      ["Other HTTP errors", this.httpErrors],
      ["Invalid responses", this.invalidResponses],
      ["Requests avoided by reuse", this.cache + this.stream],
      ["Aborted before first text", this.abortedBeforeText],
      ["Aborted after first text", this.abortedAfterText],
      ["Definition cache hits", this.lookupHits],
      ["Lookup timeouts", this.lookupTimeouts],
      ["Generated characters", this.generatedChars],
      ["Offered characters", this.offeredChars],
      ...Object.entries(this.stops).map(([key, n]) => ["Stop · " + key, n]),
      ["With definitions", this.withDefinitions],
      ["Prompt bytes", this.bytes],
      ["Total context time", Math.round(this.contextMs) + " ms"],
      ["Total request time", Math.round(this.networkMs) + " ms"],
    ];
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{padding:1rem 2rem;max-width:64rem;margin:auto}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:1em}dl div{padding:1em;border:1px solid var(--vscode-panel-border);border-radius:6px}dd{font-size:1.55em;margin:.4em 0 0;font-weight:600}p{line-height:1.6}</style></head><body><h1>OpenInline performance</h1>${enabled ? `<p>Suggestion latency includes typing delay. First text starts at the server request. Each timing uses up to 100 recent samples. Session totals include suggestions VS Code may hide.</p><dl>${rows.map(([label, value]) => "<div><dt>" + label + "</dt><dd>" + value + "</dd></div>").join("")}</dl><p>Turn off <code>openInline.metrics</code> to clear session data.</p>` : "<p>Enable <code>openInline.metrics</code> in User Settings to collect session statistics.</p>"}</body></html>`;
  }
}
