# DeepSeek Harness (Desktop profile)

Runs DeepSeek Harness sessions inside Paseo on the `desktop` profile that the DeepSeek Harness
desktop application already owns. Paseo offers one provider, **DeepSeek Harness (Desktop profile)**,
whose model picker is the profile's own catalog: the routes and models configured in the desktop
app, each with the reasoning efforts its adapter declares. Sessions inherit the profile's
credentials, skills, MCP servers, permission presets and `AGENTS.md` rules, so nothing has to be
configured a second time.

## What it provides

- **The desktop app's model catalog.** Every route the profile can serve appears in the picker,
  including routes added in the desktop app after the plugin was installed.
- **One Paseo session per DSH session.** Slash commands and user-invocable skills appear in the `/`
  menu, images can be attached, prompts can be steered while a turn runs, and DSH's permission
  presets are offered as approvals.
- **Sessions survive restarts.** A session can be reopened after a plugin reload or daemon restart,
  an existing DSH session can be imported, subagent child sessions are followed, and a conversation
  can be rewound by forking it.
- **Native timeline rows** for DSH tool calls, reasoning and per-turn stream statistics, with
  display settings for row spacing and command block height.
- **A DSH plugins page** showing the desktop profile's bundle inventory, with enable, disable,
  install, update and remove actions, preflight checks and rollback.
- **A native DSH plugin market** for browsing and searching the community catalog, installing npm
  plugins through the same `dsh plugin` job, and managing the installed set (enable, disable,
  update, remove, GitHub/homepage links); no second profile is started.
- **The exact DSH settings UI** in Paseo's in-app browser: the screen starts the Desktop Host's own
  web UI on a loopback port. No prompt is sent; the temporary Host stops after idle or from the
  screen's Stop button.

## How it works

The DeepSeek Harness desktop application reserves the `desktop` profile and its command-line guard
refuses `dsh --profile desktop`. The plugin therefore writes a small bridge bundle
(`dsh-paseo-bridge`) into the profile's own `node_modules` directory and starts it through the same
entry point the application uses, with the application's binary run as Node.

A loader-only overlay is applied for that process: it disables the browser UI stack, telemetry,
session titles and hot reload, then inserts the bridge. The bridge speaks JSON-RPC over stdio, opens
no ports, and never competes with the desktop application for one. It does not edit the profile's
`package.json`, `cordis.yml` or `cordis.patch.yml`.

## Requirements and setup

- Windows (an install directory holding `DeepSeek Harness.exe`) or macOS (the
  `DeepSeek Harness.app` bundle).
- The DeepSeek Harness desktop application installed and launched at least once, so the profile
  exists at `%USERPROFILE%\.dsh\profiles\desktop` or `~/.dsh/profiles/desktop`.
- Paseo 0.16.0 or newer.

No account, token or API key is entered in Paseo. Models and credentials come from the desktop
profile exactly as the desktop application has them; if the desktop app cannot use a route, Paseo
cannot either. Set `DSH_DESKTOP_HOME` when the application is not in a default location, and
`DSH_HOME` when the DSH home is not `~/.dsh`.

Inside Paseo the plugin exposes display settings (timeline row spacing, command block height) and
the language of its own screens (automatic, English, Simplified Chinese).

## Data and permissions

Paseo plugins are trusted, unsandboxed code. This plugin runs in the daemon process with the
daemon user's permissions: it starts and stops the DeepSeek Harness process, reads the DSH home and
the desktop profile, and writes the bridge, launcher and overlay under
`<DSH home>/profiles/desktop/node_modules/dsh-paseo-bridge/`.

Prompts, attachments and tool results from a Paseo session are handed to the DeepSeek Harness
profile and sent from there to whichever model provider that profile is configured to use, over
that provider's network, exactly as a session in the desktop application. Conversation data is
stored by DSH in its own session log under the DSH home, and by Paseo in the agent records of its
own daemon. The plugin makes no network requests of its own, collects no telemetry, and sends
nothing to the plugin author.

One action does download software. The DSH plugins page and the market can install, update and
remove bundles for the desktop profile: they run the DeepSeek Harness command-line tool against the
profile, which downloads the chosen package and its dependencies from the npm registry into
`<DSH home>/profiles/desktop/node_modules`. This happens only after the user inspects a package in
the screen and starts the action. The plugin checks the spec and the package's compatibility first,
keeps the rest of the profile intact, and restores the previous state if the operation fails.

## Limitations

- The provider runs one DeepSeek Harness process per Paseo session and reads the catalog through a
  short-lived process; the catalog is cached for five minutes and refreshed when the profile's files
  change.
- A route whose provider has no credential or no bound account reports no models. That is DSH
  behaviour, not a filter in this plugin.
- The desktop profile belongs to the desktop application, so changes made there apply to Paseo
  sessions, and any change this plugin makes is confined to the bridge directory above.
- The bridge runs headless. The market is fully native. Settings open the real DSH UI through a
  temporary Host process, so with the desktop app also open, side-effect plugins may connect twice;
  the screen can stop the Host at any time.
- An upgrade that changes the desktop application's internal layout can break the launch path; the
  plugin then needs an update.
