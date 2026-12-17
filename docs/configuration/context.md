# Context across files

OpenInline starts with the text around the cursor. To help the model complete names it can’t see, you can let OpenInline include declarations from up to two other files in the same workspace folder.

| Language | Setting | Default |
| --- | --- | --- |
| [Go](#go-context-across-files) | `openInline.definitions` | On |
| [Java, Python, Rust, JavaScript and TypeScript, including JSX and TSX](#definitions-for-additional-languages) | `openInline.additionalDefinitions` | Off |
| Markdown and generic languages | No definition lookup | Current file only |

Review [which files can contribute code](../PRIVACY.md#which-files-can-contribute-code) before enabling lookup. Each related file can contribute up to 3,072 UTF-8 bytes of source. The default combined limit is 6,144 bytes. Filenames and prompt formatting are extra. Set [`relatedContextBytes` for a language](models.md#tune-generation-by-language) to zero to skip lookup for that language.

Selecting an item in VS Code’s completion list skips lookup. Custom FIM templates need `{{context}}` to include declarations. Use [lookup metrics](../performance/measure.md#definition-lookups) to check how often the provider found related code.

## Go context across files

When you type `user.`, OpenInline can ask a Go language provider such as `gopls` for the receiver or type definition. A visible sibling declaration can help if lookup fails. It considers up to two related files in the same workspace folder. While you type or correct a member name, OpenInline can reuse the definition location for up to 15 seconds. It reads the declaration again before sending it.

If the model suggests fields but misses methods such as `user.DisplayName()`, try `"openInline.goMethodSignatures": true` in User Settings. Leave **Definitions** on. OpenInline can add up to four exported methods with no arguments and a simple return type to a struct excerpt. Only the signatures are added. Smaller files already fit in the prompt in full.

The option defaults to off. It scans the first 65,536 UTF-16 units of the same related file for single-line, gofmt-style declarations. Methods in other files, generic receivers and methods returning multiple values fall outside this check. The signatures use at most 512 bytes within the existing 3,072-byte excerpt limit.

For methods that take arguments or return multiple values, try `"openInline.goRelatedTypes": true`. This experimental option uses the same files and scan limits. It can also include one related struct or interface from the same file.

- At `order.` or `order.F`, OpenInline ranks methods using the typed prefix and names in nearby code. A recent call can move a method up the list without excluding other names.
- At `order.Fi`, only methods starting with `Fi` qualify for added signatures. Both `Find` and `Filter` can appear. If the text you typed matches a complete method name, it gets the first slot ahead of longer matches. For example, `number.Set` favors `Set` over `SetInt`. Matching is case-sensitive.
- If no method matches, OpenInline keeps the original type excerpt. The rule applies to added signatures only. [See how this affected Go suggestions](../performance/reuse.md#go-related-types).

**Go Related Types** requires **Definitions**. If you enable both Go options, the ranked list replaces the getter list. The four signatures and any related declaration share the same 3,072-byte excerpt budget. A related declaration can use at most 1,024 bytes. The scan can miss multiline signatures, generic receivers and nested declarations. [See what leaves the editor](../PRIVACY.md#which-files-can-contribute-code).

## Checking Go method calls

When a model keeps inventing methods, try `openInline.goMemberValidation` with **Definitions** enabled. This optional check asks VS Code’s registered completion providers for available members while the model generates. It covers automatic suggestions after a simple selector such as `scanner.` or `scanner.Re`.

OpenInline can hide an unlisted call when a complete list contains at least two distinct members matching what you’ve typed. By default, `gopls` marks lists incomplete so VS Code refreshes them as you type. In that case, OpenInline checks the receiver’s type definition and hover information. It only hides a call if at least two matching methods agree and the proposed name is missing from both sources. A field with the proposed name also keeps the suggestion visible.

The extra check supports simple Go structs in eligible workspace files and the Go standard library. It skips ambiguous types, embedded fields and unfamiliar hover formats. All steps share the [lookup budget](models.md#tune-generation-by-language). When evidence is missing or late, the suggestion stays visible. **Trigger Completion** bypasses this check. Leave it off if your provider omits valid methods.

## Definitions for additional languages

If a Java suggestion after `catalog.fe` misses `fetchName()`, try **Go to Type Definition** on `catalog`. If VS Code finds the class in your workspace, OpenInline can use its declaration and matching members. The same option supports JavaScript, TypeScript, JSX, TSX, Python and Rust.

With **Code** on, open **Guided Setup**. Under **Languages and models**, enable **Additional Languages**, then **Additional Language Definitions**. This experimental option is off by default. This example gives Java a longer lookup window and keeps Python requests in the current file.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.additionalDefinitions": true,
  "openInline.languageSettings": {
    "java": {
      "prefixCharacters": 4096,
      "suffixCharacters": 768,
      "relatedContextBytes": 1536,
      "lookupMs": 40
    },
    "python": { "relatedContextBytes": 0 }
  }
}
```

OpenInline asks installed VS Code providers about simple member access and calls. It can include a declaration, up to six matching member signatures or fields and up to three relevant imports per file. It favors matching names over imports when space is tight. Multiline declarations and complex types can be missed. Without a timely result, suggestions still work using the current file.

Only eligible files in the same language family can contribute. JSX can use JavaScript, and TSX can use TypeScript. [See how lookup affected completions](../performance/reuse.md#cross-file-definitions).

## Limit requests to the current file

Disable both definition settings to keep ordinary requests within the current file. This example also excludes generated and private directories. To skip [.openinline.json guidance](guidance.md#project-guidance) on explicit requests, add `**/.openinline.json` to your exclusions.

```json
{
  "openInline.definitions": false,
  "openInline.additionalDefinitions": false,
  "openInline.exclude": ["**/generated/**", "**/private/**"]
}
```
