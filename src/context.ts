import * as vs from "vscode";
import { dirname } from "node:path";
import { anchors, maxFileBytes, permitted, relatedSource } from "./scope";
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

export class ContextIndex {
  private cache = new Map<string, Snippet[]>();
  private epoch = 0;
  private pending = 0;

  clear() {
    this.epoch++;
    this.cache.clear();
  }

  async gather(
    doc: vs.TextDocument,
    folder: vs.WorkspaceFolder,
    left: string,
    offset: number,
    extra: string[],
    budget: number,
  ): Promise<Snippet[]> {
    const offsets = anchors(left);
    if (!offsets.length || this.pending >= 3) return [];
    const epoch = this.epoch;
    const version = doc.version;
    const key = JSON.stringify([doc.uri.toString(), version, offset, extra]);
    const hit = this.cache.get(key);
    if (hit) return hit;
    let timer: NodeJS.Timeout | undefined;
    this.pending++;
    const lookup = this.lookup(
      doc,
      folder,
      left,
      offsets.map((i) => offset - left.length + i),
      extra,
    )
      .then((found) => {
        if (this.epoch !== epoch || doc.version !== version) return [];
        if (this.cache.size >= 16) this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(key, found);
        return found;
      })
      .catch(() => [])
      .finally(() => this.pending--);
    try {
      return await Promise.race([
        lookup,
        new Promise<Snippet[]>((resolve) => {
          timer = setTimeout(() => resolve([]), budget);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async lookup(
    doc: vs.TextDocument,
    folder: vs.WorkspaceFolder,
    left: string,
    offsets: number[],
    extra: string[],
  ) {
    const commands = ["vscode.executeTypeDefinitionProvider", "vscode.executeDefinitionProvider"];
    const links = await Promise.all(
      offsets.flatMap((offset) => commands.map((cmd) => locate(doc, doc.positionAt(offset), cmd))),
    );
    const files = new Map<string, Snippet>();
    const add = async (uri: vs.Uri, line: number) => {
      if (
        uri.scheme !== "file" ||
        uri.fsPath === doc.uri.fsPath ||
        files.has(uri.fsPath) ||
        vs.workspace.getWorkspaceFolder(uri)?.uri.fsPath !== folder.uri.fsPath ||
        !(await permitted(folder.uri.fsPath, uri.fsPath))
      )
        return;
      const target = await vs.workspace.openTextDocument(uri);
      if (excluded(target, folder, extra) || target.languageId !== "go") return;
      const source = target.getText();
      if (Buffer.byteLength(source) > maxFileBytes) return;
      const snippet = relatedSource(uri.fsPath, source, line);
      if (snippet && !left.includes(snippet.text)) files.set(uri.fsPath, snippet);
    };
    for (const loc of links.flat()) {
      if (files.size >= 2) break;
      await add(loc.uri, loc.range.start.line);
    }
    // A visible declaration can fill in when gopls is still starting.
    if (!files.size) {
      for (const { document: other } of vs.window.visibleTextEditors) {
        if (
          other === doc ||
          other.languageId !== "go" ||
          dirname(other.fileName) !== dirname(doc.fileName)
        )
          continue;
        const text = other.getText();
        const pkg = /^package\s+(\w+)/m.exec(text)?.[1];
        if (!pkg || pkg !== /^package\s+(\w+)/m.exec(doc.getText())?.[1]) continue;
        const decl = [...text.matchAll(/^type\s+(\w+)/gm)].find((m) =>
          offsets.some((i) => doc.getText().slice(i).match(/^\w+/)?.[0] === m[1]),
        );
        if (decl) {
          await add(other.uri, other.positionAt(decl.index!).line);
          break;
        }
      }
    }
    return [...files.values()];
  }
}
