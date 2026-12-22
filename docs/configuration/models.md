# Models by language { #choose-a-model-by-language }

Set a default model and override it for individual languages. OpenInline sends one model ID with each request. Your server must offer every selected model on the same endpoint. On oMLX 0.8.8 or later, we recommend [one base with LoRA profiles](../providers/omlx.md#language-profiles) for multiple languages.

1. In **OpenInline: Quick Settings**, choose **Default model** and select the model to use for most files. **OpenInline: Select Model** opens the same picker.
2. Open a Go file, click **OpenInline** in the status bar and choose **Model for go**. For writing, turn on **Markdown** and choose **Markdown model**.
3. Select a model from the list. Run **OpenInline: Check Connection** to check the IDs, then **OpenInline: Trigger Completion** in each file to try them.

You can save a model before enabling suggestions. For example, open a Python file and run **OpenInline: Quick Settings** from the Command Palette even if the status bar item is hidden. Choose **Model for python**. If Additional Languages is off, choose **Enable Additional Languages** to turn on the whole group, or **Dismiss** to keep the selection inactive. When several settings need attention, choose **Open Settings**. [Run Diagnostics](../troubleshooting/index.md#no-suggestions-after-switching-models) lists inactive selections, including those entered in JSON.

In **User Settings (JSON)**, put the default ID in `openInline.model` and any overrides in `openInline.languageModels`. With the oMLX profiles below, Go files use the Go adapter and Markdown files use the writing adapter. Other enabled languages use unadapted `coder`.

```json
{
  "openInline.model": "coder",
  "openInline.markdown": true,
  "openInline.languageModels": {
    "go": "coder:go",
    "markdown": "coder:md"
  }
}
```

Standalone models work too. Use the exact model IDs from your server. If it has no `/models` endpoint, enter the IDs manually and skip the connection check. All models share the endpoint, credentials and API mode. In FIM mode they also share a template. If a selected model is unavailable, OpenInline reports the error without retrying on another model.

- **Language IDs** come from VS Code. For example, `typescriptreact` (TSX) and `typescript` are separate entries. A mapping never [enables a language](languages.md#languages-and-file-types).
- **Fallback** uses `openInline.model` for languages without a selection. Leave it blank to limit suggestions to languages with a model assigned. **Check Connection** checks IDs for enabled languages and lists enabled languages without a model. You can leave those languages unassigned.
- **Reset** a language by choosing **Use default model** in its picker. To skip model discovery, choose **Reset language model…** in Quick Settings and select the language. The list shows which model will take over. If you still have a [legacy Markdown selection](../troubleshooting/index.md#migrating-a-markdown-selection), removing the Markdown override restores that selection first. With `openInline.warmUpModel` on, switching the active file to a different FIM model can trigger a one-token warm-up.

## Tune generation by language

Open a file and choose **Tune Language Settings…** in Quick Settings or the Command Palette. Pick an option and enter a value. Clear a numeric field or select **Use inherited value** for a preset to remove just that override. You can also edit the map directly in User Settings.

Use `openInline.languageSettings` to adjust suggestions for a language without changing its model. For example, keep Go completions deterministic, allow longer Markdown suggestions and delay automatic Python requests while typing.

```json
{
  "openInline.languageSettings": {
    "go": { "temperature": 0 },
    "markdown": { "maxTokens": 48 },
    "python": { "debounceMs": 100, "multiline": "singleLine" }
  }
}
```

Use exact VS Code IDs in User Settings. Each entry can override `context`, `maxTokens`, `debounceMs`, `temperature` (FIM only) and `multiline` (code only). Manual requests skip the typing delay.

- `prefixCharacters` and `suffixCharacters` set the number of UTF-16 units before and after the cursor. A positive length takes precedence over the context preset. Zero uses that side of the preset.
- `relatedContextBytes` caps the combined UTF-8 source text from other files. Zero skips lookup for this language.
- `lookupMs` limits how long to wait for related code, from 1 to 200 ms. The default is 20 ms. Neither lookup setting grants access to other files.

Omitted options inherit your usual settings. Markdown inherits `openInline.markdownMaxTokens` (24 by default). Remove an override to restore that behavior. These settings never enable a language or change the server.

## Check the active model

Hover over **OpenInline** in the status bar to see the full model ID for the active language. The ID reflects your settings, even if the server hasn’t loaded the model yet.

To keep the model visible beside OpenInline, turn on **Show Model In Status Bar** in User Settings. It’s off by default.

```json
{
  "openInline.showModelInStatusBar": true
}
```

The indicator follows the active editor and hides when suggestions are disabled for that language or no model is selected. Long IDs are shortened in the bar. Hover over either item for the full ID or click to open Quick Settings.

## Compare two models

For a single comparison, run **OpenInline: Complete with Another Model…** from the Command Palette or Quick Settings. Choose another model on the same server. OpenInline uses the current language's generation settings, skips cached suggestions and requests one fresh completion. Your usual model takes over on the next request. The choice leaves your model settings and switch history unchanged.

The file must already have suggestions enabled and a model assigned. The alternative must work with your current API mode and template. Loading it may take longer or incur charges. If it fails, OpenInline does not retry on another model.

Open a Go file and choose **Model for go** in Quick Settings. Select one model, then another. Run **OpenInline: Switch to Previous Model** to switch back. Run it again to toggle between the two. In Quick Settings, the same command under **Tools** shows which selection will change.

Each successful switch shows a **three-second confirmation** in the status bar, whether the persistent indicator is on or off.

- **Recently used** lists up to five models from your selections that the server still offers. The three pickers share this list.
- **Language changes** apply only to that language. If you started with the default, switching back restores that link while the default is unchanged.
- **Default changes** affect all languages that use the default. To switch the default back, use the command with no editor open or in a language that followed the default change.
- **Availability** is checked before switching. If the server no longer lists the previous ID, your settings stay unchanged.

History follows the endpoint and API mode in your VS Code profile. OpenInline records changes made through its pickers and switch command. Entering IDs in Guided Setup or editing JSON directly does not add history. You can [assign a keyboard shortcut](commands.md#keyboard-shortcuts) for repeated comparisons.

## Quick Settings demos

These clips use sample model IDs. Choose the IDs your server lists.

=== "By language"

    Choose a model for Go, then open a Python file to see that it still uses the default.

    ![Quick Settings shows a Go override and the default model for Python.](../assets/language-models.gif){ loading=lazy }

=== "Recently used"

    Pick the 1.5B model from **Recently used**. Reopen the picker to see it marked **Current**.

    ![The selected 1.5B model moves above the 7B model in Recently used.](../assets/recent-models.gif){ loading=lazy }

=== "Switch back"

    Switch to 7B from Quick Settings, then use the Command Palette to return to 1.5B.

    ![Switch to Previous Model toggles the Go model twice and briefly confirms each change in the status bar.](../assets/previous-model.gif){ loading=lazy }
