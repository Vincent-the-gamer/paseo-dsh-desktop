/**
 * Resolve how to start one bridge process for the reserved `desktop` profile.
 *
 * `dsh --profile desktop` is refused: that profile belongs to the Electron
 * application, and its CLI guard rejects the name outright (only `dsh plugin`
 * is exempt). The supported way in is the same function the application calls
 * itself, `runProfile`, reached through the application's own binary run as Node
 * (`ELECTRON_RUN_AS_NODE`), with a small launcher the plugin provisions inside
 * the profile. This module finds that install and describes the spawn.
 *
 * @module dsh-paseo/server/desktop-launch
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { dshHomeDir, launcherPath, profileDir, profileName } from "./bootstrap";
import { BRIDGE_PACKAGE_NAME } from "./bridge-assets";

/** One spawn description: an executable, its arguments, and extra environment. */
export interface DesktopLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
}

/** Executable name of the desktop application on Windows. */
const EXE = "DeepSeek Harness.exe";

/** True when `dir` looks like a DeepSeek Harness install directory. */
function isInstall(dir: string | undefined): dir is string {
  return typeof dir === "string"
    && dir !== ""
    && existsSync(join(dir, EXE))
    && existsSync(join(dir, "resources", "app.asar"));
}

/**
 * Candidate install directories, most explicit first: `DSH_DESKTOP_HOME`, then
 * the per-user and machine-wide install roots Electron's installer uses.
 */
export function desktopInstallCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  const local = env.LOCALAPPDATA;
  const programFiles = env.PROGRAMFILES;
  return [
    env.DSH_DESKTOP_HOME,
    local === undefined ? undefined : join(local, "Programs", "DeepSeek Harness"),
    programFiles === undefined ? undefined : join(programFiles, "DeepSeek Harness"),
    local === undefined ? undefined : join(local, "DeepSeek Harness"),
  ].filter((value): value is string => typeof value === "string" && value !== "");
}

/** Locate the install, or `undefined` when none of the candidates is one. */
export function desktopInstallDir(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return desktopInstallCandidates(env).find(isInstall);
}

/**
 * Describe the bridge spawn for the `desktop` profile.
 *
 * Throws a message the user can act on: either the application is not installed
 * where this plugin looks (set `DSH_DESKTOP_HOME`), or the profile has not been
 * provisioned yet (the plugin's load step does that).
 */
export function desktopLaunch(env: NodeJS.ProcessEnv = process.env): DesktopLaunch {
  const profile = profileName();
  const dir = desktopInstallDir(env);
  if (dir === undefined) {
    const seen = desktopInstallCandidates(env).join(", ");
    throw new Error(
      `the DeepSeek Harness desktop app was not found (looked in: ${seen}; set DSH_DESKTOP_HOME to its install directory)`,
    );
  }
  const launcher = launcherPath(profile, dshHomeDir());
  if (!existsSync(launcher)) {
    throw new Error(
      `the bridge launcher is missing at ${launcher}; reload the paseo-dsh-desktop plugin so it can provision `
        + `the "${profile}" profile at ${profileDir(profile, dshHomeDir())}`,
    );
  }
  return {
    command: join(dir, EXE),
    // `--expose-internals` is what the application's own launcher passes; the
    // launcher file then imports DSH from `resources/app.asar`.
    args: ["--expose-internals", launcher],
    env: {
      ELECTRON_RUN_AS_NODE: "1",
      DSH_DESKTOP_ROOT: dir,
      DSH_DESKTOP_PROFILE: profile,
      // The profile is named explicitly here, so the bridge needs no CLI flag
      // (and must not receive one: its own parser rejects unknown options).
      DSH_PASEO_PROFILE: profile,
      PASEO_BRIDGE_PACKAGE: BRIDGE_PACKAGE_NAME,
    },
  };
}
