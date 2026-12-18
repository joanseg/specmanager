// Test-login secrets (R6): read the env file the list names, make TOTP codes,
// and scrub every loaded value out of anything the helper prints or writes.
// Never print a value from here.

import { createHmac } from "node:crypto";

/** What `scrub` puts in place of a secret value. */
export const REDACTED = "[redacted]";

/** Values shorter than this are not scrubbed: they would blank common words. */
export const SCRUB_MIN_LENGTH = 4;

/**
 * Parse `KEY=VALUE` lines. Skips blank lines and `#` comments, drops a leading
 * `export `, and unwraps one pair of matching single or double quotes.
 */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2]!;
    const q = value.match(/^(["'])(.*)\1$/);
    if (q) value = q[2]!;
    out[m[1]!] = value;
  }
  return out;
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Decode RFC 4648 base32, ignoring case, spaces, dashes and `=` padding. */
export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let acc = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const v = BASE32.indexOf(ch);
    if (v < 0) throw new Error("TOTP secret is not base32");
    acc = (acc << 5) | v;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((acc >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

export interface TotpOptions {
  digits?: number;
  period?: number;
  algorithm?: "sha1" | "sha256" | "sha512";
}

/** Secret and options from a base32 secret or an `otpauth://totp/…` URI. */
function totpSource(secret: string, opts: TotpOptions): { key: Buffer; digits: number; period: number; algorithm: string } {
  let digits = opts.digits ?? 6;
  let period = opts.period ?? 30;
  let algorithm: string = opts.algorithm ?? "sha1";
  let b32 = secret;
  if (secret.startsWith("otpauth://")) {
    const q = new URL(secret).searchParams;
    b32 = q.get("secret") ?? "";
    digits = Number(q.get("digits") ?? digits);
    period = Number(q.get("period") ?? period);
    algorithm = (q.get("algorithm") ?? algorithm).toLowerCase();
  }
  return { key: base32Decode(b32), digits, period, algorithm };
}

/** RFC 6238 code for `secret` (base32 or an otpauth URI) at `timeMs`. */
export function totp(secret: string, timeMs: number = Date.now(), opts: TotpOptions = {}): string {
  const { key, digits, period, algorithm } = totpSource(secret, opts);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(timeMs / 1000 / period)));
  const mac = createHmac(algorithm, key).update(counter).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(code).padStart(digits, "0");
}

/** Replace every value of `SCRUB_MIN_LENGTH` characters or more with `REDACTED`, longest first. */
export function scrub(text: string, values: Iterable<string>): string {
  const secrets = [...new Set(values)].filter((v) => v.length >= SCRUB_MIN_LENGTH).sort((a, b) => b.length - a.length);
  let out = text;
  for (const v of secrets) out = out.split(v).join(REDACTED);
  return out;
}
