// Capture helper self-test (capture/*, core/evidence-compare.ts).
//
// Pure cases always run. Browser cases run when `findChrome` finds one; with no
// Chrome they print `SKIP (no Chrome): browser cases` and pass, unless
// SPECMANAGER_REQUIRE_CHROME=1 turns the skip into a failure. Cases are added
// by the capture phase's rows, in order.
//
// Usage: node dist/selftest-capture.js

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

import { cellFileName, listCells, mockupFileName, parseCaptureList, resolveGoto } from "./capture/list.js";
import { CHROME_FLAGS, findChrome } from "./capture/chrome.js";
import { PipeDecoder, ProtocolSession, encodeMessage } from "./capture/protocol.js";
import { describeStep } from "./capture/steps.js";
import { mockResponse, patternRegExp } from "./capture/mock.js";
import { namedScreens, stripFrontmatter } from "./capture/mockups.js";
import { visibleWords } from "./capture/words.js";
import { buildReport, reportTable, scrubDeep, type CaptureReport } from "./capture/report.js";
import { parseCaptureArgs } from "./capture/args.js";
import { viewportHeight, webListProblems, type CellResult } from "./capture/run.js";
import { compareCells, statesToView } from "./capture/compare.js";
import { cellStatus } from "./core/evidence-compare.js";
import { SHEET_MAX_EDGE, SHEET_MAX_PIXELS, SHEET_MIN_SCALE, cellLabel, mockupLabel, pngDimensions, sheetHtml, sheetLayout, type SheetPlan, type SheetTile } from "./capture/sheet.js";
import type { UiEvidenceCell, UiEvidenceManifest } from "./core/types.js";
import { REDACTED, base32Decode, parseEnvFile, scrub, totp } from "./capture/secrets.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok — ${msg}`);
}

/** The message `fn` throws, or null when it does not throw. */
function thrown(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

const GOOD_LIST = {
  baseUrl: "http://127.0.0.1:5173",
  envFile: "/tmp/test.env",
  themes: ["light", "dark"],
  widths: ["390", 320],
  signIn: [{ goto: "/" }, { fill: "#email", env: "EMAIL" }, { fill: "#code", totp: "OTP_SECRET" }, { click: "text=Continue" }, { waitFor: "text=Home" }],
  mockups: { file: "/tmp/mockups.html" },
  states: [
    { id: "ready", mockup: 1, steps: [{ goto: "/request/abc" }, { waitFor: 500 }] },
    { id: "Expired Link", mockup: 4, mock: [{ url: "*/api/requests/abc", status: 410, json: {} }], steps: [{ goto: "https://example.test/x" }] },
  ],
};

/** A copy of GOOD_LIST with `patch` applied on top. */
function listWith(patch: Record<string, unknown>): Record<string, unknown> {
  return { ...structuredClone(GOOD_LIST), ...patch };
}

function listCases(): void {
  const list = parseCaptureList(GOOD_LIST);
  assert(list.platform === "web", "list: platform defaults to web");
  assert(list.widths[1] === "320", "list: a numeric width becomes a string");
  assert(list.states[1]!.mock[0]!.status === 410 && list.states[0]!.fresh === false, "list: per-state defaults filled");
  const cells = listCells(list);
  assert(cells.length === 8, "list: 2 states × 2 themes × 2 widths = 8 cells");
  assert(cells[0]!.file === "ready--light--390.png", "list: first cell file name");
  assert(cells.some((c) => c.file === "expired-link--dark--320.png" && c.state === "Expired Link"), "list: state id kebab-cased in the file name, kept in the cell");
  assert(cellFileName("s", "Dark", "iPhone SE (3rd generation)") === "s--dark--iphone-se-3rd-generation.png", "list: device name kebab-cased");
  assert(mockupFileName(4) === "mockup--4.png", "list: mockup file name");
  assert(resolveGoto("/a?b=1", "http://localhost:5173/x/") === "http://localhost:5173/a?b=1", "list: a path resolves under baseUrl");

  const dup = thrown(() => parseCaptureList(listWith({ states: [{ id: "a b" }, { id: "A-B" }] })));
  assert(dup?.includes("share the file name a-b--light--390.png"), "list: refuses two cells sharing a name");
  const sheet = thrown(() => parseCaptureList(listWith({ states: [{ id: "Sheet" }, { id: "mockup" }] })));
  assert(sheet?.includes(`"Sheet" is reserved`) && sheet.includes(`"mockup" is reserved`), "list: refuses state ids sheet and mockup, listing both");
  const file = thrown(() => parseCaptureList(listWith({ states: [{ id: "a", steps: [{ goto: "file:///etc/passwd" }] }] })));
  assert(file?.includes("not an http or https address"), "list: refuses a file: goto");
  const js = thrown(() => parseCaptureList(listWith({ states: [{ id: "a", steps: [{ goto: "javascript:alert(1)" }] }] })));
  assert(js?.includes("not an http or https address"), "list: refuses a javascript: goto");
  const noBase = thrown(() => parseCaptureList(listWith({ baseUrl: undefined })));
  assert(noBase?.includes("is a path but the list has no baseUrl"), "list: refuses a path goto with no baseUrl");
  const badBase = thrown(() => parseCaptureList(listWith({ baseUrl: "ftp://host" })));
  assert(badBase?.includes(`baseUrl "ftp://host"`), "list: refuses a non-http baseUrl");
  const twoSources = thrown(() => parseCaptureList(listWith({ signIn: [{ fill: "#a", text: "x", env: "E" }] })));
  assert(twoSources?.includes("exactly one of text, env or totp"), "list: refuses a fill with two sources");
  const noEnv = thrown(() => parseCaptureList(listWith({ envFile: undefined })));
  assert(noEnv?.includes("no envFile"), "list: refuses an env fill with no envFile");
  const unknownStep = thrown(() => parseCaptureList(listWith({ signIn: [{ hover: "#a" }] })));
  assert(unknownStep?.startsWith("Invalid capture list"), "list: refuses an unknown step");
  const unknownKey = thrown(() => parseCaptureList(listWith({ extra: 1 })));
  assert(unknownKey?.startsWith("Invalid capture list"), "list: refuses an unknown top-level key");
  const native = thrown(() =>
    parseCaptureList({ platform: "ios", themes: ["light"], widths: ["iPhone 16"], states: [{ id: "a", steps: [{ press: "Enter" }] }] })
  );
  assert(native?.includes("a ios list carries only id and mockup"), "list: refuses steps on a native list");
  const nativeOk = parseCaptureList({ platform: "android", themes: ["light"], widths: ["Pixel 9"], states: [{ id: "home", mockup: 2 }] });
  assert(listCells(nativeOk)[0]!.file === "home--light--pixel-9.png", "list: a native list with id and mockup parses");
}

/** RFC 4648 base32 of `bytes`, no padding (test helper). */
function base32(bytes: Buffer): string {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let acc = 0;
  let out = "";
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += abc[(acc >>> bits) & 31];
    }
  }
  return bits ? out + abc[(acc << (5 - bits)) & 31] : out;
}

function secretsCases(): void {
  const env = parseEnvFile(
    ["# test login", "", "EMAIL=pre-1@example.test", "export OTP_SECRET = 'JBSWY3DPEHPK3PXP'", 'NOTE="a # b"', "not a line", "EMPTY="].join("\n")
  );
  assert(env.EMAIL === "pre-1@example.test" && env.OTP_SECRET === "JBSWY3DPEHPK3PXP", "secrets: parseEnvFile reads plain, exported and quoted values");
  assert(env.NOTE === "a # b" && env.EMPTY === "" && Object.keys(env).length === 4, "secrets: parseEnvFile keeps # inside quotes and skips comments and junk");

  const seed1 = Buffer.from("12345678901234567890");
  assert(base32Decode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ").equals(seed1), "secrets: base32Decode");
  const vectors: [number, string][] = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  const ok = vectors.every(([t, code]) => totp(base32(seed1), t * 1000, { digits: 8 }) === code);
  assert(ok, "secrets: totp matches the six RFC 6238 SHA-1 vectors");
  const seed256 = Buffer.from("12345678901234567890123456789012");
  const seed512 = Buffer.from("1234567890123456789012345678901234567890123456789012345678901234");
  assert(totp(base32(seed256), 59000, { digits: 8, algorithm: "sha256" }) === "46119246", "secrets: totp RFC 6238 SHA-256 vector");
  assert(totp(base32(seed512), 59000, { digits: 8, algorithm: "sha512" }) === "90693936", "secrets: totp RFC 6238 SHA-512 vector");
  assert(totp(base32(seed1), 59000) === "287082", "secrets: totp defaults to 6 digits");
  const uri = `otpauth://totp/Pesso:pre-1?secret=${base32(seed1)}&digits=8&period=30&algorithm=SHA1`;
  assert(totp(uri, 1111111109000) === "07081804", "secrets: totp reads an otpauth URI");

  const text = "signed in as pre-1@example.test with code 123456 and key abc, again pre-1@example.test";
  const out = scrub(text, ["pre-1@example.test", "123456", "abc", "pre-1"]);
  assert(!out.includes("pre-1") && !out.includes("123456"), "secrets: scrub removes every value of four characters or more");
  assert(out.includes("key abc") && out.split(REDACTED).length === 4, "secrets: scrub leaves values under four characters and replaces longest first");
}

function chromeCases(): void {
  const none = (): boolean => false;
  const only = (want: string) => (f: string) => f === want;
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const macHome = "/Users/t/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const macChromium = "/Applications/Chromium.app/Contents/MacOS/Chromium";
  const homeEnv = { HOME: "/Users/t" };
  assert(findChrome(homeEnv, "darwin", only(mac)) === mac, "chrome: macOS /Applications Google Chrome");
  assert(findChrome(homeEnv, "darwin", only(macHome)) === macHome, "chrome: macOS ~/Applications Google Chrome");
  assert(findChrome(homeEnv, "darwin", (f) => f === macChromium || f === macHome) === macHome, "chrome: macOS prefers Google Chrome over Chromium");
  assert(findChrome(homeEnv, "darwin", only(macChromium)) === macChromium, "chrome: macOS Chromium");
  const linEnv = { PATH: "/usr/local/bin:/usr/bin" };
  assert(findChrome(linEnv, "linux", only("/usr/bin/chromium")) === "/usr/bin/chromium", "chrome: Linux chromium on PATH");
  assert(
    findChrome(linEnv, "linux", (f) => f === "/usr/bin/google-chrome-stable" || f === "/usr/local/bin/chromium") === "/usr/bin/google-chrome-stable",
    "chrome: Linux prefers google-chrome over chromium"
  );
  const winEnv = { PROGRAMFILES: "C:\\Program Files", "PROGRAMFILES(X86)": "C:\\Program Files (x86)", LOCALAPPDATA: "C:\\Users\\t\\AppData\\Local" };
  const winLocal = "C:\\Users\\t\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe";
  assert(findChrome(winEnv, "win32", only(winLocal)) === winLocal, "chrome: Windows %LOCALAPPDATA% chrome.exe");
  assert(findChrome({ ...linEnv, CHROME_PATH: "/opt/edge" }, "linux", (f) => f === "/opt/edge" || f === "/usr/bin/chromium") === "/opt/edge", "chrome: CHROME_PATH wins");
  assert(findChrome({ CHROME_PATH: "/missing" }, "linux", only("/usr/bin/chromium")) === null, "chrome: a missing CHROME_PATH falls through; nothing on PATH is null");
  for (const p of ["darwin", "linux", "win32"] as const) {
    assert(findChrome({ ...homeEnv, ...linEnv, ...winEnv }, p, none) === null, `chrome: none found on ${p} is null`);
  }
  const off = [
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
  ];
  assert(off.every((f) => CHROME_FLAGS.includes(f)), "chrome: CHROME_FLAGS hold every background-off flag");
  assert(
    CHROME_FLAGS.includes("--headless=new") && CHROME_FLAGS.includes("--remote-debugging-pipe") && !CHROME_FLAGS.some((f) => f.startsWith("--remote-debugging-port")),
    "chrome: headless over the pipe, never a port"
  );
  const disabled = (CHROME_FLAGS.find((f) => f.startsWith("--disable-features=")) ?? "").slice("--disable-features=".length).split(",");
  assert(
    CHROME_FLAGS.includes("--no-startup-window") &&
      ["NetworkTimeServiceQuerying", "PreconnectToSearch", "SafeBrowsingHashPrefixRealTimeLookups", "AimEnabled"].every((f) => disabled.includes(f)) &&
      CHROME_FLAGS.includes("--enable-features=SkipListAccountsWithoutGaiaCookies") &&
      CHROME_FLAGS.filter((f) => f.startsWith("--disable-features=")).length === 1,
    "chrome: the network probe's flags are on (plan 1.23), in one --disable-features"
  );
}

async function protocolCases(): Promise<void> {
  const a = encodeMessage({ id: 1, result: { word: "héllo" } });
  const b = encodeMessage({ method: "Page.loadEventFired", params: {} });
  assert(a[a.length - 1] === 0 && !a.subarray(0, -1).includes(0), "pipe: a message is its JSON ended by one NUL");
  const both = Buffer.concat([a, b]);
  const whole = new PipeDecoder().push(both);
  assert(whole.length === 2 && (whole[1] as { method: string }).method === "Page.loadEventFired", "pipe: two messages in one chunk");
  const split = new PipeDecoder();
  const got: unknown[] = [];
  const cut = a.indexOf(Buffer.from("é")) + 1; // inside the two-byte é
  for (const chunk of [a.subarray(0, cut), a.subarray(cut, -1), Buffer.concat([a.subarray(-1), b.subarray(0, 3)]), b.subarray(3)]) {
    got.push(...split.push(chunk));
  }
  assert(got.length === 2 && JSON.stringify(got[0]) === JSON.stringify({ id: 1, result: { word: "héllo" } }), "pipe: messages split across chunks, mid-character, reassemble");
  const bytes = [...both].map((n) => Buffer.from([n]));
  const one = new PipeDecoder();
  assert(bytes.flatMap((x) => one.push(x)).length === 2, "pipe: one byte per chunk still yields both messages");

  const toChrome = new PassThrough();
  const fromChrome = new PassThrough();
  const session = new ProtocolSession(toChrome, fromChrome);
  const sent: { id: number; method: string; sessionId?: string }[] = [];
  const reader = new PipeDecoder();
  toChrome.on("data", (c: Buffer) => sent.push(...(reader.push(c) as typeof sent)));
  const call = session.send("Page.navigate", { url: "http://127.0.0.1/" }, "S1");
  const bad = session.send("DOM.nope");
  const events: unknown[] = [];
  session.on("Page.loadEventFired", (p) => events.push(p), "S1");
  session.on("Page.loadEventFired", () => events.push("browser-level"));
  await new Promise((r) => setImmediate(r));
  assert(sent.length === 2 && sent[0]!.sessionId === "S1" && sent[1]!.sessionId === undefined, "session: calls carry their sessionId only when given");
  fromChrome.write(Buffer.concat([
    encodeMessage({ id: sent[1]!.id, error: { message: "'DOM.nope' wasn't found" } }),
    encodeMessage({ method: "Page.loadEventFired", params: { timestamp: 1 }, sessionId: "S1" }),
    encodeMessage({ id: sent[0]!.id, result: { frameId: "F" }, sessionId: "S1" }),
  ]));
  assert((await call).frameId === "F", "session: a reply resolves its own call");
  const err = await bad.then(() => null, (e: Error) => e.message);
  assert(err === "DOM.nope: 'DOM.nope' wasn't found", "session: an error reply rejects with the method named");
  assert(events.length === 1 && (events[0] as { timestamp: number }).timestamp === 1, "session: an event reaches only its session's handler");
  const late = session.send("Page.reload", {}, "S1", 5000);
  const timed = session.send("Page.slow", {}, undefined, 20).then(() => null, (e: Error) => e.message);
  assert((await timed) === "Page.slow did not answer within 20 ms", "session: a call times out");
  fromChrome.end();
  fromChrome.destroy();
  const closed = await late.then(() => null, (e: Error) => e.message);
  assert(closed === "Chrome closed the debugging pipe", "session: a closed pipe rejects pending calls");
}

function stepsCases(): void {
  const secret = "s3cret-Value";
  const steps = parseCaptureList({
    baseUrl: "http://127.0.0.1:1",
    envFile: "/tmp/x.env",
    themes: ["light"],
    widths: ["390"],
    signIn: [
      { goto: "/login" },
      { click: "text=Continue" },
      { fill: "#email", env: "EMAIL" },
      { fill: "#code", totp: "OTP_SECRET" },
      { fill: "#note", text: secret },
      { press: "Enter" },
      { waitFor: "text=Home" },
      { waitFor: 250 },
      { eval: `localStorage.setItem('token','${secret}')` },
    ],
    states: [{ id: "a" }],
  }).signIn;
  const lines = steps.map(describeStep);
  assert(
    JSON.stringify(lines) ===
      JSON.stringify([
        "goto /login",
        "click text=Continue",
        "fill #email ← env EMAIL",
        "fill #code ← totp OTP_SECRET",
        "fill #note ← text (12 chars)",
        "press Enter",
        "waitFor text=Home",
        "waitFor 250 ms",
        "eval (44 chars)",
      ]),
    "steps: describeStep names each of the six steps"
  );
  assert(!lines.join("\n").includes(secret), "steps: describeStep never prints a text or eval value");
}

function mockCases(): void {
  const re = patternRegExp("*/api/requests/?b?");
  assert(re.test("http://127.0.0.1:5173/api/requests/abc") && !re.test("http://x/api/requests/abcd"), "mock: * is any run, ? one character");
  assert(patternRegExp("*/a\\*b").test("http://x/a*b") && !patternRegExp("*/a\\*b").test("http://x/aXb"), "mock: a backslash escapes a wildcard");
  assert(patternRegExp("http://x/a.b").test("http://x/a.b") && !patternRegExp("http://x/a.b").test("http://x/aXb"), "mock: other characters are literal");
  const j = mockResponse({ url: "*", status: 410, json: { gone: true } });
  assert(j.responseCode === 410 && j.responseHeaders[0]!.value === "application/json" && Buffer.from(j.body, "base64").toString() === '{"gone":true}', "mock: json body and type");
  const t = mockResponse({ url: "*", status: 200, body: "<p>x</p>", contentType: "text/html" });
  assert(t.responseHeaders[0]!.value === "text/html" && Buffer.from(t.body, "base64").toString() === "<p>x</p>", "mock: body with its own type");
}

function mockupCases(): void {
  const doc = "---\nid: d\ntitle: 'x --- y'\n---\n<!doctype html><p>---</p>";
  assert(stripFrontmatter(doc) === "<!doctype html><p>---</p>", "mockups: stripFrontmatter drops the YAML block only");
  assert(stripFrontmatter("<!doctype html>") === "<!doctype html>", "mockups: a file with no frontmatter is unchanged");
  const list = parseCaptureList({ baseUrl: "http://127.0.0.1:1", themes: ["light"], widths: ["390"], states: [{ id: "a", mockup: 4 }, { id: "b", mockup: 1 }, { id: "c", mockup: 4 }, { id: "d" }] });
  assert(namedScreens(list).join() === "1,4", "mockups: namedScreens is ascending, each once");
}

function wordCases(): void {
  assert(visibleWords("State A\nReady to pay\n\nWelcome back", ["Ready to pay"]) === 4, "words: an exempt string is left out");
  assert(visibleWords("Pay now. Pay now.", ["Pay  now."]) === 2, "words: each exempt string is removed once, whitespace-insensitive");
  assert(visibleWords("One two", ["absent"]) === 2 && visibleWords("", []) === 0, "words: an absent exempt string changes nothing");
}

function reportCases(): void {
  const cell = (file: string, over: Partial<CellResult>): CellResult => ({
    state: "s", theme: "light", width: "390", file, error: null, unstable: false, byHand: false, text: "Pay now", words: 2, status: null, ...over,
  });
  const report = buildReport(
    [
      cell("s--light--390.png", { status: "unchanged" }),
      cell("s--dark--390.png", { unstable: true, status: "changed" }),
      cell("t--light--390.png", { error: "goto /t: the page threw", words: null, text: null, status: "failed" }),
      cell("h--light--390.png", { byHand: true, words: null, text: null }),
    ],
    [{ n: 1, file: "mockup--1.png", error: null }],
    "Chrome/159.0.0.0",
    2345,
    { dir: "/runs/r1", manifest: true, chrome: "Chrome/158.0.0.0" },
    ["sheet--s.png", "sheet--t.png"]
  );
  assert(
    JSON.stringify(reportTable(report)) ===
      JSON.stringify([
        "s--light--390.png  captured · 2 words · unchanged",
        "s--dark--390.png   unstable · 2 words · changed",
        "t--light--390.png  failed: goto /t: the page threw",
        "h--light--390.png  by hand",
        "mockup--1.png      captured",
        "2 captured (1 unstable), 1 failed, 1 by hand, 1 mockups (0 failed) · Chrome/159.0.0.0 · 2.3 s",
        "Compared with /runs/r1: 0 new, 1 changed, 0 recheck, 1 unchanged, 1 failed",
        "Chrome changed since the previous run: Chrome/158.0.0.0 → Chrome/159.0.0.0; expect every cell changed",
        "View: sheet--s.png, sheet--t.png",
      ]),
    "report: reportTable lines, totals, comparison and the files to view"
  );
  const none = reportTable(buildReport([], [], "Chrome/1", 0));
  assert(none.at(-2) === "No previous run: every cell is new" && none.at(-1) === "View: none", "report: with no --previous every cell is new");
  const empty = reportTable(buildReport([], [], "Chrome/1", 0, { dir: "/runs/r0", manifest: false, chrome: null }));
  assert(empty.at(-2) === "/runs/r0 has no manifest.json: every cell is new", "report: a --previous folder with no manifest says so");
  const scrubbed = scrubDeep({ a: ["token-1234", { b: "x token-1234 y" }], n: 3, z: null }, ["token-1234"]);
  assert(JSON.stringify(scrubbed) === JSON.stringify({ a: [REDACTED, { b: `x ${REDACTED} y` }], n: 3, z: null }), "report: scrubDeep reaches every nested string");
}

// A minimal PNG encoder for fixtures: one solid colour, 8-bit RGB.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** A `width` × `height` PNG of one colour. */
function solidPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A previous manifest naming `files`, each a clean cell unless `issues` says otherwise. */
function prevManifest(files: string[], issues: Record<string, UiEvidenceCell["issues"]> = {}): UiEvidenceManifest {
  return {
    featureId: "feat-x", phase: "p", run: "r1", createdAt: "2026-12-18T00:00:00.000Z", verdict: "pass", platform: "web", tools: "capture", mockups: [],
    cells: files.map((f) => {
      const [state, theme, width] = f.replace(/\.png$/, "").split("--") as [string, string, string];
      return { state, theme, width, screenshot: f, mockupScreen: null, reached: { how: "real", detail: "x" }, uncaptured: null, issues: issues[f] ?? [] };
    }),
  };
}

function compareCases(): void {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "specmanager-compare-test-"));
  try {
    const prev = path.join(work, "r1");
    const run = path.join(work, "r2");
    fs.mkdirSync(prev);
    fs.mkdirSync(run);
    const white = solidPng(4, 4, [255, 255, 255]);
    const red = solidPng(4, 4, [255, 0, 0]);
    const pairs: [string, Buffer | null, Buffer][] = [
      ["same--light--390.png", white, white],
      ["diff--light--390.png", white, red],
      ["flag--light--390.png", red, red],
      ["fresh--light--390.png", null, white],
    ];
    for (const [name, before, now] of pairs) {
      if (before) fs.writeFileSync(path.join(prev, name), before);
      fs.writeFileSync(path.join(run, name), now);
    }
    const high = [{ severity: "high" as const, kind: "mismatch" as const, text: "t" }];
    const m = prevManifest(["same--light--390.png", "diff--light--390.png", "flag--light--390.png", "fresh--light--390.png"], { "flag--light--390.png": high });
    const cellOf = (name: string) => m.cells.find((c) => c.screenshot === name);
    const got = pairs.map(([name]) => cellStatus(name, run, prev, cellOf(name))).join();
    assert(got === "unchanged,changed,recheck,new", "compare: cellStatus over four PNG pairs (same, different, same after a high mismatch, no earlier file)");

    const result = (file: string, over: Partial<CellResult> = {}): CellResult => {
      const [state, theme, width] = file.replace(/\.png$/, "").split("--") as [string, string, string];
      return { state, theme, width, file, error: null, unstable: false, byHand: false, text: null, words: null, status: null, ...over };
    };
    const cells = [
      ...pairs.map(([name]) => result(name)),
      result("wobble--light--390.png"),
      result("boom--light--390.png", { error: "x" }),
      result("hand--light--390.png", { byHand: true }),
    ];
    fs.writeFileSync(path.join(prev, "wobble--light--390.png"), white);
    fs.writeFileSync(path.join(run, "wobble--light--390.png"), white);
    cells[4]!.unstable = true;
    compareCells(cells, run, prev, prevManifest(["same--light--390.png", "diff--light--390.png", "flag--light--390.png", "wobble--light--390.png"], { "flag--light--390.png": high }));
    assert(
      cells.map((c) => c.status).join() === "unchanged,changed,recheck,new,changed,failed,",
      "compare: compareCells sets the five statuses; unstable reads changed; a by-hand cell with no PNG has none"
    );
    assert(statesToView(cells).join() === "diff,flag,fresh,wobble,boom", "compare: every state with a changed, new, recheck or failed cell is viewed");
    compareCells(cells, run, prev, null);
    assert(cells.slice(0, 5).every((c) => c.status === "new"), "compare: no previous manifest ⇒ every cell new");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

function sheetCases(): void {
  const tile = (file: string, width: number, height: number, label = file): SheetTile => ({ file, label, width, height });
  const mock = tile("mockup--1.png", 390, 600, mockupLabel(1));
  const within = (p: SheetPlan) => p.width <= SHEET_MAX_EDGE && p.height <= SHEET_MAX_EDGE && p.width * p.height <= SHEET_MAX_PIXELS;

  const full = sheetLayout("Ready", mock, [
    { theme: "light", tiles: [tile("ready--light--390.png", 390, 844), tile("ready--light--320.png", 320, 844)] },
    { theme: "dark", tiles: [tile("ready--dark--390.png", 390, 844), tile("ready--dark--320.png", 320, 844)] },
  ]);
  assert(full.length === 1 && full[0]!.file === "sheet--ready.png" && full[0]!.theme === null && full[0]!.scale === 1, "sheet: a small state is one sheet at full size");
  const f = full[0]!;
  assert(
    f.tiles.map((t) => t.file).join() === "mockup--1.png,ready--light--320.png,ready--light--390.png,ready--dark--320.png,ready--dark--390.png",
    "sheet: the first row starts with the mockup tile, then cells by ascending width; one row per theme"
  );
  assert(f.tiles.every((t) => t.w === t.width && t.h === t.height) && f.width === 1164 && f.height === 1784, "sheet: tiles are drawn at full size");
  assert(f.tiles[1]!.x === 422 && f.tiles[3]!.y === f.tiles[1]!.y + 844 + 16 + 24, "sheet: tiles sit side by side, rows below each other under their labels");

  const wide = sheetLayout("Desk", tile("mockup--2.png", 1280, 900), [
    { theme: "light", tiles: [tile("desk--light--1280.png", 1280, 900)] },
    { theme: "dark", tiles: [tile("desk--dark--1280.png", 1280, 900)] },
  ]);
  assert(wide.length === 1 && wide[0]!.scale < 1 && wide[0]!.scale >= SHEET_MIN_SCALE && within(wide[0]!), "sheet: a larger state is scaled to fit the caps");
  assert(wide[0]!.tiles.every((t) => t.w === Math.floor(t.width * wide[0]!.scale)), "sheet: every tile shares the sheet's scale");

  const tall = (theme: string) => ({ theme, tiles: [tile(`long--${theme}--390.png`, 390, 4000), tile(`long--${theme}--320.png`, 320, 4000)] });
  const split = sheetLayout("Long", mock, [tall("light"), tall("dark")]);
  assert(split.map((p) => `${p.file}/${p.theme}`).join() === "sheet--long--light.png/light,sheet--long--dark.png/dark", "sheet: under the minimum scale, one sheet per theme");
  assert(split.every((p) => p.tiles[0]!.file === "mockup--1.png" && p.tiles.length === 3 && within(p)), "sheet: each split sheet has the mockup tile and fits the caps");
  const lone = sheetLayout("Long", mock, [{ theme: "light", tiles: [tile("long--light--390.png", 390, 9000)] }]);
  assert(lone.length === 1 && lone[0]!.file === "sheet--long.png" && lone[0]!.scale < SHEET_MIN_SCALE, "sheet: one theme is never split");
  assert(SHEET_MAX_EDGE === 2576 && SHEET_MAX_PIXELS === 3_750_000 && SHEET_MIN_SCALE === 0.75, "sheet: the caps the legibility probe set (plan 1.24)");
  assert(sheetLayout("Gone", mock, [{ theme: "light", tiles: [] }]).length === 0, "sheet: no sheet when no cell has a tile");
  assert(sheetLayout("Plain", null, [tall("light")])[0]!.tiles.length === 2, "sheet: a state with no mockup has no mockup tile");

  assert(cellLabel("dark", "320", "changed") === "dark · 320 · changed" && cellLabel("light", "390", null) === "light · 390", "sheet: cell labels");
  assert(mockupLabel(4) === "mockup 4", "sheet: mockup label");
  const html = sheetHtml({ ...f, tiles: [{ ...f.tiles[0]!, label: "a<b" }] }, (file) => `data:image/png;base64,${file}`);
  assert(
    html.includes(`width:${f.width}px;height:${f.height}px`) && html.includes("a&lt;b") && html.includes('src="data:image/png;base64,mockup--1.png"') && html.includes("left:16px;top:40px"),
    "sheet: sheetHtml sizes the page, escapes labels and places each image"
  );
  const dims = pngDimensions(solidPng(7, 3, [0, 0, 0]));
  assert(dims.width === 7 && dims.height === 3 && thrown(() => pngDimensions(Buffer.from("nope"))) === "not a PNG", "sheet: pngDimensions reads the IHDR");
}

function argsCases(): void {
  const a = parseCaptureArgs(["/r/capture-list.json"]);
  assert(a.list === "/r/capture-list.json" && a.previous === null && !a.assemble && a.only === null && a.timeout === null, "args: the list alone");
  const b = parseCaptureArgs(["--previous", "/r1", "l.json", "--assemble", "--only=ready, expired", "--timeout", "90"]);
  assert(b.previous === "/r1" && b.assemble && b.only?.join("|") === "ready|expired" && b.timeout === 90 && b.list === "l.json", "args: every option, both value forms");
  const refusals: [string[], string][] = [
    [[], "missing the capture list path"],
    [["a.json", "b.json"], "give one capture list"],
    [["a.json", "--fast"], "unknown option --fast"],
    [["a.json", "--previous"], "--previous needs a value"],
    [["a.json", "--timeout", "0"], "is not a positive number"],
    [["a.json", "--only", ","], "--only names no state"],
  ];
  for (const [argv, want] of refusals) {
    const msg = thrown(() => parseCaptureArgs(argv));
    assert(msg?.includes(want) && msg.includes("usage: capture.js"), `args: refuses ${JSON.stringify(argv)} with the usage line`);
  }
  const list = parseCaptureList({ baseUrl: "http://127.0.0.1:1", themes: ["light", "sepia"], widths: ["390", "wide"], states: [{ id: "a" }] });
  const problems = webListProblems(list);
  assert(problems.length === 2 && problems[0]!.includes(`"wide"`) && problems[1]!.includes(`"sepia" needs themeSteps`), "run: a web list needs numeric widths and light/dark unless themeSteps");
  const themed = parseCaptureList({ baseUrl: "http://127.0.0.1:1", themes: ["sepia"], widths: ["390"], themeSteps: {}, states: [{ id: "a" }] });
  assert(webListProblems(themed).length === 0, "run: themeSteps allows any theme name");
  assert(viewportHeight(list, 390) === 844 && viewportHeight(list, 1280) === 900, "run: default viewport height by width");
  assert(viewportHeight({ ...list, viewportHeight: 700 }, 390) === 700, "run: the list's viewportHeight wins");
}

// ---------------------------------------------------------------------------
// Import isolation (R1): read the compiled import lines beside this self-test.

const DIST = path.dirname(fileURLToPath(import.meta.url));
const IMPORT_RE = /\bfrom\s*["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g;

/** The module specifiers a compiled file imports. */
function importsOf(file: string): string[] {
  return [...fs.readFileSync(file, "utf8").matchAll(IMPORT_RE)].map((m) => (m[1] ?? m[2])!);
}

/** Every compiled file `entry` reaches through relative imports, and every bare package it names. */
function importClosure(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    for (const spec of importsOf(file)) {
      if (spec.startsWith(".")) queue.push(path.resolve(path.dirname(file), spec));
      else if (!spec.startsWith("node:")) packages.add(spec);
    }
  }
  return { files: [...files], packages: [...packages] };
}

function isolationCases(): void {
  const coreDir = path.join(DIST, "core");
  const serverSide = [
    ...fs.readdirSync(coreDir).filter((f) => f.endsWith(".js")).map((f) => path.join(coreDir, f)),
    path.join(DIST, "mcp.js"),
    path.join(DIST, "board-server.js"),
  ];
  const leaks = serverSide.flatMap((f) => importsOf(f).filter((s) => /(^|\/)capture(\/|\.js$)/.test(s)).map((s) => `${path.relative(DIST, f)} → ${s}`));
  assert(serverSide.length > 3 && leaks.length === 0, `isolation: core, mcp.js and board-server.js never import capture/${leaks.length ? ` (${leaks.join(", ")})` : ""}`);
  const { files, packages } = importClosure(path.join(DIST, "capture.js"));
  const banned = packages.filter((p) => /^(ws|fastify|@fastify\/|@modelcontextprotocol\/)/.test(p));
  assert(files.length > 10 && banned.length === 0, `isolation: the helper never imports ws, Fastify or the MCP SDK (packages: ${packages.join(", ") || "none"})`);
}

// Disclosure (R21): the plugin README names the browser launch.
function readmeCases(): void {
  const readme = fs.readFileSync(path.resolve(DIST, "..", "..", "README.md"), "utf8");
  const bullet = readme.split("\n").find((l) => l.startsWith("- **May start a headless Chrome during a UI review.**")) ?? "";
  for (const fact of ["`server/dist/capture.js`", "temporary profile", "downloads no browser", "listens on no port", "mockups file", "run folder"]) {
    assert(bullet.includes(fact), `readme: the headless-Chrome bullet says ${fact}`);
  }
  assert(readme.includes("the pages the capture helper opens during a UI review"), "readme: the network sentence names the capture helper's pages");
}

// ---------------------------------------------------------------------------
// Browser cases: an in-process fixture app on 127.0.0.1 and the real command.

/** The fixture app's pages: light and dark by `prefers-color-scheme`. */
const FIXTURE_PAGES: Record<string, string> = {
  "/login":
    '<input id="email"><button onclick="localStorage.setItem(\'user\', document.getElementById(\'email\').value); document.body.innerHTML = \'<p>Signed in</p>\'">Continue</button>',
  "/a":
    '<h1>State A</h1><p>Ready to pay</p><p id="who"></p><div class="spin"></div><input id="note" autofocus value="focused">' +
    '<p id="user"></p>' +
    '<script>const u = localStorage.getItem("user"); document.getElementById("who").textContent = u === FIXTURE_EMAIL ? "Welcome back" : "Signed out"; document.getElementById("user").textContent = u || "";</script>',
  "/b":
    '<h1>State B</h1><p>Request expired</p><p class="fade">Fades in</p><p id="status">loading</p>' +
    '<script>fetch("/api/status").then((r) => r.json()).then((j) => (document.getElementById("status").textContent = j.text));</script>',
  "/tall": '<div style="height:2000px;background:linear-gradient(#fff,#888)">Tall</div><p>Bottom</p>',
  "/huge": '<div style="height:6000px;background:linear-gradient(#fff,#888)">Huge</div><p>Bottom</p>',
  "/fresh": "<h1>Fresh</h1>",
  "/tick": '<h1 id="t">0</h1><script>let n = 0; setInterval(() => (document.getElementById("t").textContent = String(++n)), 40);</script>',
};

/** The fixture login's email, kept in the env file only. */
const FIXTURE_EMAIL = "fixture-user-7731@example.test";

function fixturePage(body: string): string {
  return `<!doctype html><script>const FIXTURE_EMAIL = ${JSON.stringify(FIXTURE_EMAIL)};</script><html><head><meta charset="utf-8"><style>
body{margin:0;padding:24px;font:16px/1.4 sans-serif;background:#fff;color:#111}
@media (prefers-color-scheme: dark){body{background:#111;color:#eee}}
.spin{width:24px;height:24px;border:3px solid #888;border-top-color:transparent;border-radius:50%;animation:spin 0.6s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.fade{animation:fade 3s ease-out both}
@keyframes fade{from{opacity:0}to{opacity:1}}
</style></head><body>${body}</body></html>`;
}

/** Start the fixture app on a free loopback port: its base URL, hits per path, and a closer. */
async function fixtureServer(): Promise<{ baseUrl: string; hits: Map<string, number>; close: () => Promise<void> }> {
  const hits = new Map<string, number>();
  const server = http.createServer((req, res) => {
    const at = new URL(req.url ?? "/", "http://x").pathname;
    hits.set(at, (hits.get(at) ?? 0) + 1);
    if (at === "/api/status") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ text: "live" }));
      return;
    }
    const page = FIXTURE_PAGES[at];
    if (page === undefined) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(fixturePage(page));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    hits,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** The compiled helper beside this self-test. */
const CAPTURE_JS = fileURLToPath(new URL("./capture.js", import.meta.url));

/** Run the helper on `listFile` with `extra` arguments; never blocks the event loop. */
function runCapture(listFile: string, extra: string[] = []): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CAPTURE_JS, listFile, ...extra], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c: Buffer) => (stdout += c.toString()));
    child.stderr.on("data", (c: Buffer) => (stderr += c.toString()));
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

/** Width and height from a PNG's IHDR. */
function pngSize(file: string): { width: number; height: number } {
  const b = fs.readFileSync(file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** Write `list` as `<dir>/capture-list.json`; returns its path. */
function writeList(dir: string, list: Record<string, unknown>): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "capture-list.json");
  fs.writeFileSync(file, JSON.stringify(list, null, 2));
  return file;
}

/** The fixture's env file, written once per test run. */
function writeEnv(work: string): string {
  const file = path.join(work, "test.env");
  fs.writeFileSync(file, `EMAIL=${FIXTURE_EMAIL}\n`);
  return file;
}

/** A Design doc file: YAML frontmatter, then three `sm-screen` sections of known sizes. */
function writeMockups(work: string): string {
  const file = path.join(work, "mockups.html");
  const screen = (w: number, h: number, inner: string) =>
    `<section class="sm-screen" style="width:${w}px;height:${h}px;margin:20px;background:#eef">${inner}</section>`;
  fs.writeFileSync(
    file,
    `---\nid: design-fixture-001\nstage: design\ntitle: Fixture mockups\n---\n<!doctype html><html><head><meta charset="utf-8">` +
      `<style>body{margin:0;font:16px sans-serif}</style></head><body>` +
      screen(390, 600, "<h1>State A</h1><p data-sm-exempt>Ready to pay</p>") +
      `<section class="sm-note"><h2>Ready</h2></section>` +
      screen(390, 500, "<h1>Request expired</h1>") +
      screen(320, 400, "<h1>Unused</h1>") +
      `</body></html>`
  );
  return file;
}

/** The fixture's 2 states × 2 themes × 2 widths list: sign-in from the env file, one mocked route, mockups 1 and 2. */
function matrixList(baseUrl: string, envFile = "", mockupsFile = ""): Record<string, unknown> {
  return {
    baseUrl,
    ...(envFile ? { envFile } : {}),
    ...(mockupsFile ? { mockups: { file: mockupsFile } } : {}),
    themes: ["light", "dark"],
    widths: ["390", "320"],
    signIn: envFile ? [{ goto: "/login" }, { fill: "#email", env: "EMAIL" }, { click: "text=Continue" }, { waitFor: "text=Signed in" }] : [],
    states: [
      { id: "a", mockup: 1, steps: [{ goto: "/a" }, { waitFor: envFile ? "text=Welcome back" : "text=Ready to pay" }] },
      {
        id: "b",
        mockup: 2,
        mock: [{ url: "*/api/status", json: { text: "mocked" } }],
        steps: [{ goto: "/b" }, { waitFor: "text=mocked" }],
      },
    ],
  };
}

async function optionCases(work: string, baseUrl: string, hits: Map<string, number>): Promise<void> {
  const dir = path.join(work, "options");
  const before = { fresh: hits.get("/fresh") ?? 0, tall: hits.get("/tall") ?? 0 };
  const run = await runCapture(
    writeList(dir, {
      baseUrl,
      themes: ["light", "dark"],
      widths: ["390", "320"],
      states: [
        { id: "tall", fullPage: true, steps: [{ goto: "/tall" }, { waitFor: "text=Bottom" }] },
        { id: "hand", byHand: true },
        { id: "fresh", fresh: true, steps: [{ goto: "/fresh" }] },
        { id: "huge", fullPage: true, steps: [{ goto: "/huge" }, { waitFor: "text=Bottom" }] },
      ],
    })
  );
  assert(run.code === 0, `browser: options run exits 0${run.code === 0 ? "" : ` (got ${run.code}: ${run.stderr.trim()})`}`);
  const tall = pngSize(path.join(dir, "tall--light--390.png"));
  assert(tall.width === 390 && tall.height > 2000, "browser: fullPage captures the whole page at the cell's width");
  assert(
    !fs.readdirSync(dir).some((f) => f.startsWith("hand--")) && /hand--dark--320\.png\s+by hand/.test(run.stdout) && /, 4 by hand/.test(run.stdout),
    "browser: a byHand state is skipped and reported by hand"
  );
  assert(hits.get("/fresh")! - before.fresh === 4 && hits.get("/tall")! - before.tall === 1, "browser: fresh reaches the state again for every cell; the default reaches it once");
  const split = ["sheet--huge--light.png", "sheet--huge--dark.png"].map((f) => path.join(dir, f));
  assert(
    split.every((f) => fs.existsSync(f) && pngSize(f).height <= SHEET_MAX_EDGE) && !fs.existsSync(path.join(dir, "sheet--huge.png")),
    "sheets: a state that would drop under the minimum scale is split into one sheet per theme"
  );
  assert(/sheet--huge--dark\.png\s+sheet \d+×2576 · scale 0\.\d+/.test(run.stdout), "sheets: the table gives a scaled sheet's size and scale");
  assert(!fs.readdirSync(dir).some((f) => f.startsWith("sheet--hand")), "sheets: a by-hand state with no PNGs has no sheet");

  for (const t of ["light", "dark"]) for (const w of [390, 320]) fs.writeFileSync(path.join(dir, `hand--${t}--${w}.png`), solidPng(w, 844, [200, 220, 240]));
  const assembled = await runCapture(path.join(dir, "capture-list.json"), ["--assemble"]);
  assert(assembled.code === 0 && /hand--dark--320\.png\s+by hand · new/.test(assembled.stdout) && fs.existsSync(path.join(dir, "sheet--hand.png")), "assemble: by-hand PNGs are compared and get a sheet, with no capture");
  assert(/tall--light--390\.png\s+captured · \d+ words · new/.test(assembled.stdout) && hits.get("/tall")! - before.tall === 1, "assemble: cells the first run captured keep their words and are not captured again");
}

async function limitCases(work: string, baseUrl: string): Promise<void> {
  const one = { baseUrl, themes: ["light"], widths: ["390"] };
  const failing = {
    ...one,
    states: [
      { id: "boom", steps: [{ eval: "(() => { throw new Error('x'); })()" }] },
      { id: "hang", steps: [{ eval: "new Promise(() => {})" }] },
      { id: "after", steps: [{ goto: "/fresh" }] },
    ],
  };
  const file = writeList(path.join(work, "limits"), failing);
  const run = await runCapture(file);
  assert(run.code === 1, "limits: a failed state gives exit 1");
  assert(/boom--light--390\.png\s+failed: eval \(\d+ chars\): the page threw/.test(run.stdout), "limits: a throwing step fails its state, value-free");
  assert(/hang--light--390\.png\s+failed: .*within 10000 ms/.test(run.stdout), "limits: a step that never finishes fails after 10 s");
  assert(/after--light--390\.png\s+captured/.test(run.stdout) && fs.existsSync(path.join(work, "limits", "after--light--390.png")), "limits: the run goes on after failed states");

  const onlyDir = path.join(work, "only");
  const only = await runCapture(writeList(onlyDir, failing), ["--only", "after"]);
  assert(only.code === 0 && fs.readdirSync(onlyDir).filter((f) => f.endsWith(".png")).sort().join() === "after--light--390.png,sheet--after.png", "limits: --only runs just the named states");
  const unknown = await runCapture(path.join(onlyDir, "capture-list.json"), ["--only", "after,nope"]);
  assert(unknown.code === 2 && unknown.stderr.includes(`--only names no state "nope"`), "limits: --only with an unknown state exits 2");

  const slow = await runCapture(
    writeList(path.join(work, "slow"), { ...one, states: [{ id: "slow", steps: [{ waitFor: 2500 }] }, { id: "late", steps: [{ goto: "/fresh" }] }] }),
    ["--timeout", "2"]
  );
  assert(slow.code === 1 && /late--light--390\.png\s+failed: the run's time limit passed/.test(slow.stdout), "limits: --timeout stops new states once the run limit passes");
}

/** `--previous` against a recorded r1: unchanged, recheck and changed cells, and the sheets to view. */
async function previousCases(work: string, baseUrl: string, envFile: string, mockupsFile: string, r1: string): Promise<void> {
  const same = await runCapture(writeList(path.join(work, "p2"), matrixList(baseUrl, envFile, mockupsFile)), ["--previous", r1]);
  assert(
    same.code === 0 && same.stdout.includes(`Compared with ${r1}: 0 new, 0 changed, 1 recheck, 7 unchanged, 0 failed`),
    "compare: a rerun against r1 is unchanged but for the cell r1 found a high mismatch on"
  );
  assert(same.stdout.includes("View: sheet--a.png\n"), "compare: only the state with a recheck cell is viewed");
  const report = JSON.parse(fs.readFileSync(path.join(work, "p2", "capture-report.json"), "utf8")) as CaptureReport;
  assert(report.previous.dir === r1 && report.previous.manifest && report.cells.every((c) => c.status !== null), "compare: the report holds the previous folder and each cell's status");

  const moved = matrixList(baseUrl, envFile, mockupsFile);
  (moved.states as { mock?: unknown[] }[])[1]!.mock = [{ url: "*/api/status", json: { text: "mocked twice" } }];
  const changed = await runCapture(writeList(path.join(work, "p3"), moved), ["--previous", r1]);
  assert(
    changed.code === 0 && /b--dark--320\.png\s+captured · \d+ words · changed/.test(changed.stdout) && changed.stdout.includes("View: sheet--a.png, sheet--b.png"),
    "compare: a changed screen is changed and its sheet is viewed"
  );
  const bare = await runCapture(writeList(path.join(work, "p4"), matrixList(baseUrl, envFile, mockupsFile)), ["--previous", path.join(work, "tick")]);
  assert(bare.code === 0 && bare.stdout.includes("has no manifest.json: every cell is new"), "compare: a --previous folder with no manifest makes every cell new");
}

/** `--assemble` for a native list: refused without it; compared, tiled and sheeted with it. */
async function assembleCases(work: string): Promise<void> {
  const mockupsFile = writeMockups(work);
  const device = "iPhone 17 Pro";
  const list = { platform: "ios", themes: ["light", "dark"], widths: [device], mockups: { file: mockupsFile }, states: [{ id: "home", mockup: 1 }, { id: "send", mockup: 2 }] };
  const n1 = path.join(work, "n1");
  const listFile = writeList(n1, list);
  const refused = await runCapture(listFile);
  assert(refused.code === 2 && refused.stderr.includes("a ios list runs with --assemble"), "assemble: a native list without --assemble exits 2");

  const png = (dir: string, state: string, theme: string, rgb: [number, number, number]) =>
    fs.writeFileSync(path.join(dir, cellFileName(state, theme, device)), solidPng(402, 874, rgb));
  png(n1, "home", "light", [255, 255, 255]);
  png(n1, "home", "dark", [0, 0, 0]);
  png(n1, "send", "light", [255, 255, 255]);
  const first = await runCapture(listFile, ["--assemble"]);
  assert(
    first.code === 1 && /send--dark--iphone-17-pro\.png\s+failed: no PNG in the run folder/.test(first.stdout) && /home--light--iphone-17-pro\.png\s+captured · new/.test(first.stdout),
    "assemble: native PNGs are compared; a missing one fails, exit 1"
  );
  const sheet = pngSize(path.join(n1, "sheet--home.png"));
  assert(fs.existsSync(path.join(n1, "mockup--1.png")) && sheet.width === 16 + 390 + 16 + 402 + 16 && sheet.height === 16 + 2 * (24 + 874 + 16), "assemble: with Chrome, mockup tiles and a sheet per state");
  assert(first.stdout.includes("View: sheet--home.png, sheet--send.png"), "assemble: the table lists the sheets to view");

  const cells = ["home--light", "home--dark", "send--light"].map((c) => `${c}--iphone-17-pro.png`);
  fs.writeFileSync(path.join(n1, "manifest.json"), JSON.stringify({ ...prevManifest(cells), platform: "ios" }));
  const n2 = path.join(work, "n2");
  const listFile2 = writeList(n2, list);
  png(n2, "home", "light", [255, 255, 255]);
  png(n2, "home", "dark", [0, 0, 0]);
  png(n2, "send", "light", [255, 255, 255]);
  png(n2, "send", "dark", [0, 0, 0]);
  const second = await runCapture(listFile2, ["--assemble", "--previous", n1]);
  assert(
    second.code === 0 && second.stdout.includes(`Compared with ${n1}: 1 new, 0 changed, 0 recheck, 3 unchanged, 0 failed`) && second.stdout.includes("View: sheet--send.png\n"),
    "assemble: native re-review compares with --previous and views only the state with a new cell"
  );
  if (process.platform !== "win32") {
    fs.rmSync(path.join(n2, "capture-report.json"));
    const bare = await new Promise<{ code: number; stdout: string }>((resolve) => {
      const child = spawn(process.execPath, [CAPTURE_JS, listFile2, "--assemble", "--previous", n1], { env: { ...process.env, CHROME_PATH: "/usr/bin/true" }, stdio: ["ignore", "pipe", "ignore"] });
      let stdout = "";
      child.stdout.on("data", (c: Buffer) => (stdout += c.toString()));
      child.on("close", (code) => resolve({ code: code ?? -1, stdout }));
    });
    assert(
      bare.code === 0 && bare.stdout.includes("no Chrome: compared only") && bare.stdout.includes("3 unchanged") && bare.stdout.includes("View: send--dark--iphone-17-pro.png\n"),
      "assemble: with no Chrome it still compares and lists the cell PNGs to view"
    );
  }
}

async function matrixCases(work: string, baseUrl: string): Promise<void> {
  const dir = path.join(work, "r1");
  const envFile = writeEnv(work);
  const mockupsFile = writeMockups(work);
  const run = await runCapture(writeList(dir, matrixList(baseUrl, envFile, mockupsFile)));
  assert(run.code === 0, `browser: one command captures the matrix, exit 0${run.code === 0 ? "" : ` (got ${run.code}: ${run.stderr.trim()})`}`);
  const files = ["a", "b"].flatMap((s) => ["light", "dark"].flatMap((t) => ["390", "320"].map((w) => `${s}--${t}--${w}.png`)));
  assert(files.every((f) => fs.existsSync(path.join(dir, f))), "browser: 2 states × 2 themes × 2 widths = 8 PNGs");
  assert(
    files.every((f) => {
      const { width, height } = pngSize(path.join(dir, f));
      return width === Number(f.slice(-7, -4)) && height === 844;
    }),
    "browser: each PNG is its width × 844 at scale factor 1"
  );
  const light = fs.readFileSync(path.join(dir, "a--light--390.png"));
  const dark = fs.readFileSync(path.join(dir, "a--dark--390.png"));
  assert(!light.equals(dark), "browser: light and dark differ (prefers-color-scheme emulated)");
  assert(/8 captured \(0 unstable\), 0 failed, 2 mockups \(0 failed\) · (Headless)?Chrome\/\d/.test(run.stdout), "browser: the table ends with the totals and the Chrome version");
  assert(run.stdout.includes("fill #email ← env EMAIL") && run.stdout.includes("waitFor text=Welcome back"), "browser: signs in once with a fill from the env file");
  assert(run.stdout.includes("waitFor text=mocked"), "browser: a mocked route answers the page");
  assert(!(run.stdout + run.stderr).includes(FIXTURE_EMAIL), "browser: no env value in the helper's output");

  assert(
    /a--dark--320\.png\s+captured · 5 words/.test(run.stdout) && /b--light--390\.png\s+captured · 7 words/.test(run.stdout),
    "words: each cell's visible words, less its mockup's exempt strings"
  );
  const report = fs.readFileSync(path.join(dir, "capture-report.json"), "utf8");
  const parsed = JSON.parse(report) as CaptureReport;
  assert(
    parsed.cells.length === 8 && parsed.mockups.length === 2 && /Chrome\//.test(parsed.chrome) && parsed.elapsedMs > 0,
    "report: capture-report.json lists every cell and mockup, Chrome's version and the elapsed time"
  );
  const aText = parsed.cells.find((c) => c.file === "a--light--390.png")!.text ?? "";
  assert(aText.includes("Welcome back") && aText.includes(REDACTED), "report: each cell's page text, with the env value scrubbed");
  assert(!report.includes(FIXTURE_EMAIL) && !(run.stdout + run.stderr).includes(FIXTURE_EMAIL), "report: no env value in stdout, stderr or the report");
  const m1 = pngSize(path.join(dir, "mockup--1.png"));
  const m2 = pngSize(path.join(dir, "mockup--2.png"));
  assert(m1.width === 390 && m1.height === 600 && m2.width === 390 && m2.height === 500, "mockups: each named screen is clipped to its section");
  const sheetA = pngSize(path.join(dir, "sheet--a.png"));
  const sheetB = pngSize(path.join(dir, "sheet--b.png"));
  assert(
    sheetA.width === 1164 && sheetA.height === 1784 && sheetB.width === 1164 && sheetB.height === 1784,
    "sheets: one sheet per state at full size: the mockup tile, then the cells, one row per theme"
  );
  assert(/sheet--a\.png\s+sheet 1164×1784\n/.test(run.stdout) && run.stdout.includes("View: sheet--a.png, sheet--b.png"), "sheets: the table lists each sheet and the sheets to view");
  assert(parsed.sheets.length === 2 && parsed.sheets.every((x) => x.scale === 1 && x.error === null) && parsed.view.join() === "sheet--a.png,sheet--b.png", "sheets: the report lists the sheets and the files to view");
  assert(!fs.existsSync(path.join(dir, "mockup--3.png")), "mockups: a screen no state names is not captured");

  const dir2 = path.join(work, "r2");
  const second = await runCapture(writeList(dir2, matrixList(baseUrl, envFile, mockupsFile)));
  assert(
    second.code === 0 && [...files, "mockup--1.png", "mockup--2.png"].every((f) => fs.readFileSync(path.join(dir, f)).equals(fs.readFileSync(path.join(dir2, f)))),
    "browser: two runs write the same bytes (endless spinner, finite fade, focused input)"
  );
  const tick = await runCapture(
    writeList(path.join(work, "tick"), { ...matrixList(baseUrl), themes: ["light"], widths: ["390"], states: [{ id: "tick", steps: [{ goto: "/tick" }] }] })
  );
  assert(tick.code === 0 && /tick--light--390\.png\s+unstable/.test(tick.stdout) && /1 captured \(1 unstable\)/.test(tick.stdout), "browser: a page that never settles is saved and reported unstable");

  assert(run.stdout.includes("No previous run: every cell is new") && /a--light--390\.png\s+captured · \d+ words · new/.test(run.stdout), "compare: with no --previous every cell is new");

  const again = await runCapture(path.join(dir, "capture-list.json"));
  assert(again.code === 0, "browser: an unrecorded run folder can be captured again");
  const high = [{ severity: "high" as const, kind: "mismatch" as const, text: "t" }];
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(prevManifest(files, { "a--light--390.png": high })));
  const refused = await runCapture(path.join(dir, "capture-list.json"));
  assert(refused.code === 2 && refused.stderr.includes("already holds manifest.json"), "browser: a recorded run folder is refused, exit 2");
  await previousCases(work, baseUrl, envFile, mockupsFile, dir);

  const noFile = await runCapture(writeList(path.join(work, "nofile"), matrixList(baseUrl, "", path.join(work, "missing.html"))));
  assert(noFile.code === 2 && noFile.stderr.includes("cannot read the mockups file"), "mockups: an unreadable Design doc file exits 2");
  const nine = await runCapture(
    writeList(path.join(work, "nine"), { ...matrixList(baseUrl, "", mockupsFile), themes: ["light"], widths: ["390"], states: [{ id: "x", mockup: 9, steps: [{ goto: "/fresh" }] }] })
  );
  assert(nine.code === 1 && /mockup--9\.png\s+failed: the Design doc has no screen 9/.test(nine.stdout), "mockups: a screen the doc lacks fails, exit 1");

  const bad = await runCapture(writeList(path.join(work, "bad"), { ...matrixList(baseUrl), widths: ["wide"] }));
  assert(bad.code === 2 && bad.stderr.includes(`width "wide"`), "browser: an invalid list exits 2");
  if (process.platform !== "win32") {
    const deadFile = writeList(path.join(work, "dead"), matrixList(baseUrl));
    const dead = await new Promise<{ code: number; stderr: string }>((resolve) => {
      const child = spawn(process.execPath, [CAPTURE_JS, deadFile], { env: { ...process.env, CHROME_PATH: "/usr/bin/true" }, stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      child.stderr.on("data", (c: Buffer) => (stderr += c.toString()));
      child.on("close", (code) => resolve({ code: code ?? -1, stderr }));
    });
    assert(dead.code === 3 && dead.stderr.includes("Chrome did not answer"), "browser: a Chrome that never answers exits 3");
  }
}

/**
 * Browser cases, when Chrome is found. With none: a SKIP notice and a pass,
 * unless SPECMANAGER_REQUIRE_CHROME=1.
 */
async function browserCases(): Promise<void> {
  const chrome = findChrome(process.env, process.platform, fs.existsSync);
  if (chrome === null) {
    if (process.env.SPECMANAGER_REQUIRE_CHROME === "1") throw new Error("FAIL: no Chrome found and SPECMANAGER_REQUIRE_CHROME=1");
    console.log("SKIP (no Chrome): browser cases");
    return;
  }
  const server = await fixtureServer();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "specmanager-capture-test-"));
  try {
    await matrixCases(work, server.baseUrl);
    await optionCases(work, server.baseUrl, server.hits);
    await limitCases(work, server.baseUrl);
    await assembleCases(work);
  } finally {
    await server.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  listCases();
  secretsCases();
  chromeCases();
  await protocolCases();
  stepsCases();
  argsCases();
  mockCases();
  mockupCases();
  wordCases();
  reportCases();
  compareCases();
  sheetCases();
  isolationCases();
  readmeCases();
  await browserCases();
  console.log("\nAll capture assertions passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
