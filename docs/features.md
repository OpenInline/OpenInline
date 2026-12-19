---
title: Features
description: Explore OpenInline features in VS Code, from smart acceptance and Go context to models by language, Economy Mode and session metrics.
hide:
  - navigation
  - toc
---

<div class="features" markdown="1">

# Features

Choose how much to accept, guide suggestions and switch models without leaving VS Code.

<div class="feature-demos" markdown="1">

=== "Smart acceptance"

    -   <span class="flag">Opt-in</span> <span class="flag">Experimental</span>

        **Keep just the part you want**

        Take a loop line by line or a function call one argument at a time. Teal shows the next step. Go back a step, press ++tab++ to finish or ++esc++ to dismiss the rest.

        [Set up smart acceptance :material-arrow-right:](configuration/behavior.md#accept-a-portion)

    -   [![In VS Code, OpenInline steps through a Go loop and the arguments to fmt.Fprintf, undoes one portion and dismisses the rest.](assets/accept-portions.gif){ loading=lazy width=1696 height=938 }](configuration/behavior.md#accept-a-portion)

=== "Session goals"

    -   <span class="flag">Experimental</span>

        **Set a goal for one file**

        Tell OpenInline once what you’re building. In this log reader, the goal asks for line numbers. At 0:35, only the suggestion on the right includes one.

        [Set a session goal :material-arrow-right:](configuration/guidance.md#session-goal)

    -   <video class="loglens" src="../assets/loglens-session-goal.mp4" controls playsinline preload="none" width="2688" height="1280" aria-label="Log reader in VS Code without a goal on the left and with a line-number goal on the right. No audio." poster="../assets/loglens-session-goal-poster.png">
          <a href="../assets/loglens-session-goal.mp4">Watch the session goal comparison</a>
        </video>

=== "First Go guard"

    -   <span class="flag">Go only</span> <span class="flag">On by default</span>

        **Keep the first check**

        If a suggestion includes two bounds checks and you only need the first, cycle to the shorter version in VS Code. Press ++tab++ to insert the version you see.

        [Accept the first Go guard :material-arrow-right:](configuration/behavior.md#accept-the-first-go-guard)

    -   [![The Go guard picker switches from both page-size checks to only the minimum check.](assets/first-go-guard.gif){ loading=lazy width=640 height=446 }](configuration/behavior.md#accept-the-first-go-guard)

</div>

## Browse by category { #all-features }

<nav class="categories" aria-label="Feature categories" markdown="1">

[:material-message-draw: Guidance](#guide-suggestions){ .guidance }
[:material-code-braces: Languages](#languages-and-context){ .languages }
[:material-cube-outline: Models](#models-and-servers){ .models }
[:material-lightning-bolt-outline: Speed](#speed-and-reuse){ .speed }
[:material-tune-variant: Setup](#setup-and-insights){ .setup }
[:material-view-grid-outline: All features](#all-features){ .all }

</nav>

<section class="feature-list guidance" aria-labelledby="guide-suggestions" markdown="1">

## :material-message-draw: Guide suggestions { #guide-suggestions }

-   :material-message-text-outline: [One-time instructions](configuration/guidance.md#complete-with-instructions)

    Ask for a specific change at the cursor, such as returning an error for a negative count. The instruction stays out of your file.

-   :material-file-code-outline: [Project guidance](configuration/guidance.md#project-guidance)

    Share conventions in `.openinline.json` for guided requests. Ordinary autocomplete ignores the file.

-   :material-keyboard-outline: [Manual completions](configuration/behavior.md#automatic-or-manual)

    Turn off suggestions while typing and request one from the Command Palette or a shortcut when you need it.

</section>

<section class="feature-list languages" aria-labelledby="languages-and-context" markdown="1">

## :material-code-braces: Languages and context { #languages-and-context }

-   :material-code-braces: [Go context across files](configuration/context.md#go-context-across-files)

    Type `user.` and OpenInline can ask `gopls` for the fields on `User`, even when the type lives in another file.

    <span class="flag">On by default</span>

-   :material-check-decagram-outline: [Go method checks](configuration/context.md#checking-go-method-calls)

    Filter automatic suggestions that call a method VS Code can’t confirm on the receiver.

    <span class="flag">Opt-in</span> <span class="flag">Experimental</span>

-   :material-language-markdown-outline: [Markdown writing](configuration/languages.md#markdown)

    Complete notes, reports and documentation. Choose a separate writing model and length limit, even with code suggestions off.

    <span class="flag">Opt-in</span>

-   :material-file-tree-outline: [Additional languages](configuration/languages.md)

    Enable Java, Python, [Rust](configuration/languages.md#use-a-rust-model), JavaScript and TypeScript, including JSX and TSX. Add other language IDs for basic suggestions.

    <span class="flag">Opt-in</span>

-   :material-file-find-outline: [Related definitions](configuration/context.md#definitions-for-additional-languages)

    Let VS Code find declarations for the built-in additional languages in up to two other workspace files.

    <span class="flag">Opt-in</span> <span class="flag">Experimental</span>

-   :material-content-copy: [Duplicate filtering](troubleshooting/index.md#repeated-code-explanations-or-missing-fields)

    OpenInline checks both sides of the cursor to avoid repeating a block you just wrote or code that already follows it.

    <span class="flag">On by default</span>

</section>

<section class="feature-list models" aria-labelledby="models-and-servers" markdown="1">

## :material-cube-outline: Models and servers { #models-and-servers }

-   :material-laptop: [Local inference](providers/index.md)

    Run a model on your machine with [oMLX](providers/omlx.md) or [llama.cpp](providers/llama-cpp.md). OpenInline requires no account.

-   :material-cube-outline: [OpenInline models](models/index.md#choose-a-model)

    Try a model tuned for Go, Java, Rust or English Markdown. Download a standalone checkpoint or use a matching LoRA adapter.

-   :material-source-branch: [Models by language](configuration/models.md#choose-a-model-by-language)

    Use a Go specialist in `.go` files and a writing model in `.md` files. Both models must be on the same server.

-   :material-swap-horizontal: [Quick model switching](configuration/models.md#compare-two-models)

    Switch back to a recent model or try another model for a single completion without changing your default.

-   :material-tune-variant: [Tuning by language](configuration/models.md#tune-generation-by-language)

    Give Java more context or shorten the wait in Python without changing how Go completions work.

-   :material-cloud-outline: [Hosted models](performance/hosted.md#speed-quality-and-cost)

    Compare speed, quality and cost for [OpenAI Responses](providers/responses.md#hosted-server) and [Anthropic Messages](providers/anthropic.md). Remote providers receive text around your cursor.

    <span class="flag">Opt-in</span>

</section>

<section class="feature-list speed" aria-labelledby="speed-and-reuse" markdown="1">

## :material-lightning-bolt-outline: Speed and reuse { #speed-and-reuse }

-   :material-timer-outline: [Economy Mode](performance/measure.md#economy-mode)

    Wait for a pause in typing and skip repeated empty requests. Choose Moderate or Aggressive in Guided Setup.

    <span class="flag">Opt-in</span>

-   :material-cached: [Completion cache](performance/measure.md#context-and-reuse)

    Keep typing through a matching suggestion. OpenInline can reuse the stream or offer the rest from memory.

    <span class="flag">On by default</span>

-   :material-tab: [Cross-editor cache](performance/reuse.md#returning-to-a-file)

    Switch tabs to check a detail, then return to the same spot in the unchanged file to reuse a finished suggestion.

    <span class="flag">Opt-in</span> <span class="flag">Experimental</span>

-   :material-restore: [Resume a partial completion](performance/reuse.md#returning-to-a-partial-suggestion)

    Accept the first word, move away and return to the same spot to pick up the remaining text while it’s cached.

    <span class="flag">Opt-in</span> <span class="flag">Experimental</span>

-   :material-connection: [Persistent connections](providers/responses.md#persistent-connections)

    Reuse an OpenAI WebSocket for independent requests to reduce connection delays during frequent edits.

    <span class="flag">Opt-in</span> <span class="flag">Experimental</span>

-   :material-format-line-spacing: [Completion length](configuration/behavior.md#when-to-stop-a-suggestion)

    Stop after one line, let OpenInline find the end of a block, or allow a longer suggestion.

</section>

<section class="feature-list setup" aria-labelledby="setup-and-insights" markdown="1">

## :material-tune-variant: Setup and insights { #setup-and-insights }

-   :material-tune: [Guided Setup](configuration/index.md#guided-setup)

    Review performance, language and privacy choices before applying them. Use [Quick Settings](configuration/index.md#quick-settings) for immediate changes.

-   :material-shield-lock-outline: [Privacy controls](PRIVACY.md#which-files-can-contribute-code)

    Exclude sensitive files or [limit context to the current file](configuration/context.md#limit-requests-to-the-current-file). OpenInline collects no telemetry.

-   :material-stethoscope: [Diagnostics](troubleshooting/index.md)

    Check the active file and your settings. Test the server connection without sending source code.

-   :material-chart-line: [Performance dashboard](performance/measure.md#compare-models-and-languages)

    Compare how quickly suggestions arrive and how often you accept them for each model and language.

    <span class="flag">Opt-in</span>

-   :material-history: [Recent activity](performance/measure.md#recent-activity)

    See why a suggestion disappeared, whether it came from the cache and how long you waited.

    <span class="flag">Opt-in</span>

-   :material-currency-usd: [Session cost](performance/measure.md#estimate-session-cost)

    Estimate spending from reported token usage. The dashboard flags partial totals when receipts are missing.

    <span class="flag">Opt-in</span>

</section>

[Get your first completion :material-arrow-right:](getting-started/index.md){ .md-button .md-button--primary }
[Browse all settings](configuration/reference.md){ .md-button }

</div>

<script defer src="../assets/features.js"></script>
