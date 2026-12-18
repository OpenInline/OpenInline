import { messageBody, messageReader } from "./anthropic";
import {
  quickModels,
  solModels,
  tierFor,
  ResponseError,
  type CompletionFrame,
  type ApiMode,
  type HostedOptions,
} from "./hosted";
import type { ResponsesSocket } from "./responsesSocket";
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
  apiMode?: ApiMode;
  socket?: ResponsesSocket;
  onDispatch?: () => void;
  allowRemote?: boolean;
}

export { ResponseError } from "./hosted";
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
  if (server.apiMode === "anthropic") {
    headers.set("anthropic-version", "2023-06-01");
    if (server.key) headers.set("x-api-key", server.key);
  } else if (server.key) headers.set("Authorization", "Bearer " + server.key);
  if (body) headers.set("Content-Type", "application/json");
  const url = endpoint(server.base, server.allowRemote) + path;
  signal.throwIfAborted();
  if (body) server.onDispatch?.();
  const res = await fetch(url, {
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
const maxModelPages = 50;
const receiptGraceMs = 75;

interface Tail {
  complete: boolean;
  signal: AbortSignal;
}

// The terminal event can arrive before HTTP EOF. Let the pool recover the
// socket without making the editor wait or continuing an unfinished response.
async function drain(reader: ReadableStreamDefaultReader<Uint8Array>, signal: AbortSignal) {
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  const timer = setTimeout(cancel, 75);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    let remaining = 16384;
    while (remaining > 0 && !signal.aborted) {
      const chunk = await reader.read();
      if (chunk.done) return;
      remaining -= chunk.value.byteLength;
    }
    cancel();
  } catch {
    // The completion is already final.
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

async function* chunks(stream: ReadableStream<Uint8Array>, tail?: Tail, limit = maxResponseBytes) {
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
      if (bytes > limit) throw new ResponseError("Response too large");
      yield decode(value);
    }
    yield decode();
  } finally {
    if (tail?.complete && !tail.signal.aborted) void drain(reader, tail.signal);
    else {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
}

// Providers send one JSON event per data line. A clean EOF may terminate
// the last line, but the protocol parser still requires a terminal event.
export async function* completionFrames(
  stream: ReadableStream<Uint8Array>,
  allowJson = false,
  tail?: Tail,
) {
  let pending = "";
  let format = allowJson ? "unknown" : "events";

  for await (const chunk of chunks(stream, tail)) {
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
    let last = lines.length - 1;
    while (last >= 0 && !lines[last]!.startsWith("data:")) last--;
    for (let i = 0; i <= last; i++) {
      const line = lines[i]!;
      if (line.startsWith("data:")) {
        yield { data: line.slice(5).trim(), single: false, lastInChunk: i === last };
      }
    }
  }

  if (format === "json") {
    yield { data: pending, single: true, lastInChunk: true };
  } else if (pending.startsWith("data:")) {
    yield { data: pending.slice(5).trim(), single: false, lastInChunk: true };
  }
}

// Local settings may contain padding, but discovery must preserve exact IDs.
export function validModelId(id: unknown, allowEmpty = false): id is string {
  return typeof id === "string" && (allowEmpty || !!id.trim()) && !/[\p{Cc}\u2028\u2029]/u.test(id);
}

export async function models(server: Server, signal: AbortSignal): Promise<string[]> {
  const ids = new Set<string>();
  const cursors = new Set<string>();
  let path = "/models";
  let remaining = maxResponseBytes;

  while (true) {
    const stream = await request(server, path, signal);
    let json = "";
    for await (const part of chunks(stream, undefined, remaining)) json += part;
    remaining -= Buffer.byteLength(json);

    const page = JSON.parse(json);
    if (!Array.isArray(page?.data)) throw new ResponseError("Invalid models response");
    for (const entry of page.data) {
      const id = entry?.id;
      if (validModelId(id) && id === id.trim()) ids.add(id);
    }

    if (server.apiMode !== "anthropic" || page.has_more !== true) return [...ids];

    // Never follow a provider-supplied URL with the configured credential.
    const cursor = page.last_id;
    if (
      !validModelId(cursor) ||
      cursors.has(cursor) ||
      cursors.size + 1 >= maxModelPages ||
      remaining <= 0
    ) {
      throw new ResponseError("Invalid or excessive model pagination");
    }
    cursors.add(cursor);
    path = "/models?after_id=" + encodeURIComponent(cursor);
  }
}

function responseDelta(data: string, usage?: UsageObserver): CompletionFrame {
  const event = JSON.parse(data);
  if (
    ["response.completed", "response.incomplete", "response.failed", "response.cancelled"].includes(
      event?.type,
    )
  ) {
    usage?.(event.response?.usage, event.response?.service_tier);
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
    case "response.cancelled":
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
  options: HostedOptions & { maxTokens: number; temperature: number } = {
    maxTokens: 128,
    temperature: 0.1,
  },
  usage?: UsageObserver,
  onTokenLimit?: () => void,
) {
  const responses = typeof prompt !== "string";
  const receipt = !responses && usage ? new AbortController() : undefined;
  const mode = options.apiMode ?? server.apiMode;
  const tier = tierFor(model, mode ?? "responses", options.serviceTier);
  let stream: ReadableStream<Uint8Array>;
  let parse: (data: string) => CompletionFrame;
  if (typeof prompt === "string") {
    stream = await request(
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
    parse = (data) => choice(data, usage);
  } else if (mode === "anthropic") {
    stream = await request(
      { ...server, apiMode: mode },
      "/messages",
      signal,
      messageBody(model, prompt, options.maxTokens, tier),
    );
    parse = messageReader(usage);
  } else {
    const effort = quickModels.has(model) ? "none" : solModels.has(model) ? "low" : undefined;
    const body = {
      model,
      input: prompt.input,
      instructions: prompt.instructions,
      store: false,
      max_output_tokens: options.maxTokens,
      ...(effort ? { reasoning: { effort } } : {}),
      ...(tier !== "standard" ? { service_tier: tier } : {}),
    };
    const socket = options.responsesWebSocket ? server.socket : undefined;
    const channel = await socket?.request(
      endpoint(server.base, server.allowRemote),
      server.key,
      body,
      signal,
      server.onDispatch,
    );
    signal.throwIfAborted();
    stream = channel ?? (await request(server, "/responses", signal, { ...body, stream: true }));
    parse = (data) => responseDelta(data, usage);
  }
  const tail = { complete: false, signal };
  let receiptTimer: NodeJS.Timeout | undefined;
  // Validate all Messages events already in this read before a local stop
  // can hide a refusal. Preserve delta boundaries and never wait for more bytes.
  const buffered: string[] | undefined = responses && mode === "anthropic" ? [] : undefined;
  try {
    for await (const { data, single, lastInChunk } of completionFrames(stream, !responses, tail)) {
      const frame = single ? choice(data, usage, true) : parse(data);
      if (buffered) {
        if (frame.text) buffered.push(frame.text);
        if (!lastInChunk && !frame.done) continue;
        for (const text of buffered) {
          yield text;
          signal.throwIfAborted();
        }
        buffered.length = 0;
      } else if (frame.text && !receiptTimer) {
        yield frame.text;
        signal.throwIfAborted();
      }

      if (!frame.done) continue;
      if (frame.tokenLimit && !receiptTimer) onTokenLimit?.();
      if (!receipt || !frame.awaitUsage) {
        tail.complete = responses;
        return;
      }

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
