import { ActivityHistory } from "./activity";
import type { StopReason } from "./fim";
import { SessionPrice } from "./pricing";
import type { Reuse } from "./session";

const sampleLimit = 100;

// Keep insertion order for expiry. All quantiles share a sorted view until
// this particular timing changes, even across dashboard refreshes.
class TimingWindow {
  private readonly samples: number[] = [];
  private ordered?: number[];

  record(ms: number) {
    this.samples.push(ms);
    if (this.samples.length > sampleLimit) this.samples.shift();
    this.ordered = undefined;
  }

  percentile(fraction: number) {
    if (!this.samples.length) return;
    this.ordered ??= [...this.samples].sort((a, b) => a - b);
    return this.ordered[Math.ceil(this.ordered.length * fraction) - 1];
  }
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
  reusedOffers = 0;
  estimatedSavedMs = 0;
  estimatedOffers = 0;
  prefixEdits = 0;
  prefixChars = 0;
  firstGuards = 0;
  suppressed = 0;
  empty = 0;
  exhausted = 0;

  lookups = 0;
  lookupMatches = 0;
  readonly lookupTimes = new TimingWindow();

  recordLookup(ms: number, found: boolean) {
    this.lookups++;
    if (found) this.lookupMatches++;
    this.lookupTimes.record(ms);
  }

  private readonly offers = new TimingWindow();
  private readonly timings = {
    fresh: new TimingWindow(),
    cache: new TimingWindow(),
    stream: new TimingWindow(),
    first: new TimingWindow(),
  };

  first(ms: number) {
    this.timings.first.record(ms);
  }

  offer(ms: number, kind: Reuse = "fresh", chars = 0) {
    this.offered++;
    if (kind !== "fresh") this.reusedOffers++;
    this.offeredChars += chars;
    this.offers.record(ms);
    this.timings[kind].record(ms);
  }

  percentile(fraction: number, kind?: Reuse | "first") {
    const window = kind ? this.timings[kind] : this.offers;
    return window.percentile(fraction);
  }

  accept(chars: number, guard = false) {
    if (guard) this.firstGuards++;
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
  lastCall = 0;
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
  readonly activity = new ActivityHistory();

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
        firstGuards: stats.firstGuards,
        prefixEdits: stats.prefixEdits,
        prefixChars: stats.prefixChars,
        reusedOffers: stats.reusedOffers,
        estimatedSavedMs: stats.estimatedSavedMs,
        estimatedOffers: stats.estimatedOffers,
        suppressed: stats.suppressed,
        empty: stats.empty,
        exhausted: stats.exhausted,
        medianMs: stats.percentile(0.5),
        p95Ms: stats.percentile(0.95),
        firstTextMedianMs: stats.percentile(0.5, "first"),
        lookups: stats.lookups,
        lookupMatches: stats.lookupMatches,
        lookupMedianMs: stats.lookupTimes.percentile(0.5),
        lookupP95Ms: stats.lookupTimes.percentile(0.95),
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
        economySkipped: this.economySkipped,
      },
      stops: Object.fromEntries(this.stopCounts()),
      groups: this.routes.map((route) => ({
        ...summary(route),
        withinMs: Object.fromEntries(route.deadlines),
      })),
    };
  }

  economySkipped = 0;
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
    filter: 0,
    marker: 0,
    line: 0,
    suffix: 0,
    block: 0,
    sentence: 0,
    repetition: 0,
    limit: 0,
    server: 0,
  };

  recordCall(model: string, language: string) {
    const route = this.route(model, language);
    this.calls++;
    route.calls++;
    // Request order stays stable even if responses arrive out of order.
    route.lastCall = this.calls;
    return route;
  }

  private route(model: string, language: string) {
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

  recordOffer(route: RouteMetrics, ms: number, kind: Reuse, chars: number) {
    this.offer(ms, kind, chars);
    route.offer(ms, kind, chars);

    // Compare with recent fresh offers on this route. The overflow group
    // combines unrelated models and cannot supply a useful baseline.
    if (kind === "fresh" || !route.language || route.offered - route.reusedOffers < 3) return;
    const typical = route.percentile(0.5, "fresh");
    if (typical === undefined) return;
    for (const stats of [this, route]) {
      stats.estimatedOffers++;
      stats.estimatedSavedMs += typical - ms;
    }
  }

  recordPrefix(length: number, routeId: number) {
    const route = this.routes.find((entry) => entry.id === routeId);
    if (!route) return;
    for (const stats of [this, route]) {
      stats.prefixEdits++;
      stats.prefixChars += length;
    }
  }

  acceptOffer(length: number, routeId: number | undefined, guard = false) {
    if (!Number.isSafeInteger(length) || length <= 0) return;
    const route = this.routes.find((candidate) => candidate.id === routeId);
    if (routeId !== undefined && !route) return;
    this.accept(length, guard);
    route?.accept(length, guard);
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
