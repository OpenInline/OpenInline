import * as vs from "vscode";
import { excluded } from "./context";
import { validateGuidance, type Guidance } from "./guidance";
import { rulesFor } from "./languages";
import { permitted } from "./scope";
import { modelFor, type settings } from "./settings";

export type Action = "completeWithInstructions" | "setConvention" | "setMarkdownExample";
type Config = ReturnType<typeof settings>;
interface Pending {
  editor: vs.TextEditor;
  position: vs.Position;
  version: number;
  config: Config;
  input: Guidance;
}

function ask(saved: Guidance, base: string, placeholder: string): Promise<Guidance | undefined> {
  const applied = [saved.convention && "convention", saved.example && "example"]
    .filter(Boolean)
    .join(" and ");
  const host = new URL(base).host;
  return new Promise((resolve) => {
    const box = vs.window.createInputBox();
    box.title = "OpenInline: Complete with Instructions";
    box.placeholder = placeholder;
    let use = !!applied;
    const update = () => {
      box.prompt =
        (use
          ? "Using project " + applied + ". Leave blank to use saved guidance alone."
          : "Describe this one suggestion.") +
        " Sent to " +
        host +
        ".";
      box.buttons = applied
        ? [
            {
              iconPath: new vs.ThemeIcon(use ? "circle-slash" : "link"),
              tooltip: use ? "Skip saved guidance once" : "Use saved guidance",
            },
          ]
        : [];
      box.validationMessage = validateGuidance(box.value);
    };
    box.onDidTriggerButton(() => {
      use = !use;
      update();
    });
    box.onDidChangeValue((value) => {
      box.validationMessage = validateGuidance(value);
    });
    box.onDidAccept(() => {
      if (validateGuidance(box.value)) return;
      const instruction = box.value.trim();
      if (!instruction && !use) {
        box.validationMessage = "Enter an instruction.";
        return;
      }
      resolve({ ...(use ? saved : {}), instruction });
      box.hide();
    });
    box.onDidHide(() => {
      resolve(undefined);
      box.dispose();
    });
    update();
    box.show();
  });
}

// VS Code's inline trigger schedules the provider asynchronously. Arm exactly
// one explicit invocation in this editor and expire it if the host never asks.
export class Instructions {
  private presets = new Map<string, Guidance>();
  private pending?: Pending;
  private timeout?: NodeJS.Timeout;
  private epoch = 0;

  cancel() {
    this.epoch++;
    if (this.timeout) clearTimeout(this.timeout);
    this.timeout = undefined;
    this.pending = undefined;
  }
  clear() {
    this.cancel();
    this.presets.clear();
  }
  moved(editor: vs.TextEditor) {
    if (this.pending?.editor === editor && !editor.selection.active.isEqual(this.pending.position))
      this.cancel();
  }
  take(doc: vs.TextDocument, pos: vs.Position, cfg: Config) {
    const p = this.pending;
    if (!p) return;
    this.cancel();
    if (
      p.config === cfg &&
      p.editor === vs.window.activeTextEditor &&
      p.editor.document === doc &&
      doc.version === p.version &&
      pos.isEqual(p.position) &&
      p.editor.selection.active.isEqual(pos) &&
      p.editor.selection.isEmpty &&
      p.editor.selections.length === 1
    )
      return p.input;
  }
  async open(action: Action, cfg: Config | undefined, paused: boolean, reset: () => void) {
    this.cancel();
    const editor = vs.window.activeTextEditor;
    const doc = editor?.document;
    const folder = doc && vs.workspace.getWorkspaceFolder(doc.uri);
    const info = (text: string) => {
      void vs.window.showInformationMessage("OpenInline — " + text);
    };
    if (!editor || !doc || !folder || doc.uri.scheme !== "file" || !vs.workspace.isTrusted)
      return info("Open a saved file in a trusted workspace.");
    const lang = doc.languageId;
    const example = action === "setMarkdownExample";
    if (example && lang !== "markdown") return info("Open a Markdown file to set an example.");
    if (lang !== "go" && lang !== "markdown")
      return info("Instructions are available for Go and Markdown.");
    if (!cfg) return info("Check your OpenInline settings.");
    const run = action === "completeWithInstructions";
    if (run) {
      if (paused) return info("Suggestions are paused by the battery setting.");
      if (!cfg.enabled || !rulesFor(lang, cfg) || !modelFor(cfg, lang))
        return info("Enable suggestions and select a model for this file first.");
      if (!editor.selection.isEmpty || editor.selections.length !== 1)
        return info("Place one cursor where you want the suggestion.");
    }
    const epoch = this.epoch,
      version = doc.version,
      position = editor.selection.active;
    const current = () =>
      this.epoch === epoch &&
      editor === vs.window.activeTextEditor &&
      !doc.isClosed &&
      doc.version === version &&
      doc.languageId === lang &&
      editor.selection.active.isEqual(position);
    if (
      run &&
      (excluded(doc, folder, cfg.exclude) ||
        !(await permitted(folder.uri.fsPath, doc.uri.fsPath, lang)))
    )
      return info("This file is excluded or unavailable.");
    if (!current()) return;
    const key = JSON.stringify([folder.uri.toString(), lang, cfg.base]);
    const saved = this.presets.get(key) ?? {};
    const placeholder =
      lang === "go" ? "Round the value up." : "Use a lowercase, hyphenated branch name.";
    if (!run) {
      const field = example ? "example" : "convention";
      const value = await vs.window.showInputBox({
        title: example ? "OpenInline: Set Markdown Example" : "OpenInline: Set Project Convention",
        prompt:
          "For guided " +
          (lang === "go" ? "Go" : "Markdown") +
          " requests in " +
          folder.name +
          " this session. Leave blank to clear.",
        placeHolder: example ? "Issue: OPS-179" : placeholder,
        value: saved[field],
        validateInput: validateGuidance,
      });
      if (value === undefined || !current() || validateGuidance(value)) return;
      const next = { ...saved, [field]: value.trim() || undefined };
      if (next.convention || next.example) this.presets.set(key, next);
      else this.presets.delete(key);
      return;
    }
    const input = await ask(saved, cfg.base, placeholder);
    if (!input || !current() || !editor.selection.isEmpty || editor.selections.length !== 1) return;
    reset();
    this.pending = {
      editor,
      position,
      version,
      config: cfg,
      input,
    };
    this.timeout = setTimeout(() => this.cancel(), 2000);
    try {
      await vs.commands.executeCommand("editor.action.inlineSuggest.trigger");
    } catch (error) {
      this.cancel();
      throw error;
    }
  }
}
