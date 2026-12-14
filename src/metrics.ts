import type { StopReason } from "./fim";
import { SessionPrice } from "./pricing";
import type { Reuse } from "./session";

function push(samples: number[], ms: number) {
  samples.push(ms);
  if (samples.length > 100) samples.shift();
}

class SuggestionStats {
  readonly price = new SessionPrice();
  calls = 0;
  fresh = 0;
  stream = 0;
  cache = 0;
  cancelled = 0;
  timeouts = 0;
  offered = 0;
  accepted = 0;
  acceptedChars = 0;
  offeredChars = 0;

  private readonly samples: number[] = [];
  private readonly timings = {
    fresh: [] as number[],
    cache: [] as number[],
    stream: [] as number[],
    first: [] as number[],
  };

  first(ms: number) {
    push(this.timings.first, ms);
  }

  offer(ms: number, kind: Reuse = "fresh", chars = 0) {
    this.offered++;
    this.offeredChars += chars;
    push(this.samples, ms);
    push(this.timings[kind], ms);
  }

  percentile(fraction: number, kind?: Reuse | "first") {
    const values = kind ? this.timings[kind] : this.samples;
    const ordered = [...values].sort((a, b) => a - b);
    return ordered[Math.ceil(ordered.length * fraction) - 1];
  }

  accept(chars: number) {
    this.accepted++;
    this.acceptedChars += chars;
  }
}

// A delayed acceptance must still identify the original offer, even after
// switching models. Never put a model ID or source text in the command.
let nextRouteId = 0;
const maxRoutes = 32;

export class RouteMetrics extends SuggestionStats {
  readonly id = ++nextRouteId;
  readonly deadlines = new Map([
    [150, 0],
    [250, 0],
    [500, 0],
  ]);

  constructor(
    readonly model: string,
    readonly language: string,
  ) {
    super();
  }

  override offer(ms: number, kind: Reuse = "fresh", chars = 0) {
    super.offer(ms, kind, chars);
    for (const [limit, count] of this.deadlines) {
      if (ms <= limit) this.deadlines.set(limit, count + 1);
    }
  }
}

export class Metrics extends SuggestionStats {
  readonly #started = performance.now();

  get elapsedMs() {
    return performance.now() - this.#started;
  }

  get acceptedPerMinute() {
    const elapsed = this.elapsedMs;
    return elapsed < 60000 ? undefined : (this.acceptedChars * 60000) / elapsed;
  }

  // Only aggregate values leave the extension. Row numbers are local to this
  // export and reveal neither the language nor the model chosen for it.
  anonymized() {
    function summary(stats: SuggestionStats) {
      return {
        calls: stats.calls,
        fresh: stats.fresh,
        stream: stats.stream,
        cache: stats.cache,
        cancelled: stats.cancelled,
        timeouts: stats.timeouts,
        offers: stats.offered,
        accepted: stats.accepted,
        acceptedChars: stats.acceptedChars,
        medianMs: stats.percentile(0.5),
        p95Ms: stats.percentile(0.95),
        firstTextMedianMs: stats.percentile(0.5, "first"),
        newMedianMs: stats.percentile(0.5, "fresh"),
        estimatedUsd: stats.price.usd,
        pricedRequests: stats.price.pricedRequests,
        receipts: stats.price.receipts,
      };
    }
    return {
      version: 1,
      elapsedSeconds: Math.floor(this.elapsedMs / 1000),
      totals: {
        ...summary(this),
        generatedChars: this.generatedChars,
        errors: this.errors,
        debounced: this.debounced,
      },
      stops: Object.fromEntries(this.stopCounts()),
      groups: this.routes.map((route) => ({
        ...summary(route),
        withinMs: Object.fromEntries(route.deadlines),
      })),
    };
  }

  debounced = 0;
  errors = 0;
  contextMs = 0;
  networkMs = 0;
  bytes = 0;
  withDefinitions = 0;
  generatedChars = 0;
  lookupHits = 0;
  lookupTimeouts = 0;
  abortedBeforeText = 0;
  abortedAfterText = 0;
  httpErrors = 0;
  authErrors = 0;
  invalidResponses = 0;

  readonly routes: RouteMetrics[] = [];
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

  route(model: string, language: string) {
    const found = this.routes.find((route) => route.model === model && route.language === language);
    if (found) return found;
    // Bound memory even when cycling through many different model IDs.
    if (this.routes[maxRoutes]) return this.routes[maxRoutes];
    const route =
      this.routes.length === maxRoutes
        ? new RouteMetrics("Other models and languages", "")
        : new RouteMetrics(model, language);
    this.routes.push(route);
    return route;
  }

  acceptOffer(length: number, routeId: number | undefined) {
    if (!Number.isSafeInteger(length) || length <= 0) return;
    const route = this.routes.find((candidate) => candidate.id === routeId);
    if (routeId !== undefined && !route) return;
    this.accept(length);
    route?.accept(length);
  }

  stopped(reason: StopReason) {
    this.stops[reason]++;
  }

  stopCounts() {
    return Object.entries(this.stops);
  }

  // Expose only numeric totals. Keep samples and the live receipt tracker private.
  snapshot() {
    const totals: Record<string, number> = {};
    for (const [key, value] of Object.entries(this)) {
      if (typeof value === "number") totals[key] = value;
    }
    return totals;
  }

  summary() {
    return Object.entries(this.snapshot())
      .map(([key, value]) => key + " " + Math.round(value))
      .join(" · ");
  }
}
