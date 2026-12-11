const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { runInThisContext } = require("node:vm");

// Load compiled modules with a deterministic host. No patching the real editor or fetching remote URLs.
function load(name, stubs) {
  const path = require.resolve("../out/" + name);
  const local = createRequire(path);
  const result = {};
  runInThisContext("(function(exports,require){" + readFileSync(path, "utf8") + "\n})", {
    filename: path,
  })(result, (id) => stubs[id] ?? local(id));
  return result;
}

module.exports = { load };
