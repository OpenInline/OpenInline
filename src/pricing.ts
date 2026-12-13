export interface PriceSettings {
  inputPricePerMillion?: number;
  cachedInputPricePerMillion?: number;
  cacheWrite30mPricePerMillion?: number;
  cacheWrite12hPricePerMillion?: number;
  outputPricePerMillion?: number;
}

export type UsageObserver = (usage: unknown) => void;

interface Rates {
  input: number;
  cached: number;
  write30m: number;
  write12h: number;
  output: number;
}

// Standard USD per million text tokens. https://developers.openai.com/api/docs/pricing
// Verified 2026-12-11.
const responseRates = new Map<string, Rates>([
  ["gpt-6-luna", { input: 0.1, cached: 0.01, write30m: 0.125, write12h: 0.25, output: 0.5 }],
  ["gpt-6.1-terra", { input: 1, cached: 0.05, write30m: 1.25, write12h: 2.5, output: 5 }],
]);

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

function receiptCost(usage: unknown, rates: Rates) {
  const receipt = record(usage);
  const input = count(receipt.input_tokens ?? receipt.prompt_tokens);
  const output = count(receipt.output_tokens ?? receipt.completion_tokens);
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
    responses: boolean,
    settings: PriceSettings,
    subtotal?: SessionPrice,
  ): UsageObserver | undefined {
    const rates = ratesFor(settings, responses ? responseRates.get(model) : undefined);
    if (!Object.values(rates).some((rate) => rate > 0)) return;

    this.pricedRequests++;
    if (subtotal) subtotal.pricedRequests++;
    let recorded = false;
    return (usage) => {
      if (recorded) return;

      const cost = receiptCost(usage, rates);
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
