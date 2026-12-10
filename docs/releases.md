# Releases

[Download a preview from GitHub Releases](https://github.com/nick-rose-gh/OpenInline/releases) or [install from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline). Read the [changelog](CHANGELOG.md) for behavior changes.

## Verify a downloaded VSIX

Download `openinline.vsix` and `openinline.vsix.sha256` from the same release into one directory. Check the digest before installation.

**macOS**

```sh
shasum -a 256 -c openinline.vsix.sha256
```

**Linux**

```sh
sha256sum -c openinline.vsix.sha256
```

If the check fails, stop and verify the release and both downloads. If it succeeds, use **Extensions: Install from VSIX…** in VS Code.

A GitHub prerelease and a Marketplace preview are separate publication steps. Maintainers can follow the [release checklist](RELEASING.md).
