const { setTimeout: sleep } = require("node:timers/promises");
const vs = require("vscode");
const { cmd } = require("./fixture.cjs");

// Keep the response open while the user types into a matching preview.
// Record scheduler-dependent reuse without making CI depend on timings.
module.exports = async function typing(test) {
  const { mock, requests, metrics, change, until } = test;
  const prefix =
    "package demo\n" + "// context\n".repeat(35000) + "func F(value int) int {\n\treturn ";
  const { editor, doc } = await test.open("typing.go", prefix + "\n}\n");
  const pos = doc.positionAt(prefix.length);
  const rows = [];
  for (const [delay, pause] of [
    [0, 25],
    [20, 35],
    [50, 65],
    [150, 100],
  ]) {
    await change("debounceMs", delay);
    await test.focus(editor, pos);
    await change("autoTrigger", true);
    const first = requests.length;
    mock.typing = true;
    await cmd("type", { text: "v" });
    await until(() => requests.length > first, "typing benchmark request");
    await sleep(pause);
    const start = mock.lastRequest;
    const previous = metrics().offered;
    const typedAt = performance.now();
    await cmd("type", { text: "a" });
    await until(() => metrics().offered > previous, "typed-through suggestion", 8);
    const offeredAfterMs = Math.round(performance.now() - typedAt);
    await test.commit(doc);
    await until(() => doc.getText().startsWith(prefix + "value\n"), "typed-through insertion");
    rows.push({
      debounceMs: delay,
      pauseMs: pause,
      offeredAfterMs,
      requests: requests.length - first,
      firstToLastRequestMs: Math.round(mock.lastRequest - start),
    });
    mock.typing = false;
    await change("autoTrigger", false);
    await cmd("editor.action.inlineSuggest.hide");
    await editor.edit((e) => e.delete(new vs.Range(pos, pos.translate(0, 5))));
    await until(() => doc.getText() === prefix + "\n}\n", "typing reset");
  }
  console.log("Typing benchmark", JSON.stringify(rows));
};
