#!/usr/bin/env bash
# Headless proof of the reviewer-optimisation flow (plan rows 2.22–2.23).
#
# Builds the plugin at <sha> in a detached worktree, seeds a scratch project with
# a two-screen web app and a SpecManager feature whose phase `ui` has a UI check
# block (`home`, `fees` flagged `; zoom`; light, dark; 390, 320) and a Design doc,
# then runs two reviews through `claude -p --plugin-dir`:
#   r1 — the first review of the built phase (the app ships a seeded label defect);
#   r2 — a re-review after a seeded fix that changes only the `home` state, which
#        should carry the four unchanged `fees` cells from r1.
# Each review stands in for /specmanager-build step 7b: get_spec_slice, one
# reviewer dispatch, record_ui_evidence.
#
# Usage: docs/verification/reviewer-optimisation-proof.sh <scratch-dir> [sha]
#   sha defaults to HEAD. PROOF_PORT (default 4473) is the app's loopback port.
#   KEEP_WORKTREE=1 keeps the plugin worktree afterwards. PROOF_SETUP_ONLY=1 builds
#   the plugin and seeds the project, then stops before the app and both reviews.
#
# Outputs under <scratch-dir>/out/: r1.jsonl, r2.jsonl (+ .err), evidence/ (copies
# of both run folders), summary.txt, tool-calls.txt, reviewer-cost.txt (read from the
# reviewer's own transcript under ~/.claude/projects), secret-check.txt.
#
# Isolation as in dogfood-harness.sh: env -i (an inherited ANTHROPIC_API_KEY
# overrides the CLI login), the installed specmanager plugin disabled so only the
# worktree's copy loads, and a scratch CLAUDE_PLUGIN_DATA.
set -euo pipefail

mkdir -p "$1"
SCRATCH=$(cd "$1" && pwd)
REPO=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
SHA=${2:-$(git -C "$REPO" rev-parse HEAD)}
PORT=${PROOF_PORT:-4473}
FEATURE=feat-wallet-screens
PHASE=ui

WT=$SCRATCH/plugin
PROJ=$SCRATCH/proj
OUT=$SCRATCH/out
DATA=$SCRATCH/plugin-data
APP_PID=

cleanup() {
  [ -n "$APP_PID" ] && kill "$APP_PID" 2>/dev/null || true
  if [ "${KEEP_WORKTREE:-0}" != 1 ] && [ -d "$WT" ]; then
    git -C "$REPO" worktree remove --force "$WT" || true
  fi
}
trap cleanup EXIT

setup_plugin() {
  [ -d "$WT" ] || git -C "$REPO" worktree add --detach "$WT" "$SHA"
  (cd "$WT/plugins/specmanager" && npm ci --silent)
  (cd "$WT/plugins/specmanager/server" && npm ci --silent && npm run build --silent)
}

write_app() {
  mkdir -p "$PROJ/app"
  cat > "$PROJ/app/server.mjs" <<'EOF'
import http from "node:http";
import fs from "node:fs";

const code = process.env.APP_CODE;
const file = (name) => fs.readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const send = (res, status, type, body, headers = {}) => {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", ...headers });
  res.end(body);
};

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://127.0.0.1");
  const signedIn = (req.headers.cookie || "").includes("session=ok");
  if (pathname === "/style.css") return send(res, 200, "text/css", file("style.css"));
  if (pathname === "/signin") return send(res, 200, "text/html", file("signin.html"));
  if (pathname === "/session" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => body === code
      ? send(res, 204, "text/plain", "", { "set-cookie": "session=ok; Path=/; HttpOnly" })
      : send(res, 401, "text/plain", "wrong code"));
    return;
  }
  if (!signedIn) return send(res, 302, "text/plain", "", { location: "/signin" });
  if (pathname === "/") return send(res, 200, "text/html", file("home.html"));
  if (pathname === "/fees") return send(res, 200, "text/html", file("fees.html"));
  send(res, 404, "text/plain", "not found");
}).listen(Number(process.env.PORT), "127.0.0.1");
EOF
  cat > "$PROJ/app/style.css" <<'EOF'
:root { --bg: #ffffff; --ink: #16151a; --quiet: #6b6875; --accent: #4b3bd6; --line: #e4e2ea; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #121117; --ink: #f2f1f6; --quiet: #a19eab; --accent: #9d8cff; --line: #2c2a35; }
}
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.4 -apple-system, system-ui, sans-serif; }
main { padding: 24px; }
.label { color: var(--quiet); margin: 0; }
h1 { margin: 4px 0 24px; font-size: 36px; }
button { width: 100%; border: 0; border-radius: 12px; padding: 14px 20px; font-size: 16px; color: #fff; background: var(--accent); }
input { width: 100%; box-sizing: border-box; padding: 12px; margin: 8px 0 16px; font-size: 16px; }
nav { margin-top: 24px; }
a { color: var(--accent); }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
td { padding: 8px 0; border-bottom: 1px solid var(--line); }
td:last-child { text-align: right; }
tr.total td { font-weight: 700; border-bottom: 0; }
EOF
  cat > "$PROJ/app/signin.html" <<'EOF'
<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in</title><link rel="stylesheet" href="/style.css"></head>
<body><main><h1>Sign in</h1><label for="code">Code</label><input id="code" autocomplete="off"><button id="go">Sign in</button><p id="err"></p></main>
<script>
document.getElementById("go").onclick = async () => {
  const r = await fetch("/session", { method: "POST", body: document.getElementById("code").value });
  if (r.ok) location.href = "/"; else document.getElementById("err").textContent = "Wrong code";
};
</script></body></html>
EOF
  cat > "$PROJ/app/home.html" <<'EOF'
<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wallet</title><link rel="stylesheet" href="/style.css"></head>
<body><main><p class="label">Balance</p><h1>$1,234.56</h1><button>Sned money</button><nav><a href="/fees">Fees</a></nav></main></body></html>
EOF
  cat > "$PROJ/app/fees.html" <<'EOF'
<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fees</title><link rel="stylesheet" href="/style.css"></head>
<body><main><h1>Fees</h1><table>
<tr><td>Amount</td><td>$50.00</td></tr>
<tr><td>Network fee</td><td>$0.0027</td></tr>
<tr><td>Card fee (2.5%)</td><td>$1.25</td></tr>
<tr class="total"><td>Total</td><td>$51.25</td></tr>
</table></main></body></html>
EOF
}

MOCKUPS='<!doctype html><html><head><meta charset="utf-8"><title>Wallet screens</title>
<style>body{font:16px/1.4 -apple-system,system-ui,sans-serif;background:#f4f3f7;margin:0;padding:24px}
.sm-screen{width:390px;background:#fff;color:#16151a;margin:0 0 8px}.sm-screen main{padding:24px}
.label{color:#6b6875;margin:0}h1{margin:4px 0 24px;font-size:36px}
button{width:100%;border:0;border-radius:12px;padding:14px 20px;font-size:16px;color:#fff;background:#4b3bd6}
nav{margin-top:24px}a{color:#4b3bd6}table{width:100%;border-collapse:collapse;font-size:13px}
td{padding:8px 0;border-bottom:1px solid #e4e2ea}td:last-child{text-align:right}tr.total td{font-weight:700;border-bottom:0}
.sm-note{margin:0 0 32px}</style></head><body>
<section class="sm-screen"><main><p class="label">Balance</p><h1>$1,234.56</h1><button>Send money</button><nav><a href="#">Fees</a></nav></main></section>
<section class="sm-note"><h2>Home</h2><p>Balance and the one action. Dark theme swaps the tokens.</p></section>
<section class="sm-screen"><main><h1>Fees</h1><table>
<tr><td>Amount</td><td>$50.00</td></tr><tr><td>Network fee</td><td>$0.0027</td></tr>
<tr><td>Card fee (2.5%)</td><td>$1.25</td></tr><tr class="total"><td>Total</td><td>$51.25</td></tr></table></main></section>
<section class="sm-note"><h2>Fees</h2><p>Every figure exact; small type.</p></section>
</body></html>'

PLAN="# Wallet screens plan

## Phase $PHASE — Wallet screens

**Exit test:** node --check app/server.mjs

**UI check:** web — the app is already running at http://127.0.0.1:$PORT (the proof harness started it; do not start or stop it). Sign in at /signin by typing the test account's CODE into #code and clicking Sign in.
- **States:** \`home\` (mockup 1) · \`fees\` (mockup 2; zoom; open /fees)
- **Themes:** light, dark
- **Widths:** 390, 320

| # | Task | Pts | Notes |
|---|---|---|---|
| 1.1 | Build the home and fees screens | 2 | Match mockups 1 and 2, both themes. |
"

seed_specs() {
  local core=$WT/plugins/specmanager/server/dist/core/index.js
  cat > "$SCRATCH/seed.mjs" <<'EOF'
const [core, root, plan, mockups] = process.argv.slice(2);
const c = await import(core);
await c.initProject(root);
const f = await c.createFeature("Wallet screens", root);
const p = await c.createDocument({ featureId: f.id, stage: "plan", title: "Wallet screens plan", body: plan }, root);
const d = await c.createDocument({ featureId: f.id, stage: "design", title: "Wallet screens mockups", body: mockups }, root);
for (const id of [d.frontmatter.id, p.frontmatter.id]) await c.setStatus(id, "approved", root).catch((e) => console.error(`approve ${id}: ${e.message}`));
const t = await c.createTask({ featureId: f.id, title: "Build the home and fees screens", phase: "ui", complexity: 2 }, root);
await c.setPhaseMeta(f.id, "ui", { testCommand: "node --check app/server.mjs", architectureRefs: [] }, root);
await c.updateTask({ featureId: f.id, id: t.id, status: "done", artifacts: { files: ["app/"] } }, root);
console.log(JSON.stringify({ feature: f.id, task: t.id, plan: p.frontmatter.id, design: d.frontmatter.id }));
EOF
  node "$SCRATCH/seed.mjs" "$core" "$PROJ" "$PLAN" "$MOCKUPS"
}

setup_project() {
  rm -rf "$PROJ" "$OUT" "$DATA" && mkdir -p "$PROJ" "$OUT" "$DATA"
  git -C "$PROJ" init -q -b main
  seed_specs
  SECRET="proof-$(openssl rand -hex 6)"
  echo "$SECRET" > "$SCRATCH/secret"
  mkdir -p "$PROJ/.claude/specs/.cache/test-accounts"
  printf 'CODE=%s\n' "$SECRET" > "$PROJ/.claude/specs/.cache/test-accounts/pre-1.env"
  chmod 600 "$PROJ/.claude/specs/.cache/test-accounts/pre-1.env"
  git -C "$PROJ" check-ignore -q .claude/specs/.cache/test-accounts/pre-1.env
  git -C "$PROJ" add -A && git -C "$PROJ" commit -qm "specs: wallet screens"
  write_app
  git -C "$PROJ" add app && git -C "$PROJ" commit -qm "ui: home and fees screens (task-001)"
  git -C "$PROJ" rev-parse --short HEAD > "$SCRATCH/commits"
}

start_app() {
  if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then echo "port $PORT is taken; set PROOF_PORT" >&2 && exit 1; fi
  (cd "$PROJ/app" && APP_CODE=$(cat "$SCRATCH/secret") PORT=$PORT exec node server.mjs) &
  APP_PID=$!
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    curl -s -o /dev/null "http://127.0.0.1:$PORT/signin" && return 0
    sleep 0.3
  done
  echo "app did not start on $PORT" >&2 && exit 1
}

review_prompt() {
  local note=$1
  cat <<EOF
You stand in for /specmanager-build step 7b (spec-compliance review) for feature $FEATURE, phase \`$PHASE\`. Every task in the phase is done. $note
Do exactly this, nothing else:
1. Call get_spec_slice({ featureId: "$FEATURE", phase: "$PHASE" }).
2. Dispatch the plugin's reviewer agent once: Agent({ subagent_type: "specmanager:reviewer" (or "reviewer" if that is the listed name), prompt: <the returned slice verbatim, as JSON> + the phase's commits: $(tr '\n' ' ' < "$SCRATCH/commits")(inspect them with git show in this repo) + the test-account access route: the file .claude/specs/.cache/test-accounts/pre-1.env, key CODE }).
3. Because the slice's uiCheck is non-null, call record_ui_evidence({ featureId: "$FEATURE", phase: "$PHASE", run: <evidence.run>, manifest: <the reviewer's evidence> }). If it returns an error, re-dispatch the reviewer once with that error, then record again.
4. End with one line: PROOF-RESULT {"verdict": <verdict>, "reasons": <reasons>, "record": <the record result or its error>}.
Never edit files, dispatch builders, run step 7c or step 8, or approve anything.
EOF
}

claude_run() {
  local name=$1 prompt=$2
  (cd "$PROJ" && env -i HOME="$HOME" PATH="$PATH" USER="$USER" SHELL="$SHELL" \
    LANG="${LANG:-en_US.UTF-8}" TMPDIR="$TMPDIR" CLAUDE_PLUGIN_DATA="$DATA" \
    claude --plugin-dir "$WT/plugins/specmanager" \
      --settings '{"enabledPlugins":{"specmanager@specmanager":false}}' \
      --allowedTools 'mcp__plugin_specmanager_specmanager__*' Agent Read Bash Glob Grep \
      -p "$prompt" --output-format stream-json --verbose > "$OUT/$name.jsonl" 2> "$OUT/$name.err" || true)
}

seed_fix() {
  sed -i '' 's/Sned money/Send money/' "$PROJ/app/home.html"
  git -C "$PROJ" commit -qm "ui: fix the Send money label (review fix)" -- app/home.html
  git -C "$PROJ" rev-parse --short HEAD >> "$SCRATCH/commits"
}

# One line per tool call: caller ("main" or the parent Agent tool_use id), tool, input prefix.
tool_calls() {
  jq -r 'select(.type=="assistant") | (.parent_tool_use_id // "main") as $p | .message.content[]?
    | select(.type=="tool_use")
    | "\($p[0:12]) \(.name|sub("mcp__plugin_specmanager_specmanager__";"sm:")) \((.input|tostring)[0:160])"' "$1"
}

# The reviewer's own figures, from its subagent transcript (stream-json carries only
# each message's first-chunk usage, so output tokens read from the stream are far too low).
reviewer_cost() {
  local id f
  for id in $(jq -r 'select(.type=="user") | .tool_use_result? | objects | select(.agentId != null) | .agentId' "$1"); do
    f=$(find "$HOME/.claude/projects" -name "agent-$id.jsonl" | head -1)
    jq -s -c --arg id "$id" '
      [.[] | select(.type=="assistant")] as $m
      | ($m | group_by(.message.id) | map(.[-1])) as $u
      | [$m[].message.content[]? | select(.type=="tool_use")] as $t
      | { agent: $id, turns: ($u | length), toolCalls: ($t | length),
          captureCommands: ([$t[] | select(.name=="Bash" and (.input.command | test("capture\\.js")))] | length),
          imagesOpened: ([$t[] | select(.name=="Read" and (.input.file_path | test("\\.png$")))] | length),
          outputTokens: ([$u[].message.usage.output_tokens] | add),
          cacheRead: ([$u[].message.usage.cache_read_input_tokens] | add),
          seconds: (((.[-1].timestamp | sub("\\.[0-9]+Z$"; "Z") | fromdate) - (.[0].timestamp | sub("\\.[0-9]+Z$"; "Z") | fromdate))) }' "$f"
  done
}

summarise() {
  local slug=wallet-screens
  cp -R "$PROJ/.claude/specs/features/$slug/walkthroughs/evidence" "$OUT/evidence" 2>/dev/null || true
  for r in r1 r2; do
    jq -c 'select(.type=="result") | {run: "'$r'", is_error, num_turns, duration_ms, total_cost_usd, usage}' "$OUT/$r.jsonl"
  done > "$OUT/summary.txt"
  for r in r1 r2; do echo "== $r"; tool_calls "$OUT/$r.jsonl"; done > "$OUT/tool-calls.txt"
  for r in r1 r2; do echo "== $r"; reviewer_cost "$OUT/$r.jsonl"; done > "$OUT/reviewer-cost.txt"
  local secret agents; secret=$(cat "$SCRATCH/secret")
  agents=$(for r in r1 r2; do jq -r 'select(.type=="user") | .tool_use_result? | objects | select(.agentId != null) | .agentId' "$OUT/$r.jsonl"; done \
    | while read -r id; do find "$HOME/.claude/projects" -name "agent-$id.jsonl"; done)
  { grep -l -r -F "$secret" "$OUT" $agents --include='*.jsonl' --include='*.json' --include='*.err' \
      && echo "SECRET FOUND in the files above" \
      || echo "secret not found in the transcripts (main and reviewer) or the evidence"; } > "$OUT/secret-check.txt"
}

setup_plugin
setup_project
if [ "${PROOF_SETUP_ONLY:-0}" = 1 ]; then echo "set up: $PROJ (worktree kept)"; KEEP_WORKTREE=1; exit 0; fi
start_app
claude_run r1 "$(review_prompt "This is the first review of the phase.")"
seed_fix
claude_run r2 "$(review_prompt "This is a re-review after a fix commit for the previous review's findings.")"
summarise
cat "$OUT/summary.txt" "$OUT/reviewer-cost.txt" "$OUT/secret-check.txt"
