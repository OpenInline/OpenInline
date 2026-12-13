# Preview release checklist

## Choose a version

During [initial development](https://semver.org/#spec-item-4), use `0.MINOR.PATCH`. Bump the patch for compatible fixes and performance improvements, and the minor for new features or breaking changes. For example, a fix after `0.2.0` becomes `0.2.1`. A new feature starts `0.3.0`. Call out changes to settings, commands or server requirements in the changelog.

Use a unique, increasing numeric version for every Marketplace upload. The [Marketplace preview flag](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#pre-release-extensions) identifies the channel. Suffixes such as `-beta.1` are unsupported. When moving to stable, choose a higher version than the last preview.

## Before tagging

- Confirm the publisher, repository, homepage and issue tracker in `package.json`. Verify that README links and screenshots render on GitHub and in VS Code. Check the [documentation build](https://docs.openinline.dev/development/documentation/) and confirm that setup instructions match the preview.
- Update `package.json`, `package-lock.json` and the changelog together. Review the diff, packaged files and Git history for secrets and personal information.
- Run the [build and editor tests](CONTRIBUTING.md#build-and-test). Check a live completion, including whitespace, Tab acceptance and Undo.
- Confirm that CI passes on Linux, macOS and Windows, including the minimum supported VS Code version on Linux. Verify that private vulnerability reporting is available.
- Run `node scripts/marketplace-stats.cjs` once before tagging. It records the UTC time, proposed tag, currently listed version, installs, updates and downloads in `~/.local/state/openinline/marketplace/stats.jsonl`. Keep this history local. These aggregate counts can include our own checks and cannot identify individual users.

## Prepare the release

1. Create an annotated or signed tag on the reviewed commit using `v` followed by the manifest version, for example `v0.1.0`. Push the tag.
2. The [release workflow](.github/workflows/release.yml) runs the [CI checks](.github/workflows/ci.yml), verifies the tag and checksum, and creates a draft GitHub prerelease with the tested VSIX and SHA-256 file.
3. Review the notes and download both attachments. Verify them in the same directory with `shasum -a 256 -c openinline.vsix.sha256` on macOS or `sha256sum -c openinline.vsix.sha256` on Linux.
4. After review, publish the GitHub prerelease. This does not publish to the Marketplace.

## Publish to the Marketplace

The [Marketplace workflow](.github/workflows/publish.yml) runs manually on `main`. Keep the `marketplace` environment restricted to `main` with a required reviewer. The publisher’s [Trusted Publishing policy](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#secure-automated-publishing-to-visual-studio-marketplace) must match the GitHub owner, repository, workflow filename `publish.yml` and environment name.

1. In **Actions → Publish Marketplace preview → Run workflow**, select `main`. Enter the published tag and the reviewed VSIX’s 64-character lowercase SHA-256 digest.
2. The read-only `validate` job checks the GitHub prerelease, checksum, publisher, extension name, version and preview flag. It uses no Marketplace credentials. A failed check stops the run before approval.
3. Compare the tag and digest in the job summary with the reviewed package. Approve the `marketplace` deployment once. The `publish` job checks the approval record, downloads the VSIX again and repeats the checks before authenticating and uploading the preview.
4. Wait for the [Marketplace listing](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline) to show the released version. [Verify the update](#verify-the-marketplace-update) and keep the previous package for rollback.

## Verify the Marketplace update

Use the [editor tests](CONTRIBUTING.md#editor-tests) for clean installs from the local VSIX. For Marketplace checks, reuse the same dedicated VS Code profile and extension directory across releases. Keep automatic extension updates off in this profile.

Run this from the released checkout on macOS or Linux. It skips the download if the expected version is already installed.

```sh
state="$HOME/.local/state/openinline/marketplace"
marketplace_code() {
  code --user-data-dir="$state/profile" --extensions-dir="$state/extensions" \
    --disable-telemetry --use-inmemory-secretstorage --password-store=basic "$@"
}
version=$(node -p 'require("./package.json").version') &&
installed=$(marketplace_code --list-extensions --show-versions) &&
if ! printf '%s\n' "$installed" | grep -Fxi "nick-rose-gh.openinline@$version"; then
  marketplace_code --install-extension nick-rose-gh.openinline --pre-release --force &&
    marketplace_code --list-extensions --show-versions | grep -Fxi "nick-rose-gh.openinline@$version"
fi
```

The final line should show `nick-rose-gh.openinline@` followed by the released version. If the version check fails, check the listing and CLI output before retrying. Keep the profile for the next release.
