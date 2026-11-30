/**
 * Idempotent provisioning of the bridge into the DSH `desktop` profile.
 *
 * Unlike a self-made profile, the `desktop` profile is owned by the DeepSeek
 * Harness desktop application: it composes `@deepseek-ai/dsh-base` and
 * `@deepseek-ai/dsh-web-app` plus whatever bundles and model routes the user
 * added. This plugin never edits those files. It only drops two things into
 * `node_modules/` and next to them:
 *
 * - the bridge bundle (`dsh-paseo-bridge`, embedded by
 *   `scripts/generate-bridge-assets.mjs`), so the profile can resolve it;
 * - a launcher and a loader overlay that boot that same profile headless with
 *   the bridge inserted, because `dsh --profile desktop` is refused by the
 *   Electron application's CLI guard.
 *
 * Re-running on every load is deliberate: updating the plugin rewrites the
 * bridge from its own embedded copy.
 *
 * @module dsh-paseo/server/bootstrap
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { BRIDGE_FILES, BRIDGE_PACKAGE_NAME } from "./bridge-assets";

/**
 * The launcher the Electron binary runs as Node. It boots the reserved profile
 * through `runProfile`, which is the same entry the desktop application uses and
 * therefore skips the CLI-name guard; `DSH_DESKTOP_ROOT` names the install.
 */
const LAUNCHER = `// Written by paseo-dsh-desktop. Boots a DSH profile headless with the bridge
// overlay, bypassing the Electron app's "profile desktop is managed" CLI guard.
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.env.DSH_DESKTOP_ROOT;
if (root === undefined || root === "") {
  console.error("paseo-dsh-desktop: DSH_DESKTOP_ROOT is not set; cannot locate the DeepSeek Harness install");
  process.exit(1);
}

const resources = process.env.DSH_DESKTOP_RESOURCES ?? join(root, "resources");
const packages = join(resources, "app.asar", "dsh", "node_modules", "@deepseek-ai");
const load = (path) => import(pathToFileURL(path).href);

const { runProfile } = await load(join(packages, "dsh", "lib", "profile-boot.js"));
const { loadLayeredEnv } = await load(join(packages, "dsh-app-boot", "lib", "index.js"));

await runProfile({
  environment: loadLayeredEnv("dsh"),
  profile: process.env.DSH_DESKTOP_PROFILE ?? "desktop",
  patchFiles: [join(here, "desktop.cordis.patch.yml")],
  args: [],
});
`;

/**
 * The loader overlay applied on top of the profile's own patches.
 *
 * The browser UI stack is switched off: its rows are required by the startup
 * audit and wait for one another, so the whole chain goes together. Everything
 * else the profile composes - model routes, credentials, tools, MCP servers,
 * skills, permissions - is left exactly as the desktop application has it.
 * Rows that wait on the switched-off services only warn; they do not fail the
 * boot, and an id this overlay names that the profile no longer has is ignored.
 */
const OVERLAY = `# paseo-dsh-desktop: process-local overlay, never installed into the profile.
- id: web-startup
  disabled: true
- id: webserver
  disabled: true
- id: web-runtime
  disabled: true
- id: connection
  disabled: true
- id: desktop-product-telemetry
  disabled: true
- id: product-analytics
  disabled: true

- id: session-title-llm
  disabled: true
- id: hmr
  disabled: true

- insert:
    - id: paseo-bridge
      name: '${BRIDGE_PACKAGE_NAME}'
      inject: [cmdlineArgs, agents]
    - id: tool-ask-user
      name: '@deepseek-ai/dsh-tool-ask-user'
`;

/** Byte size of the generated launcher, reported by the doctor command. */
export const LAUNCHER_BYTES = Buffer.byteLength(LAUNCHER);

/** The DSH profile name the bridge runs under; the reserved desktop profile. */
export function profileName(): string {
  return process.env.DSH_PASEO_PROFILE ?? "desktop";
}

/** Root that holds every DSH profile; `DSH_HOME` overrides `~/.dsh`. */
export function dshHomeDir(): string {
  return process.env.DSH_HOME ?? join(homedir(), ".dsh");
}

/** Directory of one profile, without creating or reading it. */
export function profileDir(profile: string = profileName(), home: string = dshHomeDir()): string {
  return join(home, "profiles", profile);
}

/** The launcher and overlay this plugin owns inside the profile. */
export function launcherPath(profile: string = profileName(), home: string = dshHomeDir()): string {
  return join(profileDir(profile, home), "node_modules", BRIDGE_PACKAGE_NAME, "desktop-launcher.mjs");
}

export interface ProvisionResult {
  profile: string;
  dir: string;
  bridgeFiles: number;
  launcherPath: string;
}

/**
 * Ensure the profile carries this build of the bridge, launcher and overlay.
 *
 * Throws only on a real problem: a missing profile (the desktop application has
 * never run for this user) or a filesystem failure. The profile's own files are
 * never written.
 */
export function ensureDesktopBridge(): ProvisionResult {
  const profile = profileName();
  const dir = profileDir(profile);
  if (!existsSync(join(dir, "package.json"))) {
    throw new Error(
      `the DSH profile "${profile}" does not exist at ${dir}; `
        + "install and open the DeepSeek Harness desktop app once so it creates the profile, then reload this plugin",
    );
  }

  // Replace whatever bridge is present - an older copy of this plugin's build -
  // so the profile always matches this plugin version.
  const bridgeDir = join(dir, "node_modules", BRIDGE_PACKAGE_NAME);
  if (existsSync(bridgeDir)) rmSync(bridgeDir, { recursive: true, force: true });
  mkdirSync(bridgeDir, { recursive: true });
  for (const [relativePath, encoded] of Object.entries(BRIDGE_FILES)) {
    const target = join(bridgeDir, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, Buffer.from(encoded, "base64"));
  }
  const launcher = join(bridgeDir, "desktop-launcher.mjs");
  writeFileSync(launcher, LAUNCHER);
  writeFileSync(join(bridgeDir, "desktop.cordis.patch.yml"), OVERLAY);

  return { profile, dir, bridgeFiles: Object.keys(BRIDGE_FILES).length, launcherPath: launcher };
}
