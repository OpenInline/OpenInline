import { completionStream } from "./completion";
import type { Gap, Multiline, StopReason } from "./fim";
import type { Rules } from "./languages";
import type { Metrics, RouteMetrics } from "./metrics";
import { complete, HttpError, ResponseError, type Server, type Prompt } from "./transport";
import type { PriceSettings, UsageObserver } from "./pricing";

export interface GenerationOptions extends PriceSettings {
  model: string;
  maxTokens: number;
  temperature: number;
  multiline: Multiline;
}

// Shared by the editor and benchmark. A local stop closes the underlying stream.
export async function generate(
  server: Server,
  options: GenerationOptions,
  prompt: Prompt,
  signal: AbortSignal,
  gap: Gap,
  rules: Rules,
  progress: (text: string) => void,
  observe?: (event: "first" | "chunk" | StopReason, chars: number) => void,
  usage?: UsageObserver,
) {
  const marker = typeof prompt === "string" ? undefined : prompt.marker;
  const append = completionStream(gap, options.multiline, rules, marker);
  let received = false;
  let hasContent = false;
  let preview = "";
  let tokenLimit = false;
  const stream = complete(server, options.model, prompt, signal, options, usage, () => {
    tokenLimit = true;
  });

  for await (const part of stream) {
    if (!part) continue;
    observe?.(received ? "chunk" : "first", part.length);
    received = true;
    hasContent ||= /\S/.test(part);

    const result = append(part);
    preview = result.text;
    progress(preview);
    if (result.stop) break;
  }

  const result = append.finish(tokenLimit);
  const { text } = result;
  if (text !== preview) progress(text);

  let reason = result.reason ?? (result.stop ? "suffix" : undefined);
  // Closing syntax can be trimmed without triggering an early stop.
  if (hasContent && !text.trim()) reason ??= "filter";
  observe?.(reason ?? "server", 0);
  return text;
}

export async function runRequest(
  server: Server,
  options: GenerationOptions & { timeoutMs: number },
  prompt: Prompt,
  signal: AbortSignal,
  gap: Gap,
  rules: Rules,
  progress: (text: string) => void,
  stats?: Metrics,
  route?: RouteMetrics,
  onStop?: (reason: StopReason) => void,
) {
  const ready = performance.now();
  const timeout = new AbortController();
  const timer = setTimeout(
    () => timeout.abort(new DOMException("Generation timed out", "TimeoutError")),
    options.timeoutMs,
  );
  let received = false;

  try {
    // FIM needs to know whether to request a receipt in the HTTP body.
    // Hosted streams supply usage automatically, so wait for dispatch.
    const hosted = typeof prompt !== "string";
    let receipt: UsageObserver | undefined;
    const target = hosted
      ? {
          ...server,
          onDispatch() {
            server.onDispatch?.();
            receipt = stats?.price.start(options.model, true, options, route?.price);
          },
        }
      : server;
    const usage: UsageObserver | undefined = hosted
      ? (tokens, tier) => receipt?.(tokens, tier)
      : stats?.price.start(options.model, false, options, route?.price);

    const text = await generate(
      target,
      options,
      prompt,
      AbortSignal.any([signal, timeout.signal]),
      gap,
      rules,
      progress,
      (event, characterCount) => {
        if (event === "first") {
          received = true;
          if (stats) {
            const elapsed = performance.now() - ready;
            stats.first(elapsed);
            route?.first(elapsed);
          }
        }
        if (stats) stats.generatedChars += characterCount;
        if (event !== "first" && event !== "chunk") {
          stats?.stopped(event);
          onStop?.(event);
        }
      },
      usage,
    );
    signal.throwIfAborted();
    return text;
  } catch (error) {
    if (stats) {
      if (signal.aborted) {
        stats[received ? "abortedAfterText" : "abortedBeforeText"]++;
      } else if (timeout.signal.aborted) {
        stats.timeouts++;
        if (route) route.timeouts++;
      } else if (error instanceof HttpError) {
        const auth = error.status === 401 || error.status === 403;
        stats[auth ? "authErrors" : "httpErrors"]++;
      } else if (error instanceof ResponseError || error instanceof SyntaxError) {
        stats.invalidResponses++;
      }
    }

    // A fetch or stream abort can surface as AbortError even on timeout.
    if (!signal.aborted && timeout.signal.aborted) {
      throw new DOMException("Generation timed out", "TimeoutError");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (stats) stats.networkMs += performance.now() - ready;
  }
}
