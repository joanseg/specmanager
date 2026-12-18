// The DevTools protocol over Chrome's debugging pipe: each message is one JSON
// object ended by a NUL byte. `PipeDecoder` reassembles messages from chunks;
// `ProtocolSession` matches replies to calls and dispatches events.
/** One message as written to the pipe: its JSON then a NUL byte. */
export function encodeMessage(message) {
    return Buffer.concat([Buffer.from(JSON.stringify(message), "utf8"), Buffer.from([0])]);
}
/** Splits a byte stream into NUL-ended JSON messages, across any chunking. */
export class PipeDecoder {
    pending = [];
    /** Feed a chunk; returns every message it completes, in order. */
    push(chunk) {
        const out = [];
        let start = 0;
        let end = chunk.indexOf(0, start);
        while (end !== -1) {
            this.pending.push(chunk.subarray(start, end));
            out.push(JSON.parse(Buffer.concat(this.pending).toString("utf8")));
            this.pending = [];
            start = end + 1;
            end = chunk.indexOf(0, start);
        }
        if (start < chunk.length)
            this.pending.push(chunk.subarray(start));
        return out;
    }
}
/** A protocol client over a write stream (Chrome's fd 3) and a read stream (fd 4). */
export class ProtocolSession {
    out;
    nextId = 1;
    waiting = new Map();
    handlers = new Map();
    closedError = null;
    constructor(out, input) {
        this.out = out;
        const decoder = new PipeDecoder();
        input.on("data", (chunk) => {
            for (const m of decoder.push(chunk))
                this.dispatch(m);
        });
        input.on("close", () => this.fail(new Error("Chrome closed the debugging pipe")));
        input.on("error", (err) => this.fail(err));
        out.on("error", (err) => this.fail(err));
    }
    /** Call `method`; resolves with its result, rejects with its error. */
    send(method, params = {}, sessionId, timeoutMs) {
        if (this.closedError)
            return Promise.reject(this.closedError);
        const id = this.nextId++;
        const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
        const reply = new Promise((resolve, reject) => {
            this.waiting.set(id, { resolve, reject, method });
        });
        this.out.write(encodeMessage(msg));
        if (timeoutMs === undefined)
            return reply;
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => {
                this.waiting.delete(id);
                reject(new Error(`${method} did not answer within ${timeoutMs} ms`));
            }, timeoutMs);
        });
        return Promise.race([reply, timeout]).finally(() => clearTimeout(timer));
    }
    /** Listen for event `method` on `sessionId` (or the browser). Returns an unsubscribe. */
    on(method, handler, sessionId) {
        const key = `${sessionId ?? ""}|${method}`;
        const set = this.handlers.get(key) ?? new Set();
        set.add(handler);
        this.handlers.set(key, set);
        return () => set.delete(handler);
    }
    /** Resolve with the next `method` event's params on `sessionId`. */
    once(method, sessionId, timeoutMs) {
        return new Promise((resolve, reject) => {
            let timer;
            const off = this.on(method, (params) => {
                clearTimeout(timer);
                off();
                resolve(params);
            }, sessionId);
            if (timeoutMs !== undefined) {
                timer = setTimeout(() => {
                    off();
                    reject(new Error(`no ${method} within ${timeoutMs} ms`));
                }, timeoutMs);
            }
        });
    }
    dispatch(m) {
        if (m.id !== undefined) {
            const w = this.waiting.get(m.id);
            if (!w)
                return;
            this.waiting.delete(m.id);
            if (m.error)
                w.reject(new Error(`${w.method}: ${m.error.message}`));
            else
                w.resolve(m.result ?? {});
            return;
        }
        if (!m.method)
            return;
        for (const h of this.handlers.get(`${m.sessionId ?? ""}|${m.method}`) ?? [])
            h(m.params ?? {});
    }
    /** Reject every pending call and refuse later ones. */
    fail(err) {
        if (this.closedError)
            return;
        this.closedError = err;
        for (const w of this.waiting.values())
            w.reject(err);
        this.waiting.clear();
    }
}
