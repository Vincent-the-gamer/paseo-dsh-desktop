/**
 * The DSH plugin marketplace, read natively.
 *
 * There is no second DSH process here. The market already keeps a served copy
 * of its catalog under `<DSH home>/dsh-market/catalog-served/`; when that cache
 * exists it is the freshest and richest source (stars, downloads, categories)
 * and reading it costs one file read. Otherwise this module fetches the
 * npm-backed `dsh-plugin-catalog` index once and caches a compact copy.
 *
 * Installing is delegated to the existing `dsh plugin` job in `DshPlugins`;
 * this module only decides what the market shows and which entries are
 * installable through that command (npm specs).
 *
 * @module dsh-paseo/server/marketplace
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import type {
  MarketCategory,
  MarketEntry,
  MarketSearchInput,
  MarketSearchOutput,
} from "../shared/market-api";

const PUBLIC_CATALOG = "https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 45_000;

interface Catalog {
  source: "dshmarket" | "npm-catalog";
  fetchedAt: number;
  entries: MarketEntry[];
  categories: MarketCategory[];
  keys: string[];
}

interface DiskCache {
  fetchedAt: number;
  source: "npm-catalog";
  categories: MarketCategory[];
  entries: MarketEntry[];
}

function dshHome(): string {
  return process.env.DSH_HOME ?? join(homedir(), ".dsh");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function localized(value: unknown): { en?: string; zh?: string } {
  if (typeof value === "string") return { en: value, zh: value };
  if (!isRecord(value)) return {};
  return {
    ...(text(value.en) === undefined ? {} : { en: text(value.en) }),
    ...(text(value.zh) === undefined ? {} : { zh: text(value.zh) }),
  };
}

function httpUrl(value: unknown): string | undefined {
  const raw = text(value);
  if (raw === undefined) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function categoryList(value: unknown): string[] {
  if (typeof value === "string") return value === "" ? [] : [value];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item !== "");
}

function parseCategories(value: unknown): MarketCategory[] {
  if (!isRecord(value)) return [];
  const out: MarketCategory[] = [];
  for (const [id, raw] of Object.entries(value)) {
    const label = isRecord(raw) && isRecord(raw.title) ? raw.title : raw;
    const localizedLabel = localized(label);
    out.push({
      id,
      en: localizedLabel.en ?? id,
      zh: localizedLabel.zh ?? localizedLabel.en ?? id,
    });
  }
  return out.sort((left, right) => left.en.localeCompare(right.en));
}

function addDate(value: unknown): number | undefined {
  const raw = text(value);
  if (raw === undefined) return undefined;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** The market's own served catalog: `<DSH home>/dsh-market/catalog-served/v1/*.json`. */
function findServedCatalog(): string | undefined {
  const dir = join(dshHome(), "dsh-market", "catalog-served", "v1");
  if (!existsSync(dir)) return undefined;
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((name) => name.endsWith(".json"));
  } catch {
    return undefined;
  }
  let newest: { path: string; time: number } | undefined;
  for (const name of files) {
    const path = join(dir, name);
    try {
      const time = statSync(path).mtimeMs;
      if (newest === undefined || time > newest.time) newest = { path, time };
    } catch {
      // A cache file disappearing mid-scan is not a reason to fail the page.
    }
  }
  return newest?.path;
}

function normalizeServed(raw: unknown): Catalog | undefined {
  if (!isRecord(raw)) return undefined;
  const data = isRecord(raw.data) ? raw.data : raw;
  if (!Array.isArray(data.plugins)) return undefined;
  const entries: MarketEntry[] = [];
  for (const item of data.plugins) {
    if (!isRecord(item)) continue;
    const npm = text(item.npm);
    const name = npm ?? text(item.name);
    if (name === undefined) continue;
    const categories = categoryList(item.category);
    const page = httpUrl(item.page);
    const repository = httpUrl(item.url);
    entries.push({
      id: `${npm ?? name}#${text(item.owner) ?? ""}`,
      name,
      ...(text(item.name) === undefined ? {} : { title: text(item.name) }),
      ...(text(item.owner) === undefined ? {} : { owner: text(item.owner) }),
      description: localized(item.description),
      ...(categories[0] === undefined ? {} : { category: categories[0] }),
      ...(text(item.version) === undefined ? {} : { version: text(item.version) }),
      ...(number(item.stars) === undefined ? {} : { stars: number(item.stars) }),
      ...(number(item.downloads) === undefined ? {} : { downloads: number(item.downloads) }),
      ...(page === undefined ? {} : { homepage: page, page }),
      ...(repository === undefined ? {} : { repository }),
      ...(npm === undefined ? {} : { installName: npm }),
      ...(addDate(item.added) === undefined ? {} : { publishedAt: addDate(item.added) }),
    });
  }
  return {
    source: "dshmarket",
    fetchedAt: Date.now(),
    entries,
    categories: parseCategories(data.categories),
    keys: entries.map((entry) => searchKey(entry)),
  };
}

function normalizeNpmCatalog(raw: unknown): Catalog | undefined {
  if (!isRecord(raw) || !Array.isArray(raw.plugins)) return undefined;
  const entries: MarketEntry[] = [];
  for (const item of raw.plugins) {
    if (!isRecord(item)) continue;
    const name = text(item.name);
    if (name === undefined) continue;
    const versions = Array.isArray(item.versions) ? item.versions : [];
    const latest = isRecord(versions[0]) ? versions[0] : undefined;
    const latestVersion = latest === undefined ? undefined : text(latest.version);
    const latestStamp = latest === undefined ? undefined : number(latest.publishTimestamp);
    const metadata = isRecord(item.metadata) ? item.metadata : {};
    const repository = isRecord(item.repository) ? httpUrl(item.repository.url) : undefined;
    const categories = categoryList(metadata.category);
    entries.push({
      id: name,
      name,
      ...(text(item.title) === undefined ? {} : { title: text(item.title) }),
      description: localized(item.description),
      ...(categories[0] === undefined ? {} : { category: categories[0] }),
      ...(latestVersion === undefined ? {} : { version: latestVersion }),
      ...(httpUrl(item.homepage) === undefined ? {} : { homepage: httpUrl(item.homepage) }),
      ...(repository === undefined ? {} : { repository }),
      installName: name,
      ...(latestStamp === undefined ? {} : { publishedAt: latestStamp * 1000 }),
    });
  }
  return {
    source: "npm-catalog",
    fetchedAt: Date.now(),
    entries,
    categories: isRecord(raw.metadata) ? parseCategories(raw.metadata.categories) : [],
    keys: entries.map((entry) => searchKey(entry)),
  };
}

function searchKey(entry: MarketEntry): string {
  return [
    entry.name,
    entry.title ?? "",
    entry.owner ?? "",
    entry.description.en ?? "",
    entry.description.zh ?? "",
    entry.category ?? "",
  ].join("\n").toLowerCase();
}

function homeCachePath(): string {
  return join(dshHome(), "paseo-market", "catalog.json");
}

async function readDiskCache(): Promise<DiskCache | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(homeCachePath(), "utf8"));
    if (!isRecord(parsed) || !Array.isArray(parsed.entries)) return undefined;
    const fetchedAt = number(parsed.fetchedAt) ?? 0;
    return {
      fetchedAt,
      source: "npm-catalog",
      categories: Array.isArray(parsed.categories)
        ? parsed.categories.filter(isRecord).flatMap((row) => {
          const id = text(row.id);
          const en = text(row.en);
          const zh = text(row.zh);
          return id === undefined || en === undefined || zh === undefined ? [] : [{ id, en, zh }];
        })
        : [],
      entries: parsed.entries.filter(isMarketEntry),
    };
  } catch {
    return undefined;
  }
}

function isMarketEntry(value: unknown): value is MarketEntry {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && typeof value.name === "string" && isRecord(value.description);
}

async function writeDiskCache(catalog: Catalog): Promise<void> {
  const path = homeCachePath();
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  const payload = JSON.stringify({
    fetchedAt: catalog.fetchedAt,
    source: catalog.source,
    categories: catalog.categories,
    entries: catalog.entries,
  });
  await writeFile(temporary, payload, "utf8");
  await rename(temporary, path);
}

async function fetchNpmCatalog(): Promise<Catalog> {
  const response = await fetch(PUBLIC_CATALOG, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`the plugin catalog answered HTTP ${response.status}`);
  const raw: unknown = await response.json();
  const catalog = normalizeNpmCatalog(raw);
  if (catalog === undefined) throw new Error("the plugin catalog had no usable plugin list");
  return catalog;
}

export class Marketplace {
  private catalog: Catalog | undefined;
  private loading: Promise<Catalog | undefined> | undefined;
  private servedPath: string | undefined;
  private servedMtime = 0;

  async search(input: MarketSearchInput): Promise<MarketSearchOutput> {
    const query = (input.query ?? "").trim().toLowerCase();
    const category = (input.category ?? "").trim();
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 60;
    let stale = false;
    let errorDetail: string | undefined;
    let catalog: Catalog | undefined;

    try {
      catalog = await this.load(input.force === true);
    } catch (error) {
      errorDetail = error instanceof Error ? error.message : String(error);
      const cached = await readDiskCache();
      if (cached !== undefined) {
        catalog = {
          source: "npm-catalog",
          fetchedAt: cached.fetchedAt,
          entries: cached.entries,
          categories: cached.categories,
          keys: cached.entries.map((entry) => searchKey(entry)),
        };
        stale = true;
      }
    }
    if (catalog === undefined) {
      return {
        ok: false,
        total: 0,
        items: [],
        categories: [],
        ...(errorDetail === undefined ? {} : { errorDetail }),
      };
    }

    let indices = catalog.entries.map((_, index) => index);
    if (category !== "") {
      indices = indices.filter((index) => catalog.entries[index]?.category === category);
    }
    if (query !== "") {
      const terms = query.split(/\s+/u).filter(Boolean);
      indices = indices.filter((index) => {
        const key = catalog.keys[index] ?? "";
        return terms.every((term) => key.includes(term));
      });
    }
    indices.sort((left, right) => {
      const a = catalog.entries[left];
      const b = catalog.entries[right];
      if (a === undefined || b === undefined) return 0;
      const byStars = (b.stars ?? 0) - (a.stars ?? 0);
      if (byStars !== 0) return byStars;
      const byDownloads = (b.downloads ?? 0) - (a.downloads ?? 0);
      if (byDownloads !== 0) return byDownloads;
      const byTime = (b.publishedAt ?? 0) - (a.publishedAt ?? 0);
      if (byTime !== 0) return byTime;
      return a.name.localeCompare(b.name);
    });

    return {
      ok: true,
      total: indices.length,
      items: indices.slice(offset, offset + limit).map((index) => catalog.entries[index]).filter((entry): entry is MarketEntry => entry !== undefined),
      categories: catalog.categories,
      fetchedAt: catalog.fetchedAt,
      source: catalog.source,
      ...(stale ? { stale } : {}),
      ...(errorDetail === undefined ? {} : { errorDetail }),
    };
  }

  private load(force: boolean): Promise<Catalog | undefined> {
    if (this.loading !== undefined) return this.loading;
    this.loading = this.resolve(force).finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  private async resolve(force: boolean): Promise<Catalog | undefined> {
    const served = this.readServed(force);
    if (served !== undefined) return served;

    if (!force && this.catalog !== undefined && Date.now() - this.catalog.fetchedAt < CACHE_TTL_MS) {
      return this.catalog;
    }
    const disk = await readDiskCache();
    if (!force && disk !== undefined && Date.now() - disk.fetchedAt < CACHE_TTL_MS) {
      this.catalog = {
        source: "npm-catalog",
        fetchedAt: disk.fetchedAt,
        entries: disk.entries,
        categories: disk.categories,
        keys: disk.entries.map((entry) => searchKey(entry)),
      };
      return this.catalog;
    }

    try {
      const fetched = await fetchNpmCatalog();
      this.catalog = fetched;
      void writeDiskCache(fetched).catch(() => undefined);
      return fetched;
    } catch (error) {
      if (disk !== undefined) {
        this.catalog = {
          source: "npm-catalog",
          fetchedAt: disk.fetchedAt,
          entries: disk.entries,
          categories: disk.categories,
          keys: disk.entries.map((entry) => searchKey(entry)),
        };
        return this.catalog;
      }
      throw error;
    }
  }

  /** Re-read the market's served catalog only when its file changed. */
  private readServed(force: boolean): Catalog | undefined {
    const path = findServedCatalog();
    if (path === undefined) return undefined;
    let time: number;
    try {
      time = statSync(path).mtimeMs;
    } catch {
      return undefined;
    }
    if (!force && this.catalog?.source === "dshmarket" && this.servedPath === path && this.servedMtime === time) {
      return this.catalog;
    }
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
      const catalog = normalizeServed(parsed);
      if (catalog === undefined || catalog.entries.length === 0) return undefined;
      this.catalog = catalog;
      this.servedPath = path;
      this.servedMtime = time;
      return catalog;
    } catch {
      return undefined;
    }
  }
}
