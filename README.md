# TMOG Performance for Stream Deck

An independent Windows Stream Deck plugin. Each key shows a live reading. Press it to bring Task Manager TMOG forward and open the corresponding Performance view.

**Credit:** [Task Manager TMOG](https://www.tmog.org/) was created by **Dave Plummer**, the original author of Windows Task Manager. TMOG provides the desktop software and Performance views used by this integration. Install it separately from its official site.

## Why use it?

- **Go from a reading to the detail view in one press.** See a spike on the key, then press it to open that resource's Performance view in TMOG. For example, the Network key takes you directly from the RX and TX graph to Network.
- **Keep your window and your context.** A press brings forward the existing TMOG window, restores it if minimized, or starts TMOG if closed.
- **See the trend while you work.** The keys sample Windows locally and show live values with about a minute of history. Readings continue when TMOG is closed.
- **Pick the gauges you use.** Each metric is a separate Stream Deck action, so you can put your most useful keys wherever they fit on your deck.

| Key | Live reading | Opens in TMOG |
| --- | --- | --- |
| CPU | Total CPU utilization | CPU |
| Memory | Physical memory in use | Memory |
| GPU | Busiest GPU engine reported by Windows | First GPU listed in Performance |
| Network | Combined receive and send rates for active Ethernet and Wi-Fi adapters | Network |
| Disk | Active time for the physical disk containing the Windows system drive | That disk |

A dash means the metric hasn't returned a recent sample. The GPU key is intended for single-GPU systems in this beta. It can report the busiest engine across adapters on a multi-GPU PC, while the key press opens the first GPU in TMOG. Device selection is a future improvement.

## Install on Windows

1. Install Task Manager TMOG and Elgato Stream Deck. Use Stream Deck 7.1 or later.
2. Install the plugin from Elgato Marketplace. For SDK 3 builds under review, install the processed test package downloaded from the product's **Versions** tab in Maker Console.
3. In the Stream Deck action list, look for **TMOG Performance** and drag the keys you want onto your deck.

This beta has been developed against TMOG's English Windows interface. The launcher looks for the standard per-user and all-users installations and can also use an already open TMOG window. Windows Performance Counters supply GPU and disk readings where supported.

## Build an update

Development requires Windows, PowerShell, and Node.js 24 or later with npm on your PATH. The build installs the locked dependencies, bundles the official Elgato SDK with the plugin, then uses Elgato's CLI to validate and package the installer. The installer runs with the Node.js runtime that comes with Stream Deck.

1. Edit the plugin under `com.local.tmogmonitor.sdPlugin/`.
2. Increment the four-part `Version` in `manifest.json` for each build you plan to install over a previous build. Keep the plugin and action UUIDs stable so existing keys continue to work.
3. From the repo root, build the installer:

   ```powershell
   .\build.ps1
   ```

4. The resulting package in `dist/` is the Maker Console upload. For a local test of Marketplace protection, download the processed package using the [DRM testing steps](RELEASING.md#submit-to-elgato).
5. Check that the keys show current readings. Press each new or changed key with TMOG closed, open, and minimized. For Disk, confirm the graph and the selected page both refer to the disk containing the Windows system drive. Test the package on a second PC before sharing it more widely.

### Build on GitHub

The [build workflow](.github/workflows/build.yml) runs on pull requests and pushes to main. You can also start it manually from the Actions tab. It runs the same build script on a Windows runner and uploads the installer to the run's Artifacts section.

Download the installer from the successful run and try it on a Windows PC with Stream Deck and TMOG before attaching it to a release.

### Where to edit

- `manifest.json` defines the actions, names, and version.
- `src/plugin.ts` handles Stream Deck events through the Elgato SDK, manages samplers, and draws the charts.
- `Measure-*.ps1` scripts supply the Windows readings. CPU and memory use Node's OS counters directly.
- `Open-TmogPerformance.ps1` opens or focuses TMOG and selects the Performance view.

To investigate a blank key or a failed press, check `tmog-monitor.log` and `TMOG-last-run.txt` in the local log directory:

```text
%LOCALAPPDATA%\dotnvo\TMOG Performance
```

## Set up the GitHub remote

Create an empty repository on GitHub, then run these commands from the local repo. Replace the URL with the one GitHub gives you:

```powershell
git remote add origin https://github.com/YOUR-ACCOUNT/YOUR-REPO.git
git push -u origin main
```

## Publish an installer

To publish the exact installer you tried on your test PCs, use **Promote tested installer**. See the [release guide](RELEASING.md) for the full GitHub and Maker Console process.

Builds on pull requests and main publish a temporary artifact for testing. To publish a permanent installer to [GitHub Releases](https://github.com/dotnvo/tmog-stream-deck-plugin/releases), push a tag that matches the four-part version in the plugin manifest. For example:

```powershell
git tag -a v1.2.0.0 -m "TMOG Performance v1.2.0.0"
git push origin v1.2.0.0
```

Actions checks that the tag matches the manifest, builds the installer, and attaches the same file to the GitHub release. For each new release, update and commit the manifest version before creating the tag.
