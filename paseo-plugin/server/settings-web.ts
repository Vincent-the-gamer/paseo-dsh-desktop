/**
 * The exact DSH settings UI, started on demand.
 *
 * The settings pages (models, IM, computer use, skins, …) are DSH client
 * bundles that draw against DSH's renderer. Reimplementing them natively is
 * not the same UI. This module starts the Desktop application's own Host entry
 * on a loopback port and returns the authenticated URL; Paseo's in-app browser
 * then shows the real thing. The process is temporary and never detaches.
 *
 * @module dsh-paseo/server/settings-web
 */
import { spawn, type ChildProcess } from "node:child_process";
import { z } from "zod";
import type { SettingsWebStatus } from "../shared/settings-web-api";
import { desktopWebHost } from "./desktop-launch";

const READY_TIMEOUT_MS = 120_000;
const STOP_TIMEOUT_MS = 20_000;

const hostMessageSchema = z.object({
  type: z.string(),
  url: z.string().optional(),
  message: z.string().optional(),
});

export class SettingsWebHost {
  private state: SettingsWebStatus = { state: "stopped" };
  private child: ChildProcess | undefined;
  private starting: Promise<SettingsWebStatus> | undefined;
  private stopping: Promise<SettingsWebStatus> | undefined;
  private expectedExit = false;
  private settleReady: ((status: SettingsWebStatus) => void) | undefined;
  private disposed = false;

  status(): SettingsWebStatus {
    return { ...this.state };
  }

  open(): Promise<SettingsWebStatus> {
    if (this.disposed) return Promise.resolve({ state: "failed", errorDetail: "The plugin was unloaded." });
    if (this.state.state === "running" || this.state.state === "starting") {
      return Promise.resolve(this.status());
    }
    if (this.starting !== undefined) return this.starting;
    const run = this.launch().finally(() => {
      this.starting = undefined;
    });
    this.starting = run;
    return run;
  }

  close(): Promise<SettingsWebStatus> {
    if (this.stopping !== undefined) return this.stopping;
    const child = this.child;
    if (child === undefined) {
      this.state = { state: "stopped" };
      return Promise.resolve(this.status());
    }
    this.expectedExit = true;
    this.state = { state: "stopping" };
    this.stopping = new Promise<SettingsWebStatus>((resolve) => {
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        clearTimeout(hard);
        this.child = undefined;
        this.state = { state: "stopped" };
        this.stopping = undefined;
        const pending = this.settleReady;
        this.settleReady = undefined;
        const status = this.status();
        pending?.(status);
        resolve(status);
      };
      const hard = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // Already gone.
        }
        setTimeout(finish, 500);
      }, STOP_TIMEOUT_MS);
      child.once("exit", finish);
      try {
        if (child.connected) child.send({ type: "shutdown" });
        else child.kill();
      } catch {
        try {
          child.kill();
        } catch {
          // Nothing left to stop.
        }
      }
    });
    return this.stopping;
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.settleReady = undefined;
    await this.close().catch(() => undefined);
  }

  private async launch(): Promise<SettingsWebStatus> {
    if (this.child !== undefined) await this.close();
    this.state = { state: "starting" };
    let host;
    try {
      host = desktopWebHost();
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : String(error));
    }
    let child: ChildProcess;
    try {
      child = spawn(host.command, host.args, {
        cwd: host.cwd,
        env: { ...process.env, ...host.env },
        stdio: ["ignore", "pipe", "pipe", "ipc"],
        windowsHide: true,
      });
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : String(error));
    }
    this.child = child;
    this.expectedExit = false;

    child.stdout?.on("data", () => undefined);
    child.stderr?.on("data", () => undefined);
    child.on("message", (message: unknown) => {
      this.onMessage(child, message);
    });
    child.on("error", (error) => {
      if (this.child !== child) return;
      this.expectedExit = true;
      this.child = undefined;
      this.fail(error.message);
    });
    child.on("exit", (code, signal) => {
      if (this.child !== child) return;
      this.child = undefined;
      if (this.expectedExit) return;
      this.fail(`the DSH Host exited (${signal ?? `code ${code ?? "unknown"}`})`);
    });

    return this.waitReady(child);
  }

  private waitReady(child: ChildProcess): Promise<SettingsWebStatus> {
    if (this.state.state !== "starting") return Promise.resolve(this.status());
    const { promise, resolve } = Promise.withResolvers<SettingsWebStatus>();
    const timer = setTimeout(() => {
      this.settleReady = undefined;
      if (this.child === child) {
        this.expectedExit = true;
        this.child = undefined;
        try {
          child.kill();
        } catch {
          // Already gone.
        }
      }
      this.state = {
        state: "failed",
        errorDetail: `the DSH Host did not report a URL within ${Math.round(READY_TIMEOUT_MS / 1000)}s`,
      };
      resolve(this.status());
    }, READY_TIMEOUT_MS);
    this.settleReady = (status) => {
      clearTimeout(timer);
      resolve(status);
    };
    return promise;
  }

  private onMessage(child: ChildProcess, message: unknown): void {
    if (this.child !== child) return;
    const parsed = hostMessageSchema.safeParse(message);
    if (!parsed.success) return;
    if (parsed.data.type === "ready") {
      const url = parsed.data.url;
      if (url === undefined || !/^https?:\/\//u.test(url)) return;
      let port: number | undefined;
      try {
        const parsedUrl = new URL(url);
        port = parsedUrl.port === "" ? undefined : Number(parsedUrl.port);
      } catch {
        return;
      }
      this.settle({
        state: "running",
        url,
        ...(port === undefined ? {} : { port }),
        ...(child.pid === undefined ? {} : { pid: child.pid }),
      });
      process.stderr.write(`[dsh-paseo] DSH settings UI ready on 127.0.0.1:${port ?? "?"}\n`);
      return;
    }
    if (parsed.data.type === "fatal") {
      this.expectedExit = true;
      this.child = undefined;
      this.fail(parsed.data.message ?? "the DSH Host reported a fatal startup error");
      try {
        child.kill();
      } catch {
        // Already gone.
      }
    }
  }

  private settle(status: SettingsWebStatus): void {
    this.state = status;
    const resolve = this.settleReady;
    this.settleReady = undefined;
    resolve?.(this.status());
  }

  private fail(detail: string): SettingsWebStatus {
    this.settle({ state: "failed", errorDetail: detail });
    return this.status();
  }
}
