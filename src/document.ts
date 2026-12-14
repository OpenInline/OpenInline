import type * as vs from "vscode";
import { maxFileBytes } from "./scope";
import { scanFence, type Fence } from "./markdown";

// Avoid copying large buffers when the character count alone is conclusive.
export function bufferFits(doc: vs.TextDocument) {
  const units = doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end);
  return (
    units <= maxFileBytes &&
    (units * 3 <= maxFileBytes || Buffer.byteLength(doc.getText()) <= maxFileBytes)
  );
}

// Retain size, edit position and fence metadata, never document contents.
// Permission checks still run for every request, including cache hits.
interface State {
  doc: vs.TextDocument;
  version: number;
  units: number;
  bytes: number;
  cursor: number;
  start: number;
  eol: vs.EndOfLine;
  checkpoint?: { offset: number; fence: Fence | null };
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
    if (state.checkpoint && edit.rangeOffset < state.checkpoint.offset) {
      state.checkpoint = undefined;
    }
    state.cursor = edit.rangeOffset + edit.text.length;
    state.units += edit.text.length - edit.rangeLength;
    state.version = doc.version;
    // Keep a conservative bound until near the limit. Splitting a surrogate
    // pair can add two bytes even before counting the inserted text.
    state.bytes += Buffer.byteLength(edit.text) + 2;
  }

  read(
    doc: vs.TextDocument,
    range: vs.Range,
    prefix: number,
    suffix: number,
    revisitPrefixLength?: number,
  ) {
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
    const anchor =
      revisitPrefixLength === undefined ? this.state?.start : cursor - revisitPrefixLength;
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
    // Resume at a complete line so edits on the cursor line don't require
    // scanning the preceding part of a large Markdown file again.
    let checkpoint = this.state?.checkpoint;
    let markdownFence: Fence | null | undefined;
    if (doc.languageId === "markdown" && start > 0) {
      const offset = cursor - doc.positionAt(cursor).character;
      if (checkpoint && checkpoint.offset > offset) checkpoint = undefined;
      const from = checkpoint?.offset ?? 0;
      if (!checkpoint || from !== offset) {
        const preceding = doc.getText(range.with(doc.positionAt(from), doc.positionAt(offset)));
        checkpoint = { offset, fence: scanFence(preceding, checkpoint?.fence) };
      }
      const line =
        offset >= start
          ? left.slice(offset - start)
          : doc.getText(range.with(doc.positionAt(offset), range.start));
      markdownFence = scanFence(line, checkpoint.fence);
    }

    this.state = {
      doc,
      units,
      bytes,
      version: doc.version,
      cursor,
      start,
      eol: doc.eol,
      checkpoint,
    };
    return {
      left,
      right,
      markdownFence,
      cursor,
      start,
      whole: !start && end === units,
      generation: this.generation,
    };
  }
}
