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

function label(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export const sortModes = [
  "Most recently used",
  "First used",
  "Model name",
  "Most offers",
  "Lowest median latency",
  "Highest acceptance",
] as const;
export type SortMode = (typeof sortModes)[number];

function comparisons(stats: Metrics, sort: SortMode) {
  if (!stats.routes.length) return "";

  const routes = [...stats.routes];
  const medians = new Map(routes.map((route) => [route, route.percentile(0.5)]));

  switch (sort) {
    case "Most recently used":
      routes.sort((a, b) => b.lastCall - a.lastCall);
      break;
    case "Model name":
      routes.sort((a, b) => a.model.localeCompare(b.model) || a.language.localeCompare(b.language));
      break;
    case "Most offers":
      routes.sort((a, b) => b.offered - a.offered);
      break;
    case "Lowest median latency":
      routes.sort((a, b) => (medians.get(a) ?? Infinity) - (medians.get(b) ?? Infinity));
      break;
    case "Highest acceptance":
      routes.sort(
        (a, b) =>
          (b.offered ? b.accepted / b.offered : -1) - (a.offered ? a.accepted / a.offered : -1),
      );
      break;
  }

  const cards = routes.map((route) => {
    const deadlines = Array.from(
      route.deadlines,
      ([ms, count]) => `<span>≤${ms} ms <strong>${percent(count, route.offered)}</strong></span>`,
    );
    const rows = [
      ["Offers", route.offered],
      ["Accepted", percent(route.accepted, route.offered)],
      ["Median", latency(medians.get(route))],
      ["P95", latency(route.percentile(0.95))],
      ["New", latency(route.percentile(0.5, "fresh"))],
      ["First text", latency(route.percentile(0.5, "first"))],
      ["Reused offers", percent(route.reusedOffers, route.offered)],
      ["Prefix matches", route.prefixEdits],
      ["Suppressed", route.suppressed],
    ];
    const details = [
      route.acceptedChars + " chars accepted",
      route.calls + " calls",
      route.cache + " cache hits",
      route.stream + " streams reused",
      route.cancelled + " cancelled",
      route.timeouts + " timed out",
    ];
    if (route.empty) details.push(route.empty + " empty");
    if (route.exhausted) details.push(route.exhausted + " already typed or accepted");
    if (route.price.pricedRequests) details.push(estimate(route.price));
    return `<section>
      <h3><bdi>${label(route.model)}</bdi><small>${label(route.language)}</small></h3>
      ${measures(rows)}
      <div class="deadlines">${deadlines.join("")}</div>
      <p>${details.join(" · ")}</p>
    </section>`;
  });

  return `<h2>By model and language</h2>
    <p>Median, P95 and deadline percentages include reused offers. New and first text show medians.
    Costs exclude warm-ups.</p>
    ${cards.join("")}`;
}

function measures(rows: (string | number)[][]) {
  const cards = rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`);
  return `<dl>${cards.join("")}</dl>`;
}

function report(stats: Metrics, sort: SortMode) {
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
    ["Confirmed acceptances", stats.accepted],
    ["Acceptance rate", percent(stats.accepted, stats.offered)],
    ["Accepted characters", stats.acceptedChars],
    ["Accepted chars / minute", stats.acceptedPerMinute?.toFixed(1) ?? "—"],
    ["Accepted / generated chars", percent(stats.acceptedChars, stats.generatedChars)],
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

  return `<nav>
      <a href="command:openInline.sortStats">Sort · ${sort}</a>
      <a href="command:openInline.exportStats">Export anonymous JSON</a>
      <a href="command:openInline.resetStats">Reset session</a>
    </nav>
    <h2>Reuse and partial edits</h2>
    ${measures([
      ["Cache and stream matches", stats.cache + stats.stream],
      ["Reused offers", percent(stats.reusedOffers, stats.offered)],
      ["Estimated wait saved", stats.estimatedOffers ? latency(stats.estimatedSavedMs) : "—"],
      ["Offers in estimate", stats.estimatedOffers],
      ["First guard only", stats.firstGuards],
      ["Matching prefix edits", stats.prefixEdits + " · " + stats.prefixChars + " chars"],
      ["Suppressed suggestions", stats.suppressed],
      ["Empty responses", stats.empty],
      ["Already typed or accepted", stats.exhausted],
    ])}
    <p>Wait saved uses the median of at least three fresh offers for the same model and language.
    Prefix matches can include typing and paste. They are excluded from confirmed acceptances.</p>
    ${comparisons(stats, sort)}<h2>Session</h2>
    <p>Suggestion latency includes typing delay. First text starts at the server request.
    Each timing uses up to 100 recent samples. Session totals include suggestions VS Code may hide.</p>
    ${measures(rows)}`;
}

export function dashboardHtml(stats?: Metrics, sort: SortMode = sortModes[0]) {
  const content = stats
    ? report(stats, sort)
    : "<p>Enable <code>openInline.metrics</code> in User Settings to collect session statistics.</p>";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <style>
    body { padding: 1rem 2rem; max-width: 64rem; margin: auto }
    nav { display: flex; flex-wrap: wrap; gap: .6em 1.5em }
    section { padding: 1em; border: 1px solid var(--vscode-panel-border);
      border-radius: 6px; margin-bottom: 1em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere }
    h3 { margin: 0 }
    small { margin-left: 1em; font-weight: normal }
    section dl { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .8em }
    section dl div { padding: 0; border: none }
    section dd { font-size: 1.1em }
    .deadlines { display: flex; flex-wrap: wrap; gap: .5em 1.5em }
    section p, small { color: var(--vscode-descriptionForeground) }
    section p { margin: .6em 0 0 }
    @media(max-width: 660px) { body { padding: 1em } }
    @media(max-width: 330px) { section dl { grid-template-columns: repeat(2, 1fr) } }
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
