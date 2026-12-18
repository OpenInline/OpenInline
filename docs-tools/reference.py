"""Expose canonical files and manifest data without writing generated sources."""
import json
import re
from pathlib import Path

from bs4 import BeautifulSoup
from mkdocs.structure.files import File

ROOT = Path(__file__).resolve().parents[1]
PAGES = ["PRIVACY.md", "SECURITY.md", "CONTRIBUTING.md", "RELEASING.md", "CHANGELOG.md"]
ASSETS = ["open-cursor.png", "completion.png", "dashboard.png", "first-go-guard.gif"]


def on_files(files, config):
    for name in ASSETS:
        path = "assets/" + name
        files.append(File.generated(config, path, abs_src_path=str(ROOT / path)))
    for name in PAGES:
        source = (ROOT / name).read_text(encoding="utf-8")
        # Links outside the imported pages should still resolve on GitHub.
        def resolve(match):
            target = match[1]
            if target.split("#")[0] in PAGES:
                return match[0]
            return f"]({config.repo_url}/blob/main/{target})"

        source = re.sub(r"\]\((?!https?://|#)([^)]+)\)", resolve, source)
        page = File.generated(config, name, content=source)
        page.edit_uri = "../" + name
        files.append(page)
    return files


# Ordering lives here. The manifest owns the settings and all their values.
GROUPS = {
    "Suggestions and languages": [
        "enabled", "autoTrigger", "code", "markdown", "additionalLanguages", "genericLanguages",
    ],
    "Server and models": [
        "endpoint", "allowRemoteEndpoint", "apiMode", "serviceTier", "responsesWebSocket", "model", "languageModels",
        "template", "customTemplate", "timeoutMs", "warmUpModel",
    ],
    "Generation and stopping": [
        "languageSettings", "maxTokens", "markdownMaxTokens", "multiline", "partialAcceptance", "temperature", "debounceMs",
    ],
    "Context and exclusions": [
        "context", "prefixCharacters", "suffixCharacters", "exclude", "definitions",
        "goMemberValidation", "goMethodSignatures", "goRelatedTypes", "additionalDefinitions", "relatedContextBytes", "lookupMs",
    ],
    "Reuse and power": [
        "economyMode", "completionCache", "resumePartialCompletions", "crossEditorCache", "streamHandoff", "pauseOnBattery",
    ],
    "Status and metrics": ["showModelInStatusBar", "showWhatsNew", "metrics", "metricsHistorySize"],
    "Token prices": [
        "inputPricePerMillion", "cachedInputPricePerMillion", "cacheWrite30mPricePerMillion",
        "cacheWrite12hPricePerMillion", "outputPricePerMillion",
    ],
    "Deprecated settings": ["markdownModel"],
}


def reference(properties):
    for group, keys in GROUPS.items():
        yield f"## {group}"
        for key in keys:
            name = "openInline." + key
            yield f"### `{name}`"
            yield from setting_details(properties[name])


def setting_details(spec):
    # Render manifest examples literally. Markdown treats **/generated/** as bold.
    yield re.sub(r"\*\*/\S+?/\*\*|\{\{\w+\}\}", r"`\g<0>`", spec["description"])
    if message := spec.get("deprecationMessage"):
        yield f"**Deprecated.** {message}"
    kind = spec["type"]
    if kind == "array":
        kind += " of " + spec["items"]["type"] + "s"
    default = json.dumps(spec["default"])
    yield f"**Type** {kind} · **Default** `{default}`"
    if "minimum" in spec and "maximum" not in spec:
        yield f"**Minimum** {spec['minimum']}"
    elif "minimum" in spec:
        yield f"**Range** {spec['minimum']}–{spec['maximum']} inclusive"
    if "maxLength" in spec:
        yield f"**Maximum length** {spec['maxLength']} UTF-16 code units"
    if "enum" in spec:
        yield "\n".join(
            f"- `{value}` — {detail}"
            for value, detail in zip(spec["enum"], spec["enumDescriptions"], strict=True)
        )
    if spec.get("uniqueItems"):
        yield f"Use unique entries matching `{spec['items']['pattern']}`."


def on_page_markdown(markdown, page, **kwargs):
    if page.file.src_uri == "configuration/reference.md":
        manifest = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        entries = manifest["contributes"]["configuration"]["properties"]
        return markdown.replace("<!-- settings -->", "\n\n".join(reference(entries)))


def omit_archived_sections(entries, archived):
    entries[:] = [entry for entry in entries if entry.id not in archived]
    for entry in entries:
        omit_archived_sections(entry.children, archived)


def on_page_context(context, page, **kwargs):
    # Keep the sidebar short. Individual settings retain search entries and permalinks.
    if page.file.src_uri == "configuration/reference.md":
        for title in page.toc:
            for group in title.children:
                group.children = []
    elif page.file.src_uri.startswith("performance/") and "<details" in page.content:
        # Keep historical headings linkable without listing them alongside current results.
        article = BeautifulSoup(page.content, "html.parser")
        archived = {node["id"] for node in article.select("details [id]")}
        omit_archived_sections(page.toc.items, archived)
    return context
