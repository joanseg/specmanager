// Find and start the Chrome already on the machine (R5, R20). Looks only:
// nothing is downloaded or installed.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";

import { ProtocolSession } from "./protocol.js";

/** Flags every helper Chrome starts with; `--user-data-dir` is added per run. */
export const CHROME_FLAGS: readonly string[] = [
  "--headless=new",
  "--remote-debugging-pipe",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--disable-default-apps",
  "--disable-extensions",
  "--disable-domain-reliability",
  "--disable-client-side-phishing-detection",
  "--metrics-recording-only",
  "--disable-breakpad",
  "--no-pings",
  "--password-store=basic",
  "--use-mock-keychain",
  "--hide-scrollbars",
  "--force-color-profile=srgb",
  // Found by the network probe (plan 1.23): no start tab (its new-tab page
  // calls Google), no network-time ping, no search preconnect, no Safe
  // Browsing key fetch, no AI-mode eligibility call, no account list without
  // Google cookies.
  "--no-startup-window",
  "--disable-features=Translate,MediaRouter,OptimizationHints,NetworkTimeServiceQuerying,PreconnectToSearch,SafeBrowsingHashPrefixRealTimeLookups,AimEnabled",
  "--enable-features=SkipListAccountsWithoutGaiaCookies",
];

/** Candidate Chrome paths for `platform`, in search order, after `CHROME_PATH`. */
export function chromeCandidates(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform === "darwin") {
    const apps = ["Google Chrome.app/Contents/MacOS/Google Chrome", "Chromium.app/Contents/MacOS/Chromium"];
    const roots = ["/Applications", ...(env.HOME ? [path.posix.join(env.HOME, "Applications")] : [])];
    return apps.flatMap((app) => roots.map((r) => path.posix.join(r, app)));
  }
  if (platform === "win32") {
    const roots = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter((r): r is string => !!r);
    return roots.map((r) => path.win32.join(r, "Google", "Chrome", "Application", "chrome.exe"));
  }
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];
  const dirs = (env.PATH ?? "").split(path.posix.delimiter).filter(Boolean);
  return names.flatMap((n) => dirs.map((d) => path.posix.join(d, n)));
}

/**
 * The Chrome to start: `CHROME_PATH` when it exists, else the first existing
 * candidate for the platform (Google Chrome, then Chromium). Null when none.
 */
export function findChrome(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  exists: (file: string) => boolean
): string | null {
  const all = [...(env.CHROME_PATH ? [env.CHROME_PATH] : []), ...chromeCandidates(env, platform)];
  return all.find((f) => exists(f)) ?? null;
}

/** Chrome was not found, could not start, or did not answer in time (exit code 3). */
export class ChromeUnavailable extends Error {}

/** The one page target, attached with `flatten: true`. */
export interface CapturePage {
  sessionId: string;
  send(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<Record<string, unknown>>;
  on(method: string, handler: (params: Record<string, unknown>) => void): () => void;
  once(method: string, timeoutMs?: number): Promise<Record<string, unknown>>;
}

/** A running helper Chrome: its protocol session, version, page and profile. */
export interface CaptureBrowser {
  session: ProtocolSession;
  /** `product` from `Browser.getVersion`, e.g. `Chrome/159.0.8154.108` (headless=new reports plain `Chrome`). */
  version: string;
  page: CapturePage;
  profile: string;
  close(): Promise<void>;
}

/** How long Chrome has to answer its first call. */
export const CHROME_ANSWER_MS = 10_000;

/**
 * Start `chrome` headless on a fresh temp profile, over the debugging pipe
 * (fd 3 in, fd 4 out), and attach one blank page. The profile is removed on
 * `close()`, on process exit and on SIGINT or SIGTERM. Throws
 * `ChromeUnavailable` when Chrome does not answer within `answerMs`.
 */
export async function launchChrome(chrome: string, answerMs = CHROME_ANSWER_MS): Promise<CaptureBrowser> {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "specmanager-capture-"));
  const child = spawn(chrome, [...CHROME_FLAGS, `--user-data-dir=${profile}`], {
    stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
  });
  let exited = false;
  child.on("exit", () => (exited = true));
  child.on("error", () => (exited = true));

  const cleanupSync = (): void => {
    if (!exited) child.kill("SIGKILL");
    fs.rmSync(profile, { recursive: true, force: true });
  };
  const onSignal = (signal: NodeJS.Signals): void => {
    cleanupSync();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.once("exit", cleanupSync);
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  const unhook = (): void => {
    process.off("exit", cleanupSync);
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
  };

  const session = new ProtocolSession(child.stdio[3] as Writable, child.stdio[4] as Readable);
  let version: string;
  let page: CapturePage;
  try {
    version = String((await session.send("Browser.getVersion", {}, undefined, answerMs)).product);
    const { targetId } = await session.send("Target.createTarget", { url: "about:blank" }, undefined, answerMs);
    const { sessionId } = await session.send("Target.attachToTarget", { targetId, flatten: true }, undefined, answerMs);
    const sid = String(sessionId);
    page = {
      sessionId: sid,
      send: (method, params = {}, timeoutMs) => session.send(method, params, sid, timeoutMs),
      on: (method, handler) => session.on(method, handler, sid),
      once: (method, timeoutMs) => session.once(method, sid, timeoutMs),
    };
  } catch (err) {
    cleanupSync();
    unhook();
    throw new ChromeUnavailable(`Chrome did not answer: ${(err as Error).message}`);
  }

  const close = async (): Promise<void> => {
    unhook();
    if (!exited) {
      const gone = new Promise<void>((resolve) => child.once("exit", () => resolve()));
      await session.send("Browser.close", {}, undefined, 5_000).catch(() => undefined);
      const timer = setTimeout(() => child.kill("SIGKILL"), 5_000);
      await gone;
      clearTimeout(timer);
    }
    await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  };
  return { session, version, page, profile, close };
}
