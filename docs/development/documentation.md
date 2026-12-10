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
mkdocs serve --dev-addr 127.0.0.1:8765
```

On Windows use `py -3.12 -m venv .venv-docs` and `.venv-docs\Scripts\Activate.ps1` in PowerShell. Choose another free loopback port if needed. Open the address printed by MkDocs. Stop your preview with ++ctrl+c++. Restart it after changing hooks or imported repository files. Keep `site/` out of Git.

## Update a page

- Edit Markdown under `docs/` and register new pages in `mkdocs.yml`. Use relative links to Markdown files and descriptive image alternatives.
- `docs-tools/reference.py` imports root policies, release and contribution documents, the changelog and selected images. Edit those originals. The settings reference reads `package.json` during each build. Keep settings examples in fenced `json` blocks.
- The checker validates rendered links and fragments, assets, navigation coverage, canonical URLs, sitemap, search entries and configuration examples. Review wording against the runtime when settings change.
- Add new [performance results](../performance/results.md) under their implementation version with links to committed records. Preserve the original timing boundaries and avoid mixing results across releases.

The site uses [Material for MkDocs](https://squidfunk.github.io/mkdocs-material/) with system fonts and local search. Check [upstream maintenance](https://squidfunk.github.io/mkdocs-material/contributing/) before upgrading. Review the theme and MkDocs 1.x together before Material’s scheduled support end on May 5, 2027. Recreate the environment and run the checks after updating pins.

## Enable GitHub Pages

A maintainer with repository administration access should complete setup before the first production run.

1. In **Settings → Pages**, choose **GitHub Actions** as the build and deployment source.
2. Set the custom domain to `docs.openinline.dev` and save it. DNS is already configured. With a custom Actions workflow the domain is set in Pages settings. No generated branch or CNAME file is needed.
3. Restrict the **github-pages** environment to `main` under **Settings → Environments**. Add any required deployment reviewers.
4. Enable **Enforce HTTPS** when the certificate is available. Verify the root and a nested page over HTTPS after deployment.

## Deployment flow

The [documentation workflow](https://github.com/nick-rose-gh/OpenInline/blob/main/.github/workflows/docs.yml) validates relevant pull requests with read-only repository access. A relevant push to `main` or a manual run on `main` builds and uploads the static Pages artifact. Only the deployment job receives Pages write and OIDC permissions. Runs on other branches validate only.

Use **Actions → Documentation → Run workflow** on `main` for an approved retry. Check the artifact and deployment logs if the site is stale. If Pages setup is incomplete, finish configuration before retrying. Extension release tags and Marketplace publishing are independent.
