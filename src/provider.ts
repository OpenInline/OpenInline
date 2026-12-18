import * as vs from "vscode";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ContextIndex, excluded } from "./context";
import { runRequest } from "./generation";
import { CompletionDetails } from "./details";
import { firstGoGuard, windowFor, type StopReason } from "./fim";
import { builtInRules } from "./languages";
import { planRequest, snapshotFor, type RequestPlan } from "./request";
import { DocumentReader } from "./document";
import { permitted } from "./scope";
import { Economy } from "./economy";
import { Session, type Snapshot } from "./session";
import { readCredential } from "./settings";
import { failureStatus, type RequestResult } from "./transport";
import { Runtime } from "./runtime";
import { Instructions, askGoal } from "./instructions";
import { allowedGoType } from "./goMethods";
import { invalidGoOffer, quietGoEnd } from "./goPolicy";
import { unfinishedCopy } from "./adjacent";
import { Dismissal } from "./dismissal";
import { MemberCheck } from "./members";
import type { Portions } from "./portions";
import type { Metrics, RouteMetrics } from "./metrics";

interface EditorRequest {
  doc: vs.TextDocument;
  folder: vs.WorkspaceFolder;
  range: vs.Range;
  plan: RequestPlan;
  manual: boolean;
  details: CompletionDetails;
  stats?: Metrics;
  route?: RouteMetrics;
}

function completionItems(request: EditorRequest, snapshot: Snapshot, suggestion: string) {
  const { plan, range, stats } = request;
  const guard = plan.offerGuard ? firstGoGuard(snapshot, suggestion) : undefined;

  // Tab accepts the complete suggestion. Cycling offers the first guard alone.
  const items = (guard ? [suggestion, guard] : [suggestion]).map((text) => {
    const item = new vs.InlineCompletionItem((plan.selectedText ?? "") + text, range);
    if (stats) {
      item.command = {
        command: "openInline.recordAcceptance",
        title: "Count accepted completion",
        arguments: [text.length, request.route?.id, text === guard],
      };
    }
    return item;
  });
  return { items, guardLength: guard?.length };
}

async function debounce(ms: number, signal: AbortSignal, stats?: Metrics) {
  try {
    await sleep(ms, undefined, { signal });
  } catch (error) {
    if (stats && signal.aborted) stats.debounced++;
    throw error;
  }
}

// SecretStorage reads cannot be cancelled. Share one read, but let each
// cancelled worker release its document and snippets while storage is busy.
function sharedCredential(read: Promise<string | undefined>) {
  const waiting = new Set<() => void>();
  let settled = false;

  const notify = () => {
    settled = true;
    for (const ready of waiting) ready();
    waiting.clear();
  };
  read.then(notify, notify);

  return (signal: AbortSignal) => {
    if (settled) return read;

    return new Promise<string | undefined>((resolve, reject) => {
      const ready = () => {
        signal.removeEventListener("abort", cancel);
        resolve(read);
      };
      const cancel = () => {
        waiting.delete(ready);
        reject(signal.reason);
      };

      signal.throwIfAborted();
      waiting.add(ready);
      signal.addEventListener("abort", cancel, { once: true });
    });
  };
}

export class Provider implements vs.InlineCompletionItemProvider {
  readonly instructions = new Instructions();
  readonly runtime: Runtime;

  private readonly goals = new Map<vs.TextDocument, string>();
  private readonly dismissal = new Dismissal((visible) => {
    void vs.commands.executeCommand("setContext", "openInline.hasOffer", visible);
  });
  private readonly members = new MemberCheck();
  private readonly reader = new DocumentReader();
  private readonly economy = new Economy();
  private readonly session = new Session(() => this.runtime.config?.economyMode ?? "off");
  private readonly index = new ContextIndex();
  private revision = 0;
  private credential?: ReturnType<typeof sharedCredential>;
  private activeUri?: string;
  private cursor?: { version: number; pos: vs.Position };
  private guardChoices?: vs.InlineCompletionItem[];
  private details?: CompletionDetails;
  private prefixOffer?: {
    offset: number;
    remaining: number;
    guardLength?: number;
    routeId: number;
  };

  lastCompletion() {
    return (
      this.details?.describe() ??
      "No completion request yet. Run OpenInline: Run Diagnostics to check eligibility."
    );
  }

  constructor(
    private readonly secrets: vs.SecretStorage,
    private readonly portions: Portions,
  ) {
    this.runtime = new Runtime(
      secrets,
      (reason) => {
        this.credential = undefined;
        if (reason === "configuration") this.goals.clear();
        this.invalidate();
      },
      () => {
        const doc = vs.window.activeTextEditor?.document;
        return !!doc && this.goals.has(doc);
      },
    );
  }

  clearOffer() {
    this.portions.clear();
    this.dismissal.hide();
  }

  dismiss() {
    this.guardChoices = undefined;
    const editor = vs.window.activeTextEditor;
    const remaining = this.portions.visibleRemainder();
    if (editor && remaining)
      this.dismissal.track(editor.document, editor.selection.active, remaining);
    if (this.dismissal.reject(editor) && editor && this.runtime.config?.economyMode !== "off") {
      this.economy.dismiss(editor.document.version, editor.selection.active);
    }
    this.portions.clear();
  }

  async setGoal(clear: boolean) {
    const editor = vs.window.activeTextEditor;
    const cfg = this.runtime.config;
    if (!editor || !cfg) {
      void vs.window.showInformationMessage("Open a file and check OpenInline settings first.");
      return;
    }
    const doc = editor.document;
    const goal = clear ? "" : await askGoal(editor, cfg, this.goals.get(doc));
    if (
      goal === undefined ||
      editor !== vs.window.activeTextEditor ||
      doc.isClosed ||
      cfg !== this.runtime.config
    )
      return;
    if (goal) this.goals.set(doc, goal);
    else this.goals.delete(doc);
    this.invalidate();
    this.runtime.focus(false);
    await vs.commands.executeCommand("editor.action.inlineSuggest.hide");
  }

  private apiKey(base: string, signal: AbortSignal) {
    if (!this.credential) {
      const read = readCredential(this.secrets, base);
      const lookup = sharedCredential(read);
      this.credential = lookup;
      read.catch(() => {
        if (this.credential === lookup) this.credential = undefined;
      });
    }
    return this.credential(signal);
  }

  cancelPending() {
    this.guardChoices = undefined;
    this.instructions.cancel();
  }

  moved(editor: vs.TextEditor) {
    this.portions.moved(editor);
    this.dismissal.moved(editor);
    this.instructions.moved(editor);

    // Moving within the same version cannot be a typed-through edit. Some
    // editor versions leave the old provider token live until the next request.
    if (
      editor === vs.window.activeTextEditor &&
      this.cursor?.version === editor.document.version &&
      this.activeUri === editor.document.uri.toString() &&
      !editor.selection.active.isEqual(this.cursor.pos)
    ) {
      this.economy.moved(editor.document.version);
      this.revision++;
      this.session.move();
      this.guardChoices = undefined;
      this.cursor = undefined;
    }
  }

  accepted(length: number, routeId?: number, guard?: boolean) {
    if (this.runtime.config?.metrics) {
      this.runtime.stats.acceptOffer(length, routeId, guard === true);
    }
  }

  switchEditor() {
    this.economy.reset();
    this.dismissal.reset();
    this.portions.clear();
    if (!this.runtime.config?.crossEditorCache) return this.invalidate();
    this.cancelPending();
    this.reader.reset();
    this.index.clear();
    this.revision++;
    this.cursor = undefined;
    this.prefixOffer = undefined;
    this.activeUri = vs.window.activeTextEditor?.document.uri?.toString();
    this.session.switchEditor();
  }

  closed(doc: vs.TextDocument) {
    if (this.goals.delete(doc)) this.invalidate();
    // Closing can arrive before the focus event. A reopened document can
    // have the same URI and version, but it is a different document.
    if (
      doc === vs.window.activeTextEditor?.document ||
      (this.runtime.config?.crossEditorCache && this.activeUri === doc.uri.toString())
    ) {
      this.invalidate();
    } else if (!this.members.temporaryDocument(doc)) {
      this.discardEditorHistory();
      this.definitionsChanged(doc.languageId);
    }
  }

  private discardEditorHistory() {
    if (this.runtime.config?.crossEditorCache) this.session.discardDetached();
  }

  // VS Code does not say whether an edit came from Accept Next Word, a paste
  // or typing. Keep multi-character prefix matches separate from confirmed
  // acceptances. A first-guard choice already has its own acceptance command.
  private trackPrefix(doc: vs.TextDocument, changes: readonly vs.TextDocumentContentChangeEvent[]) {
    const offer = this.prefixOffer;
    const edit = changes[0];
    if (
      !offer ||
      !this.runtime.config?.metrics ||
      !edit ||
      changes.length !== 1 ||
      this.activeUri !== doc.uri.toString() ||
      !this.cursor ||
      doc.version !== this.cursor.version + 1 ||
      edit.rangeOffset !== offer.offset ||
      edit.rangeLength ||
      edit.text.length < 2 ||
      edit.text.length === offer.guardLength
    ) {
      return;
    }

    if (this.session.matchesPrefix(offer.remaining, edit.text)) {
      this.runtime.stats.recordPrefix(edit.text.length, offer.routeId);
    }
  }

  invalidate(doc?: vs.TextDocument, changes?: readonly vs.TextDocumentContentChangeEvent[]) {
    if (doc && changes) {
      this.dismissal.hide();
      this.portions.changed(doc, changes);
      this.trackPrefix(doc, changes);
      if (this.runtime.config?.economyMode !== "off") this.economy.changed(doc.version, changes);
    } else {
      this.economy.reset();
      this.dismissal.reset();
      this.portions.clear();
    }
    this.prefixOffer = undefined;
    this.cancelPending();

    if (doc && changes) {
      if (this.usesDefinitions(doc.languageId)) this.discardEditorHistory();
      this.reader.changed(doc, changes);
    } else {
      this.reader.reset();
    }

    // Active edits may type through a suggestion. Off-window edits change its scope.
    if (doc && changes && doc.uri.toString() === this.activeUri) {
      this.index.changed(doc, changes);
      return;
    }

    this.index.clear();
    this.revision++;
    this.session.clear();
  }

  private usesDefinitions(language: string) {
    const cfg = this.runtime.config;
    if (!cfg?.code) return false;
    if (language === "go") return cfg.definitions;
    return (
      cfg.additionalLanguages &&
      cfg.additionalDefinitions &&
      language !== "markdown" &&
      !!builtInRules(language)
    );
  }

  // A sibling can change without moving the cursor. Clear only context that
  // could depend on it, leaving pending one-time instructions intact.
  definitionsChanged(language: string) {
    if (!this.usesDefinitions(language)) return;
    this.discardEditorHistory();
    const active = vs.window.activeTextEditor?.document.languageId;
    if (!active || builtInRules(active) !== builtInRules(language)) return;

    this.economy.reset();
    this.index.clear();
    this.clearOffer();
    this.guardChoices = undefined;
    this.revision++;
    this.session.clear();
  }

  private async prepare(
    request: EditorRequest,
    delay: number,
    signal: AbortSignal,
    current: () => boolean,
    mayReuse = request.plan.reuse && this.session.available,
  ) {
    const { doc, folder, range, plan, stats } = request;
    const cfg = plan.options;
    const economy = cfg.economyMode !== "off" && !request.manual && plan.selectedText === undefined;
    const skip = (
      reason:
        "Dismissal cooldown" | "Recent empty result" | "Cursor moved" | "Bulk edit or blank lines",
    ) => {
      request.details.outcome = reason;
      if (stats) stats.economySkipped++;
    };
    if (economy) {
      const blocked = this.economy.blocked(
        doc.version,
        range.start,
        doc.offsetAt(range.start),
        plan.reuse,
      );
      if (blocked) return skip(blocked);
    }

    const authorized = () => permitted(folder.uri.fsPath, doc.uri.fsPath, doc.languageId);
    const waitForEdit = async () => {
      if (economy) {
        const pause = this.economy.schedule(cfg.economyMode, doc.version, range.start.line);
        if (typeof pause === "string") {
          skip(pause);
          return false;
        }
        // An explicit user or language delay is a floor, not an extra wait.
        delay = Math.max(delay, pause);
      }
      if (delay) await debounce(delay, signal, stats);
      return true;
    };

    if (!mayReuse && (economy || delay) && !(await waitForEdit())) return;
    if (!current() || excluded(doc, folder, cfg.exclude)) return;

    // Check a potential match before delaying. Even an exact hit needs a fresh
    // path and permission check before we can return anything to the editor.
    if (!mayReuse && (!(await authorized()) || !current())) return;

    let revisitKey: string | undefined;
    let prefixLength: number | undefined;
    const resume = mayReuse && cfg.resumePartialCompletions;
    if (plan.reuse && plan.selectedText === undefined && (cfg.crossEditorCache || resume)) {
      const cursor = doc.offsetAt(range.start);
      if (cfg.crossEditorCache) {
        revisitKey = JSON.stringify([
          folder.uri.toString(),
          doc.uri.toString(),
          doc.version,
          doc.languageId,
          cfg.model,
          cursor,
        ]);
        if (mayReuse) prefixLength = this.session.revisitPrefixLength(revisitKey);
      }

      if (resume) prefixLength ??= this.session.resumePrefixLength(cursor, doc.version);
    }

    const view = this.reader.read(
      doc,
      range,
      cfg.prefixCharacters,
      cfg.suffixCharacters,
      prefixLength,
    );
    if (!view) return;

    const snapshot = snapshotFor(
      view,
      {
        folder: folder.uri.toString(),
        uri: doc.uri.toString(),
        language: doc.languageId,
        version: doc.version,
      },
      plan.selectedText,
    );

    if (revisitKey) snapshot.revisitKey = revisitKey;

    if (
      economy &&
      this.economy.blankRun(cfg.economyMode, doc.version, snapshot.left) &&
      !(mayReuse && this.session.matches(snapshot))
    ) {
      return skip("Bulk edit or blank lines");
    }

    let reuseOnly = false;
    if (mayReuse) {
      if (!request.manual && cfg.streamHandoff && !this.session.matches(snapshot)) {
        const pending = this.session.waitForPrefix(snapshot, signal);
        if (pending) await pending;
        if (!current()) return;
      }
      reuseOnly = this.session.matches(snapshot);
      if (!reuseOnly) {
        this.session.move();
        if ((economy || delay) && !(await waitForEdit())) return;
      }
      if (!current() || !(await authorized())) return;
    }

    return { snapshot, offset: view.cursor, version: doc.version, reuseOnly };
  }

  private async generate(
    request: EditorRequest,
    prepared: { snapshot: Snapshot; offset: number; version: number },
    signal: AbortSignal,
    progress: (text: string) => void,
    markDispatched: () => void,
    stopped: (reason: StopReason) => void,
  ) {
    const started = performance.now();
    const { doc, folder, range, plan, stats } = request;
    const { snapshot, offset, version } = prepared;
    const cfg = plan.options;

    // A long identifier may hide an operator before the read window. Only
    // responsive sizing needs the rest of the line in that case.
    const documentPrefixLength = snapshot.left.length - (plan.selectedText?.length ?? 0);
    let currentLine;
    if (
      cfg.context === "responsive" &&
      !cfg.prefixCharacters &&
      range.start.character > documentPrefixLength
    ) {
      const { line, character } = range.start;
      currentLine = doc.lineAt(line).text.slice(0, character) + (plan.selectedText ?? "");
    }

    const gap = windowFor(
      snapshot,
      cfg.context,
      cfg.prefixCharacters,
      cfg.suffixCharacters,
      currentLine,
      plan.rules,
    );

    const recordLookup = (ms: number, found: boolean) => {
      request.details.recordLookup(ms, found);
      stats?.recordLookup(ms, found);
      request.route?.recordLookup(ms, found);
    };

    const [snippets, key] = await Promise.all([
      plan.lookup ? this.index.gather(doc, folder, gap.left, offset, cfg, stats, recordLookup) : [],
      this.apiKey(cfg.base, signal),
    ]);
    signal.throwIfAborted();
    if (doc.isClosed || doc.version !== version) return "";
    if (snippets.length) snapshot.revisitKey = undefined;

    const prompt = plan.prompt(gap, snippets, basename(doc.fileName));
    if (stats) {
      if (snippets.length) stats.withDefinitions++;
      stats.contextMs += performance.now() - started;
      stats.bytes += Buffer.byteLength(
        typeof prompt === "string" ? prompt : prompt.input + prompt.instructions,
      );
    }

    const server = {
      base: cfg.base,
      key,
      allowRemote: cfg.allowRemote,
      apiMode: cfg.apiMode,
      socket: this.runtime.socket,
      onDispatch: markDispatched,
    };
    return runRequest(
      server,
      cfg,
      prompt,
      signal,
      gap,
      plan.rules,
      progress,
      stats,
      request.route,
      stopped,
    );
  }

  private withhold(
    request: EditorRequest,
    outcome: CompletionDetails["outcome"],
    reason?: StopReason,
  ): vs.InlineCompletionItem[] {
    this.clearOffer();
    const { details, stats, route } = request;

    details.outcome = outcome;
    if (reason) details.stop = reason;

    if (stats && route && details.stop) {
      for (const totals of [stats, route]) {
        if (details.stop === "server") totals.empty++;
        else if (details.stop === "exhausted") totals.exhausted++;
        else totals.suppressed++;
      }
    }
    return [];
  }

  private offer(request: EditorRequest, snapshot: Snapshot, offset: number, suggestion: string) {
    const { doc, range, plan, stats, details, manual } = request;
    const selected = plan.selectedText !== undefined;

    details.outcome = "Offered";
    const { items, guardLength } = completionItems(request, snapshot, suggestion);

    if (plan.options.resumePartialCompletions) this.session.offered(snapshot, offset);
    if (stats && request.route && details.source) {
      stats.recordOffer(request.route, details.elapsedMs, details.source, suggestion.length);
      if (plan.reuse && !selected) {
        this.prefixOffer = {
          offset,
          remaining: suggestion.length,
          routeId: request.route.id,
          guardLength,
        };
      }
    }

    if (!manual && items.length > 1) this.guardChoices = items;
    const editor = vs.window.activeTextEditor;
    if (
      !selected &&
      items.length === 1 &&
      editor?.selection.isEmpty &&
      editor.selections.length === 1
    ) {
      this.dismissal.track(doc, range.start, suggestion);
      this.portions.receive(editor, plan.options.partialAcceptance, suggestion, items[0]!.command);
    } else {
      this.clearOffer();
    }
    return items;
  }

  async provideInlineCompletionItems(
    doc: vs.TextDocument,
    pos: vs.Position,
    context: vs.InlineCompletionContext,
    token: vs.CancellationToken,
  ) {
    const cfg = this.runtime.config;
    const manual = context.triggerKind === vs.InlineCompletionTriggerKind.Invoke;
    if (!cfg?.enabled || this.runtime.paused || (!manual && !cfg.autoTrigger)) return [];
    const stepping = this.portions.advancing(doc);
    if (stepping && !manual) return [];

    const focused = () => {
      const editor = vs.window.activeTextEditor;
      return editor?.document === doc && editor.selection.active.isEqual(pos);
    };
    if (token.isCancellationRequested || !focused()) return [];

    const once = manual ? this.instructions.take(doc, pos, cfg) : undefined;
    const selected = context.selectedCompletionInfo;
    const plan = planRequest(
      cfg,
      doc.languageId,
      selected?.text,
      once?.guidance,
      once?.model,
      this.goals.get(doc),
    );
    if (!plan) return [];

    // VS Code re-requests the alternatives when cycling an automatic offer.
    // Keep that one list independent of the model response cache.
    const uri = doc.uri.toString();
    const version = doc.version;
    const samePosition =
      this.activeUri === uri && this.cursor?.version === version && this.cursor.pos.isEqual(pos);
    const choices = manual && !once && !selected && samePosition ? this.guardChoices : undefined;
    this.guardChoices = undefined;

    const revision = ++this.revision;
    const current = () =>
      !token.isCancellationRequested &&
      revision === this.revision &&
      doc.version === version &&
      !doc.isClosed &&
      focused();

    const folder = vs.workspace.getWorkspaceFolder(doc.uri);
    if (!vs.workspace.isTrusted || !folder || doc.uri.scheme !== "file" || !current()) return [];
    if (selected && (!selected.range.isSingleLine || !selected.range.contains(pos))) return [];

    // A selection change during debounce is navigation too. Keep the guard
    // comparison above tied to the previous request.
    this.activeUri = uri;
    this.cursor = { version, pos };

    const details = new CompletionDetails();
    if (!choices) this.prefixOffer = undefined;

    const range = selected?.range ?? new vs.Range(pos, pos);
    const stats = cfg.metrics ? this.runtime.stats : undefined;
    if (!stepping) {
      this.details = details;
      stats?.activity.start(plan.options.model, doc.languageId, details);
    }
    const request: EditorRequest = { doc, folder, range, plan, stats, manual, details };
    const cancel = new AbortController();
    const listener = token.onCancellationRequested(() => cancel.abort());

    let finishRequest: ReturnType<Runtime["start"]> | undefined;
    let result: RequestResult | undefined;

    try {
      if (manual) this.economy.retry();
      const delay = manual ? 0 : plan.options.debounceMs;
      let prepared = await this.prepare(request, delay, cancel.signal, current);
      if (!current()) return [];

      // Authorization can outlast an expiring answer or a cancelled stream.
      // Before falling back to generation, apply the full fresh-request policy.
      if (prepared?.reuseOnly && !this.session.matches(prepared.snapshot)) {
        prepared = await this.prepare(request, delay, cancel.signal, current, false);
        if (!current()) return [];
      }
      if (!prepared) {
        this.clearOffer();
        if (details.outcome === "Pending") details.outcome = "File ineligible";
        return [];
      }
      if (stepping) {
        // Recheck workspace access above, but never start inference for an
        // editor callback made while accepting or reverting a portion.
        if (once || selected) return [];
        const rest = this.portions.remainder(doc, pos);
        if (!rest) return [];
        this.dismissal.track(doc, pos, rest.text);
        return [new vs.InlineCompletionItem(rest.text, range, rest.command)];
      }
      if (choices) {
        details.outcome = "Guard choices reused";
        return choices;
      }

      const { snapshot, offset } = prepared;
      const go = plan.rules === "go" && !selected;
      const scopePrefix = () => {
        if (snapshot.left.length === offset) return snapshot.left;
        if (offset > 65_536) return "";
        return doc.getText(new vs.Range(doc.positionAt(0), pos));
      };
      if (
        !manual &&
        go &&
        quietGoEnd(snapshot, scopePrefix) &&
        offset + snapshot.right.length === doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end)
      ) {
        this.clearOffer();
        details.outcome = "End of Go function";
        return [];
      }
      const unknownMember =
        !manual && go && plan.lookup && cfg.goMemberValidation
          ? this.members.start(
              doc,
              pos,
              snapshot.left,
              plan.options.lookupMs,
              async (uri) =>
                current() &&
                uri.scheme === "file" &&
                !uri.authority &&
                !uri.query &&
                !uri.fragment &&
                !excluded({ uri, languageId: "go" }, folder, cfg.exclude) &&
                (await allowedGoType(folder.uri.fsPath, uri.fsPath)),
            )
          : undefined;

      request.route = stats?.recordCall(plan.options.model, doc.languageId);
      finishRequest = this.runtime.start(plan.options.model);

      const suggestion = await this.session.suggest(
        snapshot,
        cancel.signal,
        (signal, progress, markDispatched, stopped) =>
          this.generate(request, prepared, signal, progress, markDispatched, stopped),
        (kind) => {
          details.source = kind;
          if (stats) stats[kind]++;
          if (request.route) request.route[kind]++;
        },
        plan.reuse,
        (reason) => {
          details.stop = reason;
        },
      );

      if (!current()) return [];
      if (details.source !== "cache") result = true;

      const empty = (outcome: "No insertion" | "Go scope or duplicate", reason?: StopReason) => {
        if (cfg.economyMode !== "off" && plan.reuse && !selected && details.source !== "cache") {
          const sameGap = this.session.discardResult(snapshot);
          if (sameGap && !manual) this.economy.rememberEmpty(version, offset);
        }
        return this.withhold(request, outcome, reason);
      };

      if (!suggestion.trim()) return empty("No insertion");
      if (go && invalidGoOffer(snapshot, suggestion, scopePrefix)) {
        return empty("Go scope or duplicate", "filter");
      }
      if (!manual && this.dismissal.matches(doc, pos, suggestion)) {
        return this.withhold(request, "Recently dismissed", "filter");
      }
      if (plan.rules !== "markdown") {
        const copy = unfinishedCopy(snapshot, suggestion);
        if (copy) return empty("No insertion", copy);
      }
      if (unknownMember) {
        const missing = await unknownMember(suggestion);
        if (!current()) return [];
        if (missing) return this.withhold(request, "Unknown Go member", "filter");
      }
      return this.offer(request, snapshot, offset, suggestion);
    } catch (error) {
      if (current()) {
        this.clearOffer();
        if (stats) stats.errors++;
        result = failureStatus(error);
        details.outcome = result;
        if (once?.model) {
          vs.window.setStatusBarMessage("OpenInline — One-time request failed: " + result, 5000);
        }
      }
      return [];
    } finally {
      // A one-time failure is reported directly and must not change the
      // configured model's health or persist after the picker closes.
      finishRequest?.(once?.model ? undefined : result);
      if (finishRequest && token.isCancellationRequested && stats) {
        stats.cancelled++;
        if (request.route) request.route.cancelled++;
      }
      details.finish();
      listener.dispose();
    }
  }
}
