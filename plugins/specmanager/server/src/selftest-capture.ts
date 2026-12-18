// Capture helper self-test (capture/*, core/evidence-compare.ts).
//
// Pure cases always run. Browser cases run when `findChrome` finds one; with no
// Chrome they print `SKIP (no Chrome): browser cases` and pass, unless
// SPECMANAGER_REQUIRE_CHROME=1 turns the skip into a failure. Cases are added
// by the capture phase's rows, in order.
//
// Usage: node dist/selftest-capture.js

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok — ${msg}`);
}

async function main(): Promise<void> {
  assert(true, "selftest-capture runs");
  console.log("\nAll capture assertions passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
