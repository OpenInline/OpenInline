const assert = require("node:assert/strict");
const { completionStream, processCompletion } = require("../out/completion");

// Replay the same response as one event, one character at a time, and at every
// two-event split. Honor local stops exactly as the streaming client does.
function check(rule, left, right, raw, want, mode = "auto") {
  for (const eol of ["\n", "\r\n"]) {
    const convert = (s) => s.replaceAll("\n", eol);
    const gap = { left: convert(left), right: convert(right) };
    const input = convert(raw);
    function replay(parts) {
      const append = completionStream(gap, mode, rule);
      let received = "";
      let result;

      for (const part of parts) {
        received += part;
        result = append(part);
        assert.deepEqual(result, processCompletion(gap, received, mode, rule));
        if (result.stop) break;
      }
      assert.equal(result.text, want, rule + " " + JSON.stringify(parts));
    }
    replay([...input]);
    for (let i = 0; i <= input.length; i++) replay([input.slice(0, i), input.slice(i)]);
  }
}

module.exports = check;
