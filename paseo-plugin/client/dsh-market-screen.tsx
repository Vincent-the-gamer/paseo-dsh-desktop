import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { openExternalUrl, useRpc } from "@getpaseo/plugin/client";
import { useTranslation } from "./i18n";
import { guardAsync } from "./guard";
import {
  marketSearchRpc,
  type MarketCategory,
  type MarketEntry,
  type MarketSearchInput,
} from "../shared/market-api";
import {
  jobStatusRpc,
  listRpc,
  setEnabledRpc,
  startJobRpc,
  type BundleInfo,
  type JobStatus,
  type PluginsSnapshot,
  type StartJobInput,
} from "../shared/dsh-plugins-api";

type ThemeColors = PluginSurfaceProps["theme"]["colors"];
type Styles = ReturnType<typeof createStyles>;
type Translate = (key: string, args?: Record<string, unknown>) => string;

const PAGE_SIZE = 60;

function createStyles(colors: ThemeColors, compact: boolean) {
  return {
    content: {
      padding: compact ? 16 : 24,
      paddingBottom: 40,
      gap: 14,
      width: "100%" as const,
      maxWidth: 960,
      alignSelf: "center" as const,
    },
    header: { gap: 4 },
    title: { color: colors.foreground, fontSize: compact ? 16 : 18, fontWeight: "600" as const },
    intro: { color: colors.foregroundMuted, fontSize: 13, lineHeight: 19 },
    toolbar: { gap: 8 },
    input: {
      color: colors.foreground,
      backgroundColor: colors.surface2,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 14,
    },
    tabRow: { flexDirection: "row" as const, gap: 8, flexWrap: "wrap" as const },
    tab: {
      borderBottomWidth: 2,
      borderBottomColor: "transparent",
      paddingHorizontal: 4,
      paddingVertical: 6,
    },
    tabActive: { borderBottomColor: colors.accent },
    tabText: { color: colors.foregroundMuted, fontSize: 13, fontWeight: "500" as const },
    tabTextActive: { color: colors.foreground, fontSize: 13, fontWeight: "600" as const },
    hidden: { display: "none" as const },
    chipRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
    chip: {
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
      backgroundColor: colors.surface1,
    },
    chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    chipText: { color: colors.foreground, fontSize: 12 },
    chipTextActive: { color: colors.accentForeground, fontSize: 12, fontWeight: "600" as const },
    meta: { color: colors.foregroundMuted, fontSize: 12 },
    card: {
      backgroundColor: colors.surface1,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      padding: compact ? 12 : 14,
      gap: 8,
    },
    cardTop: { flexDirection: "row" as const, alignItems: "flex-start", gap: 10, flexWrap: "wrap" as const },
    cardText: { flex: 1, minWidth: 200, gap: 3 },
    name: { color: colors.foreground, fontSize: 14, fontWeight: "600" as const },
    owner: { color: colors.foregroundMuted, fontSize: 11 },
    description: { color: colors.foregroundMuted, fontSize: 12.5, lineHeight: 18 },
    tags: { flexDirection: "row" as const, gap: 6, flexWrap: "wrap" as const },
    tag: {
      backgroundColor: colors.surface2,
      borderRadius: 6,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    tagText: { color: colors.foregroundMuted, fontSize: 11 },
    actions: { flexDirection: "row" as const, alignItems: "center", gap: 8, flexWrap: "wrap" as const },
    button: {
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 7,
      backgroundColor: colors.surface2,
    },
    buttonPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
    buttonDisabled: { opacity: 0.45 },
    buttonText: { color: colors.foreground, fontSize: 12.5, fontWeight: "500" as const },
    buttonPrimaryText: { color: colors.accentForeground, fontSize: 12.5, fontWeight: "600" as const },
    error: { color: colors.statusDanger, fontSize: 12, lineHeight: 18 },
    status: {
      backgroundColor: colors.surface1,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      gap: 8,
    },
  };
}

function ActionButton({
  label,
  onPress,
  disabled,
  primary,
  styles,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  styles: Styles;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        primary === true ? styles.buttonPrimary : null,
        disabled === true ? styles.buttonDisabled : null,
      ]}
    >
      <Text style={[styles.buttonText, primary === true ? styles.buttonPrimaryText : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function DshMarketScreen({ theme, layout }: PluginSurfaceProps) {
  const compact = layout.compact || layout.platform === "ios" || layout.platform === "android";
  const { t, locale } = useTranslation();
  const translate = t as unknown as Translate;
  const zh = locale.toLowerCase().startsWith("zh");
  const styles = useMemo(() => createStyles(theme.colors, compact), [theme.colors, compact]);

  const search = useRpc(marketSearchRpc);
  const list = useRpc(listRpc);
  const startJob = useRpc(startJobRpc);
  const setEnabled = useRpc(setEnabledRpc);
  const jobStatus = useRpc(jobStatusRpc);

  const [tab, setTab] = useState<"discover" | "installed">("discover");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [items, setItems] = useState<MarketEntry[]>([]);
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [total, setTotal] = useState(0);
  const [source, setSource] = useState<string | undefined>();
  const [fetchedAt, setFetchedAt] = useState<number | undefined>();
  const [stale, setStale] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bundles, setBundles] = useState<BundleInfo[]>([]);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [toggleBusy, setToggleBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadInstalled = useCallback(async (): Promise<void> => {
    try {
      const snapshot: PluginsSnapshot = await list({});
      setBundles(snapshot.bundles);
    } catch {
      // The market still works without installed badges.
    }
  }, [list]);

  const runSearch = useCallback(async (
    input: MarketSearchInput,
    append: boolean,
  ): Promise<void> => {
    const id = requestId.current + 1;
    requestId.current = id;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const result = await search(input);
      if (requestId.current !== id) return;
      if (!result.ok) {
        setError(result.errorDetail ?? translate("market.failed"));
        if (!append) setItems([]);
        return;
      }
      setItems((current) => append ? [...current, ...result.items] : result.items);
      setTotal(result.total);
      setCategories(result.categories);
      setSource(result.source);
      setFetchedAt(result.fetchedAt);
      setStale(result.stale === true);
    } catch (cause) {
      if (requestId.current !== id) return;
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (requestId.current === id) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [search, translate]);

  useEffect(() => {
    void loadInstalled();
  }, [loadInstalled]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void runSearch({ query, category, offset: 0, limit: PAGE_SIZE }, false);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, category, runSearch]);

  useEffect(() => {
    if (job === null || job.state !== "running") return;
    let cancelled = false;
    const timer = setInterval(() => {
      void jobStatus({ id: job.id }).then((next) => {
        if (cancelled) return;
        setJob(next);
        if (next.state !== "running") {
          if (next.state === "failed") setNotice(next.errorDetail ?? translate("market.installFailed"));
          void loadInstalled();
          void runSearch({ query, category, offset: 0, limit: PAGE_SIZE }, false);
        }
      }).catch(() => undefined);
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [job?.id, job?.state, jobStatus, loadInstalled, runSearch, query, category]);

  const installed = useMemo(() => {
    const map = new Map<string, BundleInfo>();
    for (const bundle of bundles) if (bundle.installed) map.set(bundle.name, bundle);
    return map;
  }, [bundles]);

  const installedBundles = useMemo(
    () => bundles
      .filter((bundle) => bundle.installed && bundle.kind !== "dependency")
      .sort((left, right) => left.name.localeCompare(right.name)),
    [bundles],
  );

  const begin = async (input: StartJobInput): Promise<void> => {
    setNotice(null);
    try {
      const started = await startJob(input);
      if (!started.ok || started.id === undefined) {
        setNotice(started.errorDetail ?? translate("market.installFailed"));
        return;
      }
      setJob({
        id: started.id,
        kind: input.kind,
        state: "running",
        output: "",
        startedAt: Date.now(),
      });
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const install = (entry: MarketEntry): void => {
    if (entry.installName === undefined) return;
    guardAsync("install DSH plugin", async () => {
      const current = installed.get(entry.installName as string);
      if (current?.update !== undefined) {
        await begin({ kind: "update", name: current.name, version: current.update });
      } else {
        await begin({ kind: "install", spec: entry.installName as string });
      }
    });
  };

  const categoryLabel = (id: string): string => {
    const found = categories.find((row) => row.id === id);
    return found === undefined ? id : (zh ? found.zh : found.en);
  };

  const openLink = (url: string | undefined): void => {
    if (url === undefined) return;
    guardAsync("open plugin link", async () => {
      await openExternalUrl(url);
    });
  };

  const openPage = (entry: MarketEntry): void => {
    openLink(entry.page ?? entry.homepage);
  };

  const toggle = async (bundle: BundleInfo): Promise<void> => {
    setToggleBusy(bundle.name);
    setNotice(null);
    try {
      const result = await setEnabled({ name: bundle.name, enabled: !bundle.enabled });
      if (!result.ok) {
        setNotice(result.errorDetail ?? translate("market.toggleFailed"));
        return;
      }
      await loadInstalled();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setToggleBusy(null);
    }
  };

  const remove = (bundle: BundleInfo): void => {
    if (confirmRemove !== bundle.name) {
      setConfirmRemove(bundle.name);
      return;
    }
    setConfirmRemove(null);
    guardAsync("remove DSH plugin", async () => {
      await begin({ kind: "remove", name: bundle.name });
    });
  };

  const busy = job?.state === "running";

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>{translate("market.heading")}</Text>
          <Text style={styles.intro}>{translate("market.intro")}</Text>
        </View>

        <View style={styles.tabRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate("market.tabDiscover")}
            onPress={() => setTab("discover")}
            style={[styles.tab, tab === "discover" ? styles.tabActive : null]}
          >
            <Text style={tab === "discover" ? styles.tabTextActive : styles.tabText}>
              {translate("market.tabDiscover")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate("market.tabInstalled", { count: installedBundles.length })}
            onPress={() => setTab("installed")}
            style={[styles.tab, tab === "installed" ? styles.tabActive : null]}
          >
            <Text style={tab === "installed" ? styles.tabTextActive : styles.tabText}>
              {translate("market.tabInstalled", { count: installedBundles.length })}
            </Text>
          </Pressable>
        </View>

        <View style={tab === "discover" ? undefined : styles.hidden}>
        <View style={styles.toolbar}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={translate("market.searchPlaceholder")}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={translate("market.searchPlaceholder")}
            style={styles.input}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.chipRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={translate("market.all")}
                onPress={() => setCategory("")}
                style={[styles.chip, category === "" ? styles.chipActive : null]}
              >
                <Text style={category === "" ? styles.chipTextActive : styles.chipText}>
                  {translate("market.all")}
                </Text>
              </Pressable>
              {categories.map((row) => (
                <Pressable
                  key={row.id}
                  accessibilityRole="button"
                  accessibilityLabel={row.id}
                  onPress={() => setCategory(row.id)}
                  style={[styles.chip, category === row.id ? styles.chipActive : null]}
                >
                  <Text style={category === row.id ? styles.chipTextActive : styles.chipText}>
                    {zh ? row.zh : row.en}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <View style={styles.actions}>
            <ActionButton
              label={translate("market.refresh")}
              onPress={() => guardAsync("refresh market", () => runSearch({ query, category, offset: 0, limit: PAGE_SIZE, force: true }, false))}
              disabled={loading || busy}
              styles={styles}
            />
            {loading ? <ActivityIndicator size="small" color={theme.colors.foregroundMuted} /> : null}
            <Text style={styles.meta}>
              {translate("market.count", { total })}
              {source === undefined ? "" : ` · ${source}`}
              {fetchedAt === undefined ? "" : ` · ${new Date(fetchedAt).toLocaleString()}`}
              {stale ? ` · ${translate("market.stale")}` : ""}
            </Text>
          </View>
        </View>

        {error === null ? null : <Text style={styles.error}>{error}</Text>}
        {notice === null ? null : <Text style={styles.error}>{notice}</Text>}
        {busy ? (
          <View style={styles.status}>
            <Text style={styles.meta}>
              {translate(job?.kind === "update"
                ? "market.updating"
                : job?.kind === "remove"
                  ? "market.removing"
                  : "market.installing")}
            </Text>
            {job?.output === undefined || job.output === "" ? null : (
              <Text style={styles.meta}>{job.output.split("\n").slice(-4).join("\n")}</Text>
            )}
          </View>
        ) : null}

        {items.map((entry) => {
          const current = entry.installName === undefined ? undefined : installed.get(entry.installName);
          const update = current?.update;
          const canInstall = entry.installName !== undefined;
          const label = current !== undefined
            ? update === undefined
              ? translate("market.installed")
              : translate("market.update", { version: update })
            : canInstall
              ? translate("market.install")
              : translate("market.gitOnly");
          return (
            <View key={entry.id} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.cardText}>
                  <Text style={styles.name}>{entry.title ?? entry.name}</Text>
                  <Text style={styles.owner}>
                    {entry.name}
                    {entry.owner === undefined ? "" : ` · ${entry.owner}`}
                  </Text>
                  <Text style={styles.description}>
                    {zh
                      ? entry.description.zh ?? entry.description.en ?? ""
                      : entry.description.en ?? entry.description.zh ?? ""}
                  </Text>
                </View>
                <View style={styles.tags}>
                  {entry.version === undefined ? null : (
                    <View style={styles.tag}><Text style={styles.tagText}>v{entry.version}</Text></View>
                  )}
                  {entry.stars === undefined || entry.stars === 0 ? null : (
                    <View style={styles.tag}><Text style={styles.tagText}>★ {entry.stars}</Text></View>
                  )}
                  {entry.downloads === undefined || entry.downloads === 0 ? null : (
                    <View style={styles.tag}><Text style={styles.tagText}>↓ {entry.downloads}</Text></View>
                  )}
                  {entry.category === undefined ? null : (
                    <View style={styles.tag}><Text style={styles.tagText}>{categoryLabel(entry.category)}</Text></View>
                  )}
                </View>
              </View>
              <View style={styles.actions}>
                <ActionButton
                  label={label}
                  onPress={() => install(entry)}
                  disabled={!canInstall || busy || (current !== undefined && update === undefined)}
                  primary={current === undefined && canInstall}
                  styles={styles}
                />
                {entry.page === undefined && entry.homepage === undefined ? null : (
                  <ActionButton
                    label={translate("market.openPage")}
                    onPress={() => openPage(entry)}
                    styles={styles}
                  />
                )}
                {entry.repository === undefined ? null : (
                  <ActionButton
                    label={translate("market.github")}
                    onPress={() => openLink(entry.repository)}
                    styles={styles}
                  />
                )}
              </View>
            </View>
          );
        })}

        {items.length < total ? (
          <View style={styles.actions}>
            <ActionButton
              label={loadingMore ? translate("market.loading") : translate("market.loadMore")}
              onPress={() => guardAsync("load more market entries", () => runSearch({
                query,
                category,
                offset: items.length,
                limit: PAGE_SIZE,
              }, true))}
              disabled={loadingMore || loading}
              styles={styles}
            />
          </View>
        ) : null}
        </View>

        <View style={tab === "installed" ? undefined : styles.hidden}>
          <View style={styles.actions}>
            <ActionButton
              label={translate("market.refresh")}
              onPress={() => guardAsync("refresh installed plugins", loadInstalled)}
              disabled={loading || busy}
              styles={styles}
            />
            <Text style={styles.meta}>
              {translate("market.installedCount", { count: installedBundles.length })}
            </Text>
          </View>
          {installedBundles.length === 0 ? (
            <Text style={styles.meta}>{translate("market.installedEmpty")}</Text>
          ) : null}
          {installedBundles.map((bundle) => (
            <View key={bundle.name} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.cardText}>
                  <Text style={styles.name}>{bundle.name}</Text>
                  <Text style={styles.owner}>
                    {bundle.version === undefined ? "" : `v${bundle.version}`}
                    {bundle.update === undefined ? "" : ` → v${bundle.update}`}
                  </Text>
                  {bundle.description === undefined || bundle.description === "" ? null : (
                    <Text style={styles.description}>{bundle.description}</Text>
                  )}
                </View>
                <View style={styles.tags}>
                  <View style={styles.tag}>
                    <Text style={styles.tagText}>
                      {bundle.enabled ? translate("market.enabled") : translate("market.disabled")}
                    </Text>
                  </View>
                  {bundle.client ? (
                    <View style={styles.tag}><Text style={styles.tagText}>{translate("market.clientBadge")}</Text></View>
                  ) : null}
                  {bundle.update === undefined ? null : (
                    <View style={styles.tag}><Text style={styles.tagText}>{translate("market.updateTag")}</Text></View>
                  )}
                </View>
              </View>
              <View style={styles.actions}>
                <ActionButton
                  label={bundle.enabled ? translate("market.disable") : translate("market.enable")}
                  onPress={() => guardAsync("toggle DSH plugin", () => toggle(bundle))}
                  disabled={busy || toggleBusy === bundle.name || bundle.protected}
                  styles={styles}
                />
                {bundle.update === undefined ? null : (
                  <ActionButton
                    label={translate("market.update", { version: bundle.update })}
                    onPress={() => guardAsync("update DSH plugin", async () => {
                      await begin({ kind: "update", name: bundle.name, version: bundle.update as string });
                    })}
                    disabled={busy}
                    primary
                    styles={styles}
                  />
                )}
                <ActionButton
                  label={confirmRemove === bundle.name
                    ? translate("market.confirmRemove")
                    : translate("market.remove")}
                  onPress={() => remove(bundle)}
                  disabled={busy || !bundle.removable}
                  styles={styles}
                />
                {bundle.repository === undefined ? null : (
                  <ActionButton
                    label={translate("market.github")}
                    onPress={() => openLink(bundle.repository)}
                    styles={styles}
                  />
                )}
                {bundle.homepage === undefined || bundle.homepage === bundle.repository ? null : (
                  <ActionButton
                    label={translate("market.homepage")}
                    onPress={() => openLink(bundle.homepage)}
                    styles={styles}
                  />
                )}
              </View>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}
