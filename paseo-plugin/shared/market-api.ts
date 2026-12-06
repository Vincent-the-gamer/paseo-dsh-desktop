import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Wire contract for the native DSH plugin market.
 *
 * The catalog is read from the market's own on-disk cache when dshmarket has
 * populated it, and otherwise from the npm-backed public catalog. Entries are
 * already normalised on the server: only npm-installable plugins carry an
 * `installName`, because the plugin manager in this plugin installs through
 * `dsh plugin add`, which is an npm operation.
 */

export const marketEntrySchema = z.object({
  /** Stable id used as the React key. */
  id: z.string(),
  /** Display name (the npm package name for npm entries). */
  name: z.string(),
  title: z.string().optional(),
  owner: z.string().optional(),
  description: z.object({
    en: z.string().optional(),
    zh: z.string().optional(),
  }),
  category: z.string().optional(),
  version: z.string().optional(),
  stars: z.number().int().nonnegative().optional(),
  downloads: z.number().int().nonnegative().optional(),
  homepage: z.string().optional(),
  repository: z.string().optional(),
  /** npm name understood by `dsh plugin add`; absent for Git-only plugins. */
  installName: z.string().optional(),
  /** The public market page, for a browser link. */
  page: z.string().optional(),
  /** Rough freshness signal: version publish time, or the market's added date. */
  publishedAt: z.number().optional(),
});

export type MarketEntry = z.infer<typeof marketEntrySchema>;

export const marketCategorySchema = z.object({
  id: z.string(),
  en: z.string(),
  zh: z.string(),
});

export type MarketCategory = z.infer<typeof marketCategorySchema>;

export const marketSearchInputSchema = z.object({
  query: z.string().optional(),
  category: z.string().optional(),
  offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().positive().max(200).optional(),
  force: z.boolean().optional(),
});

export const marketSearchOutputSchema = z.object({
  ok: z.boolean(),
  total: z.number().int().nonnegative(),
  items: z.array(marketEntrySchema),
  categories: z.array(marketCategorySchema),
  fetchedAt: z.number().optional(),
  source: z.enum(["dshmarket", "npm-catalog", "cache"]).optional(),
  stale: z.boolean().optional(),
  errorDetail: z.string().optional(),
});

export type MarketSearchInput = z.infer<typeof marketSearchInputSchema>;
export type MarketSearchOutput = z.infer<typeof marketSearchOutputSchema>;

export const marketSearchRpc = defineRpc({
  name: "dsh-market.search",
  input: marketSearchInputSchema,
  output: marketSearchOutputSchema,
});
