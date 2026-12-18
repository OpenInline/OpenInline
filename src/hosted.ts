export type ApiMode = "fim" | "responses" | "anthropic";
export type ServiceTier = "standard" | "fast" | "ultrafast";
export class ResponseError extends Error {}

export interface HostedOptions {
  apiMode?: ApiMode;
  serviceTier?: ServiceTier;
  responsesWebSocket?: boolean;
}

export const openAIBase = "https://api.openai.com/v1";
export const solModels = new Set(["gpt-6.1-sol", "gpt-6.2-sol"]);
export const quickModels = new Set(["gpt-6-luna", "gpt-6.1-terra"]);
export const haiku45 = new Set(["claude-haiku-4-5", "claude-haiku-4-5-20251001"]);

// A language override can select a model without the requested speed.
// Never substitute another paid tier or send provider-specific flags to unknown models.
export function tierFor(model: string, mode: ApiMode, requested?: ServiceTier): ServiceTier {
  if (mode === "responses") {
    if (solModels.has(model)) return requested ?? "standard";
    if (quickModels.has(model) && requested === "fast") return "fast";
  }
  if (mode === "anthropic" && model === "claude-opus-5-5" && requested === "fast") return "fast";
  return "standard";
}

export interface CompletionFrame {
  text: string;
  done: boolean;
  tokenLimit?: boolean;
  awaitUsage?: boolean;
}
