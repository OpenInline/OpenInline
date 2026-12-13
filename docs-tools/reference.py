"""Expose canonical files and manifest data without writing generated sources."""
import json
import re
from pathlib import Path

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


def reference(properties):
    for name, spec in sorted(properties.items()):
        yield f"## `{name}`"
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
