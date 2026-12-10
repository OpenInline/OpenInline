# Preview release checklist

## Before tagging

- Confirm the publisher, repository, homepage and issue tracker in `package.json`. Verify that README links and screenshots render on GitHub and in VS Code. Check the [documentation build](https://docs.openinline.dev/development/documentation/) and confirm that setup instructions match the preview.
- Check that the changelog matches the manifest version. Review the diff, packaged files and Git history for secrets and personal information.
- Run the [build and editor tests](CONTRIBUTING.md#build-and-test). Check a live completion, including whitespace, Tab acceptance and Undo.
- Confirm that CI passes on Linux, macOS and Windows, including the minimum supported VS Code version on Linux. Verify that private vulnerability reporting is available.

## Prepare the release

1. Create an annotated or signed tag on the reviewed commit using `v` followed by the manifest version, for example `v0.1.0`. Push the tag.
2. The [release workflow](.github/workflows/release.yml) runs the [CI checks](.github/workflows/ci.yml), verifies the tag and checksum, and creates a draft GitHub prerelease with the tested VSIX and SHA-256 file.
3. Review the notes and download both attachments. Verify them in the same directory with `shasum -a 256 -c openinline.vsix.sha256` on macOS or `sha256sum -c openinline.vsix.sha256` on Linux.
4. After review, publish the GitHub prerelease. This does not publish to the Marketplace.

## Verify and publish to the Marketplace

The manual [Marketplace workflow](.github/workflows/publish.yml) runs on `main` in the `marketplace` environment. Restrict that environment to `main` and configure a required reviewer. The publisher's [Trusted Publishing policy](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-with-github-actions-and-trusted-publishing) must match the GitHub owner, repository, workflow filename `publish.yml` and environment name.

1. In **Actions → Publish Marketplace preview → Run workflow**, select `main`. Enter the published tag and the 64-character SHA-256 of the reviewed VSIX.
2. Choose `verify` to check the release, package and Marketplace token exchange without uploading. Approve the environment request if prompted.
3. When ready to publish, start a separate run with the same inputs and choose `publish`. Review the tag and digest before approving the deployment. The upload requires a recorded approval for that run.
4. After Marketplace validation, verify installation in a clean profile and retain the previous package for rollback.
