import type * as vs from "vscode";
import { maxFileBytes } from "./scope";

// Avoid copying large buffers when the character count alone is conclusive.
export function bufferFits(doc: vs.TextDocument) {
  const units = doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end);
  return (
    units <= maxFileBytes &&
    (units * 3 <= maxFileBytes || Buffer.byteLength(doc.getText()) <= maxFileBytes)
  );
}

// The only information retained between reads is size and edit position.
// Permission checks still run for every request, including cache hits.
interface State {
  doc: vs.TextDocument;
  version: number;
  units: number;
  bytes: number;
  cursor: number;
  start: number;
  eol: vs.EndOfLine;
}

export class DocumentReader {
  private state?: State;
  private generation = 0;

  reset() {
    this.state = undefined;
    this.generation++;
  }

  changed(doc: vs.TextDocument, changes: readonly vs.TextDocumentContentChangeEvent[]) {
    const state = this.state;
    if (!state || state.doc !== doc) return;
    const edit = changes[0];
    if (
      !edit ||
      changes.length !== 1 ||
      doc.version !== state.version + 1 ||
      doc.eol !== state.eol
    ) {
      this.reset();
      return;
    }
    // A distant edit can leave both sides of a bounded window unchanged.
    // Only typing at the preceding cursor can continue an existing suggestion.
    if (edit.rangeOffset !== state.cursor || edit.rangeLength !== 0) this.generation++;
    state.cursor = edit.rangeOffset + edit.text.length;
    state.units += edit.text.length - edit.rangeLength;
    state.version = doc.version;
    // Keep a conservative bound until near the limit. Splitting a surrogate
    // pair can add two bytes even before counting the inserted text.
    state.bytes += Buffer.byteLength(edit.text) + 2;
  }

  read(doc: vs.TextDocument, range: vs.Range, prefix: number, suffix: number) {
    const units = doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end);
    if (units > maxFileBytes) return;
    const cursor = doc.offsetAt(range.start);
    const after = doc.offsetAt(range.end);
    const prev = this.state;
    if (
      prev &&
      (prev.doc !== doc ||
        prev.version !== doc.version ||
        prev.units !== units ||
        prev.eol !== doc.eol)
    )
      this.reset();

    // Every UTF-16 code unit occupies at most three UTF-8 bytes.
    let bytes = Math.min(units * 3, this.state?.bytes ?? Infinity);
    if (bytes > maxFileBytes) {
      bytes = Buffer.byteLength(doc.getText());
      if (bytes > maxFileBytes) return;
    }
    // For Go, retain a little local context even at the largest preset or
    // with an explicit prefix limit. The server still gets the exact limit.
    const lookback = prefix || 8192;
    const limit = Math.max(0, cursor - lookback - (doc.languageId === "go" ? 1024 : 0));

    // Keep the start fixed while typing through a suggestion.
    const anchor = this.state?.start;
    let start = anchor !== undefined && anchor <= limit && limit - anchor <= 4096 ? anchor : limit;
    if (doc.languageId === "go" && start === limit && start > 0) {
      // Avoid splitting a second tag at the local boundary. Bound the extra
      // read even for minified files with very long lines.
      const column = doc.positionAt(start).character;
      if (column <= 1024) start -= column;
    }
    const end = Math.min(units, after + (suffix || 2048) + 1);
    let left: string, right: string;
    if (!start && end === units) {
      const text = doc.getText();
      left = text.slice(0, cursor);
      right = text.slice(after);
    } else {
      left = doc.getText(range.with(doc.positionAt(start), range.start));
      right = doc.getText(range.with(range.end, doc.positionAt(end)));
    }
    this.state = { doc, units, bytes, version: doc.version, cursor, start, eol: doc.eol };
    return {
      left,
      right,
      cursor,
      start,
      whole: !start && end === units,
      generation: this.generation,
    };
  }
}
