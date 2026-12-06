import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { openExternalUrl, useRpc, useWorkspaces } from "@getpaseo/plugin/client";
import { useTranslation } from "./i18n";
import { guardAsync } from "./guard";
import {
  settingsWebCloseRpc,
  settingsWebOpenRpc,
  settingsWebStatusRpc,
  type SettingsWebStatus,
} from "../shared/settings-web-api";

type ThemeColors = PluginSurfaceProps["theme"]["colors"];
type Styles = ReturnType<typeof createStyles>;
type Translate = (key: string, args?: Record<string, unknown>) => string;

const STATE_KEYS: Record<SettingsWebStatus["state"], string> = {
  stopped: "settingsUi.state.stopped",
  starting: "settingsUi.state.starting",
  running: "settingsUi.state.running",
  stopping: "settingsUi.state.stopping",
  failed: "settingsUi.state.failed",
};

function createStyles(colors: ThemeColors, compact: boolean) {
  return {
    content: {
      padding: compact ? 16 : 24,
      paddingBottom: 40,
      gap: 14,
      width: "100%" as const,
      maxWidth: 880,
      alignSelf: "center" as const,
    },
    header: { gap: 4 },
    title: { color: colors.foreground, fontSize: compact ? 16 : 18, fontWeight: "600" as const },
    intro: { color: colors.foregroundMuted, fontSize: 13, lineHeight: 19 },
    card: {
      backgroundColor: colors.surface1,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      padding: compact ? 12 : 14,
      gap: 10,
    },
    cardFailed: { borderColor: colors.statusDanger },
    row: { flexDirection: "row" as const, alignItems: "center", gap: 8, flexWrap: "wrap" as const },
    state: { color: colors.foreground, fontSize: 14, fontWeight: "600" as const },
    meta: { color: colors.foregroundMuted, fontSize: 12 },
    notice: { color: colors.foregroundMuted, fontSize: 12, lineHeight: 18 },
    error: { color: colors.statusDanger, fontSize: 12, lineHeight: 18 },
    actions: { flexDirection: "row" as const, gap: 8, flexWrap: "wrap" as const },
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

/**
 * The exact DSH settings pages, in Paseo's in-app browser.
 *
 * The pages are DSH client bundles: models, IM, computer use, skins and the
 * rest are arbitrary React written against DSH's renderer. A native
 * reimplementation would not be "the same". The screen therefore starts the
 * Desktop application's own Host entry on a loopback port and opens its
 * authenticated URL in Paseo. The Host is temporary, sends no prompt, and can
 * be stopped from this screen.
 */
export function DshSettingsScreen({ theme, layout, navigation }: PluginSurfaceProps) {
  const compact = layout.compact || layout.platform === "ios" || layout.platform === "android";
  const { t } = useTranslation();
  const translate = t as unknown as Translate;
  const styles = useMemo(() => createStyles(theme.colors, compact), [theme.colors, compact]);
  const workspaces = useWorkspaces();

  const status = useRpc(settingsWebStatusRpc);
  const openHost = useRpc(settingsWebOpenRpc);
  const closeHost = useRpc(settingsWebCloseRpc);

  const [current, setCurrent] = useState<SettingsWebStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [pendingOpen, setPendingOpen] = useState(false);
  const autoStarted = useRef(false);
  const openedUrl = useRef<string | null>(null);

  const openInPaseo = useCallback(async (url: string): Promise<void> => {
    const target = navigation?.openBrowser;
    const workspace = workspaces[0];
    if (target !== undefined && workspace !== undefined) {
      target({ url, workspaceId: workspace.id, serverId: workspace.hostId });
      return;
    }
    await openExternalUrl(url);
  }, [navigation, workspaces]);

  const refresh = useCallback(async (): Promise<SettingsWebStatus | null> => {
    try {
      const next = await status({});
      setCurrent(next);
      return next;
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : String(error));
      return null;
    }
  }, [status]);

  const start = useCallback(async (): Promise<void> => {
    setBusy(true);
    setRequestError(null);
    try {
      const next = await openHost({});
      setCurrent(next);
      setPendingOpen(next.state === "running" || next.state === "starting");
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, [openHost]);

  useEffect(() => {
    let cancelled = false;
    void refresh().then((next) => {
      if (cancelled || next === null) return;
      if (next.state === "running" && next.url !== undefined) {
        setPendingOpen(true);
        return;
      }
      if (next.state === "stopped" || next.state === "failed") {
        if (autoStarted.current) return;
        autoStarted.current = true;
        void start();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refresh, start]);

  // Poll while booting, and keep the temporary Host warm while the screen is open.
  useEffect(() => {
    let cancelled = false;
    const timer = setInterval(() => {
      void status({}).then((next) => {
        if (cancelled) return;
        setCurrent(next);
        if (next.state === "failed" && next.errorDetail !== undefined) {
          setRequestError(next.errorDetail);
        }
      }).catch(() => undefined);
    }, current?.state === "starting" || current?.state === "stopping" ? 1000 : 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [status, current?.state]);

  useEffect(() => {
    if (!pendingOpen || current?.state !== "running" || current.url === undefined) return;
    if (openedUrl.current === current.url) {
      setPendingOpen(false);
      return;
    }
    openedUrl.current = current.url;
    setPendingOpen(false);
    void openInPaseo(current.url).catch((error: unknown) => {
      setRequestError(error instanceof Error ? error.message : String(error));
    });
  }, [pendingOpen, current?.state, current?.url, openInPaseo]);

  const stop = async (): Promise<void> => {
    setBusy(true);
    setRequestError(null);
    setPendingOpen(false);
    openedUrl.current = null;
    try {
      setCurrent(await closeHost({}));
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const state = current?.state ?? "stopped";
  const canOpen = state === "running" && current?.url !== undefined;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>{translate("settingsUi.heading")}</Text>
          <Text style={styles.intro}>{translate("settingsUi.intro")}</Text>
        </View>

        <View style={[styles.card, state === "failed" ? styles.cardFailed : null]}>
          <View style={styles.row}>
            <Text style={styles.state}>{translate(STATE_KEYS[state])}</Text>
            {state === "starting" || state === "stopping"
              ? <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
              : null}
            {current?.port === undefined
              ? null
              : <Text style={styles.meta}>{translate("settingsUi.endpoint", { port: current.port })}</Text>}
          </View>

          <View style={styles.actions}>
            <ActionButton
              label={canOpen ? translate("settingsUi.reopen") : translate("settingsUi.open")}
              onPress={() => guardAsync("open DSH settings", async () => {
                if (canOpen && current?.url !== undefined) {
                  setRequestError(null);
                  await openInPaseo(current.url);
                  return;
                }
                await start();
              })}
              disabled={busy || state === "starting" || state === "stopping"}
              primary={canOpen || state === "stopped" || state === "failed"}
              styles={styles}
            />
            {state === "running" || state === "starting" || state === "stopping" ? (
              <ActionButton
                label={translate("settingsUi.stop")}
                onPress={() => guardAsync("stop DSH settings", stop)}
                disabled={busy || state === "stopping"}
                styles={styles}
              />
            ) : null}
            <ActionButton
              label={translate("settingsUi.refresh")}
              onPress={() => guardAsync("refresh DSH settings", refresh)}
              disabled={busy}
              styles={styles}
            />
          </View>

          <Text style={styles.notice}>{translate("settingsUi.openHint")}</Text>
          <Text style={styles.notice}>{translate("settingsUi.notice")}</Text>
          {requestError === null ? null : <Text style={styles.error}>{requestError}</Text>}
          {current?.errorDetail === undefined ? null : <Text style={styles.error}>{current.errorDetail}</Text>}
        </View>
      </View>
    </ScrollView>
  );
}
