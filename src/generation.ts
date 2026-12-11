import { processCompletion } from "./completion";
import type { Gap, Multiline, StopReason } from "./fim";
import { outputLimit } from "./output";
import type { Rules } from "./languages";
import type { Metrics } from "./metrics";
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
  let raw = "",
    text = "";
  let reason: StopReason | undefined;
  const marker = typeof prompt === "string" ? undefined : prompt.marker;
  for await (const part of complete(server, options.model, prompt, signal, options, usage)) {
    if (!part) continue;
    observe?.(raw ? "chunk" : "first", part.length);
    raw += part.slice(0, outputLimit + 1 - raw.length);
    if (marker && raw.includes(marker)) {
      progress("");
      observe?.("marker", 0);
      return "";
    }
    const result = processCompletion(gap, raw, options.multiline, rules);
    text = result.text;
    reason = result.reason;
    progress(text);
    if (result.stop) {
      observe?.(result.reason ?? "suffix", 0);
      return text;
    }
  }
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
) {
  const ready = performance.now();
  const timeout = new AbortController();
  const timer = setTimeout(
    () => timeout.abort(new DOMException("Generation timed out", "TimeoutError")),
    options.timeoutMs,
  );
  let received = false;
  try {
    const text = await generate(
      server,
      options,
      prompt,
      AbortSignal.any([signal, timeout.signal]),
      gap,
      rules,
      progress,
      (event, n) => {
        if (event === "first") {
          received = true;
          stats?.first(performance.now() - ready);
        }
        if (stats) {
          stats.generatedChars += n;
          if (event !== "first" && event !== "chunk") stats.stopped(event);
        }
      },
      stats?.price.start(options.model, typeof prompt !== "string", options),
    );
    signal.throwIfAborted();
    return text;
  } catch (error) {
    if (stats) {
      if (signal.aborted) stats[received ? "abortedAfterText" : "abortedBeforeText"]++;
      else if (timeout.signal.aborted) stats.timeouts++;
      else if (error instanceof HttpError)
        stats[[401, 403].includes(error.status) ? "authErrors" : "httpErrors"]++;
      else if (error instanceof ResponseError || error instanceof SyntaxError)
        stats.invalidResponses++;
    }
    // A fetch or stream abort can surface as AbortError even on timeout.
    if (!signal.aborted && timeout.signal.aborted)
      throw new DOMException("Generation timed out", "TimeoutError");
    throw error;
  } finally {
    clearTimeout(timer);
    if (stats) stats.networkMs += performance.now() - ready;
  }
}
