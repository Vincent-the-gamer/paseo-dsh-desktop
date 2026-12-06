# paseo-dsh-desktop

Run **DeepSeek Harness** (`dsh`) sessions inside Paseo on the **`desktop` profile the DeepSeek
Harness desktop application already owns**. The provider inherits the desktop app's model routes,
credentials, skills, MCP servers, permission presets and `AGENTS.md` rules; there is no empty
profile to configure and no API key to enter a second time.

**English** · [简体中文](./README.zh-CN.md)

## What it provides

| Surface | What it does |
|---|---|
| **Provider** | Adds **DeepSeek Harness (native)** to Paseo's model picker. The catalog is the desktop profile's real providers, models and per-model reasoning efforts. |
| **Sessions** | One Paseo session maps to one DSH session on `desktop`. Slash commands and user-invocable skills appear in Paseo's `/` menu; images can be attached; prompts can be steered while a turn runs; sessions survive restarts, import, subagent following and rewind. |
| **Timeline** | Native Paseo rows for DSH tool calls, reasoning and per-turn stream statistics (first token, tokens/second, tool time, context usage), with display settings for spacing and command-block height. |
| **DSH Plugins** | Bundle inventory for the desktop profile: enable/disable, install/update/remove through `dsh plugin`, preflight checks and rollback. |
| **DSH Plugin Market** | A native market inside Paseo. It reads the DSH market's served catalog (or the npm catalog), supports search, categories and pagination, and has an **Installed** tab with enable/disable, update, remove, GitHub and homepage links. No DSH process is started. |
| **DSH Settings** | Opens the **real DSH settings UI** in Paseo's in-app browser. Models, IM, skins, computer use and every plugin page look exactly like the desktop app. The Host is temporary, sends no prompt and can be stopped from the screen. |

## Requirements

| | |
|---|---|
| OS | **Windows** (a directory containing `DeepSeek Harness.exe` and `resources\app.asar`) or **macOS** (the `DeepSeek Harness.app` bundle in `/Applications` or `~/Applications`). |
| Paseo | **>= 0.16.0**, with the `paseo` CLI on `PATH`. |
| DeepSeek Harness | Desktop app installed and **launched at least once**, so `%USERPROFILE%\.dsh\profiles\desktop` (`~/.dsh/profiles/desktop`) exists and contains the profile. |
| Network | Only for installing/updating plugins (npm or the market catalog). Paseo sessions use whatever provider routes the DSH profile already uses. |

The desktop profile is owned by the Electron application; this plugin never creates a second
profile.

## Install

### From a local checkout

```bash
paseo plugin install <path-to-this-repository>/paseo-plugin
# paseo plugin add is an alias
```

Paseo asks you to accept *"Plugins are trusted, unsandboxed code..."*. That is expected: plugins
run inside the Paseo daemon without a sandbox. Accept it once you trust the source.

### From a Git or registry source

If the repository is published to a Paseo registry, install that registry reference instead. For a
Git source, point Paseo at the repository and install the `paseo-plugin` directory.

### Install with an agent

Copy the prompt below into a coding agent (Claude Code, Codex, Zed, Cursor, ...) that can run shell
commands on the target machine. Replace `<repository>` with this repository's local path or Git URL.

````text
Install the paseo-dsh-desktop Paseo plugin for me.

Repository: <repository>
Plugin directory: <repository>/paseo-plugin

1. Check the prerequisites:
   - This machine runs Windows or macOS. If not, stop and say so.
   - `paseo --version` works and reports >= 0.16.0.
   - The DeepSeek Harness desktop app is installed and has been launched at least once, so
     %USERPROFILE%\.dsh\profiles\desktop\package.json (~/.dsh/profiles/desktop/package.json)
     exists.
   If a check fails, report which one and stop. Do not install a different Paseo, and do not
   hand-create the desktop profile.

2. Install: paseo plugin install <repository>/paseo-plugin
   The "Plugins are trusted, unsandboxed code" prompt is expected; accept it.

3. Verify:
   - `paseo plugin ls` lists the plugin id `dsh-paseo-desktop`.
   - `paseo plugin logs dsh-paseo-desktop` shows a line like
     `[dsh-paseo] desktop profile "desktop" at ...` and no line containing `could not provision`.

4. If the log says the desktop app was not found, find the directory that contains
   `DeepSeek Harness.exe` on Windows (usually %LOCALAPPDATA%\Programs\DeepSeek Harness) or the
   `/Applications/DeepSeek Harness.app` bundle on macOS, set DSH_DESKTOP_HOME to it for the Paseo
   daemon, run `paseo plugin reload dsh-paseo-desktop`, then repeat step 3.

5. Do not hand-edit %USERPROFILE%\.dsh\profiles\desktop\package.json, cordis.yml or
   cordis.patch.yml. This plugin provisions its bridge under
   %USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\, and the Plugins/Market
   screens change bundles through `dsh plugin` (or the same locked manifest edit DSH uses).
   If provisioning fails, report the error instead of patching those files by hand.

6. Report back: the commands you ran, the `paseo plugin ls` line for this plugin, the provisioning
   log line, and what I should do next (open Paseo and choose the "DeepSeek Harness (native)"
   provider).
````

## Using the plugin

### Sessions

Select **DeepSeek Harness (native)** as the provider when creating a Paseo agent. The model picker
is the desktop profile's catalog; each model shows the reasoning efforts its adapter declares.

- Slash commands and user-invocable skills appear in the `/` menu.
- Images can be attached and are delivered according to the selected route's modalities.
- Build/Plan and permission presets are available in the composer; they map to DSH's own mode,
  sandbox and approval settings.
- A session can be reopened after a plugin reload or daemon restart; existing DSH sessions can be
  imported; subagent sessions are followed; a conversation can be rewound by forking it.

### DSH Plugin Market

The market has two tabs:

- **Discover**: search the catalog, filter by category, and install npm entries. Cards show the
  version, stars, downloads, category, description, a **Details** link and a **GitHub** link.
- **Installed**: every installed bundle on the desktop profile, with its version, update state,
  whether it exposes a browser UI, and actions to enable/disable, update, remove (with a second
  confirmation), and open its GitHub/homepage.

Installation and removal delegate to the same `dsh plugin` job as the DSH Plugins page, including
its preflight checks and rollback. Git-only catalog entries are shown but cannot be installed from
this screen because the manager's install path is npm-based; install those with `dsh plugin`
directly.

Catalog sources, in order:

1. The DSH market's own served cache under `<DSH home>/dsh-market/catalog-served/v1/*.json`
   (the richest source: stars, downloads, categories).
2. A cached copy at `<DSH home>/paseo-market/catalog.json`.
3. The public npm catalog at
   `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`, cached after the first fetch.

### DSH Settings

The settings pages are DSH client bundles written against DSH's renderer. Reimplementing them with
Paseo widgets would not be "the same", so this screen starts the Desktop application's own Host
entry on a random loopback port and opens its authenticated URL in **Paseo's in-app browser**.

- No agent is created and no prompt is sent by this screen, so it spends no model tokens.
- Click the settings (gear) button in the opened DSH UI to get the exact menu the desktop app
  draws: general settings, models, built-in plugins, computer use, agent presets, IM, emoji packs,
  cost, desktop pet, Our Free Model, network proxy, bili settings and skins.
- The Host is temporary. It stops after 10 minutes without the settings screen polling, or
  immediately from the screen's **Stop DSH UI** button.
- The Host loads the full desktop profile. While it runs, plugins with side effects (IM bridges,
  port listeners) may connect alongside the desktop app. The screen warns about this. Chatting in
  the opened DSH UI creates a normal DSH session and may use tokens; the settings screen itself
  does not.

## How it works

`dsh --profile desktop` is refused by the desktop CLI guard: `desktop` is reserved for the Electron
application. The plugin therefore provisions a small bridge inside the profile and boots it through
the same entry point the app itself uses.

1. On load it writes the bridge bundle to
   `%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\`
   (`~/.dsh/profiles/desktop/node_modules/dsh-paseo-bridge/`), together with
   `desktop-launcher.mjs` and `desktop.cordis.patch.yml`. Provisioning does not write the profile's
   own `cordis.yml` or `cordis.patch.yml`; the desktop app keeps working.
2. Each Paseo session spawns one bridge process through the desktop app's own binary run as Node
   (`ELECTRON_RUN_AS_NODE=1`), which calls the profile's `runProfile`.
3. A loader-only overlay disables the browser UI stack (`web-startup`, `webserver`, `web-runtime`,
   `connection`), telemetry (`desktop-product-telemetry`, `product-analytics`),
   `session-title-llm` and `hmr`, then inserts the bridge and the ask-user card tool. The bridge
   opens no ports and never competes with the desktop app for one.
4. The **DSH Plugin Market** is native Paseo UI: it reads the catalog and delegates installation
   to `dsh plugin`. No DSH process is involved.
5. The **DSH Settings** screen uses the Desktop application's `dsh-desktop-host` entry, which
   serves the real web UI on a loopback port and reports an authenticated URL over IPC. The screen
   opens that URL in Paseo's in-app browser and stops the Host when asked or after idle.

Details and the full provider contract live in [`paseo-plugin/README.md`](./paseo-plugin/README.md).

## Configuration

| Variable | Purpose |
|---|---|
| `DSH_DESKTOP_HOME` | Install location. On Windows, the directory containing `DeepSeek Harness.exe`; defaults to `%LOCALAPPDATA%\Programs\DeepSeek Harness`, `%PROGRAMFILES%\DeepSeek Harness`, then `%LOCALAPPDATA%\DeepSeek Harness`. On macOS, the `.app` bundle (or its `Contents`); defaults to `/Applications/DeepSeek Harness.app` then `~/Applications/DeepSeek Harness.app`. |
| `DSH_PASEO_PROFILE` | Profile name to drive, default `desktop`. You normally do not need this. |
| `DSH_HOME` | Root that holds every DSH profile, default `%USERPROFILE%\.dsh` (`~/.dsh`). |
| `DSH_BINARY` | The `dsh` executable the Plugins/Market pages shell out to. Defaults to `dsh` on `PATH`, then `~/.local/bin/dsh`. |

Settings exposed inside Paseo: timeline row spacing and command-block height (Display settings),
and the language this plugin draws its own screens in (`Automatic`, `English`, `简体中文`).

## Data, permissions and network

Paseo plugins are trusted, unsandboxed code. This plugin runs in the daemon process with the
daemon user's permissions: it starts and stops DeepSeek Harness processes, reads the DSH home and
the desktop profile, writes the bridge, launcher and overlay under
`<DSH home>/profiles/desktop/node_modules/dsh-paseo-bridge/`, and writes the market catalog cache
under `<DSH home>/paseo-market/`.

Prompts, attachments and tool results from a Paseo session are handed to the DSH profile and sent
from there to whichever model provider that profile configures. Conversation data is stored by DSH
in its own session log under the DSH home and by Paseo in its agent records. The plugin makes no
telemetry of its own and sends nothing to the plugin author.

The market fetches the public catalog from `cdn.jsdelivr.net` when no local catalog exists.
Installing or updating a plugin downloads packages from npm into the desktop profile's
`node_modules`; this happens only after you start the action in the market or Plugins page. The DSH
Settings Host listens only on a random loopback port and is stopped from the screen.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `the DSH profile "desktop" does not exist` | Launch the DeepSeek Harness desktop app once, then run `paseo plugin reload dsh-paseo-desktop`. |
| `the DeepSeek Harness desktop app was not found` | Set `DSH_DESKTOP_HOME` to the directory containing `DeepSeek Harness.exe` (Windows) or the `DeepSeek Harness.app` bundle (macOS), then reload the plugin. |
| `the bridge launcher is missing` | Reload the plugin so it re-provisions the bridge. |
| Provider missing from the model picker | Check `paseo plugin logs dsh-paseo-desktop`; the provider still registers when provisioning fails, and the real error surfaces when a session starts. |
| A session starts but offers no model | The desktop profile composes no model routes. Set a default model in the desktop app; the catalog is read from the profile. |
| Desktop app upgraded and the bridge no longer boots | The app's internal layout changed. Update/reload this plugin; if it still fails, open an issue with the log line. |
| DSH Settings Host fails to start | Check the screen's error and `paseo plugin logs dsh-paseo-desktop`. Set `DSH_DESKTOP_HOME` if the app moved. Close the desktop app if a side-effect plugin blocks a port, then retry. |
| DSH Settings opens but shows no settings menu | Click the settings (gear) button in the opened DSH UI. The Host opens the normal DSH home, not a deep link. |
| Market search is slow on first open | The first run may fetch the ~1.9 MB npm catalog. Later opens use the DSH market cache or the local cache. |
| Market install says the package is not a bundle | The catalog can contain packages without `dsh.bundle`; the manager refuses them. Install a bundle entry or use `dsh plugin` for a Git source. |

## Limits and tradeoffs

- Settings are exact because they are DSH's own UI, not a native reimplementation. They open in
  Paseo's in-app browser; Paseo plugin screens cannot host an arbitrary WebView.
- While the settings Host runs it is a second process on the same desktop profile. With the
  desktop app also open, IM bridges and port listeners can connect twice. Stop the Host when you
  are done; it also stops after 10 minutes idle.
- The bridge runs headless and opens no ports. The settings Host is the exception: it listens on a
  random loopback port only while the settings screen is open.
- The market installs npm entries only. Git-only catalog entries are visible but require
  `dsh plugin`.
- An upgrade that changes the desktop application's internal layout can break the launch path; the
  plugin then needs an update.

## Uninstall

```bash
paseo plugin remove dsh-paseo-desktop
```

The provisioned bridge stays in
`%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\`
(`~/.dsh/profiles/desktop/node_modules/dsh-paseo-bridge/`). Delete that folder for a clean
removal. The desktop app and its settings are unaffected either way. The market cache lives in
`<DSH home>/paseo-market/` and can be deleted safely.

## Repository layout

| Path | What it is |
|---|---|
| [`paseo-plugin/`](./paseo-plugin) | The plugin: provider, bootstrap, timeline, settings screen, market screen and the DSH Plugins page. |
| [`dsh-bridge/`](./dsh-bridge) | Per-session stdio JSON-RPC bridge, embedded into the plugin at build time and provisioned by the plugin itself. |
| [`templates/`](./templates) | Legacy standalone-profile template. Unused by this plugin; kept for compatibility. |

## Development

```bash
cd paseo-plugin
npm install
node scripts/generate-bridge-assets.mjs   # required after changing ../dsh-bridge
npx tsc --noEmit
node scripts/check-locales.mjs
```

The plugin ships TypeScript sources; Paseo compiles them when it loads the plugin. There is no
separate build step for the client or server code. The bridge assets are committed so Git installs
work without running scripts.

## Contributing

Issues and pull requests are welcome. Keep the provider contract, the bridge protocol and the
locale catalogs in sync; run the type check and locale check before opening a PR. For behavior
changes, include the command or scenario you used to verify them.

## License and credits

MIT. The bridge and the original desktop-profile approach derive from
[paseo-dsh-desktop](https://github.com/Vincent-the-gamer/paseo-dsh-desktop) (MIT). See
`THIRD-PARTY-NOTICES.md` in the plugin directory.
