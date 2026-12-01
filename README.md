# paseo-dsh-desktop

Run **DeepSeek Harness** (`dsh`) sessions inside Paseo on the **`desktop` profile the DeepSeek
Harness desktop app already owns** — the same model routes, credentials, skills, MCP servers,
permission presets and `AGENTS.md` rules, with no second profile to create and no keys to
re-enter.

**English** · [简体中文](./README.zh-CN.md)

## Highlights

- **A `DeepSeek Harness (Desktop profile)` provider** in Paseo's model picker, listing the
  desktop app's real catalog: providers, models and each model's reasoning efforts.
- **One Paseo session = one DSH session** on the desktop profile. DSH slash commands and
  user-invocable skills show up in Paseo's `/` menu, images can be attached, and prompts can be
  steered while a turn is running.
- **Sessions survive restarts.** Reopen a session after a plugin reload or daemon restart, import
  an existing DSH session, follow subagent child sessions, and rewind a conversation by forking it.
- **Native timeline rows** for DSH tool calls, reasoning and per-turn stream stats (first token,
  tokens/second, tool time, context usage), with display settings for row spacing and command
  block height.
- **A DSH Plugins page** for the desktop profile: bundle inventory, enable/disable, and
  install/update through `dsh plugin` with preflight checks and rollback.
- **No fork of your configuration.** The plugin boots the profile through DSH's own entry point,
  so anything you change in the desktop app applies to Paseo sessions too.

## Requirements

| | |
|---|---|
| OS | **Windows** (a directory holding `DeepSeek Harness.exe` and `resources\app.asar`) or **macOS** (the `DeepSeek Harness.app` bundle in `/Applications` or `~/Applications`) |
| Paseo | **≥ 0.16.0**, with the `paseo` CLI on `PATH` |
| DeepSeek Harness | Desktop app installed and **launched at least once**, so `%USERPROFILE%\.dsh\profiles\desktop` (`~/.dsh/profiles/desktop`) exists |

## Install

```bash
paseo plugin install <path-to-this-repository>/paseo-plugin
# `paseo plugin add` is an alias
```

Paseo asks you to confirm *"Plugins are trusted, unsandboxed code…"*. That is expected: plugins run
inside the Paseo daemon without a sandbox. Accept it once you trust the source.

After installing, pick **DeepSeek Harness (Desktop profile)** as the provider when you start a
session.

### Install with an agent

Copy the prompt below into a coding agent (Claude Code, Codex, Zed, Cursor, …) that can run shell
commands on the target Windows machine. Replace `<repository>` with this repository's local path or
Git URL.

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

5. Never edit %USERPROFILE%\.dsh\profiles\desktop\package.json, cordis.yml or cordis.patch.yml.
   The only files this plugin may write are inside
   %USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\. If provisioning failed,
   report the error instead of patching those files by hand.

6. Report back: the commands you ran, the `paseo plugin ls` line for this plugin, the provisioning
   log line, and what I should do next (open Paseo and choose the "DeepSeek Harness (Desktop
   profile)" provider).
````

## How it works

`dsh --profile desktop` is refused by the desktop CLI guard — that profile is reserved for the
Electron app. The plugin therefore provisions a small bridge inside the profile and boots it
through the same entry point the app itself uses:

1. On load it writes the bridge bundle to
   `%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\`
   (`~/.dsh/profiles/desktop/node_modules/dsh-paseo-bridge/`), together with a
   `desktop-launcher.mjs` and a `desktop.cordis.patch.yml`. It never touches the profile's own
   `package.json`, `cordis.yml` or `cordis.patch.yml`, so the desktop app is unaffected.
2. Each Paseo session spawns one bridge process through the desktop app's own binary run as Node
   (`ELECTRON_RUN_AS_NODE=1`), which calls the profile's `runProfile`.
3. A loader-only overlay disables the browser UI stack (`web-startup`, `webserver`, `web-runtime`,
   `connection`), telemetry (`desktop-product-telemetry`, `product-analytics`), `session-title-llm`
   and `hmr`, then inserts the bridge and the ask-user card tool. The bridge opens no ports and
   never competes with the desktop app for one.

Details and the full provider contract live in [`paseo-plugin/README.md`](./paseo-plugin/README.md).

## Configuration

| Variable | Purpose |
|---|---|
| `DSH_DESKTOP_HOME` | Install location. On Windows, the directory containing `DeepSeek Harness.exe`; defaults to `%LOCALAPPDATA%\Programs\DeepSeek Harness`, `%PROGRAMFILES%\DeepSeek Harness`, then `%LOCALAPPDATA%\DeepSeek Harness`. On macOS, the `.app` bundle (or its `Contents`); defaults to `/Applications/DeepSeek Harness.app` then `~/Applications/DeepSeek Harness.app`. |
| `DSH_PASEO_PROFILE` | Profile name to drive, default `desktop`. You normally do not need this. |
| `DSH_HOME` | Root that holds every DSH profile, default `%USERPROFILE%\.dsh` (`~/.dsh`). |
| `DSH_BINARY` | The `dsh` executable the DSH Plugins page shells out to. Defaults to `dsh` on `PATH`, then `~/.local/bin/dsh`. |

Settings exposed inside Paseo: timeline row spacing and command block height (Display settings),
and the language this plugin draws its own screens in (`Automatic`, `English`, `简体中文`).

## Troubleshooting

| Symptom | Fix |
|---|---|
| `the DSH profile "desktop" does not exist` | Launch the DeepSeek Harness desktop app once, then run `paseo plugin reload dsh-paseo-desktop`. |
| `the DeepSeek Harness desktop app was not found` | Set `DSH_DESKTOP_HOME` to the directory containing `DeepSeek Harness.exe` (Windows) or to the `DeepSeek Harness.app` bundle (macOS), then reload the plugin. |
| `the bridge launcher is missing` | Reload the plugin so it re-provisions the profile. |
| Provider missing from the model picker | Check `paseo plugin logs dsh-paseo-desktop`; the provider still registers when provisioning fails, and the real error surfaces when a session starts. |
| A session starts but offers no model | The desktop profile composes no model routes. Set a default model in the desktop app; the catalog is read from the profile. |
| Desktop app upgraded and the bridge no longer boots | The app's internal layout changed. Update this plugin or reload it; if it still fails, open an issue with the log line. |

## Uninstall

```bash
paseo plugin remove dsh-paseo-desktop
```

The provisioned bridge stays in `%USERPROFILE%\.dsh\profiles\desktop\node_modules\dsh-paseo-bridge\`
(`~/.dsh/profiles/desktop/node_modules/dsh-paseo-bridge/`).
Delete that folder for a clean removal. The desktop app and its settings are unaffected either way.

## Repository layout

| Path | What it is |
|---|---|
| [`paseo-plugin/`](./paseo-plugin) | The plugin: provider, bootstrap, settings, timeline UI and the DSH Plugins page. |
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
