import * as vs from "vscode";
import { builtInRules } from "./languages";
import { segments } from "./segments";

export type PortionMode = "off" | "previewFirst" | "acceptFirst";
const previewMs = 1500;
const activeMs = 3000;
const highlightColor = "openInline.nextPortionBackground";

interface Offer {
  editor: vs.TextEditor;
  mode: Exclude<PortionMode, "off">;
  version: number;
  at: vs.Position;
  text: string;
  stops: number[];
  command?: vs.Command;
  offset: number;
  history: { at: vs.Position; offset: number }[];
}

function current(offer: Offer) {
  const { editor } = offer;
  return (
    editor === vs.window.activeTextEditor &&
    !editor.document.isClosed &&
    editor.document.version === offer.version &&
    editor.selections.length === 1 &&
    editor.selection.isEmpty &&
    editor.selection.active.isEqual(offer.at)
  );
}

function nextPart(offer: Offer) {
  return offer.text.slice(offer.offset, offer.stops[0]);
}

// Limit overlays to ordinary single-cell text. We cannot measure soft wraps,
// proportional glyphs or combining marks through the extension API.
export function fitsPreview(before: string, text: string, tabSize: number, wrapColumn: number) {
  // Tokenization includes the cursor line. Bound it even with wrapping off.
  if (
    before.length > 512 ||
    !text ||
    /[^\t -~\u00c0-\u024f]$/.test(before) ||
    text.startsWith("\t")
  )
    return false;
  const lines = text.split("\n");
  for (const [i, line] of lines.entries()) {
    const code = line.replace(/^[ \t]*/, "");
    if (!code || line.length > 120 || /[^ -~\u00c0-\u024f]/.test(code)) return false;
    if (wrapColumn > 0) {
      const combined = i === 0 ? before + line : line;
      if (combined.length > wrapColumn) return false;
      let column = 0;
      for (const c of combined) {
        if (c === "\t") column += tabSize - (column % tabSize);
        else column++;
      }
      if (column > wrapColumn) return false;
    }
  }
  return true;
}

// A tab advances to the next stop, including after mixed spaces and tabs.
function precedingCellWidth(line: string, tabSize: number) {
  if (!line.endsWith("\t")) return 1;
  const prefix = line.slice(0, -1);
  const cells = prefix.length - prefix.lastIndexOf("\t") - 1;
  return tabSize - (cells % tabSize);
}

// VS Code owns the ghost text. Position a translucent background from the
// preceding cell without adding any width. At column zero the decoration
// follows the ghost text, so measure back from the end of its first line.
function highlight(offer: Offer) {
  const { editor, at } = offer;
  const tabSize = Number(editor.options.tabSize) || 4;
  const line = editor.document.lineAt(at.line).text;
  const width = nextPart(offer).replace(/\n[ \t]*$/, "").length;
  const anchor = at.character ? at.translate(0, -1) : at;
  const shift = at.character
    ? precedingCellWidth(line, tabSize)
    : -offer.text.slice(offer.offset).split("\n", 1)[0]!.length;
  const decoration = vs.window.createTextEditorDecorationType({
    after: {
      contentText: "\u00a0",
      backgroundColor: new vs.ThemeColor(highlightColor),
      width: width + "ch",
      margin: `0 ${-width - shift}ch 0 ${shift}ch`,
    },
  });
  editor.setDecorations(decoration, [new vs.Range(anchor, anchor)]);
  return decoration;
}

export class Portions {
  private offer?: Offer;
  private decoration?: vs.TextEditorDecorationType;
  private timer?: NodeJS.Timeout;
  private busy = false;
  private restoring = false;
  private restored = false;
  private deleting?: vs.Range;
  private cursorReady?: () => void;

  visibleRemainder() {
    const offer = this.offer;
    if (offer && current(offer)) return offer.text.slice(offer.offset);
  }

  remainder(doc: vs.TextDocument, pos: vs.Position) {
    const offer = this.offer;
    if (
      !this.restoring ||
      !offer ||
      offer.editor.document !== doc ||
      !pos.isEqual(offer.at) ||
      !current(offer)
    )
      return;
    this.restored = true;

    // Tab still confirms the original offer, including its model and full
    // length. A restored remainder is not a new generation or a guard choice.
    return { text: offer.text.slice(offer.offset), command: offer.command };
  }

  private hide() {
    clearTimeout(this.timer);
    this.decoration?.dispose();
    this.decoration = undefined;
  }

  clear() {
    if (!this.offer) return;
    this.hide();
    this.cursorReady?.();
    this.offer = undefined;
    void vs.commands.executeCommand("setContext", "openInline.canStepBack", false);
    void vs.commands.executeCommand("setContext", "openInline.hasPortions", false);
  }

  receive(editor: vs.TextEditor, mode: PortionMode, suggestion: string, command?: vs.Command) {
    if (this.busy) return;
    if (mode === "off") return this.clear();
    const at = editor.selection.active;
    const doc = editor.document;
    const language = builtInRules(doc.languageId);
    const text = suggestion.replace(/\r\n/g, "\n");
    const existing = this.offer;
    if (
      existing &&
      current(existing) &&
      existing.mode === mode &&
      existing.text.slice(existing.offset) === text
    )
      return;
    this.clear();

    // Only offer a highlight for one caret and text with predictable cell widths.
    if (
      !language ||
      language === "generic" ||
      editor.selections.length !== 1 ||
      !editor.selection.isEmpty ||
      !doc.lineAt(at.line).range.end.isEqual(at)
    )
      return;
    const before = doc.lineAt(at.line).text;
    const config = vs.workspace.getConfiguration("editor", doc);
    const wrap = config.get("wordWrap", "off") === "off" ? 0 : config.get("wordWrapColumn", 80);
    if (!fitsPreview(before, text, Number(editor.options.tabSize) || 4, wrap)) return;
    const stops = segments(language, before, text);
    if (stops.length < 2) return;

    this.offer = {
      editor,
      mode,
      version: doc.version,
      at,
      text,
      stops,
      command,
      offset: 0,
      history: [],
    };
    void vs.commands.executeCommand("setContext", "openInline.hasPortions", true);
  }

  advancing(doc: vs.TextDocument) {
    return this.busy && this.offer?.editor.document === doc;
  }

  scrolled(editor: vs.TextEditor, visible: readonly vs.Range[]) {
    // VS Code may scroll between inserting a newline and accepting the next
    // indentation. The viewport can still describe the old cursor position.
    if (this.busy || this.offer?.editor !== editor) return;
    if (!visible.some((range) => range.contains(editor.selection.active))) this.clear();
  }

  moved(editor: vs.TextEditor) {
    if (this.offer?.editor !== editor) return;
    this.cursorReady?.();
    if (!this.busy && !current(this.offer)) this.clear();
  }

  changed(doc: vs.TextDocument, changes: readonly vs.TextDocumentContentChangeEvent[]) {
    const offer = this.offer;
    if (!offer || offer.editor.document !== doc) return;
    const edit = changes[0];
    if (
      this.deleting &&
      changes.length === 1 &&
      edit?.text === "" &&
      this.deleting.isEqual(edit.range)
    )
      return;
    if (
      this.busy &&
      changes.length === 1 &&
      edit &&
      edit.range.isEmpty &&
      edit.range.start.isEqual(offer.at) &&
      nextPart(offer).startsWith(edit.text.replace(/\r\n/g, "\n"))
    )
      return;
    this.clear();
  }

  private show(offer: Offer, delay: number) {
    this.hide();
    if (!offer.stops.length || !current(offer)) return this.clear();
    this.decoration = highlight(offer);
    this.timer = setTimeout(() => this.hide(), delay);
  }

  private async waitForCursor(offer: Offer) {
    const { editor, at } = offer;
    if (this.offer === offer && editor.selection.active.isEqual(at)) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          this.cursorReady = undefined;
          clearTimeout(timeout);
          resolve();
        };
        const timeout = setTimeout(finish, 100);
        this.cursorReady = finish;
      });
    }
  }

  private async verifyEdit(offer: Offer, expected: string) {
    const { editor, at } = offer;
    await this.waitForCursor(offer);
    const cursor = editor.selection.active;
    if (
      this.offer !== offer ||
      editor.document.version !== offer.version + 1 ||
      !cursor.isAfter(at)
    )
      return false;
    const added = editor.document.getText(new vs.Range(at, cursor)).replace(/\r\n/g, "\n");
    if (!added || !expected.startsWith(added)) return false;
    offer.offset += added.length;
    offer.version = editor.document.version;
    offer.at = cursor;
    return current(offer);
  }

  private async acceptStep(offer: Offer) {
    const remaining = nextPart(offer);
    const action =
      offer.stops[0] === offer.text.length
        ? "commit"
        : remaining.includes("\n")
          ? "acceptNextLine"
          : "acceptNextWord";
    await vs.commands.executeCommand("editor.action.inlineSuggest." + action);

    return this.verifyEdit(offer, remaining);
  }

  // Do not intercept Undo or synthesize a series of undo commands. Remove
  // only the verified insertion, then ask the provider to restore its preview.
  async back() {
    const offer = this.offer;
    const previous = offer?.history.at(-1);
    if (!offer || !previous || this.busy) return;
    if (!current(offer)) return this.clear();
    const { editor } = offer;
    const range = new vs.Range(previous.at, offer.at);
    const inserted = editor.document.getText(range).replace(/\r\n/g, "\n");
    if (!inserted || inserted !== offer.text.slice(previous.offset, offer.offset))
      return this.clear();
    this.busy = true;
    this.hide();
    try {
      this.deleting = range;
      const ok = await editor.edit((edit) => edit.delete(range));
      await this.waitForCursor(offer);
      if (
        !ok ||
        this.offer !== offer ||
        editor.document.version !== offer.version + 1 ||
        !editor.selection.active.isEqual(previous.at)
      )
        return this.clear();
      offer.stops.unshift(offer.offset);
      offer.history.pop();
      offer.at = previous.at;
      offer.offset = previous.offset;
      offer.version = editor.document.version;
      this.deleting = undefined;
      this.restored = false;
      this.restoring = true;
      await vs.commands.executeCommand("editor.action.inlineSuggest.trigger");
      if (!this.restored || this.offer !== offer || !current(offer)) return this.clear();
      void vs.commands.executeCommand(
        "setContext",
        "openInline.canStepBack",
        !!offer.history.length,
      );
      this.show(offer, activeMs);
    } catch (error) {
      this.clear();
      throw error;
    } finally {
      this.deleting = undefined;
      this.restoring = false;
      this.busy = false;
    }
  }

  async advance() {
    if (this.busy) return;
    const offer = this.offer;
    if (!offer || !current(offer)) return this.clear();
    if (offer.mode === "previewFirst" && !this.decoration) return this.show(offer, previewMs);

    this.busy = true;
    this.hide();
    try {
      const end = offer.stops[0]!;
      const previous = { at: offer.at, offset: offer.offset };
      while (offer.offset < end) {
        if (!(await this.acceptStep(offer))) return this.clear();
      }
      offer.history.push(previous);
      offer.stops.shift();
      if (offer.stops.length)
        void vs.commands.executeCommand("setContext", "openInline.canStepBack", true);
      this.show(offer, activeMs);
    } catch (error) {
      this.clear();
      throw error;
    } finally {
      this.busy = false;
    }
  }
}
