# Preview release checklist

## Before tagging

- Confirm the publisher, repository, homepage and issue tracker in `package.json`. Verify that README links and screenshots render on GitHub and in VS Code.
- Check that the changelog matches the manifest version. Review the diff, packaged files and Git history for secrets and personal information.
- Run the [build and editor tests](CONTRIBUTING.md#build-and-test). Check a live completion, including whitespace, Tab acceptance and Undo.
- Confirm that CI passes on Linux, macOS and Windows, including the minimum supported VS Code version on Linux. Verify that private vulnerability reporting is available.

## Prepare the release

1. Create an annotated or signed tag on the reviewed commit using `v` followed by the manifest version, for example `v0.1.0`. Push the tag.
2. The [release workflow](.github/workflows/release.yml) runs the [CI checks](.github/workflows/ci.yml), verifies the tag and checksum, and creates a draft GitHub prerelease with the tested VSIX and SHA-256 file.
3. Review the notes and download both attachments. Verify them in the same directory with `shasum -a 256 -c openinline.vsix.sha256` on macOS or `sha256sum -c openinline.vsix.sha256` on Linux.
4. After approval, publish the GitHub prerelease and upload the same VSIX as a Marketplace prerelease. Verify installation in a clean profile and retain the previous package for rollback.
