// A state's `mock` routes: answered through the protocol's Fetch domain, so
// the app under review sees a fixed status and body for each pattern.

import type { CapturePage } from "./chrome.js";
import type { CaptureMock } from "./list.js";

/** A Fetch-style URL pattern (`*` any run, `?` one character, `\` escapes) as a RegExp. */
export function patternRegExp(pattern: string): RegExp {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === "\\" && i + 1 < pattern.length) re += escape(pattern[++i]!);
    else if (ch === "*") re += ".*";
    else if (ch === "?") re += ".";
    else re += escape(ch);
  }
  return new RegExp(`^${re}$`);
}

function escape(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/** The status, headers and body a mock answers with. */
export function mockResponse(mock: CaptureMock): { responseCode: number; responseHeaders: { name: string; value: string }[]; body: string } {
  const json = mock.json !== undefined;
  const text = json ? JSON.stringify(mock.json) : (mock.body ?? "");
  const type = mock.contentType ?? (json ? "application/json" : "text/plain; charset=utf-8");
  return {
    responseCode: mock.status,
    responseHeaders: [{ name: "Content-Type", value: type }],
    body: Buffer.from(text, "utf8").toString("base64"),
  };
}

/**
 * Answer every request matching one of `mocks` (the first match wins) until
 * the returned function is awaited. No mocks: nothing is enabled.
 */
export async function installMocks(page: CapturePage, mocks: CaptureMock[]): Promise<() => Promise<void>> {
  if (!mocks.length) return async () => undefined;
  const matchers = mocks.map((m) => ({ re: patternRegExp(m.url), mock: m }));
  const off = page.on("Fetch.requestPaused", (params) => {
    const requestId = String(params.requestId);
    const url = String((params.request as { url?: string } | undefined)?.url ?? "");
    const hit = matchers.find((m) => m.re.test(url));
    const call = hit
      ? page.send("Fetch.fulfillRequest", { requestId, ...mockResponse(hit.mock) })
      : page.send("Fetch.continueRequest", { requestId });
    call.catch(() => undefined);
  });
  await page.send("Fetch.enable", { patterns: mocks.map((m) => ({ urlPattern: m.url, requestStage: "Request" })) });
  return async () => {
    off();
    await page.send("Fetch.disable").catch(() => undefined);
  };
}
