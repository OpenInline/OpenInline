const vs = require("vscode");
const assert = require("node:assert/strict");
const { cmd, mark, marked } = require("./fixture.cjs");
const goSamples = require("./go-samples.cjs");

async function sum(test) {
  const { doc, editor } = await test.open("sum.go");
  const original = doc.getText();
  const typeLast = async () => {
    await test.focus(editor, doc.lineAt(3).range.end);
    await cmd("deleteLeft");
    await cmd("type", { text: "+" });
  };
  return { doc, editor, original, typeLast };
}

async function acceptTab(test) {
  const { change, until, metrics, offer, requests } = test;
  const live = process.env.OPENINLINE_LIVE_PORT;
  if (live) {
    assert.match(live, /^[1-9][0-9]{0,4}$/);
    await change("model", process.env.OPENINLINE_LIVE_MODEL || "coder");
    await change("endpoint", "http://127.0.0.1:" + live + "/v1");
  }

  const { doc, editor, original, typeLast } = await sum(test);
  await cmd("workbench.action.closeAuxiliaryBar");
  await test.focus(editor, doc.lineAt(3).range.end);
  await mark("ready");
  await until(() => marked("focused"), "workbench focus", 100, 40000);
  const before = metrics().acceptedChars;
  await offer(typeLast, "sum.go");
  if (!live) assert.ok(requests.some((r) => r.prompt.includes("return a +<|fim_suffix|>")));
  await mark("tab");
  await until(() => doc.getText().includes("return a + b\n"), "inline acceptance");
  await until(() => metrics().acceptedChars === before + 2, "acceptance counter");
  await cmd("undo");
  await until(() => doc.getText() === original, "undo");

  if (live) {
    console.log("Live model passed visible suggestion, Tab acceptance and undo.");
    // Undo can schedule another suggestion before the endpoint is restored.
    await change("enabled", false);
    await until(() => test.state() === "Disabled", "pause before endpoint change");
  }
}

async function partialAcceptance(test) {
  const { doc, original, typeLast } = await sum(test);
  test.mock.reply = " b + a";
  await test.offer(typeLast, "long suggestion");
  await test.commit(doc, true);
  const partial = doc.lineAt(3).text;
  assert.ok(
    partial.startsWith("\treturn a + ") && partial.length < "\treturn a + b + a".length,
    JSON.stringify(partial),
  );
  await cmd("undo");
  await test.until(() => doc.getText() === original, "undo partial edit");
}

async function cancelOnMove(test) {
  const { until, metrics, requests, mock } = test;
  const { doc, original, editor, typeLast } = await sum(test);
  mock.hold = true;
  const priorTimeouts = metrics().timeouts;
  await typeLast();
  await until(() => requests.length && test.state() === "Generating", "pending stream");
  const pending = requests.at(-1);
  await test.focus(editor, new vs.Position(0, 0));
  await until(() => mock.closed.has(pending), "aborted stream");
  assert.equal(metrics().timeouts, priorTimeouts, "moving the cursor should cancel before timeout");
  await cmd("editor.action.inlineSuggest.commit");
  assert.equal(doc.getText(), original);
  assert.ok(
    requests.every((r) => r.model === "smoke" && r.stream && !r.prompt.includes("<|file_sep|>")),
  );
}

// Exercise the native inline picker and real Tab against the same two guards.
async function guardPicker(test) {
  const { change, focus, metrics, requests, mock, until, offer } = test;
  const [left, right] = goSamples["bounds.go"].split("|");
  const { doc, editor } = await test.open("bounds.go");
  const pos = doc.positionAt(left.length);
  const first = "if i < 0 {\n\t\treturn -1\n\t}";
  const both = first + "\n\tif i >= len(xs) {\n\t\treturn -2\n\t}";

  for (const choice of ["full", "first", "automatic"]) {
    const automatic = choice === "automatic";
    if (automatic) await change("autoTrigger", true);
    await focus(editor, pos);
    const before = requests.length;
    const chars = metrics().acceptedChars;
    const guards = metrics().firstGuards;
    mock.reply = automatic ? both.slice(1) : both;
    await offer(
      () => (automatic ? cmd("type", { text: "i" }) : cmd("openInline.trigger")),
      "bounds " + choice,
    );
    // Enabling automatic suggestions after Undo can also trigger a request
    // for the blank line. Wait for the prompt at the cursor being tested.
    const cursor = automatic ? "\n\ti<|fim_suffix|>" : "\n<|fim_suffix|>";
    const matching = () => requests.slice(before).filter(({ prompt }) => prompt.includes(cursor));
    await until(() => matching().length > 0, "bounds " + choice + " prompt");

    // A refetch while selecting the alternative must reuse this offer.
    mock.reply = "unexpectedSecondRequest";
    const expected = choice === "full" ? both : first;
    await mark("bounds-" + choice);
    const assertSingleRequest = () => {
      assert.equal(matching().length, 1, "cycling the offered choices: " + choice);
    };
    await until(() => {
      assertSingleRequest();
      return doc.getText() === left + expected + right;
    }, "Tab accepting " + choice);
    await until(
      () => metrics().acceptedChars === chars + expected.length - (automatic ? 1 : 0),
      choice + " accepted length",
    );
    assertSingleRequest();
    if (guards !== undefined)
      assert.equal(metrics().firstGuards, guards + Number(choice !== "full"));
    if (automatic) await change("autoTrigger", false);
    await cmd("undo");
    await until(() => doc.getText() === left + (automatic ? "i" : "") + right, "undo bounds edit");
    await cmd("editor.action.inlineSuggest.hide");
  }
  console.log("Go guard picker passed full Tab, first guard, automatic cycling and undo.");
}

module.exports = { acceptTab, partialAcceptance, cancelOnMove, guardPicker };
