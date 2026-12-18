import type { ActivityHistory, ActivityRow } from "./activity";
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
    if (route.lookups) {
      rows.push(["Definition lookup", latency(route.lookupTimes.percentile(0.5))]);
      rows.push(["Found related code", percent(route.lookupMatches, route.lookups)]);
    }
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

  return `<div class="tools"><h2>By model and language</h2>
    <a href="command:openInline.sortStats">Sort · ${sort}</a></div>
    <p>Median, P95 and deadline percentages include reused offers. New and first text show medians.
    Costs exclude warm-ups.</p>
    ${cards.join("") || "<p>Request a suggestion to start comparing models.</p>"}`;
}

function measures(rows: (string | number)[][]) {
  const cards = rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`);
  return `<dl>${cards.join("")}</dl>`;
}

function overview(stats: Metrics) {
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
    ["Generated characters", stats.generatedChars],
    ["Offered characters", stats.offeredChars],
  ];

  return `<h2>Session</h2>
    ${measures(rows)}
    <p>Latency includes typing delay. First text starts at the server request. Each timing uses up to 100 recent samples. VS Code may hide some offers.</p>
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
    Prefix matches can include typing and paste. They are excluded from confirmed acceptances.</p>`;
}

function diagnostics(stats: Metrics) {
  return `<h2>Cancellations and errors</h2>
    ${measures([
      ["Cancelled during typing delay", stats.debounced],
      ["Skipped by Economy Mode", stats.economySkipped],
      ["Cancellations after eligibility checks", stats.cancelled],
      ["Eligible cancellation rate", percent(stats.cancelled, stats.calls)],
      ["Errors", stats.errors],
      ["Request timeouts", stats.timeouts],
      ["Authentication errors", stats.authErrors],
      ["Other HTTP errors", stats.httpErrors],
      ["Invalid responses", stats.invalidResponses],
      ["Aborted before first text", stats.abortedBeforeText],
      ["Aborted after first text", stats.abortedAfterText],
    ])}
    <h2>Stopping reasons</h2>
    ${measures(stats.stopCounts().map(([key, n]) => ["Stop · " + key, n]))}
    <h2>Context and requests</h2>
    ${measures([
      ["Definition lookups", stats.lookups],
      ["Found related code", stats.lookupMatches + " / " + stats.lookups],
      ["Lookup median", latency(stats.lookupTimes.percentile(0.5))],
      ["Lookup P95", latency(stats.lookupTimes.percentile(0.95))],
      ["Definition cache hits", stats.lookupHits],
      ["Lookup timeouts", stats.lookupTimeouts],
      ["With definitions", stats.withDefinitions],
      ["Prompt bytes", stats.bytes],
      ["Total context time", Math.round(stats.contextMs) + " ms"],
      ["Total request time", Math.round(stats.networkMs) + " ms"],
    ])}`;
}

export const tabs = ["Overview", "Recent Activity", "Models & Languages", "Diagnostics"] as const;

export class DashboardView {
  tab: (typeof tabs)[number] = "Overview";
  sort: SortMode = sortModes[0];
  showCancelled = false;

  select(action: unknown, history: ActivityHistory) {
    const tab = tabs.find((name) => name === action);
    if (tab) {
      this.tab = tab;
      return;
    }

    if (this.tab !== "Recent Activity") return;
    switch (action) {
      case "pause":
        history.pause();
        break;
      case "resume":
        history.resume();
        break;
      case "toggleCancelled":
        this.showCancelled = !this.showCancelled;
        break;
      case "clear":
        history.clear();
        break;
    }
  }
}

type Action = DashboardView["tab"] | "pause" | "resume" | "toggleCancelled" | "clear";

function link(action: Action, text: string, current = false) {
  const args = encodeURIComponent(JSON.stringify([action]));
  return `<a href="command:openInline.dashboardAction?${args}"${current ? ' aria-current="page"' : ""}>${label(text)}</a>`;
}

function outcomeClass(outcome: ActivityRow["outcome"]) {
  switch (outcome) {
    case "Offered":
      return "ok";
    case "Pending":
      return "pending";
    case "No insertion":
      return "skipped";
    case "Cancelled":
    case "File ineligible":
    case "Guard choices reused":
      return "muted";
    default:
      return "error";
  }
}

function activityRow(row: ActivityRow) {
  const time = new Date(row.started).toTimeString().slice(0, 8);
  const detail = [row.source, row.reason, row.lookup].filter(Boolean).join(" · ");
  return `<li class="${outcomeClass(row.outcome)}">
    <time>${time}</time>
    <div><strong>${label(row.outcome)}</strong>
      <span class="model"><bdi>${label(row.model)}</bdi> · <bdi>${label(row.language)}</bdi></span>
      ${detail ? `<div class="reason">${label(detail)}</div>` : ""}
    </div>
    <span class="duration">${row.elapsed} ms</span>
  </li>`;
}

function activity(stats: Metrics, showCancelled: boolean) {
  const history = stats.activity;
  const rows = history.rows();
  const visible = showCancelled ? rows : rows.filter((row) => row.outcome !== "Cancelled");
  const hidden = rows.length - visible.length;
  const status = history.paused ? "Paused · collection continues" : "Live · newest first";
  const filter = showCancelled
    ? "Hide cancelled"
    : "Show cancelled" + (hidden ? " (" + hidden + ")" : "");
  const empty = hidden ? "All recent attempts were cancelled." : "No recent attempts.";
  return `<div class="tools">
    <h2>${status}</h2>
    ${history.paused ? link("resume", "Resume updates") : link("pause", "Pause updates")}
    ${link("toggleCancelled", filter)}
    ${link("clear", "Clear history")}
    </div>
    ${visible.length ? `<ol>${visible.map(activityRow).join("")}</ol>` : `<p>${empty}</p>`}
    <p>Times are local to the extension host. Offered means returned to VS Code, which may hide the suggestion.</p>`;
}

function page(stats: Metrics, view: DashboardView) {
  switch (view.tab) {
    case "Overview":
      return overview(stats);
    case "Recent Activity":
      return activity(stats, view.showCancelled);
    case "Models & Languages":
      return comparisons(stats, view.sort);
    case "Diagnostics":
      return diagnostics(stats);
  }
}

export function dashboardHtml(stats?: Metrics, view = new DashboardView()) {
  const content = stats
    ? `<nav aria-label="Performance views">${tabs.map((tab) => link(tab, tab, tab === view.tab)).join("")}</nav>
      <main>${page(stats, view)}</main>`
    : "<p>Enable <code>openInline.metrics</code> in User Settings to collect session statistics.</p>";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <style>
    body { padding: 1rem 2rem; max-width: 64rem; margin: auto }
    header, nav, .tools { display: flex; align-items: center; flex-wrap: wrap; gap: .7em 1.25em }
    header { margin-bottom: 1em }
    h1, h2 { margin: 0 auto 0 0 }
    h1 { font-size: 1.55em }
    h2 { font-size: 1.15em }
    main > h2, .tools { margin-top: 1.4em }
    .tools { margin-bottom: 1em }
    nav { border-bottom: 1px solid var(--vscode-panel-border) }
    nav a { padding: .6em 0; border-bottom: 2px solid transparent; color: var(--vscode-descriptionForeground); text-decoration: none }
    nav a[aria-current] { color: var(--vscode-foreground); border-color: var(--vscode-focusBorder); font-weight: 600 }
    a:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px }
    ol { padding: 0; list-style: none; border-top: 1px solid var(--vscode-panel-border) }
    li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 1em; padding: .9em 0;
      line-height: 1.5; border-bottom: 1px solid var(--vscode-panel-border); overflow-wrap: anywhere }
    time, .duration { font-variant-numeric: tabular-nums }
    time, .reason, .muted strong, p { color: var(--vscode-descriptionForeground) }
    .model { margin-left: .8em }
    .ok strong { color: var(--vscode-testing-iconPassed) }
    .pending strong { color: var(--vscode-textLink-foreground) }
    .skipped strong { color: var(--vscode-editorWarning-foreground) }
    .error strong { color: var(--vscode-errorForeground) }
    @media(max-width: 460px) {
      li { gap: .5em }
      .model { display: block; margin: 0 }
      nav { display: grid; grid-template-columns: 1fr 1fr; gap: 0 .6em }
    }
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
  <header><h1>OpenInline performance</h1>
    ${
      stats
        ? `<a href="command:openInline.exportStats">Export anonymous JSON</a>
      <a href="command:openInline.resetStats">Reset session</a>`
        : ""
    }
  </header>
  ${content}
</body>
</html>`;
}
