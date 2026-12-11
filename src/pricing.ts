// Standard USD per million text tokens. https://developers.openai.com/api/docs/pricing
// Verified 2026-12-11. Order matches the disjoint token counts in receiptCost.
const luna = [0.1, 0.01, 0.125, 0.25, 0.5] as const;
const terra = [1, 0.05, 1.25, 2.5, 5] as const;
const priceKeys = [
  "inputPricePerMillion",
  "cachedInputPricePerMillion",
  "cacheWrite30mPricePerMillion",
  "cacheWrite12hPricePerMillion",
  "outputPricePerMillion",
] as const;
export type PriceSettings = Partial<Record<(typeof priceKeys)[number], number>>;
export type UsageObserver = (usage: unknown) => void;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}
function count(value: unknown, fallback = NaN) {
  if (value === undefined) return fallback;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : NaN;
}
function receiptCost(usage: unknown, rates: number[]) {
  const u = record(usage);
  const input = count(u.input_tokens ?? u.prompt_tokens);
  const output = count(u.output_tokens ?? u.completion_tokens);
  const details = record(u.input_tokens_details ?? u.prompt_tokens_details);
  const cached = count(details.cached_tokens, 0);
  const writes = record(details.cache_write_tokens_details);
  const long = count(writes.ttl_12h_tokens, 0);
  const short = count(writes.ttl_30m_tokens, count(details.cache_write_tokens, long) - long);
  const totalWrites = count(details.cache_write_tokens, short + long);
  const ordinary = input - cached - totalWrites;
  if (ordinary < 0 || short < 0 || totalWrites !== short + long) return NaN;
  return (
    [ordinary, cached, short, long, output].reduce((sum, n, i) => sum + n * rates[i]!, 0) /
    1_000_000
  );
}

export class SessionPrice {
  usd = 0;
  pricedRequests = 0;
  receipts = 0;

  start(model: string, responses: boolean, settings: PriceSettings): UsageObserver | undefined {
    const defaults =
      responses && (model === "gpt-6-luna" ? luna : model === "gpt-6.1-terra" ? terra : undefined);
    const rates = priceKeys.map((key, i) => settings[key] || (defaults && defaults[i]) || 0);
    if (!rates.some((rate) => rate > 0)) return;
    this.pricedRequests++;
    let recorded = false;
    return (usage) => {
      if (recorded) return;
      const cost = receiptCost(usage, rates);
      if (!Number.isFinite(cost)) return;
      this.usd += cost;
      this.receipts++;
      recorded = true;
    };
  }
}
