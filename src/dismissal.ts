import type * as vs from "vscode";
import { createHash } from "node:crypto";

interface Fingerprint {
  doc: vs.TextDocument;
  line: number;
  hash: string;
}

function fingerprint(doc: vs.TextDocument, pos: vs.Position, text: string): Fingerprint {
  const line = doc.lineAt(pos.line).text;
  // Typing through the start of a dismissed offer yields the same resulting
  // line. Store only a digest, never the suggestion or surrounding source.
  const proposed = line.slice(0, pos.character) + text + line.slice(pos.character);
  const hash = createHash("sha256").update(proposed).digest("hex");
  return { doc, line: pos.line, hash };
}

export class Dismissal {
  private visible?: Fingerprint & { version: number; at: vs.Position };
  private dismissed?: Fingerprint;
  private timer?: NodeJS.Timeout;

  constructor(private readonly context: (visible: boolean) => void) {}

  track(doc: vs.TextDocument, pos: vs.Position, text: string) {
    const wasVisible = !!this.visible;
    this.visible = { ...fingerprint(doc, pos, text), at: pos, version: doc.version };
    if (!wasVisible) this.context(true);
  }

  moved(editor: vs.TextEditor) {
    const visible = this.visible;
    if (visible?.doc === editor.document && !visible.at.isEqual(editor.selection.active))
      this.hide();
  }

  reject(editor?: vs.TextEditor) {
    const visible = this.visible;
    if (
      visible &&
      visible.doc === editor?.document &&
      visible.version === visible.doc.version &&
      visible.at.isEqual(editor.selection.active)
    ) {
      this.dismissed = { doc: visible.doc, line: visible.line, hash: visible.hash };
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.dismissed = undefined;
      }, 8000);
      this.hide();
      return true;
    }
    this.hide();
    return false;
  }

  matches(doc: vs.TextDocument, pos: vs.Position, text: string) {
    const rejected = this.dismissed;
    return (
      rejected?.doc === doc &&
      rejected.line === pos.line &&
      fingerprint(doc, pos, text).hash === rejected.hash
    );
  }

  hide() {
    if (this.visible) this.context(false);
    this.visible = undefined;
  }

  reset() {
    this.hide();
    clearTimeout(this.timer);
    this.dismissed = undefined;
  }
}
