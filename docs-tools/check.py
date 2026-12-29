"""Check a clean strict MkDocs build from the repository root, without network access."""
import json
import re
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree

from bs4 import BeautifulSoup
from jsonschema import Draft7Validator

BASE = "https://docs.openinline.dev/"
SITE = Path("site")
REPO = "https://github.com/OpenInline/OpenInline/edit/main/"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def page_links(soup):
    for attribute in ("href", "src", "poster"):
        for node in soup.select(f"[{attribute}]"):
            yield node, node[attribute]


def check_links(pages):
    count = 0
    for url, soup in pages.items():
        for node, link in page_links(soup):
            target = urlsplit(urljoin(url, link))
            if target.netloc != urlsplit(BASE).netloc:
                require(node.name == "a" and target.scheme == "https",
                        f"{url} loads an external or insecure resource: {link}")
                continue
            path = unquote(target.path.lstrip("/"))
            asset = SITE / path
            if asset.is_dir():
                asset /= "index.html"
            require(asset.is_file(), f"{url} links to missing file: {link}")
            if target.fragment and asset.suffix == ".html":
                destination = pages[BASE + path]
                require(destination.find(id=unquote(target.fragment)),
                        f"{url} links to missing anchor: {link}")
            count += 1
    # The README also ships in the Marketplace, where relative site links would break.
    for source in [Path("README.md"), *Path("benchmarks").rglob("*.md")]:
        text = source.read_text(encoding="utf-8")
        urls = re.findall(re.escape(BASE) + r'[^)"\s]*', text)
        if source in (Path("README.md"), Path("benchmarks/README.md")):
            require(urls, f"{source} has no documentation links")
        for url in urls:
            page, _, fragment = url.partition("#")
            require(page in pages, f"{source} links to missing page: {url}")
            if fragment:
                require(pages[page].find(id=fragment), f"{source} links to missing anchor: {url}")
            count += 1
    return count


def check_omlx_profiles(schema):
    folder = SITE / "assets/omlx"

    def load(name):
        return json.loads((folder / name).read_text(encoding="utf-8"))

    models = load("model_settings.json")["models"]
    profiles = load("model_profiles.json")["profiles"]
    settings = load("vscode-settings.json")
    schema.validate(settings)

    (base,) = models
    require(not models[base].get("lora_adapter"), "The fallback model must be unadapted")
    alias = models[base]["model_alias"]
    require(alias == settings["openInline.model"], "oMLX alias differs from the VS Code default")
    routes = settings["openInline.languageModels"]
    require(routes["typescriptreact"] == routes["typescript"], "TSX should share the TypeScript profile")

    exposed = {
        f"{alias}:{profile['api_name']}": profile["settings"]["lora_adapter"]
        for profile in profiles[base].values() if profile["expose_as_model"]
    }
    require(set(exposed) == set(routes.values()), "oMLX profiles differ from the VS Code routes")
    for language, model in routes.items():
        name = "typescript" if language == "typescriptreact" else language
        require(exposed[model].lower().endswith(f"-{name}-fim-lora"), f"Wrong adapter for {language}")


def check_examples(pages):
    data = json.loads(Path("package.json").read_text(encoding="utf-8"))["contributes"]
    properties = data["configuration"]["properties"]
    schema = Draft7Validator({"type": "object", "properties": properties,
                              "additionalProperties": False, "minProperties": 1})
    check_omlx_profiles(schema)
    reference = pages[BASE + "configuration/reference/"]
    groups = [f"#{node['id']}" for node in reference.select("article h2[id]")]
    sidebar = [a["href"] for a in reference.select(".md-sidebar--secondary a[href]")]
    require(groups and groups == sidebar, "Settings navigation should list the groups once")
    headings = reference.select("article h3 code")
    documented = [heading.text for heading in headings]
    require(len(documented) == len(set(documented)), "Duplicate setting in the reference")
    require(set(documented) == properties.keys(),
            f"Settings differ from the manifest: {set(documented) ^ properties.keys()}")
    for heading in headings:
        description = heading.parent.find_next_sibling("p")
        require(description and description.get_text() == properties[heading.text]["description"],
                f"Rendered description differs from the manifest: {heading.text}")
        if message := properties[heading.text].get("deprecationMessage"):
            notice = description.find_next_sibling("p")
            require(notice and notice.get_text() == "Deprecated. " + message,
                    f"Missing deprecation notice for {heading.text}")
    rows = pages[BASE + "configuration/commands/"].select("article tbody tr")
    commands = [(row.select_one("code").text, row.select_one("td").get_text(strip=True))
                for row in rows]
    expected = [(command["command"], command["title"]) for command in data["commands"]]
    require(sorted(commands) == sorted(expected), "Command titles or IDs differ from the manifest")

    project = Draft7Validator(json.loads(Path("assets/openinline.schema.json").read_text(encoding="utf-8")))
    bindings = Draft7Validator({
        "type": "array", "minItems": 1,
        "items": {"type": "object", "required": ["key", "command"],
                  "properties": {"key": {"type": "string", "minLength": 1},
                                 "command": {"enum": [c["command"] for c in data["commands"]]},
                                 "when": {"type": "string"}},
                  "additionalProperties": False},
    })
    examples = 0
    for url, soup in pages.items():
        for block in soup.select("article .language-json code"):
            example = json.loads(block.get_text())
            validator = bindings if isinstance(example, list) else schema
            if isinstance(example, dict) and example.keys() & project.schema["properties"].keys():
                validator = project
            if validator is schema and isinstance(example, dict):
                for key in example:
                    require("deprecationMessage" not in properties.get(key, {}),
                            f"{url} recommends deprecated setting {key}")
            for error in validator.iter_errors(example):
                raise SystemExit(f"{url}: {error.message}")
            examples += 1
    require(examples, "No settings examples found")
    print(f"Verified {len(properties)} settings, {len(data['commands'])} commands and {examples} examples.")


def check_features(pages):
    url = BASE + "features/"
    require(any(urljoin(BASE, link["href"]) == url for link in pages[BASE].select("article a[href]")),
            "Homepage is missing the feature guide")
    require(url in Path("README.md").read_text(encoding="utf-8"), "README is missing the feature guide")

    guide = pages[url]
    targets = [link["href"] for link in guide.select("article .categories a[href]")]
    sections = guide.select("article .feature-list")
    anchors = ["#" + section["aria-labelledby"] for section in sections]
    require(targets == [*anchors, "#all-features"], "Feature categories must link to each group and All features")
    for section in sections:
        title = section.find("h2", id=section["aria-labelledby"], recursive=False)
        require(title and section.select_one("li"), "Feature category needs a heading and cards")
        require(not section.has_attr("hidden"), "All features should be readable without JavaScript")
    demos = guide.select("article .feature-demos .tabbed-block")
    cards = guide.select("article .feature-list li")
    require(demos and cards, "Feature demos or cards did not render")
    for item in demos + cards:
        require(item.select_one("p a[href]:not(:has(img))") and not item.select_one("pre"),
                f"Missing guide link or unrendered Markdown: {item.get_text(strip=True)[:60]}")
    for demo in demos:
        require(demo.select_one("img[src], video[src]"), "Feature demo is missing its media")


def check_performance(pages):
    for url, page in pages.items():
        if not url.startswith(BASE + "performance/"):
            continue
        archived = {"#" + node["id"] for node in page.select("article details [id]")}
        sidebar = {link["href"] for link in page.select(".md-sidebar--secondary a[href]")}
        require(not archived & sidebar, f"Archived headings in {url} navigation: {archived & sidebar}")

    markdown = pages[BASE + "performance/markdown/"]
    require(markdown.select_one('.md-sidebar--secondary a[href="#completion-examples"]'),
            "Current Markdown examples must be visible outside the archive")

    overview = pages[BASE + "performance/"]
    charts = overview.select("article .tabbed-block")
    labels = overview.select("article .tabbed-labels label")
    scales = {"Go": 107, "Java": 250, "Rust": 300, "TypeScript": 160, "Markdown": 72}
    require([label.get_text(strip=True) for label in labels] == list(scales),
            "Missing performance chart tabs")
    for (title, maximum), chart in zip(scales.items(), charts, strict=True):
        bars = chart.select("meter")
        require(bars and len(bars) == len(chart.select("tbody tr")),
                f"Missing benchmark bars for {title}")
        for bar in bars:
            value = float(bar["value"])
            require(0 <= value <= maximum and float(bar["max"]) == maximum,
                    f"Invalid chart scale for {title}")
            require(float(bar.parent.get_text(strip=True).split()[0]) == value,
                    f"Chart value differs from the label for {title}")

    dashboard_url = BASE + "performance/measure/"
    dashboard = pages[dashboard_url].select("article img[src]")
    require(any(urljoin(dashboard_url, img["src"]) == BASE + "assets/dashboard.png"
                for img in dashboard), "Missing performance dashboard screenshot")


def main():
    # Old bookmarks redirect to sections on the consolidated pages. Check their
    # fallback links too, but keep these static files out of search and navigation.
    redirects = {BASE + "performance/insights/", BASE + "performance/editor/"}
    pages = {}
    for file in SITE.rglob("*.html"):
        path = file.relative_to(SITE).as_posix().removesuffix("index.html")
        url = BASE + path
        soup = BeautifulSoup(file.read_text(encoding="utf-8"), "html.parser")
        pages[url] = soup
        if url in redirects:
            require(soup.select_one('meta[name="robots"][content="noindex"]') and soup.select_one("a[href]"),
                    f"Invalid redirect: {url}")
            continue
        if path == "404.html":
            continue
        require(len(soup.select("article h1")) == 1, f"{url} needs one page heading")
        require(soup.select_one('link[rel="canonical"]')["href"] == url, f"Bad canonical: {url}")
        edit = soup.select_one('a[rel="edit"]')["href"]
        require(edit.startswith(REPO) and Path(edit.removeprefix(REPO)).is_file(),
                f"Invalid edit target: {edit}")
        for image in soup.select("article img"):
            require(image.get("alt"), f"Missing image alternative: {url}")
        for video in soup.select("article video"):
            require(video.get("src") and video.has_attr("controls") and video.get("aria-label"),
                    f"Video needs a source, playback controls and an accessible name: {url}")
        require("```" not in soup.article.get_text(), f"Unrendered code fence: {url}")

    require(redirects <= pages.keys(), "Missing performance redirects")
    content = pages.keys() - {BASE + "404.html"} - redirects
    sitemap = ElementTree.parse(SITE / "sitemap.xml")
    require({loc.text for loc in sitemap.findall(".//{*}loc")} == content, "Sitemap mismatch")
    search = json.loads((SITE / "search/search_index.json").read_text(encoding="utf-8"))
    indexed = {BASE + entry["location"].split("#")[0] for entry in search["docs"]}
    require(indexed == content, f"Search index mismatch: {indexed ^ content}")
    nav = {urljoin(BASE, a["href"]) for a in pages[BASE].select(".md-nav a[href]")}
    require(content <= nav, f"Missing from navigation: {content - nav}")
    check_features(pages)
    check_performance(pages)
    check_examples(pages)
    print(f"Checked {len(content)} pages and {check_links(pages)} local references.")


if __name__ == "__main__":
    main()
