# Commands and shortcuts { #commands }

Search for **OpenInline** in the Command Palette. Use the IDs when assigning keyboard shortcuts.

| Command | ID | Use it to |
| --- | --- | --- |
| Guided Setup… | `openInline.guidedSetup` | [Review optional settings](index.md#guided-setup) before saving |
| Quick Settings | `openInline.quickSettings` | Open the [status bar menu](index.md#quick-settings) |
| Tune Language Settings… | `openInline.tuneLanguage` | [Adjust generation for the active language](models.md#tune-generation-by-language) |
| Open Settings | `openInline.settings` | Inspect user preferences |
| Select Model | `openInline.selectModel` | Choose the default for languages without an override |
| Complete with Another Model… | `openInline.completeWithAnotherModel` | [Try a different model once](models.md#compare-two-models) |
| Switch to Previous Model | `openInline.switchToPreviousModel` | [Switch between your last two models](models.md#compare-two-models) |
| Set or Clear API Key | `openInline.setKey` | Manage the selected endpoint’s key |
| Migrate Deprecated Settings | `openInline.migrateDeprecatedSettings` | [Move a legacy Markdown selection](../troubleshooting/index.md#migrating-a-markdown-selection) into the language map |
| Show Last Completion Details | `openInline.lastCompletion` | Explain the [latest completion attempt](../troubleshooting/index.md#inspect-the-last-completion) without contacting the server |
| Run Diagnostics | `openInline.diagnostics` | Explain settings, active-file eligibility and model discovery in the Output panel |
| Check Connection | `openInline.check` | Check the configured model IDs without sending file contents |
| Toggle Autocomplete | `openInline.toggle` | Enable or disable suggestions |
| Complete with Instructions | `openInline.completeWithInstructions` | [Guide one suggestion](guidance.md#complete-with-instructions) in any built-in language |
| Set Session Goal… | `openInline.setSessionGoal` | [Guide the current file](guidance.md#session-goal) until it closes |
| Clear Session Goal | `openInline.clearSessionGoal` | Stop using the goal in the current file |
| Undo Last Portion | `openInline.undoPortion` | Step back while the remainder is visible |
| Accept Next Portion | `openInline.acceptPortion` | [Step through a suggestion](behavior.md#accept-a-portion) |
| Trigger Completion | `openInline.trigger` | Invoke inline suggestions immediately |
| Show Performance Dashboard | `openInline.stats` | Inspect [session metrics](../performance/measure.md) and [recent attempts](../performance/measure.md#recent-activity) |
| Sort Performance Dashboard… | `openInline.sortStats` | Reorder the model and language cards |
| Reset Session Statistics… | `openInline.resetStats` | Clear counters and activity without disabling metrics |
| Export Anonymous Statistics… | `openInline.exportStats` | Save a [JSON report](../performance/measure.md#manage-session-statistics) without model or language names |

## Keyboard shortcuts

To change the default [smart acceptance shortcuts](behavior.md#accept-a-portion), run **Preferences: Open Keyboard Shortcuts** from the Command Palette. Search for **OpenInline: Accept Next Portion** or **OpenInline: Undo Last Portion**. Select the command, press ++enter++, type the new key combination and press ++enter++ again. A matching user shortcut takes precedence over the default.

For other OpenInline commands, you can add the following examples to your existing array in **Preferences: Open Keyboard Shortcuts (JSON)**. In a Go editor, ++alt+shift+enter++ requests a suggestion and ++alt+shift+i++ toggles autocomplete globally. Use ++alt+shift+g++ for instructions in Go or Markdown and ++alt+shift+m++ to switch models. Change any shortcut that conflicts with an existing binding.

```json
[
  {
    "key": "alt+shift+enter",
    "command": "openInline.trigger",
    "when": "editorTextFocus && editorLangId == go"
  },
  {
    "key": "alt+shift+g",
    "command": "openInline.completeWithInstructions",
    "when": "editorTextFocus && (editorLangId == go || editorLangId == markdown)"
  },
  {
    "key": "alt+shift+m",
    "command": "openInline.switchToPreviousModel",
    "when": "editorTextFocus"
  },
  {
    "key": "alt+shift+i",
    "command": "openInline.toggle",
    "when": "editorTextFocus && editorLangId == go"
  }
]
```

See the [settings reference](reference.md) for defaults, ranges and presets.
