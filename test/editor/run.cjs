// Install the real VSIX in a temporary profile. The Chromium pipe belongs only
// to this child process. There is no debugging port or system-wide key input.
const { spawnSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { setTimeout: sleep } = require("node:timers/promises");
const { once } = require("node:events");
const windows = process.platform === "win32";
const cli = process.env.CODE_CLI || "code";
const binary =
  process.env.CODE_BINARY ||
  (process.platform === "darwin"
    ? "/Applications/Visual Studio Code.app/Contents/MacOS/Code"
    : windows
      ? path.join(process.env.LOCALAPPDATA, "Programs", "Microsoft VS Code", "Code.exe")
      : "/usr/share/code/code");
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "openinline-test-")));
const profile = path.join(temp, "profile"),
  extensions = path.join(temp, "extensions");
const workspace = path.join(temp, "workspace");
const flags = ["--user-data-dir=" + profile, "--extensions-dir=" + extensions];

function windowsCli(executable) {
  const root = path.dirname(executable);
  const entry = path.join("resources", "app", "out", "cli.js");
  const direct = path.join(root, entry);
  if (fs.existsSync(direct)) return direct;
  // Recent Windows builds put the app under a commit-specific directory.
  const matches = fs
    .readdirSync(root)
    .filter((name) => /^[a-f0-9]{10,40}$/i.test(name))
    .map((name) => path.join(root, name, entry))
    .filter((file) => fs.existsSync(file));
  if (matches.length !== 1) throw Error("Could not identify the active VS Code CLI in " + root);
  return matches[0];
}

function protocol(host) {
  const callbacks = new Map();
  let next = 0,
    buffer = "";
  host.stdio[4].setEncoding("utf8").on("data", (part) => {
    const frames = (buffer + part).split("\0");
    buffer = frames.pop();
    for (const frame of frames) {
      const message = JSON.parse(frame);
      callbacks.get(message.id)?.(message);
      callbacks.delete(message.id);
    }
  });
  return (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      const timer = setTimeout(() => reject(Error("Timeout " + method)), 5000);
      callbacks.set(id, (msg) => {
        clearTimeout(timer);
        if (msg.error) reject(Error(msg.error.message));
        else resolve(msg.result);
      });
      host.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    });
}

const responsesPilot = process.env.OPENINLINE_RESPONSES_PILOT === "1";
async function run() {
  fs.mkdirSync(workspace);
  fs.mkdirSync(path.join(profile, "User"), { recursive: true });
  fs.writeFileSync(
    path.join(profile, "User/settings.json"),
    JSON.stringify({
      "extensions.autoUpdate": false,
      "update.mode": "none",
      "telemetry.telemetryLevel": "off",
      "editor.inlineSuggest.enabled": true,
      "editor.fontSize": 19,
      "editor.minimap.enabled": false,
      "editor.stickyScroll.enabled": false,
      "workbench.colorTheme": "Default Dark Modern",
      "workbench.tips.enabled": false,
      "editor.inlineSuggest.showToolbar": "never",
      "editor.inlineSuggest.suppressSuggestions": true,
      "editor.quickSuggestions": false,
      "editor.suggestOnTriggerCharacters": false,
      "editor.wordBasedSuggestions": "off",
      "editor.formatOnSave": false,
      "files.hotExit": "off",
      "git.enabled": false,
      "workbench.startupEditor": "none",
      "workbench.secondarySideBar.defaultVisibility": "hidden",
      "openInline.model": "smoke",
      "openInline.metrics": true,
    }),
  );
  fs.writeFileSync(path.join(workspace, "go.mod"), "module example.test/demo\n\ngo 1.22\n");
  fs.writeFileSync(
    path.join(workspace, "sum.go"),
    "package demo\n\nfunc Sum(a, b int) int {\n\treturn a +\n}\n",
  );
  for (const [name, source] of Object.entries(require("./go-samples.cjs"))) {
    const parts = source.split("|");
    if (parts.length !== 2) throw new Error(`Expected one cursor marker in ${name}`);
    fs.writeFileSync(path.join(workspace, name), parts.join(""));
  }
  const env = { ...process.env, HOME: temp };
  delete env.ELECTRON_RUN_AS_NODE;
  const install = spawnSync(
    windows ? binary : cli,
    [
      ...(windows ? [windowsCli(binary)] : []),
      ...flags,
      "--install-extension",
      path.resolve(process.env.OPENINLINE_TEST_VSIX || "openinline.vsix"),
      "--force",
    ],
    {
      env: windows ? { ...env, ELECTRON_RUN_AS_NODE: "1" } : env,
      stdio: "inherit",
      timeout: 60000,
    },
  );
  if (install.status !== 0) throw Error("Failed to install VSIX");
  const host = spawn(
    binary,
    [
      ...flags,
      ...(process.env.OPENINLINE_CONTAINER === "1"
        ? ["--no-sandbox", "--disable-dev-shm-usage"]
        : []),
      "--extensionDevelopmentPath=" + __dirname,
      "--extensionTestsPath=" +
        path.join(__dirname, responsesPilot ? "responses.cjs" : "suite.cjs"),
      "--disable-workspace-trust",
      "--skip-welcome",
      "--skip-release-notes",
      "--disable-telemetry",
      "--disable-updates",
      "--disable-gpu",
      "--password-store=basic",
      "--use-inmemory-secretstorage",
      "--remote-debugging-pipe",
      "--no-proxy-server",
      "--new-window",
      workspace,
    ],
    { env, stdio: ["ignore", "inherit", "inherit", "pipe", "pipe"] },
  );
  const send = protocol(host);
  const has = (f) => fs.existsSync(path.join(workspace, f));
  const mark = (f) => fs.writeFileSync(path.join(workspace, f), "ok");
  const wait = async (f) => {
    for (let i = 0; i < 300; i++) {
      if (has(f)) return;
      if (host.exitCode !== null) break;
      await sleep(100);
    }
    throw Error("Test did not reach " + f);
  };
  try {
    await wait("ready");
    const { targetInfos } = await send("Target.getTargets");
    const target = targetInfos.find((t) => t.type === "page" && t.url.includes("workbench"));
    if (!target) throw Error("No editor workbench");
    const { sessionId } = await send("Target.attachToTarget", {
      targetId: target.targetId,
      flatten: true,
    });
    await send("Emulation.setFocusEmulationEnabled", { enabled: true }, sessionId);
    if (responsesPilot) {
      mark("focused");
      await require("./responses-control.cjs")({ send, sessionId, workspace, wait, mark });
      return;
    }
    async function waitForEditor(expression, label) {
      const deadline = performance.now() + 5000;
      while (performance.now() < deadline) {
        const { result } = await send("Runtime.evaluate", { expression }, sessionId);
        if (result.value) return;
        await sleep(25);
      }
      throw Error("Timed out waiting for " + label);
    }

    // The extension host can have a selection before the workbench has
    // mounted the input. Only type once the actual Go editor has focus.
    await waitForEditor(
      `(() => {
        const editor = document.querySelector('.monaco-editor[data-uri$="/sum.go"]');
        const input = editor?.querySelector('.native-edit-context, textarea.inputarea');
        if (!input || !editor.querySelector('.view-line')) return false;
        input.focus();
        return document.hasFocus() && editor.contains(document.activeElement);
      })()`,
      "focused sum.go editor",
    );
    // VS Code schedules its inline completion controller at renderer idle.
    // Queue behind that initialization so the first keystroke has a listener.
    const idle = await send(
      "Runtime.evaluate",
      {
        expression: "new Promise(resolve => requestIdleCallback(() => resolve(true)))",
        awaitPromise: true,
      },
      sessionId,
    );
    if (!idle.result.value) throw Error("The editor did not finish idle initialization");
    mark("focused");
    await wait("tab");
    await waitForEditor(
      `(() => {
        const editor = document.activeElement?.closest('.monaco-editor');
        if (!editor?.getAttribute('data-uri')?.endsWith('/sum.go')) return false;
        return [...editor.querySelectorAll('.ghost-text-decoration')].some(e=>e.textContent.includes('b'));
      })()`,
      "visible inline suggestion in sum.go",
    );
    if (process.env.OPENINLINE_SCREENSHOT) {
      const { result: box } = await send(
        "Runtime.evaluate",
        {
          expression: `(() => {
            const editor = document.querySelector('.monaco-editor[data-uri^="file:"]');
            const { x, y, width, height } = editor.getBoundingClientRect();
            return { x, y, width: Math.min(740, width), height: Math.min(240, height), scale: 2 };
          })()`,
          returnByValue: true,
        },
        sessionId,
      );
      const { data } = await send(
        "Page.captureScreenshot",
        { format: "png", clip: box.value },
        sessionId,
      );
      fs.writeFileSync(process.env.OPENINLINE_SCREENSHOT, Buffer.from(data, "base64"));
    }
    const tab = { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 };
    const press = async (key) => {
      for (const type of ["rawKeyDown", "keyUp"])
        await send("Input.dispatchKeyEvent", { ...key, type }, sessionId);
    };
    await press(tab);
    await wait("dashboard");
    if (process.env.OPENINLINE_DASHBOARD) {
      // The panel tab exists before the webview finishes drawing the screenshot.
      await sleep(700);
      const { data } = await send("Page.captureScreenshot", { format: "png" }, sessionId);
      fs.writeFileSync(process.env.OPENINLINE_DASHBOARD, Buffer.from(data, "base64"));
    }
    mark("captured");
    // Drive keys and input boxes only in this temporary workbench.
    const handled = new Set();
    for (let i = 0; i < 500 && !has("passed") && host.exitCode === null; i++) {
      for (const scenario of ["cancel", "apply", "check"]) {
        const marker = "setup-" + scenario;
        if (!has(marker) || handled.has(marker)) continue;
        await require("./setup-control.cjs")({ scenario, waitForEditor, send, sessionId, press });
        handled.add(marker);
      }
      for (const choice of ["full", "first", "automatic"]) {
        const name = "bounds-" + choice;
        if (!has(name) || handled.has(name)) continue;
        const cycle = choice !== "full" && !handled.has(name + "-cycled");
        const { result } = await send(
          "Runtime.evaluate",
          {
            expression: `(() => {
              const editor = document.activeElement?.closest('.monaco-editor');
              if (!editor?.getAttribute('data-uri')?.endsWith('/bounds.go')) return false;
              const visible = editor.textContent.replace(/\\s+/g, ' ');
              const ghost = editor.querySelector('.ghost-text-decoration')?.textContent;
              return !!ghost && visible.includes('return -1') &&
                visible.includes('len(xs)') === ${cycle || choice === "full"};
            })()`,
          },
          sessionId,
        );
        if (!result.value) continue;
        if (cycle) {
          await press({ key: "]", code: "BracketRight", windowsVirtualKeyCode: 221, modifiers: 1 });
          handled.add(name + "-cycled");
        } else {
          await press(tab);
          handled.add(name);
        }
      }
      const file = fs.readdirSync(workspace).find((f) => f.startsWith("guide-") && !handled.has(f));
      if (file) {
        const { result } = await send(
          "Runtime.evaluate",
          { expression: "!!document.activeElement?.closest('.quick-input-widget')" },
          sessionId,
        );
        if (result.value) {
          const text = fs.readFileSync(path.join(workspace, file), "utf8");
          if (file.endsWith("-skip")) {
            const { result: click } = await send(
              "Runtime.evaluate",
              {
                expression: `(() => {
                  const button = document.querySelector('.quick-input-widget .codicon-circle-slash');
                  if (!button) return false;
                  button.click();
                  return true;
                })()`,
              },
              sessionId,
            );
            if (!click.value) continue;
            await waitForEditor(
              "!!document.querySelector('.quick-input-widget .codicon-link')",
              "project guidance skipped for " + file,
            );
          }
          await send("Input.insertText", { text }, sessionId);
          await waitForEditor(
            `document.activeElement?.value === ${JSON.stringify(text)}`,
            "instruction entered for " + file,
          );
          if (file === "guide-guided.md-completeWithInstructions") {
            // Changing Go context must not cancel a pending Markdown instruction.
            fs.writeFileSync(path.join(workspace, "background.go"), "package demo\n");
            await wait("background-seen");
          }
          await press({ key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
          handled.add(file);
        }
      }
      await sleep(100);
    }
    await wait("passed");
    console.log("Installed VSIX passed editor validation.");
  } finally {
    if (host.exitCode === null && host.signalCode === null) {
      const ended = once(host, "exit");
      host.kill();
      const timeout = setTimeout(() => host.kill("SIGKILL"), 3000);
      await ended;
      clearTimeout(timeout);
    }
  }
}
run()
  // Windows can hold Chromium cache files briefly after the editor exits.
  .finally(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
