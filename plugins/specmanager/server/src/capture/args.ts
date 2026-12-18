// The capture command's arguments. Pure.

/** A refusal before anything is written: exit code 2. */
export class CaptureRefused extends Error {}

export interface CaptureArgs {
  /** Absolute or cwd-relative path of `capture-list.json`. */
  list: string;
  previous: string | null;
  assemble: boolean;
  /** State ids to run; null runs every state. */
  only: string[] | null;
  /** Whole-run limit in seconds; null for the default. */
  timeout: number | null;
}

export const USAGE =
  "usage: capture.js <capture-list.json> [--previous <run dir>] [--assemble] [--only <state,state>] [--timeout <seconds>]";

/** Parse `argv` (without node and the script). Throws `CaptureRefused` with the usage line. */
export function parseCaptureArgs(argv: string[]): CaptureArgs {
  const out: CaptureArgs = { list: "", previous: null, assemble: false, only: null, timeout: null };
  const positional: string[] = [];
  const refuse = (why: string): never => {
    throw new CaptureRefused(`${why}\n${USAGE}`);
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const value = (): string => {
      if (eq !== -1) return arg.slice(eq + 1);
      const next = argv[++i];
      if (next === undefined || next.startsWith("--")) refuse(`${name} needs a value`);
      return next!;
    };
    if (name === "--assemble" && eq === -1) out.assemble = true;
    else if (name === "--previous") out.previous = value();
    else if (name === "--only") out.only = value().split(",").map((s) => s.trim()).filter(Boolean);
    else if (name === "--timeout") {
      const v = value();
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0) refuse(`--timeout "${v}" is not a positive number of seconds`);
      out.timeout = n;
    } else refuse(`unknown option ${arg}`);
  }
  if (positional.length !== 1) refuse(positional.length ? "give one capture list" : "missing the capture list path");
  out.list = positional[0]!;
  if (out.only !== null && out.only.length === 0) refuse("--only names no state");
  return out;
}
