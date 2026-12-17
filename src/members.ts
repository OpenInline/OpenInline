import { setTimeout as sleep } from "node:timers/promises";
import * as vs from "vscode";
import { structMethods } from "./goMethods";
import { maskGoLiterals } from "./fim";
import { receiverAtEnd } from "./scope";

type MethodSet = ReturnType<typeof structMethods>;
type AllowHover = (uri: vs.Uri) => Promise<boolean>;

const callStart = /^(\w+)\s*\(/;

// For incomplete lists require two direct methods also present in the
// resolved type. A positive match from either provider always wins.
export function unmatchedMember(
  left: string,
  text: string,
  list?: vs.CompletionList,
  resolved?: MethodSet,
) {
  if (!list || (list.isIncomplete && !resolved) || !Array.isArray(list.items) || !list.items.length)
    return false;
  const fragment = /\.([a-zA-Z_]\w*)?$/.exec(left);
  const call = callStart.exec(text);
  if (!fragment || !call) return false;
  const head = fragment[1] ?? "";
  const name = head + call[1];
  if (resolved?.methods.has(name) || resolved?.fields.has(name)) return false;
  const evidence = new Set<string>();
  for (const item of list.items) {
    const label = typeof item?.label === "string" ? item.label : item?.label?.label;
    if (typeof label !== "string") return false;
    const member = /^([a-zA-Z_]\w*)\b/.exec(label)?.[1];
    if (!member || !member.startsWith(head)) continue;
    if (member === name) return false;
    if (list.isIncomplete) {
      if (
        item.kind === vs.CompletionItemKind.Method &&
        member === label &&
        resolved?.methods.has(member)
      )
        evidence.add(member);
      continue;
    }
    // VS Code also returns keywords, snippets and arbitrary words.
    const kind = vs.CompletionItemKind;
    if (
      item.kind === kind.Method ||
      item.kind === kind.Function ||
      item.kind === kind.Field ||
      item.kind === kind.Property
    )
      evidence.add(member);
  }
  return evidence.size >= 2;
}

export class MemberCheck {
  private busy = false;
  private transient?: string;

  temporaryDocument(doc: vs.TextDocument) {
    return this.transient !== undefined && !doc.isDirty && doc.uri.toString() === this.transient;
  }

  private async resolveMethods(
    doc: vs.TextDocument,
    receiver: vs.Position,
    allowed: AllowHover,
    current: () => boolean,
  ) {
    const targets = await vs.commands.executeCommand<(vs.Location | vs.LocationLink)[]>(
      "vscode.executeTypeDefinitionProvider",
      doc.uri,
      receiver,
    );
    if (!current() || targets?.length !== 1) return;
    const target = targets[0]!;
    const uri = "targetUri" in target ? target.targetUri : target.uri;
    const range = "targetUri" in target ? target.targetSelectionRange : target.range;
    if (!range || !(await allowed(uri)) || !current()) return;

    // The workbench can open and immediately close a document just for
    // hover. Keep that close separate from edits or a user closing a tab.
    if (!vs.workspace.textDocuments.some((open) => open.uri.toString() === uri.toString())) {
      this.transient = uri.toString();
    }
    try {
      const hovers = await vs.commands.executeCommand<vs.Hover[]>(
        "vscode.executeHoverProvider",
        uri,
        range.start,
      );
      if (!current() || hovers?.length !== 1 || hovers[0]!.contents.length !== 1) return;
      const content = hovers[0]!.contents[0];
      if (content && typeof content !== "string") return structMethods(content.value);
    } finally {
      this.transient = undefined;
    }
  }

  start(doc: vs.TextDocument, pos: vs.Position, left: string, budget: number, allowed: AllowHover) {
    const selector = receiverAtEnd(left);
    if (!selector || !maskGoLiterals(left).endsWith(selector[0])) return;

    // Start while the model is generating. A field or other non-call can be
    // offered immediately even when the language service is slow.
    const pending = this.lookup(doc, pos, budget, (current) =>
      this.resolveMethods(doc, pos.translate(0, -selector[0].length), allowed, current),
    );
    return (text: string) =>
      callStart.test(text) &&
      pending.then((result) => unmatchedMember(selector[0], text, result?.list, result?.resolved));
  }

  // VS Code commands cannot be cancelled. Bound the entire chain with
  // one deadline and never queue another behind a stalled provider.
  async lookup(
    doc: vs.TextDocument,
    pos: vs.Position,
    budget: number,
    resolve: (current: () => boolean) => Promise<MethodSet>,
  ) {
    if (this.busy || budget <= 0) return;
    this.busy = true;
    const version = doc.version;
    const deadline = performance.now() + budget;
    const current = () => !doc.isClosed && doc.version === version && performance.now() < deadline;
    const pending = Promise.resolve()
      .then(async () => {
        const list = await vs.commands.executeCommand<vs.CompletionList>(
          "vscode.executeCompletionItemProvider",
          doc.uri,
          pos,
        );
        if (!current() || !list || list.items.length < 2) return;
        if (!list.isIncomplete) return { list };
        if (list.items.filter((item) => item.kind === vs.CompletionItemKind.Method).length < 2)
          return;
        const resolved = await resolve(current);
        if (current()) return { list, resolved };
      })
      .catch(() => undefined)
      .finally(() => {
        this.busy = false;
      });
    const timeout = new AbortController();
    try {
      return await Promise.race([pending, sleep(budget, undefined, { signal: timeout.signal })]);
    } finally {
      timeout.abort();
    }
  }
}
