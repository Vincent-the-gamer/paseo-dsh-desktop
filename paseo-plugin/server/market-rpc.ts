import type { PluginServerContext } from "@getpaseo/plugin/server";
import { marketSearchRpc } from "../shared/market-api";
import type { Marketplace } from "./marketplace";

/** Register the market screen's catalog search. */
export function registerMarketRpc(
  server: PluginServerContext,
  marketplace: Marketplace,
): void {
  server.handle(marketSearchRpc, async (input) => marketplace.search(input));
}
