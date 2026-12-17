# Completion behavior

## Automatic or manual

By default, OpenInline requests suggestions while you type. For explicit requests only, keep the provider enabled and turn off automatic triggering.

```json
{
  "openInline.enabled": true,
  "openInline.autoTrigger": false,
  "openInline.warmUpModel": false
}
```

**OpenInline: Trigger Completion** invokes VS Code’s inline providers, so another extension may also respond. **OpenInline: Toggle Autocomplete** changes `openInline.enabled` globally and keeps your `openInline.code` and `openInline.markdown` choices. Disabling suggestions also prevents model warm-up. Manual mode alone still permits optional warm-up.

On a blank line after a finished Go function at the end of a file, OpenInline waits for you to start typing. Use **Trigger Completion** for a suggestion there. When you dismiss a single OpenInline suggestion with ++esc++, OpenInline suppresses automatic repeats of the same proposed text on that line for eight seconds. Switching editors clears this cooldown. Explicit requests bypass this cooldown.

## Accept a portion

To take just the start of a suggestion, VS Code already offers **Accept Next Word of Inline Suggestion** (++cmd+right++ on Mac, ++ctrl+right++ on Windows and Linux) and **Accept Next Line of Inline Suggestion** in the Command Palette. These work with OpenInline’s default settings.

Smart acceptance is **off by default**. To preview each portion before inserting it, set `openInline.partialAcceptance` in **User Settings**.

```json
{
  "openInline.partialAcceptance": "previewFirst"
}
```

| Action | Windows and Linux | macOS |
| --- | --- | --- |
| Preview or accept the next portion | ++ctrl+alt+right++ | ++ctrl+option+right++ |
| Undo the last portion while a remainder is visible | ++ctrl+alt+left++ | ++ctrl+option+left++ |
| Insert the rest | ++tab++ | ++tab++ |
| Dismiss the rest and keep earlier edits | ++esc++ | ++esc++ |

!!! note "These shortcuts overlap with VS Code defaults"
    On macOS, ++ctrl+option+left++ and ++ctrl+option+right++ normally move the cursor between parts of a name such as `HasPrefix`. On Windows and Linux, ++ctrl+alt+left++ and ++ctrl+alt+right++ normally move the editor to the previous or next group.

    **Only one command runs per keypress.** With smart acceptance enabled, OpenInline takes precedence over the VS Code defaults only while an eligible suggestion is visible.

    - The **right-arrow shortcut** previews or accepts the next portion.
    - The **left-arrow shortcut** keeps its usual behavior until you accept a portion. It then steps back while the rest of the suggestion is visible.

    Press ++esc++ to dismiss the suggestion and restore the usual shortcuts. To keep those shortcuts available at all times, [rebind the OpenInline commands](commands.md#keyboard-shortcuts).

With **previewFirst**, the first press highlights the next portion. Press again to accept it. With **acceptFirst**, the first press inserts it immediately. Both modes highlight the next portion after each step.

The highlight fades after 1.5 seconds for a preview or 3 seconds after a step. Fading the highlight leaves the shortcut behavior unchanged. After the highlight fades, preview-first shows the same portion again and accept-first inserts it. You can customize the highlight with the theme color `openInline.nextPortionBackground`.

![OpenInline accepts a Go loop line by line, steps through the arguments of fmt.Fprintf, undoes the count assignment and dismisses the remaining suggestion.](../assets/accept-portions.gif)

In the demo, teal marks what the **next** press will insert. The caption below the editor shows what the last press did. The demo uses a fixed suggestion in VS Code.

- **Short lines** such as `total += value` take one step, including the next line’s indentation.
- **Longer calls** can split by argument or by method in a chain. The nested call `strings.ToUpper(name)` stays together. In multiline suggestions, these smaller steps apply to lines with at least 24 suggested characters, excluding surrounding whitespace.
- **Single-line suggestions** can split even when short. After `strings.Has`, for example, you can take `Prefix(`, then `line, ` and finally `"ERROR ")`. Markdown can split at punctuation in plain prose.

**Undo Last Portion** removes a complete step only if the text, editor, cursor and document version still match. It restores the remainder without asking the model again. Regular Undo follows VS Code’s edit history, so one portion may take several undos. After Tab, Escape, another edit or leaving the editor, use regular Undo.

This experimental feature works at the end of a line with a single cursor in built-in languages. It skips the first-guard picker, selected IntelliSense items and text that is difficult to highlight reliably, including very long lines and wide characters. A narrow window, soft wrapping or a proportional font can affect alignment. Use one inline provider per language.

## Accept the first Go guard

Press ++tab++ to insert the full suggestion. When a Go suggestion starts with a simple `if` block that returns, breaks, or continues and more code follows, OpenInline also offers the first guard on its own. Press **Alt+]** (**Option+]** on Mac) for **Show Next Inline Suggestion**, or use the right arrow in the inline suggestion toolbar. Review the shorter preview and press ++tab++ to insert it. **Show Previous Inline Suggestion** takes you back.

![In VS Code, Tab inserts both page-size checks. Cycling to the shorter preview and pressing Tab inserts only the minimum-size check.](../assets/first-go-guard.gif)

For example, a suggestion might check both `i < 0` and `i >= len(items)` before indexing a slice. Accept the full suggestion when both bounds need checking. Choose the shorter preview when the first guard already covers the change you want.

## When to stop a suggestion

Keep `openInline.multiline` on `auto` for suggestions that can span several statements. If a Go completion often adds an unwanted second statement, try `adaptive`.

```json
{
  "openInline.multiline": "adaptive"
}
```

In the [Go sample](../getting-started/index.md#4-fill-a-gap), `adaptive` can stop after `return a + b` even if the model continues on the next line. Blank lines, unfinished expressions and other programming languages use the automatic rules. See [how often each mode matched the reference](../performance/results.md#go-stopping-modes).

In `auto` mode, OpenInline uses the file’s language to decide where to stop.

- **Go** keeps arguments already in the editor. If you type `slices.So` before `(values)` and the model suggests `rt(items)`, accepting produces `slices.Sort(values)`.
- **Python** keeps list comprehensions, multiline return expressions, decorators and triple-quoted strings together. A block can end when the next statement returns to the original indentation.
- **JavaScript and TypeScript** can fill a multiline callback inside `items.map()` and keep the closing parenthesis already in the file. In JSX and TSX, a suggestion can return a parenthesized element without duplicating the closing tag after the cursor.
- **Java** keeps multiline stream chains together and recognizes methods, synchronized blocks and block lambdas. For example, a suggestion that fills in `items.forEach(item -> { … });` on a blank line can stop before the next statement. If the server hits its token limit, OpenInline can keep the first complete statement and drop an unfinished tail. See [Java completion filters](../troubleshooting/index.md#java-completion-filters).
- **Rust** keeps closures inside iterator calls and can stop after a `let … else` statement or a `pub(crate)` function.

For code, choose `singleLine` to stop at the first line break. Choose `multiline` to allow longer suggestions. Token limits and safeguards against repeated code still apply.

To adjust length or typing delay for one language, use [Tune Language Settings](models.md#tune-generation-by-language). [Markdown](languages.md#markdown) has its own token limit and stops at a line break.
