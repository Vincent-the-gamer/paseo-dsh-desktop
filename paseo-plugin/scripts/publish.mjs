#!/usr/bin/env node
/**
 * Publish `paseo-plugin` to npm, then hand the release to the plugin registry.
 *
 * The checks follow Paseo's publishing contract
 * (https://paseo.sh/docs/plugins/publishing), which a bare `pnpm publish` does
 * not cover:
 *
 * - the npm identity the registry pins a listing to: a public scope, a semver
 *   version, and a public GitHub `repository`;
 * - a lockfile for every installed dependency tree it would ship (this package
 *   has no runtime dependencies, so it must ship none);
 * - the files the tarball actually contains, inspected through
 *   `pnpm pack --dry-run --ignore-scripts`, so nothing the runtime imports is
 *   left in the repository;
 * - `OVERVIEW.md` and its translations, with the strings the overview validator
 *   rejects;
 * - the registry fields in `paseo-plugin.json`: `id`, `name`, `description`,
 *   `requirements.paseo`, `translations`, `icon` and `media`.
 *
 * The publish itself is `pnpm publish --access public`, pinned to the registry.
 * Afterwards the script verifies the published version and prints the registry
 * submission, which is the step that puts the plugin in the market: an issue in
 * getpaseo/plugins that a reviewer turns into a listing.
 *
 * Usage:
 *   node scripts/publish.mjs                 # validate, publish latest
 *   node scripts/publish.mjs --check         # validate only, publish nothing
 *   node scripts/publish.mjs --dry-run       # validate, then `pnpm publish --dry-run`
 *   node scripts/publish.mjs --tag next      # publish under a dist-tag
 *   node scripts/publish.mjs --otp 123456    # 2FA one-time password
 *
 * Flags:
 *   --check              Run every check and stop before uploading.
 *   --dry-run, -n        Run `pnpm publish --dry-run` after the checks.
 *   --yes, -y            Skip the confirmation prompt (required on a non-TTY).
 *   --allow-dirty        Publish with uncommitted changes (also passes
 *                        --no-git-checks to the package manager).
 *   --no-git-checks      Skip the package manager's branch/remote checks.
 *   --skip-checks        Skip locales and typecheck.
 *   --skip-auth-check    Skip `pnpm whoami`.
 *   --tag <tag>          Dist-tag to publish under (default: latest).
 *   --otp <code>         2FA one-time password.
 *
 * Environment:
 *   NPM_REGISTRY         Registry to publish to (default: https://registry.npmjs.org).
 *   PKG_MANAGER          Package manager binary (default: pnpm).
 *   OVERVIEW_ALLOWED_COMMANDS
 *                        Set to `1` to skip the overview validator's banned-string
 *                        check; for local experiments only, never for a release.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, "..");
const repoRoot = join(pkgDir, "..");
const pkg = readJson(join(pkgDir, "package.json"));

/** Where a registry submission starts; the form asks for the fields printed at the end. */
const SUBMIT_URL = "https://github.com/getpaseo/plugins/issues/new?template=submit-plugin.yml";

/** Runtime entries Paseo compiles; the tarball must carry them. */
const RUNTIME_ENTRIES = ["index.server.ts", "index.client.tsx"];
/** Directories the runtime may import from; every file in them must ship. */
const RUNTIME_DIRS = ["client", "server", "shared"];
/** Strings the overview validator rejects anywhere in a listing page. */
const BANNED_IN_OVERVIEW = ["paseo plugin add", "npm install", "npm i"];
/** Media the registry accepts, by extension. */
const MEDIA_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".webm"];

const argv = process.argv.slice(2);
const has = (...flags) => flags.some((flag) => argv.includes(flag));
const valueOf = (flag) => {
  const index = argv.indexOf(flag);
  return index === -1 ? undefined : argv[index + 1];
};

const registry = valueOf("--registry") ?? process.env.NPM_REGISTRY ?? "https://registry.npmjs.org";
const pm = process.env.PKG_MANAGER ?? "pnpm";
const checkOnly = has("--check");
const dryRun = has("--dry-run", "-n");
const assumeYes = has("--yes", "-y");
const allowDirty = has("--allow-dirty");
const noGitChecks = has("--no-git-checks");
const skipChecks = has("--skip-checks");
const skipAuthCheck = has("--skip-auth-check");
const distTag = valueOf("--tag");
const otp = valueOf("--otp");

/** A problem that stops the release; the message says what to do about it. */
class ReleaseError extends Error {}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function fail(message) {
  throw new ReleaseError(message);
}

function log(message) {
  console.log(`[release] ${message}`);
}

function warn(message) {
  console.warn(`[release] warning: ${message}`);
}

/** Run a command in the package directory, inheriting stdio. */
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: pkgDir, ...options });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) fail(`command failed: ${command} ${args.join(" ")}`);
}

/** Run a command and return trimmed stdout, failing with its stderr on a non-zero exit. */
function capture(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", cwd: pkgDir, ...options });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) {
    const detail = String(result.stderr ?? "").trim();
    fail(`command failed: ${command} ${args.join(" ")}${detail === "" ? "" : `\n${detail}`}`);
  }
  return String(result.stdout).trim();
}

async function confirm(question) {
  if (assumeYes) return true;
  if (!process.stdin.isTTY) {
    warn("refusing to publish without confirmation on a non-TTY; pass --yes");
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

/** Relative, forward-slash path of `path` inside the package. */
function packagePath(path) {
  return relative(pkgDir, path).split(sep).join("/");
}

/** Every file under `dir`, as package-relative paths. */
function filesUnder(dir) {
  const absolute = join(pkgDir, dir);
  if (!existsSync(absolute)) return [];
  const files = [];
  for (const entry of readdirSync(absolute, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) files.push(packagePath(join(entry.parentPath ?? entry.path, entry.name)));
  }
  return files.sort();
}

// ---------------------------------------------------------------------------
// 1. npm identity
// ---------------------------------------------------------------------------

/**
 * The registry attributes a listing through the npm package itself, so the
 * identity has to be publishable and public before anything is uploaded.
 */
function checkIdentity() {
  log("checking npm identity");
  if (pkg.private === true) {
    fail("package.json sets \"private\": true; the registry cannot list a private package. "
      + "Remove it, or publish to a private registry instead.");
  }
  if (typeof pkg.name !== "string" || pkg.name === "") fail("package.json has no \"name\"");
  if (!pkg.name.startsWith("@")) {
    warn(`"${pkg.name}" is unscoped; a scope you own keeps the name stable in the registry`);
  }
  if (typeof pkg.version !== "string" || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(pkg.version)) {
    fail(`package.json version "${pkg.version}" is not a semver release version; `
      + "the registry pins the version it approves");
  }
  const repository = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  if (typeof repository !== "string" || !/github\.com[/:]/.test(repository)) {
    fail("package.json has no public GitHub \"repository\"; the registry uses it to attribute "
      + "the listing. Set repository.url to git+https://github.com/<owner>/<repo>.git");
  }
  if (typeof pkg.description !== "string" || pkg.description.trim() === "") {
    fail("package.json has no \"description\"; the registry shows it as the package summary");
  }
  if (pkg.repository?.directory === undefined) {
    warn("package.json \"repository\" has no \"directory\"; add it when the package is not at the "
      + "repository root so the source link opens the right folder");
  }
  return pkg.version;
}

/**
 * The registry needs a lockfile for every dependency tree it installs. Paseo
 * provides its host libraries, so this package must ship no runtime dependencies
 * at all; a runtime dependency without a shrinkwrap file blocks the submission.
 */
function checkRuntimeDependencies() {
  const runtime = Object.keys(pkg.dependencies ?? {});
  if (runtime.length === 0) {
    if (existsSync(join(pkgDir, "npm-shrinkwrap.json"))) {
      warn("npm-shrinkwrap.json is present but there are no runtime dependencies; "
        + "delete it so the tarball does not pin an empty tree");
    }
    return "none";
  }
  if (!existsSync(join(pkgDir, "npm-shrinkwrap.json"))) {
    fail(`runtime dependencies (${runtime.join(", ")}) must ship a published lockfile.\n`
      + "  Generate one, in the plugin directory:\n"
      + "    npm install --package-lock-only --ignore-scripts\n"
      + "    npm shrinkwrap\n"
      + "  The registry installs with npm, which publishes only npm-shrinkwrap.json (never "
      + "package-lock.json or pnpm-lock.yaml), so a repository lockfile alone does not lock what users install.");
  }
  if (!filesInShrinkwrap().includes("npm-shrinkwrap.json")) {
    fail("npm-shrinkwrap.json exists but package.json \"files\" excludes it");
  }
  return "shrinkwrap";
}

function filesInShrinkwrap() {
  return ["npm-shrinkwrap.json"].filter((file) => existsSync(join(pkgDir, file)));
}

// ---------------------------------------------------------------------------
// 2. plugin manifest
// ---------------------------------------------------------------------------

/**
 * `paseo-plugin.json` is what the registry validates at submission time: an
 * invalid translation key fails the publish there, after the npm upload has
 * already happened, so it is checked here instead.
 */
function checkManifest() {
  log("checking paseo-plugin.json");
  const path = join(pkgDir, "paseo-plugin.json");
  if (!existsSync(path)) fail("paseo-plugin.json is missing; Paseo cannot load the package");
  const manifest = readJson(path);

  if (typeof manifest.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(manifest.id)) {
    fail(`paseo-plugin.json id "${manifest.id}" must be a lowercase slug, `
      + "such as \"dsh-paseo-desktop\"");
  }
  if (typeof manifest.name !== "string" || manifest.name.trim() === "") {
    fail("paseo-plugin.json has no \"name\"; the registry shows it as the listing title");
  }
  if (typeof manifest.description !== "string" || manifest.description.trim() === "") {
    fail("paseo-plugin.json has no \"description\"; the registry shows it as the listing summary");
  }
  const requirement = manifest.requirements?.paseo;
  if (typeof requirement !== "string" || requirement.trim() === "") {
    fail("paseo-plugin.json has no requirements.paseo; a missing range means \"<0.8.0\" and "
      + "Paseo will refuse to load the plugin");
  }

  checkTranslations(manifest.translations);
  checkManifestAssets(manifest);
  return manifest;
}

/**
 * Translations are validated only when a plugin is published, and a bad key
 * fails that publish: keys must be standard language tags other than `en`, and
 * each value may set only `name` and `description`.
 */
function checkTranslations(translations) {
  if (translations === undefined) return;
  if (typeof translations !== "object" || translations === null || Array.isArray(translations)) {
    fail("paseo-plugin.json translations must be an object keyed by language tag");
  }
  for (const [tag, value] of Object.entries(translations)) {
    if (tag === "en") fail("paseo-plugin.json translations must not include \"en\"; "
      + "English is the manifest's own name and description");
    if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(tag) || !/^[a-z]{2,3}$/.test(tag.split("-")[0])) {
      fail(`paseo-plugin.json translations key "${tag}" is not a standard language tag; `
        + "use a tag such as \"zh-CN\"");
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      fail(`paseo-plugin.json translations["${tag}"] must be an object`);
    }
    for (const [field, text] of Object.entries(value)) {
      if (field !== "name" && field !== "description") {
        fail(`paseo-plugin.json translations["${tag}"] may set only name and description, `
          + `not "${field}"`);
      }
      if (typeof text !== "string" || text.trim() === "") {
        fail(`paseo-plugin.json translations["${tag}"].${field} must be a non-empty string; `
          + "remove the field to fall back to English");
      }
    }
    if (Object.keys(value).length === 0) {
      fail(`paseo-plugin.json translations["${tag}"] is empty; remove it or fill a field`);
    }
  }
}

/**
 * `icon` and `media` are package-relative paths with forward slashes. The
 * registry rejects anything outside the plugin directory and any media whose
 * extension it cannot classify.
 */
function checkManifestAssets(manifest) {
  if (manifest.icon !== undefined) {
    if (typeof manifest.icon !== "string" || !manifest.icon.toLowerCase().endsWith(".png")) {
      fail("paseo-plugin.json icon must be a PNG path; the provider icon (icon.svg) is a "
        + "separate, SVG convention");
    }
    checkAssetPath(manifest.icon, "icon");
  }
  if (manifest.media !== undefined) {
    if (!Array.isArray(manifest.media) || manifest.media.length === 0) {
      fail("paseo-plugin.json media must be a non-empty array of paths or HTTPS URLs");
    }
    for (const entry of manifest.media) {
      if (typeof entry !== "string" || entry === "") fail("paseo-plugin.json media entries must be non-empty strings");
      if (/^https:\/\//.test(entry)) {
        if (!MEDIA_EXTENSIONS.some((extension) => entry.toLowerCase().endsWith(extension))) {
          fail(`paseo-plugin.json media URL "${entry}" needs an image or video extension; `
            + "the registry cannot classify an extensionless URL");
        }
        continue;
      }
      checkAssetPath(entry, "media");
      if (!MEDIA_EXTENSIONS.some((extension) => entry.toLowerCase().endsWith(extension))) {
        fail(`paseo-plugin.json media "${entry}" must be an image or video the registry accepts `
          + `(${MEDIA_EXTENSIONS.join(", ")})`);
      }
    }
  } else if (hasClientUi()) {
    warn("the plugin ships client UI but declares no media; the registry asks for at least one "
      + "screenshot of the interface. Add it to paseo-plugin.json, or paste image URLs into the "
      + "submission issue");
  }
}

/** A plugin directory that the registry will accept a path for: inside, and on disk. */
function checkAssetPath(value, field) {
  if (value.includes("\\")) fail(`paseo-plugin.json ${field} "${value}" must use forward slashes`);
  if (value.startsWith("/") || value.split("/").includes("..")) {
    fail(`paseo-plugin.json ${field} "${value}" must stay inside the plugin directory`);
  }
  if (!existsSync(join(pkgDir, value))) fail(`paseo-plugin.json ${field} "${value}" does not exist`);
}

/** True when the package registers client contributions, which the registry wants shown. */
function hasClientUi() {
  const entry = join(pkgDir, "index.client.tsx");
  return existsSync(entry) && readFileSync(entry, "utf8").includes("client.");
}

// ---------------------------------------------------------------------------
// 3. listing pages
// ---------------------------------------------------------------------------

/**
 * `OVERVIEW.md` replaces the page a reviewer would otherwise write, so it must
 * obey the validator: plain facts, and none of the strings that make an
 * overview look like installation instructions.
 */
function checkOverviews(manifest) {
  log("checking overview pages");
  const overview = join(pkgDir, "OVERVIEW.md");
  const shippingOverview = pkg.files?.some((entry) => entry === "OVERVIEW.md" || entry === "OVERVIEW.*.md");
  if (!existsSync(overview)) {
    if (shippingOverview) fail("package.json lists OVERVIEW.md in \"files\" but it does not exist");
    warn("no OVERVIEW.md; the registry reviewer will write the listing page from the README instead");
    return;
  }
  checkOverviewText("OVERVIEW.md");
  if (!shippingOverview) {
    fail("OVERVIEW.md exists but package.json \"files\" does not ship it; the registry can only "
      + "use a page that arrives in the tarball. Add \"OVERVIEW.md\" and \"OVERVIEW.*.md\" to \"files\"");
  }

  const translations = Object.keys(manifest.translations ?? {});
  for (const tag of translations) {
    const path = join(pkgDir, `OVERVIEW.${tag}.md`);
    if (!existsSync(path)) {
      warn(`no OVERVIEW.${tag}.md; readers of "${tag}" get the English page. `
        + "Publish a translated overview or drop the translation from the manifest");
      continue;
    }
    checkOverviewText(`OVERVIEW.${tag}.md`);
  }
  for (const file of readdirSync(pkgDir)) {
    const match = /^OVERVIEW\.(.+)\.md$/.exec(file);
    if (match === null) continue;
    const tag = match[1];
    if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(tag) || !/^[a-z]{2,3}$/.test(tag.split("-")[0])) {
      fail(`${file} looks like an overview translation but "${tag}" is not a standard language `
        + "tag; the registry would read it as a language and show it to nobody. Rename it");
    }
  }
}

function checkOverviewText(file) {
  const text = readFileSync(join(pkgDir, file), "utf8");
  if (text.trim() === "") fail(`${file} is empty`);
  if (process.env.OVERVIEW_ALLOWED_COMMANDS === "1") return;
  const lowered = text.toLowerCase();
  for (const banned of BANNED_IN_OVERVIEW) {
    if (lowered.includes(banned)) {
      fail(`${file} contains "${banned}", which the registry overview validator rejects anywhere `
        + "in the page. Link to the README for setup commands instead");
    }
  }
}

// ---------------------------------------------------------------------------
// 4. the tarball
// ---------------------------------------------------------------------------

/**
 * Read the file list the published tarball will contain. `--ignore-scripts`
 * matches the docs: the dry run skips packaging scripts, so the generated files
 * must already be on disk.
 */
function packFileList() {
  const stdout = capture(pm, ["pack", "--dry-run", "--ignore-scripts", "--json"]);
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    fail(`could not parse the file list from ${pm} pack:\n${stdout}`);
  }
  // npm returns an array (or an object keyed by name); pnpm returns the entry itself.
  const entry = Array.isArray(parsed)
    ? parsed[0]
    : Array.isArray(parsed?.files)
      ? parsed
      : parsed?.[pkg.name] ?? Object.values(parsed ?? {})[0];
  if (entry === undefined || !Array.isArray(entry.files)) {
    fail(`${pm} pack returned no file list; run "${pm} pack --dry-run --ignore-scripts --json" by hand`);
  }
  return { files: entry.files.map((file) => String(file.path)), filename: String(entry.filename ?? "") };
}

/**
 * Compare what the runtime needs against what the tarball carries. A file that
 * exists only in the repository never reaches a user, and a tarball missing the
 * manifest or an entry does not load at all.
 */
function checkTarball(manifest) {
  log("inspecting the tarball");
  const { files, filename } = packFileList();
  const shipped = new Set(files);
  const expected = [
    "package.json",
    "paseo-plugin.json",
    ...RUNTIME_ENTRIES,
    ...RUNTIME_DIRS.flatMap((dir) => filesUnder(dir)),
  ];
  if (existsSync(join(pkgDir, "OVERVIEW.md"))) expected.push("OVERVIEW.md");
  for (const tag of Object.keys(manifest.translations ?? {})) {
    if (existsSync(join(pkgDir, `OVERVIEW.${tag}.md`))) expected.push(`OVERVIEW.${tag}.md`);
  }
  for (const asset of [manifest.icon, ...(manifest.media ?? [])]) {
    if (typeof asset === "string" && !/^https:\/\//.test(asset)) expected.push(asset);
  }
  if (existsSync(join(pkgDir, "npm-shrinkwrap.json"))) expected.push("npm-shrinkwrap.json");

  const missing = expected.filter((file) => !shipped.has(file));
  if (missing.length > 0) {
    fail(`the tarball would leave out ${missing.length} file(s) the registry or the runtime needs:\n`
      + missing.map((file) => `  ${file}`).join("\n")
      + "\n  Add the directory or file to package.json \"files\"");
  }
  const strays = files.filter((file) => file.endsWith(".map") || file.startsWith("scripts/"));
  if (strays.length > 0) warn(`the tarball carries development files: ${strays.join(", ")}`);
  log(`the tarball ${filename} carries ${files.length} files and includes every one of the `
    + `${expected.length} the registry and the runtime need`);
  return { files, filename };
}

// ---------------------------------------------------------------------------
// 5. publish, verify, hand off
// ---------------------------------------------------------------------------

/** Cheap correctness gates that need no network round-trip. */
function runLocalChecks() {
  if (skipChecks) return;
  log("checking locales");
  run("node", [join(pkgDir, "scripts", "check-locales.mjs")]);
  const tsc = join(pkgDir, "node_modules", "typescript", "bin", "tsc");
  if (existsSync(tsc)) {
    log("typechecking");
    run("node", [tsc, "--noEmit"]);
  } else {
    warn("skipping typecheck: install dev dependencies first to enable it");
  }
}

/** Fail early when the machine is not logged in, rather than at upload time. */
function checkAuth() {
  if (skipAuthCheck || checkOnly || dryRun) return;
  const user = capture(pm, ["whoami", "--registry", registry], { cwd: pkgDir });
  log(`authenticated as ${user}`);
}

/** Warn when the exact version is already on the registry; npm would refuse the upload. */
function checkVersionAvailable() {
  let published;
  try {
    published = capture(pm, ["view", `${pkg.name}@${pkg.version}`, "version", "--registry", registry]);
  } catch {
    return; // an unpublished name or an offline registry is not this check's business
  }
  if (published !== "") {
    warn(`${pkg.name}@${pkg.version} is already published on ${registry}; bump "version" `
      + "before releasing again (the registry pins whole versions)");
  }
}

function publish() {
  const args = ["publish", "--access", "public", "--registry", registry];
  if (dryRun) args.push("--dry-run");
  if (distTag !== undefined) args.push("--tag", distTag);
  if (otp !== undefined) args.push("--otp", otp);
  // pnpm and yarn run their own branch/remote checks; npm has no such flag.
  if ((noGitChecks || allowDirty) && pm !== "npm") args.push("--no-git-checks");
  log(`${pm} ${args.join(" ")}`);
  run(pm, args);
}

/** Confirm the upload landed, so the hand-off below cannot describe a failed release. */
function verifyPublished() {
  const published = capture(pm, [
    "view", `${pkg.name}@${pkg.version}`, "version", "--registry", registry,
  ]);
  if (published !== pkg.version) {
    fail(`the registry reports "${published}" for ${pkg.name}@${pkg.version}`);
  }
  log(`verified ${pkg.name}@${pkg.version} on ${registry}`);
}

function printNextSteps(manifest) {
  const reference = `npm:${pkg.name}@${pkg.version}`;
  console.log(
    `\n[release] published ${pkg.name}@${pkg.version}`
    + `\n\n[release] verify the artifact on a test daemon, then tag the release:`
    + `\n  paseo plugin install ${reference}`
    + `\n  paseo plugin ls ${manifest.id}        # expect: running, no error`
    + `\n  git tag v${pkg.version} && git push origin v${pkg.version}`
    + `\n\n[release] submit to the plugin registry - this is what puts it in the market:`
    + `\n  ${SUBMIT_URL}`
    + `\n  title:    ${manifest.name}`
    + `\n  source:   ${reference}`
    + `\n  category: choose the closest fit (provider / integration / ui)`
    + (manifest.media === undefined
      ? "\n  media:    paste public image URLs; a plugin with interface screens needs at least one"
      : "")
    + `\n\n[release] the reviewer pins the approved version. Later ${pkg.name} releases join the `
    + `listing`
    + `\n[release] automatically; a new npm version auto-updates the registry PR, while a Git `
    + `release needs a`
    + `\n[release] new submission with the new ref.`
    + `\n  review policy: https://github.com/getpaseo/plugins/blob/main/REVIEW.md`,
  );
}

async function main() {
  log(`${pkg.name}@${pkg.version} -> ${registry}${checkOnly ? " (check only)" : dryRun ? " (dry run)" : ""}`);

  // 1. Rebuild the embedded bridge first: a stale `bridge-assets.ts` must show
  //    up as a dirty file below instead of silently shipping.
  log("regenerating bridge assets");
  run("node", [join(pkgDir, "scripts", "generate-bridge-assets.mjs")]);

  // 2. Refuse to publish from a dirty tree: the tarball is built from the
  //    working tree, so uncommitted files change what users install.
  const dirty = capture("git", ["--no-optional-locks", "status", "--porcelain"], { cwd: repoRoot });
  if (dirty !== "") {
    const files = dirty.split("\n").map((line) => `  ${line}`).join("\n");
    if (!allowDirty) {
      fail("working tree is not clean:\n" + files
        + "\n\n  commit or stash these changes, or re-run with --allow-dirty");
    }
    warn("publishing with uncommitted changes (--allow-dirty):\n" + files);
  }

  // 3. Everything the registry and Paseo validate, cheapest first.
  checkIdentity();
  const runtimeTree = checkRuntimeDependencies();
  const manifest = checkManifest();
  checkOverviews(manifest);
  runLocalChecks();
  checkTarball(manifest);
  checkAuth();
  checkVersionAvailable();

  if (checkOnly) {
    log("all checks passed; nothing was uploaded");
    return;
  }

  // 4. Confirm, upload, confirm it landed.
  if (!dryRun && !(await confirm(`Publish ${pkg.name}@${pkg.version} to ${registry}?`))) {
    log("aborted");
    process.exit(1);
  }
  publish();

  if (dryRun) {
    log("dry run complete; nothing was uploaded");
    return;
  }
  verifyPublished();
  if (runtimeTree === "none") {
    log("no runtime dependencies, so the package needs no shrinkwrap");
  }
  printNextSteps(manifest);
}

main().catch((error) => {
  if (error instanceof ReleaseError) {
    console.error(`\n[release] ${error.message}`);
    process.exit(1);
  }
  console.error(`\n[release] ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  process.exit(1);
});
