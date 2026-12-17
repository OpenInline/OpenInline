# Work on the documentation

The site lives in this repository. Use Python 3.12 in a separate environment at the repository root. Extension builds use npm independently.

## Build and preview

```sh
python3.12 -m venv .venv-docs
source .venv-docs/bin/activate
python -m pip install -r requirements-docs.txt
python -m pip check
mkdocs build --strict
python docs-tools/check.py
mkdocs serve --dev-addr 127.0.0.1:8766
```

On Windows use `py -3.12 -m venv .venv-docs` and `.venv-docs\Scripts\Activate.ps1` in PowerShell. Choose another free loopback port if needed. Open the address printed by MkDocs. Stop your preview with ++ctrl+c++. Restart it after changing hooks or imported repository files. Keep `site/` out of Git.

## Update a page

- Edit Markdown under `docs/` and register new pages in `mkdocs.yml`. When moving a section, update internal links and keep published bookmarks working. Use relative links to Markdown files and descriptive image alternatives.
- `docs-tools/reference.py` imports root policies, release and contribution documents, the changelog and selected images. Edit those originals. The settings reference reads `package.json` during each build. Assign a new setting to one group in `docs-tools/reference.py`. Keep settings and keyboard shortcut examples in fenced `json` blocks.
- The checker validates site links, including links from both READMEs, plus navigation, assets, canonical URLs, the sitemap, search entries, setting descriptions and JSON examples. Review wording against the runtime when settings change.

### Publish performance results

- Update the relevant [topic page](../performance/index.md) and link to committed measurements. Keep release numbers out of the navigation. Identify the extension build, model revision, server, hardware, sample sizes and timing boundaries next to the results.
- Separate editor callbacks from direct requests and cached hits. Distinguish reference matches, passing alternatives and reviewer judgments. Report uncertainty and relevant regressions.
- Replace a pending note only when the comparison is complete. Update the overview charts, README and setup recommendations together. Preserve older studies that still explain a setting. Move superseded tables into a dated section of [Historical benchmarks](../performance/results.md) with the original scoring rules and source links.
- Preserve published URLs and heading IDs. Run `npm test` to check results against the records and the strict site checks above to verify links and charts.

The site uses [Material for MkDocs](https://squidfunk.github.io/mkdocs-material/) with system fonts and local search. Review the theme and MkDocs 1.x before [maintenance ends on May 5, 2027](https://squidfunk.github.io/mkdocs-material/contributing/). Recreate the environment and run the checks after changing dependency versions.

## Maintain GitHub Pages

GitHub Actions deploys the site to [docs.openinline.dev](https://docs.openinline.dev/). If the address changes, update **Settings → Pages**, DNS, `docs/CNAME`, `site_url` in `mkdocs.yml` and the expected URL in `docs-tools/check.py`. Update the extension homepage and links to the site throughout the repository. Keep HTTPS enforced and restrict the `github-pages` environment to `main`. Check the home page and a nested page after deployment.

The [documentation workflow](https://github.com/OpenInline/OpenInline/blob/main/.github/workflows/docs.yml) checks relevant pull requests with read-only access. A relevant push to `main` or a manual run on `main` builds and uploads the site. Only the deployment job gets Pages write and OIDC permissions.

If the site is stale, inspect the build and deployment logs. Use **Actions → Documentation → Run workflow** on `main` to retry. Extension releases and Marketplace publishing run separately.
