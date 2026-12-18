import { haiku45, ResponseError, type CompletionFrame, type ServiceTier } from "./hosted";
import type { UsageObserver } from "./pricing";

function generationSettings(model: string) {
  if (haiku45.has(model)) return { thinking: { type: "disabled" }, temperature: 0 };

  const effort = { output_config: { effort: "low" } };
  switch (model) {
    case "claude-haiku-5-5":
      return { ...effort, thinking: { type: "disabled" } };
    case "claude-sonnet-5-5":
      return { ...effort, thinking: { type: "between_tools" } };
    case "claude-opus-5-5":
      return { ...effort, thinking: { type: "adaptive" } };
    default:
      return {};
  }
}

export function messageBody(
  model: string,
  prompt: { instructions: string; input: string },
  maxTokens: number,
  tier: ServiceTier,
) {
  return {
    model,
    system: prompt.instructions,
    messages: [{ role: "user", content: prompt.input }],
    stream: true,
    max_tokens: maxTokens,
    ...generationSettings(model),
    ...(tier === "fast" ? { speed: "fast" } : {}),
  };
}

// Usage updates are cumulative. Only the text block belongs in the editor.
export function messageReader(usage?: UsageObserver) {
  let started = false;
  let reason: unknown;
  const tokens: Record<string, unknown> = {};

  return (data: string): CompletionFrame => {
    const event = JSON.parse(data);
    const skip = { text: "", done: false };
    if (event?.type === "ping") return skip;
    if (event?.type === "message_start" && event.message && !started) {
      started = true;
      Object.assign(tokens, event.message.usage);
      // The initial output count is provisional. Only a cumulative delta
      // can tell us how many tokens the completed message consumed.
      delete tokens.output_tokens;
      return skip;
    }
    if (!started || typeof event?.type !== "string") {
      throw new ResponseError("Missing message start");
    }
    switch (event.type) {
      case "error":
      case "message_start":
        throw new ResponseError("Invalid message stream");
      case "content_block_start":
      case "content_block_delta": {
        const block = event.type === "content_block_start" ? event.content_block : event.delta;
        if (typeof block?.type !== "string") throw new ResponseError("Missing content block");
        const expected = event.type === "content_block_start" ? "text" : "text_delta";
        if (block.type !== expected) return skip;
        if (typeof block.text !== "string") throw new ResponseError("Invalid message text");
        return { text: block.text, done: false };
      }
      case "message_delta":
        Object.assign(tokens, event.usage);
        reason = event.delta?.stop_reason ?? reason;
        if (
          reason != null &&
          reason !== "end_turn" &&
          reason !== "stop_sequence" &&
          reason !== "max_tokens"
        ) {
          usage?.(tokens, tokens.speed);
          throw new ResponseError("Unsuccessful message");
        }
        return skip;
      case "message_stop":
        if (!reason) throw new ResponseError("Missing stop reason");
        usage?.(tokens, tokens.speed);
        return { text: "", done: true, tokenLimit: reason === "max_tokens" };
      default:
        return skip;
    }
  };
}
