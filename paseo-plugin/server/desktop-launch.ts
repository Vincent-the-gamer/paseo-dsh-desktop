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
 * The lookup is per platform: a Windows install is a directory holding
 * `DeepSeek Harness.exe` and `resources\app.asar`; a macOS install is the
 * application bundle, whose binary and asar sit under `Contents/`.
 *
 * @module dsh-paseo/server/desktop-launch
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { dshHomeDir, launcherPath, profileDir, profileName } from "./bootstrap";
import { BRIDGE_PACKAGE_NAME } from "./bridge-assets";

/** One spawn description: an executable, its arguments, and extra environment. */
export interface DesktopLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
}

/** Executable inside a Windows install directory. */
const WINDOWS_EXE = "DeepSeek Harness.exe";

/** Executable inside a macOS application bundle. */
const MACOS_EXE = "DeepSeek Harness";

/** One discovered install: the binary to run, and the directory holding `app.asar`. */
interface Install {
  /** Value for `DSH_DESKTOP_ROOT`: the install directory, or `Contents` on macOS. */
  root: string;
  /** The Electron binary, run as Node. */
  command: string;
  /** Directory that contains `app.asar`. */
  resources: string;
}

/** Layout of a Windows install directory, when `dir` is one. */
function windowsInstall(dir: string): Install | undefined {
  const command = join(dir, WINDOWS_EXE);
  const resources = join(dir, "resources");
  return existsSync(command) && existsSync(join(resources, "app.asar"))
    ? { root: dir, command, resources }
    : undefined;
}

/** Layout of a macOS application bundle, when `dir` is one (bundle root or its `Contents`). */
function macosInstall(dir: string): Install | undefined {
  const contents = dir.endsWith(".app") ? join(dir, "Contents") : dir;
  const command = join(contents, "MacOS", MACOS_EXE);
  const resources = join(contents, "Resources");
  return existsSync(command) && existsSync(join(resources, "app.asar"))
    ? { root: contents, command, resources }
    : undefined;
}

/** The install described by `dir`, or `undefined` when `dir` is not one on this platform. */
function installAt(dir: string | undefined): Install | undefined {
  if (typeof dir !== "string" || dir === "") return undefined;
  return process.platform === "darwin" ? macosInstall(dir) : windowsInstall(dir);
}

/**
 * Candidate install locations, most explicit first: `DSH_DESKTOP_HOME`, then the
 * places the platform's installer puts the application.
 */
export function desktopInstallCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  if (process.platform === "darwin") {
    return [
      env.DSH_DESKTOP_HOME,
      "/Applications/DeepSeek Harness.app",
      join(homedir(), "Applications", "DeepSeek Harness.app"),
    ].filter((value): value is string => typeof value === "string" && value !== "");
  }
  const local = env.LOCALAPPDATA;
  const programFiles = env.PROGRAMFILES;
  return [
    env.DSH_DESKTOP_HOME,
    local === undefined ? undefined : join(local, "Programs", "DeepSeek Harness"),
    programFiles === undefined ? undefined : join(programFiles, "DeepSeek Harness"),
    local === undefined ? undefined : join(local, "DeepSeek Harness"),
  ].filter((value): value is string => typeof value === "string" && value !== "");
}

/** The first candidate that is a real install on this platform. */
function findInstall(env: NodeJS.ProcessEnv = process.env): Install | undefined {
  for (const dir of desktopInstallCandidates(env)) {
    const install = installAt(dir);
    if (install !== undefined) return install;
  }
  return undefined;
}

/** Locate the install directory, or `undefined` when none of the candidates is one. */
export function desktopInstallDir(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return findInstall(env)?.root;
}

/**
 * A spawn description for the Desktop application's own Host entry.
 *
 * The Electron shell starts this entry to serve the browser UI on a loopback
 * port and report the authenticated URL over IPC. It is the only supported way
 * to mount the profile's client plugins (the settings pages, skins, IM pages)
 * without reimplementing them.
 */
export interface DesktopWebHost extends DesktopLaunch {
  cwd: string;
  profile: string;
}

export function desktopWebHost(env: NodeJS.ProcessEnv = process.env): DesktopWebHost {
  const profile = profileName();
  const install = findInstall(env);
  if (install === undefined) {
    const seen = desktopInstallCandidates(env).join(", ");
    throw new Error(
      `the DeepSeek Harness desktop app was not found (looked in: ${seen}; set DSH_DESKTOP_HOME to its install directory)`,
    );
  }
  const runtimeDir = join(install.resources, "app.asar", "dsh");
  const primaryRuntime = join(install.resources, "runtime", "primary-runtime");
  const nodeBin = join(install.resources, "runtime", "bin");
  const entry = join(
    runtimeDir,
    "node_modules",
    "@deepseek-ai",
    "dsh-desktop-host",
    "lib",
    "index.js",
  );
  const pnpm = join(primaryRuntime, "dependencies", "pnpm", "bin", "pnpm.mjs");
  return {
    command: install.command,
    args: [
      "--expose-internals",
      entry,
      runtimeDir,
      profileDir(profile, dshHomeDir()),
      primaryRuntime,
      pnpm,
      nodeBin,
    ],
    env: {
      ELECTRON_RUN_AS_NODE: "1",
      DSH_DESKTOP_NODE_EXECUTABLE: install.command,
      PATH: `${nodeBin}${delimiter}${env.PATH ?? ""}`,
    },
    cwd: profileDir(profile, dshHomeDir()),
    profile,
  };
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
  const install = findInstall(env);
  if (install === undefined) {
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
    command: install.command,
    // `--expose-internals` is what the application's own launcher passes; the
    // launcher file then imports DSH from `app.asar` under the resources directory.
    args: ["--expose-internals", launcher],
    env: {
      ELECTRON_RUN_AS_NODE: "1",
      DSH_DESKTOP_ROOT: install.root,
      // Named explicitly: macOS keeps the asar under `Contents/Resources`, so the
      // launcher must not assume a `resources` subdirectory of the root.
      DSH_DESKTOP_RESOURCES: install.resources,
      DSH_DESKTOP_PROFILE: profile,
      // The profile is named explicitly here, so the bridge needs no CLI flag
      // (and must not receive one: its own parser rejects unknown options).
      DSH_PASEO_PROFILE: profile,
      PASEO_BRIDGE_PACKAGE: BRIDGE_PACKAGE_NAME,
    },
  };
}
