import * as vs from "vscode";
import { excluded } from "./context";
import { validateGuidance, type Guidance } from "./guidance";
import { builtInRules, modelFor, rulesFor } from "./languages";
import { projectFile, readProject } from "./project";
import { permitted } from "./scope";
import type { Settings } from "./settings";

interface Pending {
  editor: vs.TextEditor;
  position: vs.Position;
  version: number;
  config: Settings;
  input: { guidance: Guidance; model?: never } | { model: string; guidance?: never };
}

function ask(
  saved: Guidance,
  base: string,
  placeholder: string,
  ignored: boolean,
): Promise<Guidance | undefined> {
  const applied = [saved.convention && "convention", saved.example && "example"]
    .filter(Boolean)
    .join(" and ");
  const host = new URL(base).host;
  return new Promise((resolve) => {
    const box = vs.window.createInputBox();
    box.title = "OpenInline: Complete with Instructions";
    box.placeholder = placeholder;
    let useProjectGuidance = !!applied;

    const update = () => {
      let message = "Describe this one suggestion.";
      if (useProjectGuidance) {
        message = "Using " + applied + " from .openinline.json. Leave blank to use it alone.";
      } else if (ignored) {
        message = "Ignoring invalid or unreadable .openinline.json. Enter an instruction.";
      }

      box.prompt = message + " Sent to " + host + ".";
      box.buttons = applied
        ? [
            {
              iconPath: new vs.ThemeIcon(useProjectGuidance ? "circle-slash" : "link"),
              tooltip: useProjectGuidance ? "Skip project guidance once" : "Use project guidance",
            },
          ]
        : [];
      box.validationMessage = validateGuidance(box.value);
    };

    box.onDidTriggerButton(() => {
      useProjectGuidance = !useProjectGuidance;
      update();
    });
    box.onDidChangeValue((value) => {
      box.validationMessage = validateGuidance(value);
    });
    box.onDidAccept(() => {
      if (validateGuidance(box.value)) return;
      const instruction = box.value.trim();
      if (!instruction && !useProjectGuidance) {
        box.validationMessage = "Enter an instruction.";
        return;
      }
      resolve({ ...(useProjectGuidance ? saved : {}), instruction });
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

async function askForGuidance(
  folder: vs.WorkspaceFolder,
  lang: string,
  cfg: Settings,
  current: () => boolean,
) {
  const uri = vs.Uri.joinPath(folder.uri, projectFile);
  // Match exclusion globs without opening an editor or loading a document.
  const target = { uri, languageId: "json" };
  let saved: Guidance = {};
  let ignored = false;
  if (!excluded(target, folder, cfg.exclude)) {
    try {
      saved = await readProject(folder.uri.fsPath, lang);
    } catch {
      ignored = true;
    }
  }
  if (!current()) return;

  const placeholder =
    lang === "markdown" ? "Use a lowercase, hyphenated branch name." : "Round the value up.";
  return ask(saved, cfg.base, placeholder, ignored);
}

// VS Code's inline trigger schedules the provider asynchronously. Arm exactly
// one explicit invocation in this editor and expire it if the host never asks.
export class Instructions {
  private pending?: Pending;
  private timeout?: NodeJS.Timeout;
  private epoch = 0;

  cancel() {
    this.epoch++;
    if (this.timeout) clearTimeout(this.timeout);
    this.timeout = undefined;
    this.pending = undefined;
  }

  moved(editor: vs.TextEditor) {
    if (
      this.pending?.editor === editor &&
      !editor.selection.active.isEqual(this.pending.position)
    ) {
      this.cancel();
    }
  }

  take(doc: vs.TextDocument, pos: vs.Position, cfg: Settings) {
    const pending = this.pending;
    if (!pending) return;

    const { editor, position, version, config, input } = pending;
    // Other provider callbacks can arrive before the requested invocation.
    if (editor.document !== doc || !pos.isEqual(position)) return;
    this.cancel();

    if (
      config === cfg &&
      editor === vs.window.activeTextEditor &&
      doc.version === version &&
      editor.selection.active.isEqual(pos) &&
      editor.selection.isEmpty &&
      editor.selections.length === 1
    ) {
      return input;
    }
  }

  async open(
    cfg: Settings | undefined,
    paused: boolean,
    reset: () => void,
    chooseModel?: (current: string) => Promise<string | undefined>,
  ) {
    this.cancel();
    const editor = vs.window.activeTextEditor;
    const doc = editor?.document;
    const folder = doc && vs.workspace.getWorkspaceFolder(doc.uri);
    const info = (text: string) => {
      void vs.window.showInformationMessage("OpenInline — " + text);
    };
    if (!editor || !doc || !folder || doc.uri.scheme !== "file" || !vs.workspace.isTrusted) {
      return info("Open a saved file in a trusted workspace.");
    }
    const lang = doc.languageId;
    if (!cfg) return info("Check your OpenInline settings.");

    if (paused) return info("Suggestions are paused by the battery setting.");
    const selected = modelFor(cfg, lang);
    if (!cfg.enabled || !rulesFor(lang, cfg) || !selected) {
      return info("Enable suggestions and select a model for this file first.");
    }
    if (!editor.selection.isEmpty || editor.selections.length !== 1) {
      return info("Place one cursor where you want the suggestion.");
    }

    const epoch = this.epoch;
    const version = doc.version;
    const position = editor.selection.active;
    const current = () =>
      this.epoch === epoch &&
      editor === vs.window.activeTextEditor &&
      !doc.isClosed &&
      doc.version === version &&
      doc.languageId === lang &&
      editor.selection.active.isEqual(position);
    if (
      excluded(doc, folder, cfg.exclude) ||
      !(await permitted(folder.uri.fsPath, doc.uri.fsPath, lang))
    ) {
      return info("This file is excluded or unavailable.");
    }
    if (!current()) return;

    let input: Pending["input"];
    if (chooseModel) {
      const model = await chooseModel(selected);
      if (!model || model === selected) return;
      input = { model };
    } else {
      if (!builtInRules(lang)) {
        return info("Instructions are unavailable for generic languages.");
      }
      const guidance = await askForGuidance(folder, lang, cfg, current);
      if (!guidance) return;
      input = { guidance };
    }

    if (!current() || !editor.selection.isEmpty || editor.selections.length !== 1) return;

    reset();
    const pending = {
      editor,
      position,
      version,
      config: cfg,
      input,
    };
    this.pending = pending;
    this.timeout = setTimeout(() => this.cancel(), 2000);
    try {
      await vs.commands.executeCommand("editor.action.inlineSuggest.trigger");
    } catch (error) {
      if (this.pending === pending) this.cancel();
      throw error;
    }
  }
}

export async function askGoal(editor: vs.TextEditor, cfg: Settings, value?: string) {
  const doc = editor.document;
  const folder = vs.workspace.getWorkspaceFolder(doc.uri);
  const language = doc.languageId;
  if (
    !vs.workspace.isTrusted ||
    !folder ||
    doc.uri.scheme !== "file" ||
    !builtInRules(language) ||
    !rulesFor(language, cfg) ||
    !cfg.enabled ||
    !modelFor(cfg, language) ||
    excluded(doc, folder, cfg.exclude) ||
    !(await permitted(folder.uri.fsPath, doc.uri.fsPath, language))
  ) {
    void vs.window.showInformationMessage(
      "Open a supported, included file with suggestions enabled and a model selected.",
    );
    return;
  }
  if (editor !== vs.window.activeTextEditor || doc.isClosed) return;
  const input = await vs.window.showInputBox({
    title: "OpenInline: Set Session Goal",
    prompt:
      "Sent with ordinary suggestions for this file to " +
      new URL(cfg.base).host +
      " until closed. Leave blank to clear.",
    value,
    valueSelection: [0, value?.length ?? 0],
    placeHolder: "Count lines that start with ERROR followed by a space.",
    validateInput: validateGuidance,
  });
  if (input !== undefined && !validateGuidance(input)) return input.trim();
}
