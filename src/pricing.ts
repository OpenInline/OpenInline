import { haiku45, solModels, tierFor, type HostedOptions, type ServiceTier } from "./hosted";

export interface PriceSettings extends HostedOptions {
  inputPricePerMillion?: number;
  cachedInputPricePerMillion?: number;
  cacheWrite30mPricePerMillion?: number;
  cacheWrite12hPricePerMillion?: number;
  outputPricePerMillion?: number;
}

export type UsageObserver = (usage: unknown, tier?: unknown) => void;

interface Rates {
  input: number;
  cached: number;
  write30m: number;
  write12h: number;
  output: number;
}

// Standard USD per million text tokens. https://developers.openai.com/api/docs/pricing
// Short-context rates checked 2026-12-18.
// https://platform.claude.com/docs/en/about-claude/pricing
const responseRates = new Map<string, Rates>([
  ["gpt-6-luna", { input: 0.1, cached: 0.01, write30m: 0.125, write12h: 0.25, output: 0.5 }],
  ["gpt-6.1-terra", { input: 1, cached: 0.05, write30m: 1.25, write12h: 2.5, output: 5 }],
]);

for (const model of solModels) {
  responseRates.set(model, { input: 2, cached: 0.1, write30m: 2.5, write12h: 5, output: 10 });
}

// The short and long cache-write buckets are 5 minutes and 1 hour on Claude.
const messageRates = new Map<string, Rates>([
  ["claude-haiku-5-5", { input: 0.1, cached: 0.01, write30m: 0.125, write12h: 0.2, output: 0.5 }],
  ["claude-sonnet-5-5", { input: 2, cached: 0.1, write30m: 2.5, write12h: 4, output: 10 }],
  ["claude-opus-5-5", { input: 4, cached: 0.2, write30m: 5, write12h: 8, output: 20 }],
]);
for (const model of haiku45) {
  messageRates.set(model, { input: 1, cached: 0.1, write30m: 1.25, write12h: 2, output: 5 });
}

function pricedTier(base: Rates | undefined, model: string, tier: ServiceTier, at: number) {
  if (!base || tier === "standard") return base;
  // The Sol 6.2 Ultrafast promotion expires at midnight Pacific on March 1.
  const promo = model === "gpt-6.2-sol" && at < Date.UTC(2027, 2, 1, 8);
  const scale = tier === "fast" ? 2 : promo ? 3 : 6;
  return {
    input: base.input * scale,
    cached: base.cached * scale,
    write30m: base.write30m * scale,
    write12h: base.write12h * scale,
    output: base.output * scale,
  };
}

// A zero setting uses the bundled rate if this model has one.
function ratesFor(settings: PriceSettings, defaults?: Rates): Rates {
  return {
    input: settings.inputPricePerMillion || defaults?.input || 0,
    cached: settings.cachedInputPricePerMillion || defaults?.cached || 0,
    write30m: settings.cacheWrite30mPricePerMillion || defaults?.write30m || 0,
    write12h: settings.cacheWrite12hPricePerMillion || defaults?.write12h || 0,
    output: settings.outputPricePerMillion || defaults?.output || 0,
  };
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function count(value: unknown, fallback = NaN) {
  if (value === undefined) return fallback;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : NaN;
}

function receiptCost(usage: unknown, rates: Rates, anthropic: boolean) {
  const receipt = record(usage);
  const input = count(receipt.input_tokens ?? receipt.prompt_tokens);
  const output = count(receipt.output_tokens ?? receipt.completion_tokens);
  if (anthropic) {
    // Messages reports uncached input separately. Deltas already include earlier usage.
    const read = count(receipt.cache_read_input_tokens, 0);
    const cache = record(receipt.cache_creation);
    const long = count(cache.ephemeral_1h_input_tokens, 0);
    const short = count(
      cache.ephemeral_5m_input_tokens,
      count(receipt.cache_creation_input_tokens, long) - long,
    );
    if (short < 0 || count(receipt.cache_creation_input_tokens, short + long) !== short + long)
      return NaN;
    return (
      (input * rates.input +
        read * rates.cached +
        short * rates.write30m +
        long * rates.write12h +
        output * rates.output) /
      1_000_000
    );
  }

  const details = record(receipt.input_tokens_details ?? receipt.prompt_tokens_details);
  const cached = count(details.cached_tokens, 0);

  // Some providers give only the total cache writes and the 12-hour portion.
  const writes = record(details.cache_write_tokens_details);
  const writes12h = count(writes.ttl_12h_tokens, 0);
  const writes30m = count(
    writes.ttl_30m_tokens,
    count(details.cache_write_tokens, writes12h) - writes12h,
  );
  const totalWrites = count(details.cache_write_tokens, writes30m + writes12h);
  const ordinary = input - cached - totalWrites;
  if (ordinary < 0 || writes30m < 0 || totalWrites !== writes30m + writes12h) return NaN;

  return (
    (ordinary * rates.input +
      cached * rates.cached +
      writes30m * rates.write30m +
      writes12h * rates.write12h +
      output * rates.output) /
    1_000_000
  );
}

export class SessionPrice {
  usd = 0;
  pricedRequests = 0;
  receipts = 0;

  start(
    model: string,
    instructionPrompt: boolean,
    settings: PriceSettings,
    subtotal?: SessionPrice,
  ): UsageObserver | undefined {
    const mode = !instructionPrompt
      ? "fim"
      : settings.apiMode === "anthropic"
        ? "anthropic"
        : "responses";
    const defaults =
      mode === "fim" ? undefined : (mode === "anthropic" ? messageRates : responseRates).get(model);
    const requested = tierFor(model, mode, settings.serviceTier);
    const started = Date.now();
    const custom: PriceSettings = {
      inputPricePerMillion: settings.inputPricePerMillion,
      cachedInputPricePerMillion: settings.cachedInputPricePerMillion,
      cacheWrite30mPricePerMillion: settings.cacheWrite30mPricePerMillion,
      cacheWrite12hPricePerMillion: settings.cacheWrite12hPricePerMillion,
      outputPricePerMillion: settings.outputPricePerMillion,
    };
    const rates = ratesFor(custom, defaults);
    if (!Object.values(rates).some((rate) => rate > 0)) return;

    this.pricedRequests++;
    if (subtotal) subtotal.pricedRequests++;
    let recorded = false;
    return (usage, reported) => {
      if (recorded) return;

      const actual =
        reported === "standard" || reported === "default"
          ? "standard"
          : reported === "fast" || reported === "ultrafast"
            ? reported
            : requested;
      const tier = tierFor(model, mode, actual);
      const effective =
        tier === "standard" ? rates : ratesFor(custom, pricedTier(defaults, model, tier, started));
      const cost = receiptCost(usage, effective, mode === "anthropic");
      if (!Number.isFinite(cost)) return;

      this.usd += cost;
      this.receipts++;
      if (subtotal) {
        subtotal.usd += cost;
        subtotal.receipts++;
      }
      recorded = true;
    };
  }
}
