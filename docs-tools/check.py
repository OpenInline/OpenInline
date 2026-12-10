"""Check a clean strict MkDocs build from the repository root, without network access."""
import json
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree

from bs4 import BeautifulSoup
from jsonschema import Draft7Validator

BASE = "https://docs.openinline.dev/"
SITE = Path("site")
REPO = "https://github.com/nick-rose-gh/OpenInline/edit/main/"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def check_links(pages):
    count = 0
    for url, soup in pages.items():
        for node in soup.select("[href], [src]"):
            link = node.get("href", node.get("src"))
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
    return count


def check_examples(pages):
    data = json.loads(Path("package.json").read_text(encoding="utf-8"))["contributes"]
    properties = data["configuration"]["properties"]
    schema = Draft7Validator({"type": "object", "properties": properties,
                              "additionalProperties": False, "minProperties": 1})
    headings = pages[BASE + "configuration/reference/"].select("article h2 code")
    require({h.text for h in headings} == properties.keys(), "Incomplete settings reference")
    for heading in headings:
        description = heading.parent.find_next_sibling("p")
        require(description and description.get_text() == properties[heading.text]["description"],
                f"Rendered description differs from the manifest: {heading.text}")
    commands = pages[BASE + "configuration/"].article.get_text()
    for command in data["commands"]:
        require(command["command"] in commands and command["title"] in commands,
                f"Missing command: {command['command']}")

    examples = 0
    for url, soup in pages.items():
        for block in soup.select("article .language-json code"):
            example = json.loads(block.get_text())
            for error in schema.iter_errors(example):
                raise SystemExit(f"{url}: {error.message}")
            examples += 1
    require(examples, "No settings examples found")
    print(f"Verified {len(properties)} settings, {len(data['commands'])} commands and {examples} examples.")


def main():
    pages = {}
    for file in SITE.rglob("*.html"):
        path = file.relative_to(SITE).as_posix().removesuffix("index.html")
        url = BASE + path
        soup = BeautifulSoup(file.read_text(encoding="utf-8"), "html.parser")
        pages[url] = soup
        if path == "404.html":
            continue
        require(len(soup.select("article h1")) == 1, f"{url} needs one page heading")
        require(soup.select_one('link[rel="canonical"]')["href"] == url, f"Bad canonical: {url}")
        edit = soup.select_one('a[rel="edit"]')["href"]
        require(edit.startswith(REPO) and Path(edit.removeprefix(REPO)).is_file(),
                f"Invalid edit target: {edit}")
        for image in soup.select("article img"):
            require(image.get("alt"), f"Missing image alternative: {url}")
        require("```" not in soup.article.get_text(), f"Unrendered code fence: {url}")

    content = pages.keys() - {BASE + "404.html"}
    sitemap = ElementTree.parse(SITE / "sitemap.xml")
    require({loc.text for loc in sitemap.findall(".//{*}loc")} == content, "Sitemap mismatch")
    search = json.loads((SITE / "search/search_index.json").read_text(encoding="utf-8"))
    indexed = {BASE + entry["location"].split("#")[0] for entry in search["docs"]}
    require(indexed == content, f"Search index mismatch: {indexed ^ content}")
    nav = {urljoin(BASE, a["href"]) for a in pages[BASE].select(".md-nav a[href]")}
    require(content <= nav, f"Missing from navigation: {content - nav}")
    check_examples(pages)
    print(f"Checked {len(content)} pages and {check_links(pages)} local references.")


if __name__ == "__main__":
    main()
