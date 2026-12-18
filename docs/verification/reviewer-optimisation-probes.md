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

## 1.3 Android — demo-mode clock and `adb` PNG byte stability (Q-E)

**Date:** 2026-12-18. **Machine:** macOS 26.6.2, adb 1.0.41 (platform-tools 37.0.1-15733141). **Emulator:** AVD `pesso_api37`, `sdk_gphone64_arm64`, Android 17 / API 37 (`google/sdk_gphone64_arm64/emu64a:17/CE2A.260420.051.A2/16418371`). It was already running (`emulator-5554`) with `xyz.pesso.app` in front, so the probe shot that app screen as it stood, touched no app state, left demo mode on exit and did not shut the emulator down. `sysui_demo_allowed` was already `1` before the probe.

**Commands that worked:**

```sh
adb shell settings put global sysui_demo_allowed 1
adb shell am broadcast -a com.android.systemui.demo -e command enter
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941
adb exec-out screencap -p > <file>.png
adb shell am broadcast -a com.android.systemui.demo -e command exit
```

All exit 0; each broadcast prints `Broadcast completed: result=0`. With more than one device, set `ANDROID_SERIAL` (or `-s <serial>`). In zsh, don't keep `adb -s <serial>` in a variable — zsh does not split it into words. The clock draws as `9:41`. Output: 1080 × 2400, 8-bit RGBA, chunks `IHDR sBIT sRGB IDAT… IEND` — no timestamp chunk.

**Results (SHA-256):**

| Shot | State | When | SHA-256 |
|---|---|---|---|
| a | demo mode, 09:41 | t | `fb5f11dbbbe1548e574bfc195294937220d790fc95b00ef662edbc802e5a2d5f` |
| b | demo mode, 09:41 | t, back to back | `fb5f11db…5a2d5f` (same) |
| c | demo mode, 09:41 | t + 15 s | `fb5f11db…5a2d5f` (same) |
| d | demo mode, 09:41 | t + 80 s (past a minute boundary) | `fb5f11db…5a2d5f` (same) |
| e | after `-e command exit` | — | `fe66029104246caa83307700a98096d41107e27d4e1c26714e017c618b1453cc` (real clock) |
| f | `enter` + `clock` again | — | `fb5f11db…5a2d5f` (same as a) |

Decoded pixels of a and d: 0 differing bytes.

**Note.** `enter` + `clock` pins only the clock. Notification icons (a "G" here) and the real Wi-Fi and battery icons stay live, so a notification arriving between runs makes a cell `changed`. That is a correct report, not a false carry. The extra demo commands (`notifications -e visible false`, `battery`, `network`) were not needed for the probe and were not tried.

**Verdict: proven.** The demo-mode clock pin holds across minutes, `exit` undoes it, and `adb exec-out screencap -p` writes identical bytes for identical pixels, so Android re-reviews can carry unchanged cells.

## 1.23 Chrome — background hosts behind a logging proxy (PRD Q6)

**Date:** 2026-12-18. **Machine:** macOS 26.6.2, Google Chrome `Chrome/159.0.8154.108` (found by `findChrome`, started headless on a fresh temp profile).

**How.** A scratch script started Chrome with the helper's exact `CHROME_FLAGS` plus `--proxy-server=http://127.0.0.1:<port>` and `--proxy-bypass-list=<-loopback>` (so the page's own requests go through the proxy too, proving it sees everything). The proxy is a small Node HTTP + `CONNECT` server that logs each target and counts tunnel bytes. The script opened a page served on `127.0.0.1`, took a screenshot over the pipe, then idled. A Chrome net log (`--log-net-log`) named the URL behind each tunnel. `lsof` on Chrome and its children showed only sockets to the proxy.

**Before (the task-007 flags), 60 s idle:**

| Host | What it was (net log) | Flag that stops it |
|---|---|---|
| `clients2.google.com` | `/time/1/current` network-time ping | `--disable-features=NetworkTimeServiceQuerying` |
| `www.google.com` | preconnect to the default search engine | `--disable-features=PreconnectToSearch` |
| `www.google.com` | `/async/folae` AI-mode eligibility call | `--disable-features=AimEnabled` |
| `www.gstatic.com` | `/ohttp_gateway/hpke_public_keys/v1/sbc_prod` Safe Browsing key fetch | `--disable-features=SafeBrowsingHashPrefixRealTimeLookups` |
| `accounts.google.com` | `/ListAccounts` account check (about 7 KB down) | `--enable-features=SkipListAccountsWithoutGaiaCookies` |
| `www.google.com`, `www.gstatic.com`, `ogads-pa.clients6.google.com`, `play.google.com` | the start tab, `chrome://newtab/`, which headless=new opens by itself | `--no-startup-window` |

Each flag was tried alone and removed only its own row. Feature names come from the Chrome binary's strings; unknown names are ignored silently, so each was proven by the probe, not assumed (`AimServerEligibilityEnabled` and `AimServerRequestOnStartupEnabled` did nothing).

**After (flags added to `CHROME_FLAGS`, one `--disable-features`), 60 s idle:** the proxy saw only `http://127.0.0.1:<page>/` and `/favicon.ico`; the net log named no other URL. The screenshot is the same size as before (7,572 bytes base64), and `SPECMANAGER_REQUIRE_CHROME=1 selftest-capture` passes with `--no-startup-window` (the helper makes its own page with `Target.createTarget`).

**Limit.** `SkipListAccountsWithoutGaiaCookies` skips the account check only while the profile holds no Google cookies. A state that signs in with Google sets them, and Chrome may then call `ListAccounts`. That call follows the page's own sign-in, and the profile is deleted after the run.

**Verdict: done.** With these flags the helper's Chrome contacts only the hosts the page asks for, so "sends no data on its own" holds for the capture helper. Re-run the probe after a Chrome major update; new background features arrive enabled.
