import type { UsageObserver } from "./pricing";

export class EndpointError extends Error {}

export function endpoint(input: string, allowRemote = false): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new EndpointError("enter a complete HTTP or HTTPS API base URL.");
  }
  if (/[?#]/.test(input) || url.username || url.password)
    throw new EndpointError(
      "remove credentials, query strings and fragments from the API base URL.",
    );
  if (!["http:", "https:"].includes(url.protocol))
    throw new EndpointError("use an HTTP or HTTPS API base URL.");
  if (!["127.0.0.1", "[::1]", "localhost"].includes(url.hostname)) {
    if (url.protocol !== "https:") throw new EndpointError("remote endpoints require HTTPS.");
    if (allowRemote !== true)
      throw new EndpointError(
        "this remote address requires openInline.allowRemoteEndpoint. Enable it only for a server you intend to use.",
      );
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
export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`Server returned HTTP ${status}`);
  }
}

// Keep prompts, server messages and credentials out of the status bar.
export function failureStatus(error: unknown) {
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
      if ((bytes += value.length) > 1024 * 1024) throw new ResponseError("Response too large");
      yield decode(value);
    }
    yield decode();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function models(server: Server, signal: AbortSignal): Promise<string[]> {
  let json = "";
  for await (const part of chunks(await request(server, "/models", signal))) json += part;
  const data: unknown = JSON.parse(json)?.data;
  if (!Array.isArray(data)) throw new ResponseError("Invalid models response");
  return data.map((m) => m?.id).filter((id) => typeof id === "string" && id.length > 0);
}

function responseDelta(data: string, usage?: UsageObserver): { text: string; done: boolean } {
  const event = JSON.parse(data);
  if (["response.completed", "response.incomplete", "response.failed"].includes(event?.type))
    usage?.(event.response?.usage);
  switch (event?.type) {
    case "response.output_text.delta":
      if (typeof event.delta !== "string") throw new ResponseError("Invalid text delta");
      return { text: event.delta, done: false };
    case "response.completed":
      return { text: "", done: true };
    case "response.incomplete":
      if (event.response?.incomplete_details?.reason === "max_output_tokens")
        return { text: "", done: true };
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

function choice(data: string, usage?: UsageObserver, single = false) {
  if (data.trim() === "[DONE]") return { text: "", done: true };
  const message = JSON.parse(data);
  const item = message?.choices?.[0];
  if (!message || message.error || (!item && !message.usage))
    throw new ResponseError("Invalid completion response");
  if (single || !item || item.finish_reason != null) usage?.(message.usage);
  if (!item) return { text: "", done: true };
  if (typeof item.text !== "string" && (item.text != null || !item.finish_reason))
    throw new ResponseError("Expected text completion");
  return {
    text: item.text ?? "",
    done: item.finish_reason != null,
    awaitUsage: !!usage && !message.usage,
  };
}

export async function* complete(
  server: Server,
  model: string,
  prompt: Prompt,
  signal: AbortSignal,
  options = { maxTokens: 128, temperature: 0.1 },
  usage?: UsageObserver,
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
  const parse = responses ? responseDelta : choice;
  let pending = "";
  let receiptTimer: NodeJS.Timeout | undefined;
  try {
    for await (const part of chunks(stream)) {
      pending += part;
      // Some compatible servers ignore stream=true and return one JSON object.
      if (pending.trimStart().startsWith("{")) continue;
      let end: number;
      while ((end = pending.indexOf("\n")) >= 0) {
        const line = pending.slice(0, end).trimEnd();
        pending = pending.slice(end + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trimStart();
        const frame = parse(data, usage);
        if (frame.text && !receiptTimer) {
          yield frame.text;
          signal.throwIfAborted();
        }
        if (frame.done) {
          if (!receipt || !("awaitUsage" in frame && frame.awaitUsage)) return;
          // FIM generation has finished. Allow a short grace period for a
          // separate usage frame without letting accounting fail the insertion.
          receiptTimer ??= setTimeout(() => receipt.abort(), 75);
        }
      }
    }
  } catch (error) {
    if (!receiptTimer || (signal.aborted && signal.reason?.name !== "TimeoutError")) throw error;
    return;
  } finally {
    clearTimeout(receiptTimer);
  }
  if (receiptTimer) return;
  if (!responses && pending.trimStart().startsWith("{")) {
    yield choice(pending, usage, true).text;
    return;
  }
  if (responses || pending.trim() !== "data: [DONE]")
    throw new ResponseError("Incomplete completion stream");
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
  ))
    if (part && !usage) break;
}
