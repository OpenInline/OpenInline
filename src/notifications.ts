import * as vs from "vscode";
import { hasSetupMarker, offerSetup } from "./guidedSetup";
import { offerMigration } from "./migrations";
import { type Settings, updateUserSetting } from "./settings";

const releaseKey = "notifications.latestMinor";

function releaseLine(version: unknown) {
  if (typeof version !== "string") return;
  const match = /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(version);
  if (match) return { major: Number(match[1]), minor: Number(match[2]) };
}

// Record the highest release line even if another notice takes priority.
// Downgrading and returning to the same version must not repeat a notice.
async function recordRelease(state: vs.Memento, version: string) {
  const current = releaseLine(version);
  if (!current) return;

  const previous = releaseLine(state.get(releaseKey));
  if (previous && previous.major > current.major) return;
  const sameMajor = previous?.major === current.major;
  if (sameMajor && previous.minor >= current.minor) return;

  await state.update(releaseKey, current.major + "." + current.minor);
  if (!previous) {
    if (current.major === 0 && current.minor >= 10 && hasSetupMarker(state)) return "upgrade";
    return "first";
  }
  if (sameMajor) return "upgrade";
}

async function openChangelog(root: vs.Uri) {
  // VSCE lowercases the filename in the VSIX. Source checkouts use CHANGELOG.md.
  let document: vs.TextDocument;
  try {
    document = await vs.workspace.openTextDocument(vs.Uri.joinPath(root, "changelog.md"));
  } catch {
    document = await vs.workspace.openTextDocument(vs.Uri.joinPath(root, "CHANGELOG.md"));
  }

  try {
    await vs.commands.executeCommand("markdown.showPreview", document.uri);
  } catch {
    // Markdown preview can be disabled in the user's profile.
    await vs.window.showTextDocument(document, { preview: true });
  }
}

export async function showStartupNotice(ctx: vs.ExtensionContext, cfg?: Settings) {
  const state = ctx.globalState;
  const version = ctx.extension.packageJSON.version;
  try {
    const release = await recordRelease(state, version);
    if (await offerMigration(state)) return;
    if (!cfg) return;

    const viewChangelog = async () => {
      try {
        await openChangelog(ctx.extensionUri);
      } catch {
        void vs.window.showErrorMessage("OpenInline couldn’t open the bundled changelog.");
      }
    };

    // Paused 0.9.0 profiles may have no marker at all. Give them one
    // invitation with both actions without assuming this is an upgrade.
    const combined = release === "first" && !cfg.enabled && cfg.showWhatsNew;
    if (await offerSetup(state, combined ? viewChangelog : undefined)) return;
    if (release !== "upgrade" || !cfg.showWhatsNew) return;

    const choice = await vs.window.showInformationMessage(
      "What’s new in OpenInline " + version + "? See the latest features and settings changes.",
      "View Changelog",
      "Don't Show Again",
    );
    if (choice === "View Changelog") {
      await viewChangelog();
    } else if (choice === "Don't Show Again") {
      try {
        await updateUserSetting("showWhatsNew", false);
      } catch {
        void vs.window.showErrorMessage(
          "OpenInline couldn’t save your preference. Turn off openInline.showWhatsNew in User Settings.",
        );
      }
    }
  } catch {
    // A notification or profile storage error must not block activation.
  }
}
