# Reviewer optimisation — probes

Evidence for the feature *Reviewer optimisation*, phase `capture`. One section per probe; each ends with a verdict line. These are evidence, not regression tests.

## 1.2 iOS — status-bar pin and `simctl` PNG byte stability (Q-E)

**Date:** 2026-12-18. **Machine:** macOS 26.6.2 (25G83), Xcode 27.0 (27A266a). **Simulator:** iPhone 17 Pro, runtime iOS 26.4 (23E244), booted fresh for the probe and shut down after.

**Commands that worked:**

```sh
xcrun simctl boot <udid> && xcrun simctl bootstatus <udid> -b
xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
xcrun simctl io booted screenshot <file>.png
xcrun simctl status_bar booted clear
xcrun simctl shutdown <udid>
```

All exit 0. `screenshot` prints notes on stderr ("No display specified. Defaulting to display …"); the PNG is unaffected. With a 24-hour region the pinned time draws as `09:41`. Output: 1206 × 2622, 8-bit RGBA, chunks `IHDR sRGB eXIf IDAT… IEND` — no timestamp chunk.

**Results (SHA-256):**

| Shot | Screen | When | SHA-256 |
|---|---|---|---|
| s1 | Settings, pinned | t | `53b628e1690fdf7df4d185ebe7d12f9d5b1c98b02d2c4f7480886b29a7cc5ead` |
| s2 | Settings, pinned | t, back to back | `53b628e1…a7cc5ead` (same) |
| s3 | Settings, pinned | t + 15 s | `53b628e1…a7cc5ead` (same) |
| s4 | Settings, pinned | t + 80 s (past a minute boundary) | `53b628e1…a7cc5ead` (same) |
| s5 | Settings, after `status_bar clear` | — | `98349be86347ce428625b051ecd3aa4d3c7fc6856f169667b53ebb43de68c33b` (real clock) |
| s6 | Settings, pinned again | — | `53b628e1…a7cc5ead` (same as s1) |

So the pin holds the bar still across minutes, `clear` changes the pixels, and pinning again gives back the exact bytes: the same pixels give the same file.

**One trap.** On the Home Screen, two back-to-back shots matched (`850c5763…390aa21d`) but a third 10 s later did not (`d6a5cbbd…7dee8a4e7`). The decoded pixels differ in 80 bytes, max delta 2, all inside the Maps widget (x 457–570, y 493–597). Chunks and sizes are identical. The cause is live widget content, not the encoder — the helper reports such a cell `changed`, which is correct. App screens with no live content stay byte-stable.

**Verdict: proven.** `xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4` pins the bar, `xcrun simctl status_bar booted clear` undoes it, and `xcrun simctl io booted screenshot` writes identical bytes for identical pixels, so iOS re-reviews can carry unchanged cells.
