import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Wire contract for the exact DSH settings UI.
 *
 * The settings pages are React client bundles written against DSH's renderer;
 * reproducing them natively would not be "the same". This screen starts the
 * Desktop application's own Host entry on a loopback port and hands its
 * authenticated URL to Paseo's in-app browser, so the UI is byte-for-byte the
 * one the desktop app draws. The process is temporary and can be stopped from
 * the screen.
 */

export const settingsWebStateSchema = z.enum(["stopped", "starting", "running", "stopping", "failed"]);

export const settingsWebStatusSchema = z.object({
  state: settingsWebStateSchema,
  /** Authenticated loopback URL; only present while running. */
  url: z.string().optional(),
  port: z.number().int().optional(),
  pid: z.number().int().optional(),
  errorDetail: z.string().optional(),
});

export type SettingsWebStatus = z.infer<typeof settingsWebStatusSchema>;

const emptyInputSchema = z.object({});

export const settingsWebStatusRpc = defineRpc({
  name: "dsh-settings-web.status",
  input: emptyInputSchema,
  output: settingsWebStatusSchema,
});

export const settingsWebOpenRpc = defineRpc({
  name: "dsh-settings-web.open",
  input: emptyInputSchema,
  output: settingsWebStatusSchema,
});

export const settingsWebCloseRpc = defineRpc({
  name: "dsh-settings-web.close",
  input: emptyInputSchema,
  output: settingsWebStatusSchema,
});
