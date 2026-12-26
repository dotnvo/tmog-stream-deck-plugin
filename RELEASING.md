# Release a Stream Deck plugin update

## Build and test

1. Make the change and increment the four-part version in the plugin manifest. Keep the plugin and action UUIDs stable so existing keys continue to work.
2. Push or merge the commit to `main`. In **Actions → Build Stream Deck plugin**, open the successful run for that commit and download its `.streamDeckPlugin` artifact. Save the run ID from the end of the URL.
3. Install that artifact over the previous version on both Windows PCs. Check that the existing keys survive the update, the readings respond to activity, and changed keys open the matching TMOG views when TMOG is closed or minimized. Check that readings are still visible when TMOG is closed. If a check fails, fix it and test the artifact from the new build.

## Promote the tested installer

Open **Actions → Promote tested installer → Run workflow** from `main`. Enter the build run ID. Leave **publish** unchecked for a verification-only run, or check it once you're ready to publish.

The workflow verifies that the installer came from a successful build on `main`, checks its SHA-256 digest, and reads the version from the packaged manifest. Publishing creates a GitHub release at the tested commit and attaches the verified file as-is. An already published version is preserved.

The version-tag workflow is still available as an alternative. A tag rebuilds the installer. Use promotion when you want the exact file you already tested.

## Submit to Elgato

For the first listing, choose **Create product → Stream Deck plugin** in [Maker Console](https://maker.elgato.com/). After that, open the product and choose **Versions → Create version**.

- Check the product against [Elgato's plugin guidelines](https://docs.elgato.com/guidelines/stream-deck/plugins/). The build runs Elgato's validation and packaging, so you can download the tested installer from GitHub Releases and upload that file directly.
- Maker Console applies DRM after upload. To test that distribution, leave automatic publishing off and try the protected download from the product's Versions tab. The plugin uses the official Node SDK and sets `SDKVersion` to 3 to opt in. See [Elgato's DRM testing instructions](https://docs.elgato.com/streamdeck/sdk/introduction/distribution/#testing-with-drm).
- Add release notes describing what changed and submit the package for review.
- Leave automatic publishing unchecked if you want to choose the go-live date after approval.

See [Elgato's version management guide](https://docs.elgato.com/maker-console/managing-products/) for the current submission steps.

## Reuse this for another Stream Deck plugin

Use a separate repo and give the plugin its own UUID and action UUIDs. Copy the build workflow, promotion workflow, and this guide. In the build script and build workflow, replace the TMOG directory and product-specific names and make sure the package name ends in `-<version>.streamDeckPlugin`. The promotion workflow reads the version from the package, so it works without TMOG-specific settings.
