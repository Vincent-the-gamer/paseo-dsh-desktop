#!/usr/bin/env node
/**
 * Publish `paseo-plugin` to npm with the checks that matter for this package.
 *
 * Why a script instead of a bare `pnpm publish`:
 * - the bridge bundle is embedded from `../dsh-bridge` at `prepack`, so a stale
 *   `server/bridge-assets.ts` must be caught before the tarball is built;
 * - the user-level registry is often a mirror, so publishing must always be
 *   pinned to the real registry;
 * - a scoped package needs `--access public` on its first publish.
 *
 * Usage:
 *   node scripts/publish.mjs                 # publish latest
 *   node scripts/publish.mjs --dry-run       # everything except the upload
 *   node scripts/publish.mjs --tag next      # publish under a dist-tag
 *   node scripts/publish.mjs --otp 123456    # 2FA one-time password
 *
 * Flags:
 *   --dry-run            Build and validate, then stop before uploading.
 *   --yes                Skip the confirmation prompt (required on a non-TTY).
 *   --allow-dirty        Publish with uncommitted changes (also passes
 *                        --no-git-checks to pnpm).
 *   --no-git-checks      Skip pnpm's branch/remote checks.
 *   --skip-checks        Skip locales and typecheck.
 *   --skip-auth-check    Skip `pnpm whoami`.
 *   --tag <tag>          Dist-tag to publish under (default: latest).
 *   --otp <code>         2FA one-time password.
 *
 * Environment:
 *   NPM_REGISTRY         Registry to publish to (default: https://registry.npmjs.com).
 *   PKG_MANAGER          Package manager binary (default: pnpm).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, "..");
const repoRoot = join(pkgDir, "..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));

const argv = process.argv.slice(2);
const has = (...flags) => flags.some((flag) => argv.includes(flag));
const valueOf = (flag) => {
  const index = argv.indexOf(flag);
  return index === -1 ? undefined : argv[index + 1];
};

const registry = process.env.NPM_REGISTRY ?? "https://registry.npmjs.com";
const pm = process.env.PKG_MANAGER ?? "pnpm";
const dryRun = has("--dry-run", "-n");
const assumeYes = has("--yes", "-y");
const allowDirty = has("--allow-dirty");
const noGitChecks = has("--no-git-checks");
const skipChecks = has("--skip-checks");
const skipAuthCheck = has("--skip-auth-check");
const distTag = valueOf("--tag");
const otp = valueOf("--otp");

/** Run a command in the package directory, inheriting stdio. */
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: pkgDir, ...options });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) {
    console.error(`\n[release] command failed: ${command} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
}

/** Run a command and return trimmed stdout, throwing on a non-zero exit. */
function capture(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", cwd: pkgDir, ...options });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) {
    console.error(`\n[release] command failed: ${command} ${args.join(" ")}`);
    if (result.stderr) console.error(result.stderr.trim());
    process.exit(result.status ?? 1);
  }
  return String(result.stdout).trim();
}

async function confirm(question) {
  if (assumeYes) return true;
  if (!process.stdin.isTTY) {
    console.error("[release] refusing to publish without confirmation on a non-TTY; pass --yes");
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`${question} [y/N] `)).trim().toLowerCase();
    return answer === "y" || answer === "yes";
  } finally {
    rl.close();
  }
}

async function main() {
  console.log(`[release] ${pkg.name}@${pkg.version} -> ${registry}${dryRun ? " (dry run)" : ""}`);

  // 1. Rebuild the embedded bridge so a drifted `bridge-assets.ts` shows up in
  //    the git check below instead of silently shipping.
  console.log("[release] regenerating bridge assets");
  run("node", [join(pkgDir, "scripts", "generate-bridge-assets.mjs")]);

  // 2. Refuse to publish from a dirty tree: the tarball is built from the
  //    working tree, so uncommitted files change what users install.
  const dirty = capture("git", ["--no-optional-locks", "status", "--porcelain"], { cwd: repoRoot });
  if (dirty !== "") {
    const files = dirty.split("\n").map((line) => `  ${line}`).join("\n");
    if (!allowDirty) {
      console.error("\n[release] working tree is not clean:\n" + files
        + "\n\n[release] commit or stash these changes, or re-run with --allow-dirty");
      process.exit(1);
    }
    console.warn("\n[release] publishing with uncommitted changes (--allow-dirty):\n" + files);
  }

  // 3. Cheap correctness gates that do not need a network round-trip.
  if (!skipChecks) {
    console.log("[release] checking locales");
    run("node", [join(pkgDir, "scripts", "check-locales.mjs")]);
    if (existsSync(join(pkgDir, "node_modules"))) {
      console.log("[release] typechecking");
      run(pm, ["exec", "tsc", "--noEmit"]);
    } else {
      console.warn("[release] skipping typecheck: run `pnpm install` first to enable it");
    }
  }

  // 4. Fail early when the machine is not logged in, rather than at upload time.
  if (!skipAuthCheck && !dryRun) {
    const who = spawnSync(pm, ["whoami", "--registry", registry], { encoding: "utf8", cwd: pkgDir });
    if (who.status !== 0) {
      console.error(`\n[release] not logged in to ${registry}; run:\n  npm login --registry ${registry}`);
      if (who.stderr) console.error(who.stderr.trim());
      process.exit(who.status ?? 1);
    }
    console.log(`[release] authenticated as ${String(who.stdout).trim()}`);
  }

  // 5. Confirm, then upload.
  if (!dryRun && !(await confirm(`Publish ${pkg.name}@${pkg.version} to ${registry}?`))) {
    console.log("[release] aborted");
    process.exit(1);
  }

  const publishArgs = ["publish", "--access", "public", "--registry", registry];
  if (dryRun) publishArgs.push("--dry-run");
  if (distTag !== undefined) publishArgs.push("--tag", distTag);
  if (otp !== undefined) publishArgs.push("--otp", otp);
  if (noGitChecks || allowDirty) publishArgs.push("--no-git-checks");

  console.log(`[release] ${pm} ${publishArgs.join(" ")}`);
  run(pm, publishArgs);

  if (dryRun) {
    console.log("\n[release] dry run complete; nothing was uploaded");
    return;
  }

  const tagName = `v${pkg.version}`;
  console.log(
    `\n[release] published ${pkg.name}@${pkg.version}` +
      `\n[release] tag the release:` +
      `\n  git tag ${tagName}` +
      `\n  git push origin ${tagName}` +
      `\n[release] verify:` +
      `\n  npm view ${pkg.name} version --registry ${registry}`,
  );
}

main().catch((error) => {
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
  console.error(`[release] ${message}`);
  process.exit(1);
});
