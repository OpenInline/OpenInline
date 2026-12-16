import type { UsageObserver } from "./pricing";

export class EndpointError extends Error {}

export function isLoopback(hostname: string) {
  return ["127.0.0.1", "[::1]", "localhost"].includes(hostname);
}

export function endpoint(input: string, allowRemote = false): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new EndpointError("enter a complete HTTP or HTTPS API base URL.");
  }
  if (/[?#]/.test(input) || url.username || url.password) {
    throw new EndpointError(
      "remove credentials, query strings and fragments from the API base URL.",
    );
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new EndpointError("use an HTTP or HTTPS API base URL.");
  }
  if (!isLoopback(url.hostname)) {
    if (url.protocol !== "https:") throw new EndpointError("remote endpoints require HTTPS.");
    if (allowRemote !== true) {
      throw new EndpointError(
        "this remote address requires openInline.allowRemoteEndpoint. Enable it only for a server you intend to use.",
      );
    }
  }
  return url.href.replace(/\/+$/, "");
}

export type Prompt = string | { instructions: string; input: string; marker?: string };

export interface Server {
  base: string;
  key?: string;
  allowRemote?: boolean;
}

export class ResponseError extends Error {}
export class CredentialError extends Error {}

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`Server returned HTTP ${status}`);
  }
}

// Keep prompts, server messages and credentials out of the status bar.
export function failureStatus(error: unknown) {
  if (error instanceof CredentialError) return "Credential unavailable";
  if (error instanceof HttpError) return `HTTP ${error.status}` as const;
  if (error instanceof Error && error.name === "TimeoutError") return "Timed out";
  if (error instanceof ResponseError || error instanceof SyntaxError) return "Invalid response";
  return "Disconnected";
}

export type RequestResult = true | ReturnType<typeof failureStatus>;

async function request(server: Server, path: string, signal: AbortSignal, body?: object) {
  const headers = new Headers();
  if (server.key) headers.set("Authorization", "Bearer " + server.key);
  if (body) headers.set("Content-Type", "application/json");
  const res = await fetch(endpoint(server.base, server.allowRemote) + path, {
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
    headers,
    redirect: "error",
    signal,
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new HttpError(res.status);
  }
  if (!res.body) throw new ResponseError("Missing response body");
  return res.body;
}

// Bound both list responses and SSE streams, even for a misconfigured server.
const maxResponseBytes = 1024 * 1024;
const receiptGraceMs = 75;

async function* chunks(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });

  function decode(value?: Uint8Array) {
    try {
      return decoder.decode(value, { stream: value !== undefined });
    } catch {
      throw new ResponseError("Invalid UTF-8 response");
    }
  }

  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxResponseBytes) throw new ResponseError("Response too large");
      yield decode(value);
    }
    yield decode();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

// Providers send one JSON event per data line. A clean EOF may terminate
// the last line, but the protocol parser still requires a terminal event.
export async function* completionFrames(stream: ReadableStream<Uint8Array>, allowJson = false) {
  let pending = "";
  let format = allowJson ? "unknown" : "events";

  for await (const chunk of chunks(stream)) {
    // Some FIM servers ignore stream=true and return a single JSON object.
    if (format === "unknown") {
      const first = chunk.trimStart();
      if (!first) continue;
      format = first.startsWith("{") ? "json" : "events";
    }
    if (format === "json") {
      pending += chunk;
      continue;
    }

    const lines = chunk.split(/\r\n?|\n/);
    lines[0] = pending + lines[0]!;
    pending = lines.pop()!;
    for (const line of lines) {
      if (line.startsWith("data:")) yield { data: line.slice(5).trim(), single: false };
    }
  }

  if (format === "json") {
    yield { data: pending, single: true };
  } else if (pending.startsWith("data:")) {
    yield { data: pending.slice(5).trim(), single: false };
  }
}

// Local settings may contain padding, but discovery must preserve exact IDs.
export function validModelId(id: unknown, allowEmpty = false): id is string {
  return typeof id === "string" && (allowEmpty || !!id.trim()) && !/[\p{Cc}\u2028\u2029]/u.test(id);
}

export async function models(server: Server, signal: AbortSignal): Promise<string[]> {
  let json = "";
  for await (const part of chunks(await request(server, "/models", signal))) json += part;
  const data: unknown = JSON.parse(json)?.data;
  if (!Array.isArray(data)) throw new ResponseError("Invalid models response");
  // Settings trim model IDs. Reject IDs that would change on save instead of
  // silently routing requests to a different model or clearing a selection.
  const ids = new Set<string>();
  for (const entry of data) {
    const id = entry?.id;
    if (validModelId(id) && id === id.trim()) {
      ids.add(id);
    }
  }
  return [...ids];
}

interface CompletionFrame {
  text: string;
  done: boolean;
  tokenLimit?: boolean;
  awaitUsage?: boolean;
}

function responseDelta(data: string, usage?: UsageObserver): CompletionFrame {
  const event = JSON.parse(data);
  if (["response.completed", "response.incomplete", "response.failed"].includes(event?.type)) {
    usage?.(event.response?.usage);
  }
  switch (event?.type) {
    case "response.output_text.delta":
      if (typeof event.delta !== "string") throw new ResponseError("Invalid text delta");
      return { text: event.delta, done: false };
    case "response.completed":
      return { text: "", done: true };
    case "response.incomplete":
      if (event.response?.incomplete_details?.reason === "max_output_tokens") {
        return { text: "", done: true, tokenLimit: true };
      }
      throw new ResponseError("Incomplete response");
    case "error":
    case "response.failed":
    case "response.refusal.delta":
      throw new ResponseError("Unsuccessful response");
    default:
      if (typeof event?.type !== "string") throw new ResponseError("Invalid response event");
      return { text: "", done: false };
  }
}

function choice(data: string, usage?: UsageObserver, single = false): CompletionFrame {
  if (data === "[DONE]") return { text: "", done: true };
  const message = JSON.parse(data);
  const item = message?.choices?.[0];
  if (!message || message.error || (!item && !message.usage)) {
    throw new ResponseError("Invalid completion response");
  }

  const reason = item?.finish_reason;
  if (single || !item || reason != null) usage?.(message.usage);
  if (!item) return { text: "", done: true };

  if (reason != null) {
    if (typeof reason !== "string" || !reason.trim()) {
      throw new ResponseError("Invalid finish reason");
    }
    const failureReasons = ["content_filter", "error", "failed", "cancelled", "canceled"];
    if (failureReasons.includes(reason.trim().toLowerCase())) {
      throw new ResponseError("Unsuccessful completion");
    }
  }
  if (typeof item.text !== "string" && (item.text != null || !reason)) {
    throw new ResponseError("Expected text completion");
  }

  return {
    text: item.text ?? "",
    done: single || reason != null,
    tokenLimit: reason?.trim().toLowerCase() === "length",
    awaitUsage: !single && !!usage && !message.usage,
  };
}

export async function* complete(
  server: Server,
  model: string,
  prompt: Prompt,
  signal: AbortSignal,
  options = { maxTokens: 128, temperature: 0.1 },
  usage?: UsageObserver,
  onTokenLimit?: () => void,
) {
  const responses = typeof prompt !== "string";
  const receipt = !responses && usage ? new AbortController() : undefined;
  const stream = responses
    ? await request(server, "/responses", signal, {
        model,
        input: prompt.input,
        instructions: prompt.instructions,
        stream: true,
        store: false,
        max_output_tokens: options.maxTokens,
        ...(["gpt-6-luna", "gpt-6.1-terra"].includes(model)
          ? { reasoning: { effort: "none" } }
          : {}),
      })
    : await request(
        server,
        "/completions",
        receipt ? AbortSignal.any([signal, receipt.signal]) : signal,
        {
          model,
          prompt,
          stream: true,
          max_tokens: options.maxTokens,
          temperature: options.temperature,
          ...(usage ? { stream_options: { include_usage: true } } : {}),
        },
      );
  let receiptTimer: NodeJS.Timeout | undefined;
  try {
    for await (const { data, single } of completionFrames(stream, !responses)) {
      const frame = responses ? responseDelta(data, usage) : choice(data, usage, single);
      if (frame.text && !receiptTimer) {
        yield frame.text;
        signal.throwIfAborted();
      }

      if (!frame.done) continue;
      if (frame.tokenLimit && !receiptTimer) onTokenLimit?.();
      if (!receipt || !frame.awaitUsage) return;

      // FIM generation has finished. Allow a short grace period for a
      // separate usage frame without letting accounting fail the insertion.
      receiptTimer ??= setTimeout(() => receipt.abort(), receiptGraceMs);
    }
  } catch (error) {
    if (!receiptTimer || (signal.aborted && signal.reason?.name !== "TimeoutError")) throw error;
    return;
  } finally {
    clearTimeout(receiptTimer);
  }
  if (!receiptTimer) throw new ResponseError("Incomplete completion stream");
}

export async function warmUp(
  server: Server,
  model: string,
  signal: AbortSignal,
  usage?: UsageObserver,
) {
  for await (const part of complete(
    server,
    model,
    "// OpenInline warm-up",
    signal,
    {
      maxTokens: 1,
      temperature: 0,
    },
    usage,
  )) {
    if (part && !usage) break;
  }
}
