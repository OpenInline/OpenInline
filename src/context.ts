import * as vs from "vscode";
import { dirname } from "node:path";
import { anchors, maxFileBytes, permitted, receiverAtEnd, relatedSource } from "./scope";
import type { Snippet } from "./fim";

export function excluded(doc: vs.TextDocument, folder: vs.WorkspaceFolder, extra: string[]) {
  const cfg = vs.workspace.getConfiguration(undefined, doc.uri);
  const patterns = [...extra];
  for (const key of ["files.exclude", "search.exclude"]) {
    const entries = cfg.get<Record<string, unknown>>(key, {});
    for (const [pattern, on] of Object.entries(entries)) if (on) patterns.push(pattern);
  }
  return patterns.some((p) =>
    [p, p + "/**"].some(
      (glob) => vs.languages.match({ pattern: new vs.RelativePattern(folder, glob) }, doc) > 0,
    ),
  );
}

// A UTF-16 code unit costs at least one UTF-8 byte. This cheap check avoids
// materializing oversized unsaved documents before checking their exact bytes.
function fitsCodeUnits(doc: vs.TextDocument) {
  return doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end) <= maxFileBytes;
}

type Target = vs.Location | vs.LocationLink;

async function locate(doc: vs.TextDocument, position: vs.Position, command: string) {
  try {
    const links = await vs.commands.executeCommand<Target[]>(command, doc.uri, position);
    return (links ?? [])
      .slice(0, 2)
      .map((link) =>
        "targetUri" in link
          ? new vs.Location(link.targetUri, link.targetSelectionRange ?? link.targetRange)
          : link,
      );
  } catch {
    return [];
  }
}

// Cache locations, never file contents or permission decisions. Matching a
// receiver after another keystroke still rechecks the target on disk.
type Lookup = {
  uri: string;
  receiver: number;
  memberEnd: number;
  links: vs.Location[];
  expires: number;
};
type Counts = { lookupTimeouts: number; lookupHits: number };
export class ContextIndex {
  private cache = new Map<string, Lookup>();
  private pending = new Map<string, Promise<vs.Location[]>>();
  private epoch = 0;
  private nextProbe = 0;
  private pool = { busy: 0 };
  private cooldown = 5000;

  // Only a single edit inside the member name preserves the receiver and its
  // declaration offsets. Replacing the dot, receiver or surrounding code resets it.
  changed(doc: vs.TextDocument, changes: readonly vs.TextDocumentContentChangeEvent[]) {
    const edit = changes[0];
    this.epoch++;
    this.pending.clear();
    if (!this.cache.size) return;
    if (changes.length !== 1 || !edit || !/^[\p{L}\p{N}_]*$/u.test(edit.text)) {
      this.cache.clear();
      return;
    }
    const pos = edit.range.start;
    const prefix = doc.lineAt(pos.line).text.slice(Math.max(0, pos.character - 512), pos.character);
    const receiver = receiverAtEnd(prefix);
    const start = receiver ? edit.rangeOffset - prefix.length + receiver.index : -1;
    for (const [key, entry] of this.cache) {
      // A deletion can span code that is no longer in the document. Only
      // preserve lookups when the entire old range was a known member name.
      if (
        entry.uri !== doc.uri.toString() ||
        entry.receiver !== start ||
        edit.rangeOffset + edit.rangeLength > entry.memberEnd
      ) {
        this.cache.delete(key);
      } else {
        entry.memberEnd += edit.text.length - edit.rangeLength;
      }
    }
  }
  clear() {
    this.epoch++;
    this.cache.clear();
    this.pending.clear();
  }

  private resolve(
    doc: vs.TextDocument,
    offsets: number[],
    key: string,
    memberEnd: number,
    stats?: Counts,
  ) {
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) {
      if (stats) stats.lookupHits++;
      return Promise.resolve(cached.links);
    }
    const existing = this.pending.get(key);
    if (existing) return existing;
    // VS Code's execute commands accept no cancellation token. When saturated,
    // use visible siblings and allow a single recovery probe after a cooldown.
    const pool = this.pool;
    const probe = pool.busy >= 3;
    if (probe && Date.now() < this.nextProbe) return Promise.resolve([]);
    if (pool.busy >= 2) this.nextProbe = Date.now() + this.cooldown;
    if (probe) this.cooldown = Math.min(this.cooldown * 2, 60000);
    const epoch = this.epoch;
    const commands = ["vscode.executeTypeDefinitionProvider", "vscode.executeDefinitionProvider"];
    pool.busy++;
    const work = Promise.all(
      offsets.flatMap((offset) => commands.map((cmd) => locate(doc, doc.positionAt(offset), cmd))),
    )
      .then((groups) => {
        // Once a probe completes, ignore the stranded calls from the old pool.
        if (probe && this.pool === pool) {
          this.pool = { busy: 0 };
          this.cooldown = 5000;
        }
        const links = groups.flat();
        if (this.epoch === epoch && links.length && this.pending.get(key) === work) {
          if (this.cache.size >= 16) this.cache.delete(this.cache.keys().next().value!);
          this.cache.set(key, {
            uri: doc.uri.toString(),
            receiver: offsets[0]!,
            memberEnd,
            links,
            expires: Date.now() + 15000,
          });
        }
        return links;
      })
      .finally(() => {
        pool.busy--;
        if (this.pending.get(key) === work) this.pending.delete(key);
      });
    this.pending.set(key, work);
    return work;
  }

  async gather(
    doc: vs.TextDocument,
    folder: vs.WorkspaceFolder,
    left: string,
    offset: number,
    extra: string[],
    budget: number,
    stats?: Counts,
  ): Promise<Snippet[]> {
    const selector = receiverAtEnd(left);
    const offsets = anchors(left, selector).map((i) => offset - left.length + i);
    if (!offsets.length) return [];
    const epoch = this.epoch,
      version = doc.version;
    const current = () => this.epoch === epoch && doc.version === version && !doc.isClosed;
    const key = JSON.stringify([doc.uri.toString(), offsets]);
    // A lookup on the member itself can change as its spelling changes.
    // Only the receiver and earlier anchors are independent of that spelling.
    const memberEnd = selector && offsets.every((n) => n <= offsets[0]!) ? offset : -1;
    const links = this.resolve(doc, offsets, key, memberEnd, stats);
    const files = new Map<string, Snippet>();
    const backup = new Map<string, Snippet>();
    let done = false;
    const add = async (uri: vs.Uri, line: number, into = files) => {
      if (
        done ||
        !current() ||
        uri.scheme !== "file" ||
        uri.fsPath === doc.uri.fsPath ||
        into.has(uri.fsPath) ||
        vs.workspace.getWorkspaceFolder(uri)?.uri.fsPath !== folder.uri.fsPath ||
        !(await permitted(folder.uri.fsPath, uri.fsPath)) ||
        done ||
        !current()
      )
        return;
      const target = await vs.workspace.openTextDocument(uri);
      if (
        done ||
        !current() ||
        target.languageId !== "go" ||
        !fitsCodeUnits(target) ||
        excluded(target, folder, extra)
      )
        return;
      const source = target.getText();
      if (Buffer.byteLength(source) > maxFileBytes) return;
      const snippet = relatedSource(uri.fsPath, source, line);
      if (snippet && !left.includes(snippet.text)) into.set(uri.fsPath, snippet);
    };
    const fallback = async () => {
      const siblings = vs.window.visibleTextEditors
        .map((e) => e.document)
        .filter(
          (other) =>
            other !== doc &&
            other.languageId === "go" &&
            dirname(other.fileName) === dirname(doc.fileName),
        );
      if (!siblings.length) return;
      const source = doc.getText();
      const pkg = /^package\s+(\w+)/m.exec(source)?.[1];
      const names = new Set(offsets.map((i) => source.slice(i).match(/^\w+/)?.[0]));
      for (const other of siblings) {
        if (!pkg || done || !current()) return;
        if (!fitsCodeUnits(other) || excluded(other, folder, extra)) continue;
        const text = other.getText();
        if (Buffer.byteLength(text) > maxFileBytes || pkg !== /^package\s+(\w+)/m.exec(text)?.[1])
          continue;
        for (const decl of text.matchAll(/^type\s+(\w+)/gm)) {
          if (names.has(decl[1])) {
            await add(other.uri, other.positionAt(decl.index!).line, backup);
            if (backup.size) return;
          }
        }
      }
    };
    // Prepare a visible fallback in parallel so a slow provider cannot consume
    // the whole budget. Prefer provider results when they arrive in time.
    let timer: NodeJS.Timeout | undefined;
    const visible = fallback().catch(() => {});
    const lookup = links
      .then(async (locations) => {
        for (const loc of locations) {
          if (done || !current() || files.size >= 2) break;
          await add(loc.uri, loc.range.start.line);
        }
        if (!files.size) await visible;
      })
      .catch(() => {});
    try {
      await Promise.race([
        lookup,
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            if (stats) stats.lookupTimeouts++;
            if (this.pending.get(key) === links) this.pending.delete(key);
            resolve();
          }, budget);
        }),
      ]);
      return current() ? [...(files.size ? files : backup).values()] : [];
    } finally {
      done = true;
      clearTimeout(timer);
    }
  }
}
