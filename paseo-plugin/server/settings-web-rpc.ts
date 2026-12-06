import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  settingsWebCloseRpc,
  settingsWebOpenRpc,
  settingsWebStatusRpc,
} from "../shared/settings-web-api";
import { SettingsWebHost } from "./settings-web";

const IDLE_STOP_MS = 10 * 60_000;

/**
 * Register the exact-UI settings screen.
 *
 * Start/stop answer immediately with the current state; the screen polls until
 * the Host reports its URL. A status poll keeps the temporary process alive;
 * ten minutes without one stops it, so a screen the user navigated away from
 * cannot leave it running forever.
 */
export function registerSettingsWebRpc(server: PluginServerContext): () => void {
  const web = new SettingsWebHost();
  let idle: ReturnType<typeof setTimeout> | undefined;

  const touch = (): void => {
    clearTimeout(idle);
    if (web.status().state === "stopped") return;
    idle = setTimeout(() => {
      void web.dispose();
    }, IDLE_STOP_MS);
    idle.unref?.();
  };

  server.handle(settingsWebStatusRpc, async () => {
    touch();
    return web.status();
  });

  server.handle(settingsWebOpenRpc, async () => {
    touch();
    void web.open().catch(() => undefined);
    return web.status();
  });

  server.handle(settingsWebCloseRpc, async () => {
    clearTimeout(idle);
    idle = undefined;
    return web.close();
  });

  return () => {
    clearTimeout(idle);
    idle = undefined;
    void web.dispose();
  };
}
