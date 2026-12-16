// Spawns dist/mcp.js, performs the MCP handshake over stdio, and lists tools.
// Verifies the wire protocol is wired up correctly without needing a real client.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const mcp = path.join(here, "mcp.js");
const child = spawn("node", [mcp], {
    env: {
        ...process.env,
        SPECMANAGER_PROJECT_DIR: process.env.SPECMANAGER_PROJECT_DIR ?? process.cwd(),
    },
    stdio: ["pipe", "pipe", "inherit"],
});
let buffer = "";
const responses = [];
child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
        if (!line.trim())
            continue;
        try {
            responses.push(JSON.parse(line));
        }
        catch {
            // ignore non-JSON lines (server may emit nothing else, but be tolerant)
        }
    }
});
function send(obj) {
    child.stdin.write(JSON.stringify(obj) + "\n");
}
async function waitFor(predicate, ms = 3000) {
    const start = Date.now();
    while (Date.now() - start < ms) {
        const hit = responses.find(predicate);
        if (hit)
            return hit;
        await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("timed out waiting for response");
}
async function main() {
    send({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "smoke", version: "0.0.0" },
        },
    });
    await waitFor((r) => r.id === 1 && r.result);
    console.log("ok — initialize handshake");
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    const listing = await waitFor((r) => r.id === 2 && r.result);
    const names = listing.result.tools.map((t) => t.name).sort();
    console.log(`ok — tools/list returned ${names.length} tools`);
    const expected = [
        "board_url",
        "check_gate",
        "confirm_play",
        "create_document",
        "create_feature",
        "create_growth_doc",
        "create_play",
        "create_product",
        "create_research_doc",
        "create_study",
        "create_task",
        "get_spec_slice",
        "handoff_growth_gaps",
        "handoff_study_items",
        "link_documents",
        "list_documents",
        "list_features",
        "list_products",
        "list_stale",
        "list_studies",
        "list_tasks",
        "open_board",
        "read_document",
        "read_growth_doc",
        "read_play",
        "read_research_doc",
        "record_publish",
        "record_result",
        "set_feature_product",
        "set_status",
        "specmanager_init",
        "sync_claude_md",
        "update_task",
        "write_document",
        "write_growth_doc",
        "write_growth_profile",
        "write_play",
        "write_research_doc",
    ];
    const missing = expected.filter((n) => !names.includes(n));
    if (missing.length > 0)
        throw new Error(`missing tools: ${missing.join(", ")}`);
    console.log(`ok — all ${expected.length} tools registered`);
    child.kill("SIGTERM");
}
main()
    .catch((err) => {
    console.error(err);
    child.kill("SIGKILL");
    process.exit(1);
})
    .finally(() => {
    setTimeout(() => process.exit(0), 100);
});
