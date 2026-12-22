---
title: Local code completion for VS Code
hide:
  - navigation
  - toc
---

<div class="intro" markdown>
<div markdown>

<span class="eyebrow">OpenInline</span>

# Local code completion for VS Code

OpenInline uses a local model to suggest Go code as you type. It reads both sides of the cursor and can use definitions from other Go files. Press ++tab++ to accept.

[Get started :material-arrow-right:](getting-started/index.md){ .md-button .md-button--primary }
[Explore features](features.md){ .md-button }

[Install from the VS Code Marketplace :material-open-in-new:](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline)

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

    Choose a local FIM server or connect an instruction-following model through OpenAI Responses or Anthropic Messages.

    [Compare setups :material-arrow-right:](providers/index.md)

-   :material-code-braces: **Choose a model**

    Switch between [LoRA profiles on Apple silicon](providers/omlx.md#language-profiles) or choose a standalone model.

    [Compare models :material-arrow-right:](models/index.md)

-   :material-tune-variant: **Control suggestions**

    Choose models by language, enable Markdown or request completions only on demand.

    [Configure VS Code :material-arrow-right:](configuration/index.md)

</div>

## Where does my code go?

The default address is local to the VS Code extension host. A request can contain unsaved edits and declarations from other files. Go definitions are on by default. [Additional language definitions](configuration/context.md#definitions-for-additional-languages) are opt-in. Review [privacy and exclusions](PRIVACY.md) before connecting a remote server.

[GitHub repository](https://github.com/OpenInline/OpenInline) · [Release notes](CHANGELOG.md) · [FAQ](faq.md) · [Troubleshooting](troubleshooting/index.md)
