import { openAIBase, ResponseError } from "./hosted";

const idleMs = 60_000;
const retryMs = 30_000;
const terminal = new Set([
  "response.completed",
  "response.failed",
  "response.incomplete",
  "response.cancelled",
  "error",
]);

// Node's WebSocket accepts handshake headers. Older extension hosts can fall
// back to HTTP without adding a runtime dependency or putting a key in a URL.
function connect(key: string) {
  const Socket = globalThis.WebSocket as unknown as new (
    url: string,
    init: { headers: Record<string, string> },
  ) => WebSocket;
  return new Socket("wss://api.openai.com/v1/responses", {
    headers: { Authorization: "Bearer " + key },
  });
}

function ready(socket: WebSocket, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", fail);
      socket.onopen = socket.onerror = socket.onclose = null;
      resolve(ok);
    };
    const fail = () => finish(false);
    const timer = setTimeout(fail, 900);
    socket.onopen = () => finish(true);
    socket.onerror = socket.onclose = fail;
    signal.addEventListener("abort", fail, { once: true });
    if (signal.aborted) fail();
  });
}

// Each prompt is independent, even on a reused connection. Reject events
// from a prior response before passing text or usage to the SSE parser.
function responseReader() {
  let id: string | undefined;
  let bytes = 0;

  return (data: unknown) => {
    if (typeof data !== "string") throw new ResponseError("Expected a text frame");
    bytes += Buffer.byteLength(data);
    if (bytes > 1024 * 1024) throw new ResponseError("Response too large");

    const event = JSON.parse(data);
    if (event.type === "response.created") {
      if (
        id ||
        event.response?.previous_response_id != null ||
        typeof event.response?.id !== "string"
      ) {
        throw new ResponseError("Unexpected response chain");
      }
      id = event.response.id;
    }

    if (
      !id ||
      typeof event.type !== "string" ||
      (event.response_id != null && event.response_id !== id) ||
      (event.response && event.response.id !== id) ||
      (terminal.has(event.type) && event.response?.id !== id)
    ) {
      throw new ResponseError("Unexpected response identity");
    }
    return event;
  };
}

interface Channel {
  socket: WebSocket;
  key: string;
}

// One in-flight generation per channel. A busy channel is never shared.
// Only failures before send are eligible for HTTP fallback.
export class ResponsesSocket {
  lastTransport?: "HTTPS" | "WebSocket";
  private channel?: Channel;
  private idle?: ReturnType<typeof setTimeout>;
  private busy = false;
  private retryAt = 0;
  private lifetime = new AbortController();

  private drop() {
    clearTimeout(this.idle);
    const socket = this.channel?.socket;
    this.channel = undefined;
    if (socket) {
      socket.onerror = () => {};
      try {
        socket.close();
      } catch {
        /* Already disconnected. */
      }
    }
  }

  reset() {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.drop();
    this.retryAt = 0;
    this.lastTransport = undefined;
  }

  async request(
    base: string,
    key: string | undefined,
    body: object,
    signal: AbortSignal,
    onDispatch?: () => void,
  ) {
    signal.throwIfAborted();
    if (base !== openAIBase) return;
    if (!key || this.busy || Date.now() < this.retryAt) {
      this.lastTransport = "HTTPS";
      return;
    }
    this.busy = true;
    clearTimeout(this.idle);
    const active = AbortSignal.any([signal, this.lifetime.signal]);

    try {
      if (this.channel?.key !== key || this.channel.socket.readyState !== 1) {
        this.drop();
        const socket = connect(key);
        this.channel = { socket, key };
        if (!(await ready(socket, active))) throw new Error("Upgrade unavailable");
      }
      active.throwIfAborted();
      if (this.channel.socket.readyState !== 1) throw new Error("Socket closed before dispatch");
    } catch {
      this.busy = false;
      this.drop();
      active.throwIfAborted();
      this.retryAt = Date.now() + retryMs;
      this.lastTransport = "HTTPS";
      return;
    }

    // From this point onward errors must reach the caller, even if a write
    // fails synchronously. The provider might have received the request.
    return this.exchange(
      this.channel.socket,
      JSON.stringify({ type: "response.create", ...body }),
      active,
      onDispatch,
    );
  }

  private exchange(
    socket: WebSocket,
    packet: string,
    signal: AbortSignal,
    onDispatch?: () => void,
  ) {
    let settled = false;
    let cancel: () => void;
    return new ReadableStream<Uint8Array>({
      start: (controller) => {
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          socket.onmessage = socket.onerror = socket.onclose = null;
          signal.removeEventListener("abort", cancel);
          this.busy = false;
          if (error) {
            this.drop();
            controller.error(error);
          } else {
            controller.close();
            this.idle = setTimeout(() => this.drop(), idleMs);
            this.idle.unref();
          }
        };
        cancel = () => finish(signal.reason ?? new DOMException("Cancelled", "AbortError"));
        socket.onerror = socket.onclose = () => finish(new Error("WebSocket disconnected"));
        signal.addEventListener("abort", cancel, { once: true });

        const read = responseReader();
        socket.onmessage = ({ data }) => {
          try {
            const event = read(data);
            controller.enqueue(Buffer.from("data: " + JSON.stringify(event) + "\n\n"));
            if (terminal.has(event.type)) finish();
          } catch {
            finish(new ResponseError("Invalid WebSocket response"));
          }
        };
        try {
          signal.throwIfAborted();
          socket.send(packet);
          this.lastTransport = "WebSocket";
          onDispatch?.();
        } catch {
          finish(new Error("WebSocket send failed"));
        }
      },
      cancel: () => cancel(),
    });
  }
}
