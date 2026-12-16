import * as vs from "vscode";
import { selectorHint, type SelectorHint } from "./goContext";
import { languageAnchor, languageSource } from "./languageContext";
import { definitionLanguage } from "./languages";
import { dirname } from "node:path";
import { anchors, maxFileBytes, permitted, receiverAtEnd, relatedSource } from "./scope";
import type { Snippet } from "./fim";
import type { Settings } from "./settings";

export function excluded(
  file: Pick<vs.TextDocument, "uri" | "languageId">,
  folder: vs.WorkspaceFolder,
  extra: string[],
) {
  const cfg = vs.workspace.getConfiguration(undefined, file.uri);
  const patterns = [...extra];
  for (const key of ["files.exclude", "search.exclude"]) {
    const entries = cfg.get<Record<string, unknown>>(key, {});
    for (const [pattern, on] of Object.entries(entries)) {
      if (on) patterns.push(pattern);
    }
  }

  // Pattern selectors only need the URI. Check paths before opening documents.
  const matches = (glob: string) => {
    const pattern = new vs.RelativePattern(folder, glob);
    return vs.languages.match({ pattern }, file as vs.TextDocument) > 0;
  };
  return patterns.some((pattern) => matches(pattern) || matches(pattern + "/**"));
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

type Source = {
  document: vs.TextDocument;
  version: number;
  text: string;
  excerpt?: { line: number; snippet?: Snippet };
};

function fresh({ document, version }: Source) {
  return !document.isClosed && document.version === version;
}

type Candidate = { source: Source; snippet: Snippet };

function goPackage(text: string) {
  return /^package[ \t]+([\p{L}_][\p{L}\p{N}_]*)/mu.exec(text)?.[1];
}

// A request can use only one version of each URI. Even if a document changes
// without an index notification, discard the old version and its locations.
class RelatedContext {
  private readonly reads = new Map<string, Promise<Source | undefined>>();
  private readonly definitions = new Map<string, Candidate>();
  private visibleFallback?: Candidate;

  constructor(
    private readonly doc: vs.TextDocument,
    private readonly folder: vs.WorkspaceFolder,
    private readonly extra: string[],
    private readonly left: string,
    private readonly active: () => boolean,
    private readonly selection: {
      budget: number;
      member?: string;
      includeMethods: boolean;
      hint?: SelectorHint;
    },
  ) {}

  private async load(uri: vs.Uri, visible?: vs.TextDocument): Promise<Source | undefined> {
    const root = this.folder.uri.fsPath;
    const version = visible?.version;
    const language =
      this.doc.languageId === "go" ? "go" : definitionLanguage(this.doc.languageId, uri.fsPath);
    if (!language) return;

    if (
      uri.scheme !== "file" ||
      uri.fsPath === this.doc.uri.fsPath ||
      vs.workspace.getWorkspaceFolder(uri)?.uri.fsPath !== root ||
      excluded(visible ?? { uri, languageId: language }, this.folder, this.extra) ||
      !(await permitted(root, uri.fsPath, language)) ||
      !this.active()
    ) {
      return;
    }

    const document = visible ?? (await vs.workspace.openTextDocument(uri));
    if (
      !this.active() ||
      document.isClosed ||
      (visible && version !== document.version) ||
      document.languageId !== language ||
      document.uri.toString() !== uri.toString() ||
      !fitsCodeUnits(document)
    ) {
      return;
    }

    const snapshot = { document, version: document.version, text: document.getText() };
    if (Buffer.byteLength(snapshot.text) > maxFileBytes) return;
    return snapshot;
  }

  private async read(uri: vs.Uri, visible?: vs.TextDocument) {
    if (!this.active()) return;

    const key = uri.toString();
    let pending = this.reads.get(key);
    if (!pending) {
      pending = this.load(uri, visible).catch(() => undefined);
      this.reads.set(key, pending);
    }

    const source = await pending;
    if (source && fresh(source) && this.active()) return source;
  }

  private candidate(source: Source, line: number) {
    // The visible fallback and provider often find the same declaration.
    // Only share the extraction within this request's checked snapshot.
    const { budget, member, includeMethods, hint } = this.selection;
    if (source.excerpt?.line !== line) {
      const { fileName, languageId } = source.document;
      const snippet =
        languageId === "go"
          ? relatedSource(fileName, source.text, line, includeMethods, hint, budget)
          : languageSource(fileName, source.text, line, languageId, member, budget);
      source.excerpt = { line, snippet };
    }

    const { snippet } = source.excerpt;
    if (snippet && Buffer.byteLength(snippet.text) <= budget && !this.left.includes(snippet.text)) {
      return { source, snippet };
    }
  }

  async fromDefinitions(locations: vs.Location[]) {
    for (const { uri, range } of locations) {
      if (!this.active() || this.definitions.size >= 2) break;
      if (this.definitions.has(uri.fsPath)) continue;

      const source = await this.read(uri);
      if (!source) continue;
      const candidate = this.candidate(source, range.start.line);
      if (candidate && this.active()) this.definitions.set(uri.fsPath, candidate);
    }
  }

  async fromVisible(offsets: number[], offset: number) {
    if (this.doc.languageId !== "go") return;
    const directory = dirname(this.doc.fileName);
    let packageName: string | undefined;
    let names: Set<string> | undefined;

    for (const { document } of vs.window.visibleTextEditors) {
      if (!this.active()) return;
      if (
        document === this.doc ||
        document.languageId !== "go" ||
        dirname(document.fileName) !== directory
      ) {
        continue;
      }

      if (!names) {
        // Reuse the prefix when it includes both the package and complete
        // identifiers. A cursor inside a name can hide its final characters.
        const complete = offset === this.left.length && !/[\p{L}\p{N}_]$/u.test(this.left);
        const text = complete ? this.left : this.doc.getText();
        packageName = goPackage(text);
        if (!packageName) return;

        names = new Set();
        for (const anchor of offsets) {
          const name = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(text.slice(anchor))?.[0];
          if (name) names.add(name);
        }
      }

      const source = await this.read(document.uri, document);
      if (!source || packageName !== goPackage(source.text)) continue;

      for (const declaration of source.text.matchAll(/^type\s+([\p{L}_][\p{L}\p{N}_]*)/gmu)) {
        if (!this.active()) return;
        const typeName = declaration[1];
        if (!typeName || !names.has(typeName)) continue;

        const line = source.document.positionAt(declaration.index).line;
        const candidate = this.candidate(source, line);
        if (candidate && this.active()) {
          this.visibleFallback = candidate;
          return;
        }
      }
    }
  }

  results() {
    const valid = [...this.definitions.values()].filter(({ source }) => fresh(source));
    if (valid.length) {
      let remaining = this.selection.budget;
      const results: Snippet[] = [];
      for (const { snippet } of valid) {
        const size = Buffer.byteLength(snippet.text);
        if (size > remaining) continue;
        results.push(snippet);
        remaining -= size;
      }
      return results;
    }
    const fallback = this.visibleFallback;
    return fallback && fresh(fallback.source) ? [fallback.snippet] : [];
  }

  clear() {
    this.reads.clear();
    this.definitions.clear();
    this.visibleFallback = undefined;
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
    options: Pick<
      Settings,
      "exclude" | "lookupMs" | "goMethodSignatures" | "goRelatedTypes" | "relatedContextBytes"
    >,
    stats?: Counts,
    measured?: (ms: number, found: boolean) => void,
  ): Promise<Snippet[]> {
    if (options.relatedContextBytes === 0) return [];
    const started = performance.now();
    const deadline = started + options.lookupMs;
    const go = doc.languageId === "go";
    const selector = go ? receiverAtEnd(left) : null;
    const anchor = go ? undefined : languageAnchor(left, doc.languageId);
    const positions = go ? anchors(left, selector) : anchor ? [anchor.index] : [];
    const offsets = positions.map((i) => offset - left.length + i);
    if (!offsets.length) return [];

    const epoch = this.epoch;
    const version = doc.version;
    const current = () => this.epoch === epoch && doc.version === version && !doc.isClosed;
    const key = JSON.stringify([doc.uri.toString(), doc.languageId, offsets]);

    let done = false;
    let timedOut = false;
    const active = () => !done && !timedOut && current() && performance.now() < deadline;
    const includeMethods = options.goMethodSignatures && !!selector;
    const hint = options.goRelatedTypes && selector ? selectorHint(left, selector) : undefined;
    const request = new RelatedContext(doc, folder, options.exclude, left, active, {
      budget: options.relatedContextBytes,
      member: anchor?.member,
      includeMethods,
      hint,
    });
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(
        () => {
          timedOut = true;
          resolve();
        },
        Math.ceil(deadline - performance.now()),
      );
    });

    // A lookup on the member itself can change as its spelling changes.
    // Only the receiver and earlier anchors are independent of that spelling.
    const stableReceiver = selector && offsets.every((anchorOffset) => anchorOffset <= offsets[0]!);
    const memberEnd = stableReceiver || anchor?.member !== undefined ? offset : -1;
    const links = this.resolve(doc, offsets, key, memberEnd, stats);

    // Prepare a visible fallback in parallel so a slow provider cannot consume
    // the whole budget. Prefer provider results when they arrive in time.
    try {
      const visible = request.fromVisible(offsets, offset).catch(() => {});

      // Race the locations themselves. A stranded provider cannot retain the
      // request's source through a callback that waits for its result.
      const locations = await Promise.race([links, timeout]);
      if (locations && active()) {
        const definitions = request.fromDefinitions(locations).catch(() => {});
        await Promise.race([definitions, timeout]);
        if (active() && !request.results().length) {
          await Promise.race([visible, timeout]);
        }
      }

      // Synchronous editor calls can cross the deadline before the timer runs.
      if (timedOut || performance.now() >= deadline) {
        if (stats) stats.lookupTimeouts++;
        if (this.pending.get(key) === links) this.pending.delete(key);
      }
      const snippets = current() ? request.results() : [];
      measured?.(performance.now() - started, snippets.length > 0);
      return snippets;
    } finally {
      done = true;
      clearTimeout(timer);
      request.clear();
    }
  }
}
