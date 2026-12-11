// Only called by the opt-in live test. CDP is a private pipe to the disposable window.
const { setTimeout: sleep } = require("node:timers/promises");
const { writeFileSync } = require("node:fs");
const path = require("node:path");
const { readKey } = require("../../benchmarks/openai/key.cjs");

module.exports = async ({ send, sessionId, workspace, wait, mark }) => {
  const evaluate = async (expression) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true }, sessionId)).result.value;
  async function until(check, message) {
    for (let i = 0; i < 400; i++) {
      if (await check()) return;
      await sleep(25);
    }
    throw Error(message);
  }
  async function press(key, code) {
    for (const type of ["rawKeyDown", "keyUp"])
      await send(
        "Input.dispatchKeyEvent",
        { type, key, code: key, windowsVirtualKeyCode: code },
        sessionId,
      );
  }
  await wait("key-prompt");
  await until(
    () =>
      evaluate(`document.activeElement?.type === 'password' &&
    document.activeElement.closest('.quick-input-widget')?.textContent.includes('API key for https://api.openai.com/v1')`),
    "Expected the isolated OpenInline password input",
  );
  await send("Input.insertText", { text: readKey() }, sessionId);
  await press("Enter", 13);
  for (const model of ["gpt-6-luna", "gpt-6.1-terra"]) {
    for (const lang of ["go", "md"]) {
      const name = model + "-" + lang;
      await wait(name);
      await until(
        () =>
          evaluate(
            `[...document.querySelectorAll('.monaco-editor[data-uri^="file:"]')].some(e => e.getAttribute('data-uri').endsWith('/${model}.${lang}') && [...e.querySelectorAll('.ghost-text-decoration')].some(s=>s.textContent.trim()))`,
          ),
        "Missing visible suggestion for " + name,
      );
      writeFileSync(path.join(workspace, name + "-visible"), String(Date.now()));
      await press("Tab", 9);
      await wait(name + "-tested");
    }
  }
  mark("pilot-finished");
  await wait("passed");
};
