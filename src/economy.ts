import type * as vs from "vscode";

export type EconomyMode = "off" | "moderate" | "aggressive";
type Edit = Pick<vs.TextDocumentContentChangeEvent, "text" | "rangeLength" | "rangeOffset">;

const limits = {
  off: { count: 8, lifetime: 30_000 },
  moderate: { count: 32, lifetime: 120_000 },
  aggressive: { count: 64, lifetime: 120_000 },
} as const;

export function cacheLimits(mode: EconomyMode) {
  return limits[mode];
}

// Keep only timing and edit categories. A multi-character edit could be
// a paste, formatting, or an acceptance. VS Code doesn't tell us which.
export class Economy {
  private edit?: {
    time: number;
    version: number;
    rapid: boolean;
    large: boolean;
    deleting: boolean;
    boundary: boolean;
    wordBoundary: boolean;
    selectorOffset?: number;
    newline: boolean;
  };

  private rejection?: { time: number; version: number; line: number; character: number };
  private empty?: { until: number; version: number; offset: number };
  private navigation?: number;

  reset() {
    this.edit = undefined;
    this.rejection = undefined;
    this.empty = undefined;
    this.navigation = undefined;
  }

  changed(version: number, changes: readonly Edit[], time = performance.now()) {
    const first = changes[0];
    if (!first) return;
    const text = first.text;

    // The first identifier character after a dot helps narrow the
    // available members. Treat that edit like a word boundary.
    const member =
      this.edit?.selectorOffset !== undefined &&
      this.edit.selectorOffset === first.rangeOffset &&
      this.edit.version === version - 1 &&
      /^[\p{L}_]$/u.test(text);
    this.edit = {
      time,
      version,
      rapid: !!this.edit && time - this.edit.time < 210,
      large: changes.length > 1 || text.length > 64 || first.rangeLength > 64,
      deleting: first.rangeLength > 0 && !text,
      selectorOffset: text === "." && changes.length === 1 ? first.rangeOffset + 1 : undefined,
      wordBoundary: text.endsWith(" ") || member,
      boundary: /[.(,=:{}]$/.test(text),
      newline: /\n[ \t]*$/.test(text) || /^[\t]+$/.test(text),
    };
    this.navigation = undefined;
    this.empty = undefined;
  }

  moved(version: number) {
    this.navigation = version;
  }

  dismiss(version: number, pos: vs.Position, time = performance.now()) {
    this.rejection = { version, line: pos.line, character: pos.character, time };
  }

  // The provider resets this state on editor, dependency and settings changes.
  // Same-version checks avoid retaining another copy of the document.
  rememberEmpty(version: number, offset: number, time = performance.now()) {
    this.empty = { version, offset, until: time + 5000 };
  }

  retry() {
    this.empty = undefined;
    this.rejection = undefined;
    this.navigation = undefined;
  }

  blocked(
    version: number,
    pos: vs.Position,
    offset: number,
    cache: boolean,
    time = performance.now(),
  ) {
    const r = this.rejection;
    if (
      r &&
      r.version === version &&
      r.line === pos.line &&
      r.character === pos.character &&
      time - r.time < 2000
    )
      return "Dismissal cooldown";
    if (
      cache &&
      this.empty?.version === version &&
      this.empty.offset === offset &&
      time < this.empty.until
    )
      return "Recent empty result";
  }

  blankRun(mode: EconomyMode, version: number, left: string) {
    return (
      mode === "aggressive" &&
      this.edit?.version === version &&
      this.edit.newline &&
      /\n[ \t]*\r?\n[ \t]*$/.test(left)
    );
  }

  // Measure from the edit, not from the provider callback. VS Code may
  // already have waited most of this time before asking for a completion.
  schedule(mode: EconomyMode, version: number, line: number, time = performance.now()) {
    if (mode === "off") return 0;
    if (this.navigation === version) return "Cursor moved";
    const e = this.edit;
    if (!e || e.version !== version) return 0;

    const aggressive = mode === "aggressive";
    const elapsed = time - e.time;
    if (aggressive && elapsed < 1000 && e.large) return "Bulk edit or blank lines";
    let pause = aggressive ? 225 : 125;
    if (e.large || e.deleting) pause = aggressive ? 400 : 250;
    else if (e.newline || e.boundary) pause = aggressive ? 110 : 75;
    else if (e.wordBoundary) pause = aggressive ? 200 : 75;
    else if (e.rapid) pause = aggressive ? 275 : 195;

    if (this.rejection?.line === line && time - this.rejection.time < 2000)
      pause = Math.max(pause, aggressive ? 450 : 300);
    return Math.max(0, Math.ceil(pause - elapsed));
  }
}
