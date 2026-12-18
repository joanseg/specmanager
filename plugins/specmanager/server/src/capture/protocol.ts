// The DevTools protocol over Chrome's debugging pipe: each message is one JSON
// object ended by a NUL byte. `PipeDecoder` reassembles messages from chunks;
// `ProtocolSession` matches replies to calls and dispatches events.

import type { Readable, Writable } from "node:stream";

/** One message as written to the pipe: its JSON then a NUL byte. */
export function encodeMessage(message: unknown): Buffer {
  return Buffer.concat([Buffer.from(JSON.stringify(message), "utf8"), Buffer.from([0])]);
}

/** Splits a byte stream into NUL-ended JSON messages, across any chunking. */
export class PipeDecoder {
  private pending: Buffer[] = [];

  /** Feed a chunk; returns every message it completes, in order. */
  push(chunk: Buffer): unknown[] {
    const out: unknown[] = [];
    let start = 0;
    let end = chunk.indexOf(0, start);
    while (end !== -1) {
      this.pending.push(chunk.subarray(start, end));
      out.push(JSON.parse(Buffer.concat(this.pending).toString("utf8")));
      this.pending = [];
      start = end + 1;
      end = chunk.indexOf(0, start);
    }
    if (start < chunk.length) this.pending.push(chunk.subarray(start));
    return out;
  }
}

interface Reply {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string; code?: number };
  sessionId?: string;
}

type Waiter = { resolve: (r: Record<string, unknown>) => void; reject: (e: Error) => void; method: string };
type Handler = (params: Record<string, unknown>) => void;

/** A protocol client over a write stream (Chrome's fd 3) and a read stream (fd 4). */
export class ProtocolSession {
  private nextId = 1;
  private waiting = new Map<number, Waiter>();
  private handlers = new Map<string, Set<Handler>>();
  private closedError: Error | null = null;

  constructor(private readonly out: Writable, input: Readable) {
    const decoder = new PipeDecoder();
    input.on("data", (chunk: Buffer) => {
      for (const m of decoder.push(chunk)) this.dispatch(m as Reply);
    });
    input.on("close", () => this.fail(new Error("Chrome closed the debugging pipe")));
    input.on("error", (err) => this.fail(err));
    out.on("error", (err) => this.fail(err));
  }

  /** Call `method`; resolves with its result, rejects with its error. */
  send(method: string, params: Record<string, unknown> = {}, sessionId?: string, timeoutMs?: number): Promise<Record<string, unknown>> {
    if (this.closedError) return Promise.reject(this.closedError);
    const id = this.nextId++;
    const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
    const reply = new Promise<Record<string, unknown>>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, method });
    });
    this.out.write(encodeMessage(msg));
    if (timeoutMs === undefined) return reply;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`${method} did not answer within ${timeoutMs} ms`));
      }, timeoutMs);
    });
    return Promise.race([reply, timeout]).finally(() => clearTimeout(timer));
  }

  /** Listen for event `method` on `sessionId` (or the browser). Returns an unsubscribe. */
  on(method: string, handler: Handler, sessionId?: string): () => void {
    const key = `${sessionId ?? ""}|${method}`;
    const set = this.handlers.get(key) ?? new Set<Handler>();
    set.add(handler);
    this.handlers.set(key, set);
    return () => set.delete(handler);
  }

  /** Resolve with the next `method` event's params on `sessionId`. */
  once(method: string, sessionId?: string, timeoutMs?: number): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      const off = this.on(
        method,
        (params) => {
          clearTimeout(timer);
          off();
          resolve(params);
        },
        sessionId
      );
      if (timeoutMs !== undefined) {
        timer = setTimeout(() => {
          off();
          reject(new Error(`no ${method} within ${timeoutMs} ms`));
        }, timeoutMs);
      }
    });
  }

  private dispatch(m: Reply): void {
    if (m.id !== undefined) {
      const w = this.waiting.get(m.id);
      if (!w) return;
      this.waiting.delete(m.id);
      if (m.error) w.reject(new Error(`${w.method}: ${m.error.message}`));
      else w.resolve(m.result ?? {});
      return;
    }
    if (!m.method) return;
    for (const h of this.handlers.get(`${m.sessionId ?? ""}|${m.method}`) ?? []) h(m.params ?? {});
  }

  /** Reject every pending call and refuse later ones. */
  private fail(err: Error): void {
    if (this.closedError) return;
    this.closedError = err;
    for (const w of this.waiting.values()) w.reject(err);
    this.waiting.clear();
  }
}
