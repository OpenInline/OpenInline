import type * as vs from "vscode";
import { maxFileBytes } from "./scope";
import { scanFence, type Fence } from "./markdown";

const goLookback = 1024;
const anchorSlack = 4096;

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

// Checkpoint the beginning of the cursor line. Appending a character on
// this line should not require reading the rest of a long Markdown file.
function markdownAtCursor(
  doc: vs.TextDocument,
  range: vs.Range,
  cursor: number,
  start: number,
  left: string,
  checkpoint: State["checkpoint"],
) {
  const lineStart = cursor - doc.positionAt(cursor).character;
  if (checkpoint && checkpoint.offset > lineStart) checkpoint = undefined;
  const from = checkpoint?.offset ?? 0;

  if (!checkpoint || from !== lineStart) {
    const preceding = doc.getText(range.with(doc.positionAt(from), doc.positionAt(lineStart)));
    checkpoint = { offset: lineStart, fence: scanFence(preceding, checkpoint?.fence) };
  }

  // A long, unbroken line only needs a full read if it can be a delimiter.
  let line: string;
  if (lineStart >= start) {
    line = left.slice(lineStart - start);
  } else {
    const first = doc.positionAt(lineStart);
    const head = doc.getText(range.with(first, doc.positionAt(Math.min(cursor, lineStart + 6))));
    if (!/^ {0,3}(?:`{3}|~{3})/.test(head)) return { checkpoint, fence: checkpoint.fence };
    line = doc.getText(range.with(first, range.start));
  }

  return { checkpoint, fence: scanFence(line, checkpoint.fence) };
}

export class DocumentReader {
  private state?: State;
  private generation = 0;

  // Keep only exact measurements across editor switches. A closed document
  // can be collected and a reopened URI starts with a different object.
  private readonly measured = new WeakMap<vs.TextDocument, { version: number; bytes: number }>();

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

    // An ASCII buffer cannot contain a surrogate pair. For other buffers,
    // inserting between its halves can cost two extra UTF-8 bytes. Each
    // replaced UTF-16 unit removes at least one byte.
    const splitAllowance = state.bytes === state.units ? 0 : 2;
    state.bytes += Buffer.byteLength(edit.text) - edit.rangeLength + splitAllowance;
    state.units += edit.text.length - edit.rangeLength;
    state.version = doc.version;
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
    const previous = this.state;
    if (
      previous &&
      (previous.doc !== doc ||
        previous.version !== doc.version ||
        previous.units !== units ||
        previous.eol !== doc.eol)
    ) {
      this.reset();
    }

    // Every UTF-16 code unit occupies at most three UTF-8 bytes.
    let bytes = Math.min(units * 3, this.state?.bytes ?? Infinity);
    if (bytes > maxFileBytes) {
      const measured = this.measured.get(doc);
      if (measured?.version === doc.version) {
        bytes = measured.bytes;
      } else {
        bytes = Buffer.byteLength(doc.getText());
        this.measured.set(doc, { version: doc.version, bytes });
      }
      if (bytes > maxFileBytes) return;
    }

    // For Go, retain a little local context even at the largest preset or
    // with an explicit prefix limit. The server still gets the exact limit.
    const lookback = prefix || 8192;
    const limit = Math.max(0, cursor - lookback - (doc.languageId === "go" ? goLookback : 0));

    // Keep the start fixed while typing through a suggestion.
    const anchor =
      revisitPrefixLength === undefined ? this.state?.start : cursor - revisitPrefixLength;
    let start =
      anchor !== undefined && anchor >= 0 && anchor <= limit && limit - anchor <= anchorSlack
        ? anchor
        : limit;
    if (doc.languageId === "go" && start === limit && start > 0) {
      // Avoid splitting a second tag at the local boundary. Bound the extra
      // read even for minified files with very long lines.
      const column = doc.positionAt(start).character;
      if (column <= goLookback) start -= column;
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

    const markdown =
      doc.languageId === "markdown" && start > 0
        ? markdownAtCursor(doc, range, cursor, start, left, this.state?.checkpoint)
        : undefined;

    this.state = {
      doc,
      units,
      bytes,
      version: doc.version,
      cursor,
      start,
      eol: doc.eol,
      checkpoint: markdown?.checkpoint,
    };
    return {
      left,
      right,
      markdownFence: markdown?.fence,
      cursor,
      start,
      whole: !start && end === units,
      generation: this.generation,
    };
  }
}
