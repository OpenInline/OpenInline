import * as vs from "vscode";
import { offerSetup } from "./guidedSetup";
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
async function enteredNewMinor(state: vs.Memento, version: string) {
  const current = releaseLine(version);
  if (!current) return false;

  const previous = releaseLine(state.get(releaseKey));
  if (previous && previous.major > current.major) return false;
  const sameMajor = previous?.major === current.major;
  if (sameMajor && previous.minor >= current.minor) return false;

  await state.update(releaseKey, current.major + "." + current.minor);
  return sameMajor;
}

export async function showStartupNotice(state: vs.Memento, version: string, cfg?: Settings) {
  try {
    const newMinor = await enteredNewMinor(state, version);
    if (await offerMigration(state)) return;
    if (!cfg) return;
    if (await offerSetup(state)) return;
    if (!newMinor || !cfg.showWhatsNew) return;

    const choice = await vs.window.showInformationMessage(
      "What’s new in OpenInline " + version + "? See the latest features and settings changes.",
      "View Changelog",
      "Don't Show Again",
    );
    if (choice === "View Changelog") {
      await vs.env.openExternal(vs.Uri.parse("https://docs.openinline.dev/CHANGELOG/"));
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
