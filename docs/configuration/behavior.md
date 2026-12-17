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
