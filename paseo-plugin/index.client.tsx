import type { PluginClientContext, PluginScreenProps, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { FailedRow, guardCleanup, installFatalGuard, report, withPluginBoundary } from "./client/guard";
import { MarketIcon, PluginsIcon, SlidersIcon } from "./client/icons";
import { DshMarketScreen } from "./client/dsh-market-screen";
import { DshPluginsPage } from "./client/dsh-plugins-page";
import { DshSettingsScreen } from "./client/dsh-settings-screen";
import { translateForLabel } from "./client/i18n";
import { bootstrapLanguage } from "./client/language";
import { persistentLabel } from "./client/labels";
import { contributeStreamStats } from "./client/stream-stats";
import {
  DISPLAY_SETTINGS_ID,
  contributeDisplaySettingsCommand,
  contributeTimelineSettings,
} from "./client/settings-screen";
import { contributeTimeline } from "./client/timeline";


function buildContributions(client: PluginClientContext) {
  bootstrapLanguage(client);
  const title = persistentLabel("plugins.page.title");
  const openDisplaySettings = () => client.openSettings(DISPLAY_SETTINGS_ID);
  const PluginsScreen = (props: PluginSurfaceProps) => (
    <DshPluginsPage {...props} openDisplaySettings={openDisplaySettings} />
  );
  const MarketScreen = (props: PluginSurfaceProps) => <DshMarketScreen {...props} />;
  const SettingsScreen = withPluginBoundary<PluginScreenProps>(
    "dsh settings",
    DshSettingsScreen,
    (props) => <FailedRow theme={props.theme} message={translateForLabel("settingsUi.renderFailed")} />,
  );
  const marketTitle = persistentLabel("market.page.title");
  const configTitle = persistentLabel("settingsUi.page.title");
  const cleanups = [
    guardCleanup("stream stats", () => contributeStreamStats(client)),
    guardCleanup("timeline", () => contributeTimeline(client)),
    guardCleanup("timeline settings", () => contributeTimelineSettings(client)),
    guardCleanup("display settings command", () => contributeDisplaySettingsCommand(client)),
    guardCleanup("plugins screen", () => client.addScreen({
      id: "dsh-plugins",
      title,
      Component: PluginsScreen,
    })),
    guardCleanup("plugins sidebar", () => client.addSidebarItem({
      id: "dsh-plugins",
      title,
      icon: PluginsIcon,
      surface: "dsh-plugins",
    })),
    guardCleanup("market screen", () => client.addScreen({
      id: "dsh-market",
      title: marketTitle,
      Component: MarketScreen,
    })),
    guardCleanup("market sidebar", () => client.addSidebarItem({
      id: "dsh-market",
      title: marketTitle,
      icon: MarketIcon,
      surface: "dsh-market",
    })),
    guardCleanup("config screen", () => client.addScreen({
      id: "dsh-config",
      title: configTitle,
      Component: SettingsScreen,
    })),
    guardCleanup("config sidebar", () => client.addSidebarItem({
      id: "dsh-config",
      title: configTitle,
      icon: SlidersIcon,
      surface: "dsh-config",
    })),
  ];
  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}

/**
 * Nothing this entry point does may reach the host as an exception: release
 * Hermes reports an uncaught plugin error as fatal and closes the whole app,
 * including for users who never opened a DSH screen.
 */
export default function contribute(client: PluginClientContext) {
  installFatalGuard();
  try {
    return buildContributions(client);
  } catch (error) {
    report("plugin client entry", error);
    return () => {};
  }
}
