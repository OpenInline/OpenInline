export class Metrics {
  calls = 0;
  fresh = 0;
  stream = 0;
  cache = 0;
  cancelled = 0;
  errors = 0;
  contextMs = 0;
  networkMs = 0;
  bytes = 0;
  offered = 0;
  accepted = 0;
  acceptedChars = 0;
  withDefinitions = 0;
  private readonly samples: number[] = [];
  offer(ms: number) {
    this.offered++;
    this.samples.push(ms);
    if (this.samples.length > 100) this.samples.shift();
  }
  percentile(fraction: number) {
    const ordered = [...this.samples].sort((a, b) => a - b);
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
    const rows = [
      ["Median latency", latency(0.5)],
      ["P95 latency", latency(0.95)],
      ["Offers", this.offered],
      ["Full accepts", this.accepted],
      ["Acceptance", percent(this.accepted, this.offered)],
      ["Accepted characters", this.acceptedChars],
      ["Eligible calls", this.calls],
      ["Fresh requests", this.fresh],
      ["Cache hits", this.cache],
      ["In-flight reuses", this.stream],
      ["Cancellations", this.cancelled],
      ["Cancellation rate", percent(this.cancelled, this.calls)],
      ["Errors", this.errors],
      ["With definitions", this.withDefinitions],
      ["Prompt bytes", this.bytes],
      ["Total context time", Math.round(this.contextMs) + " ms"],
      ["Total request time", Math.round(this.networkMs) + " ms"],
    ];
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{padding:1rem 2rem;max-width:64rem;margin:auto}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:1em}dl div{padding:1em;border:1px solid var(--vscode-panel-border);border-radius:6px}dd{font-size:1.55em;margin:.4em 0 0;font-weight:600}p{line-height:1.6}</style></head><body><h1>OpenInline performance</h1>${enabled ? `<p>Latency covers the last ${this.samples.length} offers, including debounce and reuse. Other counts cover this session. Acceptance counts full accepts per offer, including offers the editor may hide.</p><dl>${rows.map(([label, value]) => "<div><dt>" + label + "</dt><dd>" + value + "</dd></div>").join("")}</dl><p>Turning off openInline.metrics clears these counters. No source or filenames are stored here.</p>` : "<p>Metrics are off. Enable <code>openInline.metrics</code> in User Settings to start a local session.</p>"}</body></html>`;
  }
}
