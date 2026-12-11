import type { Metrics } from "./metrics";
import type { SessionPrice } from "./pricing";

function percent(numerator: number, denominator: number) {
  return denominator ? ((100 * numerator) / denominator).toFixed(1) + "%" : "—";
}

function latency(ms: number | undefined) {
  return ms === undefined ? "—" : ms.toFixed(1) + " ms";
}

function estimate({ pricedRequests, receipts, usd }: SessionPrice) {
  if (pricedRequests && !receipts) return "Usage unavailable";
  return "$" + usd.toFixed(6) + (receipts < pricedRequests ? " (partial)" : "");
}

function report(stats: Metrics) {
  const rows = [
    ["First text from server (median)", latency(stats.percentile(0.5, "first"))],
    ["New suggestion (median)", latency(stats.percentile(0.5, "fresh"))],
    ["Reused stream (median)", latency(stats.percentile(0.5, "stream"))],
    ["Cached suggestion (median)", latency(stats.percentile(0.5, "cache"))],
    ["Median latency", latency(stats.percentile(0.5))],
    ["P95 latency", latency(stats.percentile(0.95))],
    ["Session price estimate (USD)", estimate(stats.price)],
    ["Priced requests with usage", stats.price.receipts + " / " + stats.price.pricedRequests],
    ["Suggestions", stats.offered],
    ["Accepted in full", stats.accepted],
    ["Acceptance rate", percent(stats.accepted, stats.offered)],
    ["Accepted characters", stats.acceptedChars],
    ["Eligible requests", stats.calls],
    ["New requests", stats.fresh],
    ["Cache hits", stats.cache],
    ["Reused streams", stats.stream],
    ["Cancelled during typing delay", stats.debounced],
    ["Cancellations after eligibility checks", stats.cancelled],
    ["Eligible cancellation rate", percent(stats.cancelled, stats.calls)],
    ["Errors", stats.errors],
    ["Request timeouts", stats.timeouts],
    ["Authentication errors", stats.authErrors],
    ["Other HTTP errors", stats.httpErrors],
    ["Invalid responses", stats.invalidResponses],
    ["Requests avoided by reuse", stats.cache + stats.stream],
    ["Aborted before first text", stats.abortedBeforeText],
    ["Aborted after first text", stats.abortedAfterText],
    ["Definition cache hits", stats.lookupHits],
    ["Lookup timeouts", stats.lookupTimeouts],
    ["Generated characters", stats.generatedChars],
    ["Offered characters", stats.offeredChars],
    ...stats.stopCounts().map(([key, n]) => ["Stop · " + key, n]),
    ["With definitions", stats.withDefinitions],
    ["Prompt bytes", stats.bytes],
    ["Total context time", Math.round(stats.contextMs) + " ms"],
    ["Total request time", Math.round(stats.networkMs) + " ms"],
  ];

  const cards = rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`);
  return `<p>Suggestion latency includes typing delay. First text starts at the server request.
    Each timing uses up to 100 recent samples. Session totals include suggestions VS Code may hide.</p>
    <dl>${cards.join("")}</dl>
    <p>Turn off <code>openInline.metrics</code> to clear session data.</p>`;
}

export function dashboardHtml(stats?: Metrics) {
  const content = stats
    ? report(stats)
    : "<p>Enable <code>openInline.metrics</code> in User Settings to collect session statistics.</p>";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <style>
    body { padding: 1rem 2rem; max-width: 64rem; margin: auto }
    dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1em }
    dl div { padding: 1em; border: 1px solid var(--vscode-panel-border); border-radius: 6px }
    dd { font-size: 1.55em; margin: .4em 0 0; font-weight: 600 }
    p { line-height: 1.6 }
  </style>
</head>
<body>
  <h1>OpenInline performance</h1>
  ${content}
</body>
</html>`;
}
