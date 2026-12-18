# Configure suggestions

Use **Quick Settings** for an immediate change or **Guided Setup** to review several choices before applying them. Both save configuration changes to VS Code User Settings. A [session goal](guidance.md#session-goal) stays in memory. OpenInline ignores workspace overrides for `openInline.*`.

| I want to… | Start here |
| --- | --- |
| Use a different model for one file type | [Models by language](models.md#choose-a-model-by-language) |
| Accept a suggestion in steps | [Accept a portion](behavior.md#accept-a-portion) |
| Trigger manually or change when suggestions stop | [Completion behavior](behavior.md) |
| Turn on Markdown, Java or another language | [Languages and file types](languages.md#languages-and-file-types) |
| Control what other files can contribute | [Context across files](context.md) |
| Give a one-time instruction or set project conventions | [Guided completions](guidance.md) |
| Find a command ID or assign a key | [Commands and shortcuts](commands.md) |

For everyday Go editing, start with the defaults. Automatic suggestions, Completion Cache and Go definition lookup are on. [Disable definition lookup](context.md#limit-requests-to-the-current-file) to keep ordinary suggestions within the current file. Markdown, additional languages, warm-up and session metrics are opt-in.

## Guided setup

Run **OpenInline: Guided Setup…** from the Command Palette or choose **Guided Setup…** in Quick Settings. The walkthrough starts with your saved preferences and shows the destination host. You decide which **Recommended** options to enable.

1. **Performance and responsiveness** — You can leave **Autocomplete** off while you configure the other options. Enable **Completion Cache** to see [partial completion and tab reuse](../performance/reuse.md#returning-to-a-partial-suggestion). Select [Economy Mode](../performance/measure.md#economy-mode) to cycle through Off, Moderate and Aggressive. The Completion Cache row shows the limits for your pending choice. Review Stream Handoff, battery use and optional FIM warm-up.
2. **Go context** — **Definitions** can send code from up to two other files, including entire small files. Enable it to review [Go Related Types](context.md#go-context-across-files). Neither option is recommended automatically for remote servers.
3. **Languages and models** — Turn on [languages](languages.md), enter model IDs or opt into [additional definitions](context.md#definitions-for-additional-languages). If **Additional Languages** is missing, turn on **Code** in [Quick Settings](#quick-settings) first. Assigning a model never enables a language.
4. **Insights and appearance** — Choose whether to keep [session metrics and recent activity](../performance/measure.md#recent-activity) in memory or display the active model ID in the status bar.

Select a setting to toggle it. **Next** keeps your choices in the draft. **Skip this step** restores that step’s saved values. Use **Back** to revisit a step. You can switch windows to start your model server or look up a model ID without losing your place.

In a model ID field, ++esc++ takes you back to the model list. Press ++esc++ in the list to return to **Languages and models** with your draft intact. On a main setup step or **Review changes**, ++esc++ discards the whole draft.

On **Review changes**, select a change to edit it. If autocomplete is on and an enabled language has no model, select the warning to return to **Languages and models**. A language override works even without a default model.

- **Apply changes** saves to User Settings without checking the server.
- **Apply and check connection** saves first, then requests the model list from the displayed host. With no edits, choose **Check connection**. The check sends no file contents and works with autocomplete off. Your changes stay saved if the check fails.

![Guided Setup starts with Autocomplete off. The user selects Autocomplete and six other options, reviews them and applies the changes.](../assets/guided-setup.gif){ loading=lazy width=1152 height=720 }

Guided Setup cannot enable remote access. To browse available models, use [Quick Settings](#quick-settings). With **Autocomplete** and **Warm Up Model** enabled, either save option can trigger a separate one-token FIM warm-up, even in manual mode.

## Quick settings

Click **OpenInline** in the status bar or run **OpenInline: Quick Settings**. Quick Settings switches take effect immediately. The menu stays open while you toggle switches. Press ++esc++ to close the menu.

- **Autocomplete** pauses or resumes all suggestions without changing your language choices.
- **Code** controls Go and any additional programming languages you enabled. For writing only, turn off **Code** and turn on **Markdown**.
- **Suggest while typing** switches between automatic and manual requests.
- **Default model** applies to languages without an override. Use **Markdown model** for writing. A third entry, such as **Model for go**, follows the active code file. See [how overrides work](models.md#choose-a-model-by-language).
- **Tune language settings…** adjusts [generation for the active language](models.md#tune-generation-by-language). **Complete with Another Model…** lets you [try one suggestion](models.md#compare-two-models) without changing saved settings.
- **Request timeout** sets the generation limit for all models. The default is 3,000 ms. Faster suggestions appear as soon as they finish. If a larger model times out, [try a longer limit](../troubleshooting/index.md#no-suggestions-after-switching-models).

[Watch the Quick Settings demos](models.md#quick-settings-demos) or [check the active model](models.md#check-the-active-model) from the status bar.

Opening the menu and listing saved selections under **Reset language model…** work offline. Choose a model entry to request the server’s model list. OpenInline skips duplicate IDs, blank IDs and IDs with leading or trailing whitespace or control characters. IDs in User Settings must fit on one line without control characters. OpenInline trims surrounding spaces. Use **Run diagnostics** to [troubleshoot missing suggestions](../troubleshooting/index.md).

For the full list, run **OpenInline: Open Settings** or open **Preferences: Open User Settings (JSON)**. See the [settings reference](reference.md) for defaults and ranges. If you missed a setup invitation, see [startup notifications](../troubleshooting/index.md#startup-notifications).

<script>
  // Preserve links from installed extensions and older Marketplace listings.
  const movedSections = {
    "choose-a-model-by-language": "models/",
    "tune-generation-by-language": "models/",
    "check-the-active-model": "models/",
    "compare-two-models": "models/",
    "quick-settings-demos": "models/",
    "automatic-or-manual": "behavior/",
    "accept-the-first-go-guard": "behavior/",
    "when-to-stop-a-suggestion": "behavior/",
    "languages-and-file-types": "languages/",
    "markdown": "languages/",
    "use-a-different-model-for-writing": "languages/",
    "two-base-models-on-omlx": "languages/",
    "use-a-java-model": "languages/",
    "go-context-across-files": "context/",
    "definitions-for-additional-languages": "context/",
    "complete-with-instructions": "guidance/",
    "project-guidance": "guidance/",
    "commands": "commands/",
    "keyboard-shortcuts": "commands/",
    "startup-notifications": "../troubleshooting/",
    "migrating-a-markdown-selection": "../troubleshooting/",
  };
  function followSectionLink() {
    const section = location.hash.slice(1);
    if (Object.hasOwn(movedSections, section)) {
      location.replace(movedSections[section] + location.hash);
    }
  }
  followSectionLink();
  window.addEventListener("hashchange", followSectionLink);
</script>
