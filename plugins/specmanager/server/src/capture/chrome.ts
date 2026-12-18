// Find and start the Chrome already on the machine (R5, R20). Looks only:
// nothing is downloaded or installed.

import path from "node:path";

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
  "--disable-features=Translate,MediaRouter,OptimizationHints",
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
