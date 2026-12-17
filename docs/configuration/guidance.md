# Guided completions

## Complete with instructions

In a saved file with suggestions enabled, place one cursor at the gap. This works in Go, Markdown and the built-in additional languages. Generic languages are excluded. Choose **OpenInline: Complete with Instructions** from the Command Palette or click **OpenInline** in the status bar and choose **Complete with Instructions**. Describe the next suggestion in one line and press ++enter++. Use ++tab++ to accept it or ++esc++ to dismiss it.

For example, at `return strings.▏(s, value)`, try `Check whether s ends with value`. A model may suggest `HasSuffix`. The instruction stays out of the file. It applies once, even if you dismiss the suggestion.

On an indented blank line after a Go block, the Qwen FIM template places your instruction beside the cursor in the prompt. When extending a series of checks, name the missing condition and its outcome, such as `Return 5 for tile 4`.

## Session goal

Use **OpenInline: Set Session Goal…** or choose **Set Session Goal…** from Quick Settings to guide several edits in one file. For example, while writing a log reader try this goal.

> Count every line. Print the original line number and full text for lines beginning with ERROR followed by a space, after trimming.

Enter one line of up to 240 characters. The prompt identifies the server. OpenInline sends the goal with ordinary suggestions and **Trigger Completion** for that document. Avoid secrets. A target icon beside the status indicates an active goal. Switching files leaves the goal with its original document.

Choose **OpenInline: Clear Session Goal**, or reopen the input and submit a blank line. Closing the document, reloading the window or changing OpenInline settings or credentials clears the goal. A battery pause preserves it. It stays in memory and is never written to the source file or shared project configuration.

One-time instructions and **Complete with Another Model…** skip the goal. Use those for an exception. The goal resumes on the next ordinary request. This feature is experimental. Keep goals short and clear them when the task changes.

## Project guidance

Save `.openinline.json` at the root of your VS Code workspace folder to share conventions for **Complete with Instructions**. Ordinary autocomplete and **Trigger Completion** ignore this file. Start with one short rule per language and omit sections you don’t need. Use the exact VS Code ID, including `javascriptreact` for JSX and `typescriptreact` for TSX. VS Code suggests the available fields as you type.

**Command-line tool**

```json
{
  "go": {
    "convention": "Write command diagnostics to stderr and reserve stdout for results."
  },
  "markdown": {
    "convention": "Document upgrades using the command forge self-update."
  }
}
```

**Queue worker and its runbooks**

```json
{
  "java": {
    "convention": "Store event timestamps as Instant."
  },
  "python": {
    "convention": "Use timezone-aware UTC timestamps."
  },
  "markdown": {
    "convention": "For production incidents, page the on-call operator using the alias queue-primary."
  }
}
```

The input box shows when project guidance applies. Press ++enter++ without typing to use the convention alone, or add a one-time instruction. Markdown also accepts an optional one-line `example` for a format you want the model to follow.

**When to skip guidance.** Click **Skip project guidance once** when the current task has a different requirement. For example, a successful dry run might post results to `queue-testing` even though production incidents page `queue-primary`. Skip the production rule and type `Use the dry-run channel named in this paragraph`. The next guided request uses the project file again.

- OpenInline reads the saved file when you open **Complete with Instructions**. Changes take effect the next time you open it.
- In a multi-root workspace, each folder has its own file. OpenInline uses only the section for the active language. It does not search parent folders or nested directories.
- Use UTF-8 JSON up to 8 KiB. Each value and one-time instruction must fit on one line of up to 240 characters. If the file is invalid, the input box tells you and you can still enter a one-time instruction.
- Review shared guidance before sending it to your [configured server](../PRIVACY.md#what-the-server-receives). To ignore the file, add `**/.openinline.json` to `openInline.exclude` in User Settings.
