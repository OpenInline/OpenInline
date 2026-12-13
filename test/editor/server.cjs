const { createServer } = require("node:http");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");

function send(res, text) {
  res.write("data: " + JSON.stringify({ choices: [{ text }] }) + "\n\n");
}

async function serve(state, req, res) {
  if (req.url === "/v1/models") {
    state.modelLists++;
    res.end(JSON.stringify({ data: state.models.map((id) => ({ id })) }));
    return;
  }

  let body = "";
  for await (const part of req) body += part;
  const request = JSON.parse(body);
  state.requests.push(request);
  res.on("close", () => state.closed.add(request));
  if (request.model === "busy") {
    res.writeHead(503).end();
    return;
  }

  res.writeHead(200, { "content-type": "text/event-stream" });
  if (state.typing) {
    state.lastRequest = performance.now();
    send(res, request.prompt.includes("return va<|fim_suffix|>") ? "lue" : "alue");
    await sleep(300);
  } else {
    send(res, state.reply);
  }
  if (!state.hold) res.end("data: [DONE]\n\n");
}

exports.startServer = async () => {
  let current;
  const server = createServer((req, res) => serve(current, req, res));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    endpoint: "http://127.0.0.1:" + server.address().port + "/v1",
    reset() {
      current = {
        requests: [],
        closed: new Set(),
        modelLists: 0,
        models: ["smoke"],
        reply: " b",
        hold: false,
        typing: false,
      };
      return current;
    },
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
};
