# Preview release checklist

## Before publishing the repository

1. Confirm the intended owner and repository slug. URLs in package.json target `nick-rose-gh/openinline`. Confirm access, set the remote only after signing in and verify links on the main branch.
2. Check author and committer addresses with `git log --format='%an <%ae> | %cn <%ce>'` privately. Resolve any personal email exposure before pushing or tagging. Rewriting history requires explicit approval. Review staged files and history for secrets and local paths.
3. Confirm the Marketplace publisher. The manifest's current publisher is provisional. Before changing it, update the test installation ID and retest the VSIX. A changed extension identity needs fresh SecretStorage keys. Verify ownership of the name and artwork.
4. Enable private vulnerability reporting, review issue forms, set repository protections, and require green checks on supported platforms. Confirm links and screenshots render on GitHub and in an installed extension.

## Build and review

Run the [contributor checks](CONTRIBUTING.md), confirm the manifest version and changelog agree, and verify the minimum and current editor versions. Exercise a real Windows desktop or the Windows CI job before release. Run a target-server benchmark and inspect exact inserted whitespace. Recheck documentation and all model license links. Do not bundle weights.

After approval, create a signed or annotated tag matching `v` plus the package version on the reviewed commit. For this preview the expected tag is `v0.1.0`. Pushing the tag triggers the release workflow. It requires every editor job to succeed, checks the tag and checksum, and creates a **draft prerelease**. Inspect both attachments and the generated notes. On macOS use `shasum -a 256 -c openinline.vsix.sha256` in the download folder. Release publication requires separate review.

The workflow does not publish to the VS Code Marketplace. For an approved preview, use the verified prerelease VSIX with the confirmed publisher's Marketplace account. Verify listing metadata, install from a clean profile and check update and rollback behavior. Retain the last working VSIX. Automated Marketplace credentials are outside this workflow.

## Local preview verification · 2026-12-09

| Check | Observed result |
|---|---|
| macOS ARM64, Node 22.16 | 34/34 automated tests, formatting, TypeScript build, preview packaging and archive verification passed. Native power detection returned AC. |
| Linux ARM64, Node 22 Debian container | Clean lockfile installation, formatting, 34/34 tests, build and package verification passed. |
| VS Code 1.96.0 and 1.148.0 on macOS | The isolated VSIX suite passed. The 1.148.0 tests also accepted a real suggestion from stock oMLX BF16 and llama.cpp Q8_0 and reversed it with Undo. |
| VS Code 1.150.0 on Linux ARM64 | The same VSIX passed the installed editor suite under Xvfb with external networking disabled. |
| Standard inference | Seven configurations, 252 measured requests, no transport failures. See the [quality and latency breakdown](benchmarks/README.md). |
| Release preparation | actionlint 1.7.9 passed both workflows, both issue forms parsed, and npm audit reported zero advisories at check time. |

The Windows power parser and simulated power transitions have unit coverage. Physical battery transitions and remote HTTPS transmission were simulated. No private source was sent to a remote inference service. Windows VS Code and the hosted workflows await the authenticated CI run. The publisher is unverified. GitHub-hosted documentation and screenshot links in the packaged listing require the repository to be available.
