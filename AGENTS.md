# TMOG Performance agent guide

## Project boundaries

- This is an independent Windows Stream Deck plugin for Task Manager TMOG. Credit Dave Plummer as the creator of Task Manager TMOG. The desktop app is installed separately.
- Keep `com.local.tmogmonitor` and the existing action UUIDs stable across release updates so assigned keys retain their bindings. Use separate plugin and action UUIDs for a disposable side-by-side developer copy.
- Keep the live readings independent of TMOG and preserve each key's press behavior. When TMOG is already open, bring the existing window forward at its current size. Restore it if minimized, or launch it if closed. Open the matching Performance view. The navigation currently targets the English Windows interface.
- CPU and memory use Node's OS APIs. GPU, network, and disk use Windows PowerShell workers. Disk measures the physical disk that contains the Windows system drive. The GPU reading can reflect activity across adapters while the key opens the first GPU in TMOG. See the metric definitions in [README.md](README.md).

## Build and test

- Edit `src/plugin.ts`, the manifest, and the PowerShell scripts under `com.local.tmogmonitor.sdPlugin/`. Run `./build.ps1` on Windows with Node.js 24 or later. It installs locked npm dependencies, bundles the official Elgato SDK, checks JavaScript and PowerShell syntax, and invokes Elgato's CLI to validate and pack into `dist/`.
- Check every affected key for a changing reading under activity and a press that selects the matching view. A static icon, a successful action trigger, or a connected process alone does not confirm live data. An unavailable sample should display a dash. Check that the Disk graph and destination refer to the same disk.
- For rapid testing, compile and link a separate SDK 3 development copy using Elgato's `streamdeck dev`, `link`, and `restart` commands. A different UUID and different action UUIDs let it coexist with the installed version. Use a spare profile or virtual deck, unlink the copy afterward, and restore the previous developer mode setting. See [Elgato's link command](https://docs.elgato.com/streamdeck/cli/commands/link/).
- For stale keys after a failed installation, check whether the installed plugin process exited. Stream Deck's logs are under `%APPDATA%\Elgato\StreamDeck\logs`. SDK 3 logs `tmog-monitor.log` and `TMOG-last-run.txt` are under `%LOCALAPPDATA%\dotnvo\TMOG Performance`. Older builds may write into the installed plugin folder. Restart the affected plugin in Stream Deck, then check for reconnect, fresh counter readings, and changing charts before changing any key assignments.
- Before release, verify an installer upgrade over the previous version. Confirm the existing keys survive, the gauges update with TMOG closed, and pressing a key works with TMOG closed, open, and minimized. Include a second Windows PC when available.

## Release and Marketplace

- Follow [RELEASING.md](RELEASING.md). Use a four-part manifest version and identify the exact commit and successful GitHub Actions run under test. A push to `main` produces a build artifact. A version tag can start a new build and publication. Prefer the promotion workflow to publish the same GitHub artifact that was tested.
- For Marketplace, use the official Node SDK and manifest `SDKVersion: 3`. Keep the declared Stream Deck minimum aligned with the plugin's runtime requirements. Keep runtime writes outside the installed plugin directory. Maker Console applies DRM after upload.
- Track linked-source testing, the packed Windows build, and installation of the Maker Console processed download as separate checks. If the direct SDK 3 package is rejected by Stream Deck, use Elgato's documented linked-source workflow for development and test the processed package through the Versions tab with automatic publishing disabled. Record installer errors without guessing the cause.
- Keep listing media in [marketplace/media/](marketplace/media/README.md), outside the bundled plugin. Store generated installers in Actions or GitHub Releases. Keep local logs and captures with private information out of Git.
- A Maker Console draft still needs to be submitted. Elgato reviews each version once it reaches **Pending review**. With automatic publishing disabled, manually release the version after approval and after checking the processed installer.
