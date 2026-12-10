export function endpoint(input: string, allowRemote = false): string {
  const url = new URL(input);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    (!["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) &&
      !(allowRemote === true && url.protocol === "https:")) ||
    /[?#]/.test(input) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("Use loopback HTTP(S) or explicitly allow a remote HTTPS endpoint.");
  }
  return url.href.replace(/\/+$/, "");
}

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
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new HttpError(res.status);
  }
  return res.body;
}

// Bound both list responses and SSE streams, even for a misconfigured server.
async function* chunks(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((bytes += value.length) > 1024 * 1024) throw new ResponseError("Response too large");
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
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

function choice(data: string): { text: string; done: boolean } {
  if (data.trim() === "[DONE]") return { text: "", done: true };
  const message = JSON.parse(data);
  const item = message?.choices?.[0];
  if (!message || message.error || (!item && !message.usage))
    throw new ResponseError("Invalid completion response");
  if (!item) return { text: "", done: false };
  if (typeof item.text !== "string" && (item.text != null || !item.finish_reason))
    throw new ResponseError("Expected text completion");
  return { text: item.text ?? "", done: item.finish_reason != null };
}

export async function* complete(
  server: Server,
  model: string,
  prompt: string,
  signal: AbortSignal,
  options = { maxTokens: 128, temperature: 0.1 },
) {
  const stream = await request(server, "/completions", signal, {
    model,
    prompt,
    stream: true,
    max_tokens: options.maxTokens,
    temperature: options.temperature,
  });
  let pending = "";
  for await (const part of chunks(stream)) {
    pending += part;
    // Some compatible servers ignore stream=true and return one JSON object.
    if (pending.trimStart().startsWith("{")) continue;
    let end: number;
    while ((end = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, end).trimEnd();
      pending = pending.slice(end + 1);
      if (!line.startsWith("data:")) continue;
      const { text, done } = choice(line.slice(5).trimStart());
      if (text) yield text;
      if (done) return;
    }
  }
  if (pending.trimStart().startsWith("{")) {
    yield choice(pending).text;
    return;
  }
  if (pending.trim() !== "data: [DONE]") throw new ResponseError("Incomplete completion stream");
}

export async function warmUp(server: Server, model: string, signal: AbortSignal) {
  for await (const part of complete(server, model, "// OpenInline warm-up", signal, {
    maxTokens: 1,
    temperature: 0,
  }))
    if (part) break;
}
