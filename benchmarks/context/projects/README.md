# Example OpenInline project files

Copy one of the concise files to `.openinline.json` in the root of your VS Code workspace folder and adapt it to your project. **Complete with Instructions** uses the section for the active language. Ordinary autocomplete currently ignores the file.

| Project | Go convention | Markdown convention | Files accepted by OpenInline |
| --- | --- | --- | --- |
| HTTP API | Preserve error causes for callers | Use the product term “access token” | [Concise](api/concise/.openinline.json) · [Expanded](api/verbose/.openinline.json) |
| Command-line tool | Send diagnostics to stderr | Use the documented CLI upgrade command | [Concise](cli/concise/.openinline.json) · [Expanded](cli/verbose/.openinline.json) |
| Queue worker | Store event timestamps in UTC | Use the production on-call alias in runbooks | [Concise](worker/concise/.openinline.json) · [Expanded](worker/verbose/.openinline.json) |

Each expanded file explains the same two policies in more words. The [API](api/handbook/.openinline.json), [CLI](cli/handbook/.openinline.json), and [worker](worker/handbook/.openinline.json) handbook files add adjacent policies for a benchmark. Their convention fields exceed the 240-character limit. OpenInline ignores those files as a whole. None of these examples sets a one-time instruction or includes a Markdown example.
