---
title: OpenInline
hide:
  - navigation
  - toc
---

<div class="intro" markdown>
<div markdown>

<span class="eyebrow">OpenInline for VS Code</span>

# Local code completion, right at the cursor

OpenInline uses the code on both sides of your cursor to suggest what belongs in the gap. Connect a model you run yourself and press ++tab++ to accept a suggestion.

[Get started :material-arrow-right:](getting-started/index.md){ .md-button .md-button--primary }
[Marketplace :material-open-in-new:](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline){ .md-button }

</div>
<figure class="editor" markdown>
<figcaption>sum.go</figcaption>

![Go completion in VS Code. OpenInline suggests b after return a +.](assets/completion.png)

<div class="keys" markdown>

++tab++ Accept &nbsp; ++esc++ Dismiss

</div>
</figure>
</div>

## Set up your editor

<div class="grid cards" markdown>

-   :material-server-outline: **Connect a server**

    Choose llama.cpp, oMLX or another server that accepts raw text completions.

    [Compare setups :material-arrow-right:](providers/index.md)

-   :material-code-braces: **Choose a model**

    Match your model’s fill-in-the-middle markers to the prompt OpenInline sends.

    [Understand FIM :material-arrow-right:](models/index.md)

-   :material-tune-variant: **Control suggestions**

    Start with Go, enable other languages or request completions only on demand.

    [Configure VS Code :material-arrow-right:](configuration/index.md)

</div>

## Where does my code go?

The default address is local to the VS Code extension host. A request can contain unsaved edits and declarations from other Go files. Review [privacy and exclusions](PRIVACY.md) before connecting a remote server.

[GitHub repository](https://github.com/nick-rose-gh/OpenInline) · [Release notes](CHANGELOG.md) · [Troubleshooting](troubleshooting/index.md)
