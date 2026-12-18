import type * as vs from "vscode";
import { readCredential, type Settings } from "./settings";
import { models } from "./transport";

type Discovery =
  | { kind: "storage" }
  | { kind: "failure"; hasKey: boolean; error: unknown }
  | { kind: "success"; hasKey: boolean; ids: string[] };

// A settings or credential change invalidates the whole operation, including a
// pending SecretStorage read. A stale result must not update status or a picker.
export async function discoverModels(
  secrets: vs.SecretStorage,
  server: Pick<Settings, "base" | "allowRemote" | "apiMode">,
  signal: AbortSignal,
  isCurrent: () => boolean,
): Promise<Discovery | undefined> {
  const stale = () => signal.aborted || !isCurrent();
  if (stale()) return;

  const { base, allowRemote } = server;
  let key;
  try {
    key = await readCredential(secrets, base);
  } catch {
    if (!stale()) return { kind: "storage" };
    return;
  }

  if (stale()) return;

  const timeout = AbortSignal.timeout(5000);
  let ids;
  try {
    ids = await models(
      { base, allowRemote, key, apiMode: server.apiMode },
      AbortSignal.any([signal, timeout]),
    );
  } catch (error) {
    if (!stale()) return { kind: "failure", hasKey: !!key, error };
    return;
  }

  if (!stale()) return { kind: "success", hasKey: !!key, ids };
}
