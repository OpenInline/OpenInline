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

  private readonly samples: number[] = [];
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
