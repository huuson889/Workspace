# Keepit-Rust

A shared Rust core for Keepit's heavy, data-critical logic. The same code serves:

- **the browser extension** (`Keepit-OCR`), through WebAssembly (`crates/keepit-wasm`),
- **the desktop and Android app** (`app/`, Tauri 2), natively over Tauri IPC.

The JavaScript in `Keepit-OCR/js/core` is still the reference. A differential test suite checks that the Rust core produces the same bytes as the JS. Since Keepit-OCR v3.5.748.1, the extension can route sync calls to the WASM build (see *Using it in the extension*).

```
Keepit-Rust/
├── crates/
│   ├── keepit-core/      pure Rust: no I/O, no platform APIs
│   │   └── src/ value · pattern · payload (sync-payload.js) · merge (sync-merge.js)
│   │            outbox (local-outbox.js decisions) · api (JSON-text façade)
│   └── keepit-wasm/      wasm-bindgen wrapper over keepit_core::api (+ stateful Evaluator)
├── js/keepit-core.js     UMD adapter: KeepitCoreRust.install(wasmBindings) → {payload, merge, outbox}
├── scripts/build-wasm.sh builds wasm-pkg/web (classic scripts / MV3 worker) and wasm-pkg/node (tests)
├── tests/diff/           differential tests: production JS vs Rust (seeded, with negative controls)
└── app/                  Tauri 2 app (desktop + Android)
    ├── host/keepit-host.js   browser.* / chrome.* for the unchanged extension pages
    ├── scripts/build-frontend.mjs  Keepit-OCR → app/dist (+ host injection, adapter patches)
    ├── scripts/preview.mjs   serves app/dist in a normal browser (localStorage fallback)
    └── src-tauri/            Rust app: kv store, core commands, plugins (http, opener)
```

## Architecture

**Pure core, platform effects.** `keepit-core` receives data and returns data or decisions. Each platform does the I/O itself: IndexedDB and `browser.storage` in the extension, a file store and WebView storage in the app. Every boundary uses JSON text, so the WASM build and the Tauri build expose identical contracts (`keepit_core::api`).

| Module | Ported from | Contract |
|---|---|---|
| `payload` | `js/core/sync-payload.js` | `project`, `validate`, `canonical`, `hash` are byte-identical to JS. This includes UTF-16 key order, JS integer-like keys first, ECMAScript number formatting and `-0`. |
| `merge` | `js/core/sync-merge.js` | Event ancestry, frontier, `project` (conflict reasons, field merge), document import/position resolution, with the same limits as JS. |
| `outbox` | `js/core/local-outbox.js` | `mark` / `settle` / `receive` decisions. The host groups marks per entity in first-seen order, which matches IndexedDB request ordering. |

Errors use the JS error codes as `.code` (WASM) or the rejected string (Tauri).

### Not shipped in the extension (since Keepit 3.5.750.3)

Measurements showed the Rust/WASM sync path is not faster than the JS (see the benchmark below), so the extension runs its original JS (`sync-payload.js`, `sync-merge.js`) and no longer contains `core-engine.js` or `js/core/wasm/`. The crates, the differential suite, the benchmark and CI stay here as a verified base.

**Rule (approved by the owner):** use Rust only where it is measurably faster — a task users can feel (≥50–100 ms), ≥~2× faster end-to-end including the JS↔WASM transfer, on real data, with byte-identical results. Where JS is fast enough, keep JS. The next candidate is OCR image pre-processing (`experiments/`).

## Experiment: OCR image pre-processing (`crates/keepit-image`, `experiments/ocr-preprocess/`)

`keepit-image` ports the pixel loops of `Keepit-OCR/vendor/ocr/image-preprocess.mjs` (`gray` variant and `preprocessV6`) 1:1; the canvas steps stay in JS. Build with `scripts/build-image-wasm.sh`, then open `experiments/ocr-preprocess/index.html?vendor=<url of Keepit-OCR/vendor/ocr/>` in a browser (the page checks every Rust output is byte-identical to the JS before timing).

Chromium 153, 2-core sandbox, median of 9 runs (ms, whole function incl. canvas):

| Image · step | JS | Rust | Rust SIMD | canvas only |
|---|---:|---:|---:|---:|
| photo 1600×1200 · gray | 27.6 | 22.9 | 26.3 | 8.2 |
| photo 1600×1200 · v6 (→2400×1800) | 99.9 | 85.6 | 92.4 | 44.7 |
| dark photo 1600×1200 · v6 | 100.8 | 93.5 | 93.4 | 44.3 |
| scan A4 2480×3508 · gray | 120.0 | 124.4 | 129.9 | 36.1 |
| scan A4 2480×3508 · v6 | 131.2 | 130.5 | 129.6 | 38.8 |
| **Tesseract recognize, same 1600×1200 photo** | **3,362–3,716** | | | |

Result: byte-identical output, but only 0.9–1.2× faster (V8 already JITs typed-array loops well, and the buffer is copied into and out of WASM). Pre-processing is ~1–3 % of an image OCR (4 attempts × ~3.5 s of Tesseract), so even an infinitely fast port would save < 3 %. **Not integrated** — it fails the rule. The real cost is Tesseract itself (already C++→WASM); worthwhile directions are running the attempts in parallel workers / stopping early on a confident result (JS), or native OCR in the Tauri app (Rust, multi-threaded) — both to be measured first.

## Testing

| What | Command | Notes |
|---|---|---|
| Rust unit tests | `cargo test -p keepit-core` | |
| Differential suite | `tests/diff/run-all.sh` | needs `scripts/build-wasm.sh` and `FAKE_IDB=<node_modules>/fake-indexeddb` |
| Benchmark JS vs Rust (WASM bindings + JSON transport) | `node tests/bench/bench.cjs [--quick] [--json out.json]` | outputs are checked identical first |
| Replay a real backup | `node tests/replay/replay-backup.cjs <highlight-notes-*.json>` | prints counts/function names only; keep backups outside the repo |
| CI | `.github/workflows/keepit-rust.yml` | runs all of the above on changes to `Keepit-Rust/**` or `Keepit-OCR/js/core/**` |

### Benchmark (Node 20, 2-core sandbox, median after warm-up)

| Case | JS ms | Rust ms | JS/Rust |
|---|---:|---:|---:|
| canonical · 200 small notes | 0.49 | 1.84 | 0.27× |
| canonical · 1 large document (~300 KB) | 3.24 | 11.04 | 0.29× |
| hash · 200 small notes | 4.52 | 2.75 | **1.65×** |
| hash · 1 large document | 4.84 | 12.55 | 0.39× |
| project · 200 annotations | 0.31 | 2.93 | 0.11× |
| validate · 200 records | 4.43 | 5.55 | 0.80× |
| merge · frontier, 32 concurrent heads | 0.03 | 0.73 | 0.04× |
| merge · positionResolution, 32 heads | 0.62 | 0.99 | 0.63× |

Today the Rust path is **slower** in most cases: every call serialises to JSON, crosses into WASM, parses, and serialises back, and V8 is already fast at these small object operations. The release profile also optimises for size (`opt-level = "z"`). The value of the core today is one shared, verified implementation for the extension and the app, not speed. Levers if speed matters: `opt-level = 3`, fewer boundary crossings (batch APIs, passing strings), or keeping JS for the hot small calls.

### The app (Tauri 2)

The app reuses the **unchanged extension UI**. `build-frontend.mjs` copies `manifest.json`, `pages/`, `js/`, `css/`, `assets/`, `licenses/` and `vendor/` into `app/dist`. It then:

- injects `host/keepit-host.js` as the first script of every page,
- generates `host/background.html` from `manifest.background.scripts`, which run in a hidden iframe like a restartable MV3 worker,
- edits two protocol checks (`documents-context.js`, `keepit-bar.js`) on the copy only.

`keepit-host.js` provides:

- **Storage:** `storage.local/sync/session/managed` uses an in-memory mirror and `onChanged`. It persists through Tauri `kv_*` (`app_data_dir/keepit-storage.json`, atomic write). `session` is not persisted.
- **Messaging:** `runtime.sendMessage/onMessage/connect` follow Chrome semantics. The sender is `{id, url}`, so the extension's sender checks still pass.
- **Browser stubs:** `tabs` and `windows` act on the single app window. Internal URLs navigate in place; external URLs open in the system browser through `tauri-plugin-opener`. `alarms` uses timers. `action`, `contextMenus`, `scripting`, `permissions` and similar APIs are safe stubs.
- **Network:** cross-origin `fetch` goes through `tauri-plugin-http`, because WebView CORS is stricter than extension `host_permissions`.
- **Native core:** `browser.keepitNative` gives async access to the Rust core (`core_*`, `merge_*`, `outbox_*` commands).

Without Tauri (`npm run preview`), the host falls back to `localStorage`, so pages can be tested in any browser.

Data reaches each context as a copy made **in that context's realm** (storage results, messages, responses, ports, `onChanged`, and `fetch` Responses rebuilt in the caller's realm). The extension relies on `Object.getPrototypeOf(v) === Object.prototype` checks, which would fail on objects from another frame.

**Sign-in (desktop):**

- `runtime.id` is the extension's own ID, derived from `manifest.key` at build time (`llccaghalhdccagffjggkjjfghjcphbm`). `identity.getRedirectURL()` therefore returns the redirect that Supabase already allows, with no server change.
- `windows.create({type:'popup'})` and `identity.launchWebAuthFlow` open a real app window (`src-tauri/src/popup.rs`).
- Rust blocks navigation to `*.chromiumapp.org` and reports it as `tabs.onUpdated` / `webNavigation.onBeforeNavigate`, which is exactly what `auth.js` waits for.
- The popup has no IPC capability.

**Sign-in (Android):** Google blocks OAuth inside an embedded WebView, so the popup is virtual (`popup.rs`, `mod mobile`); `auth.js` and the host are unchanged.

- `tabs.update(popup, authorize URL)` → Rust checks it is the Supabase `/auth/v1/authorize` URL whose `redirect_to` is the extension identity redirect, replaces `redirect_to` with `app.keepit.reader://auth-callback` and opens it in a Custom Tab (system browser).
- The deep link (`tauri-plugin-deep-link`, intent filter `app.keepit.reader://auth-callback`) is mapped back to `https://<extension-id>.chromiumapp.org/?code=…` (query only, fragments dropped) and reported as `keepit-popup-navigation`, the same event as on desktop. The PKCE code exchange in `auth.js` is unchanged.
- Back in the app without a callback (5 s after resume) → `keepit-popup-closed` → `authCancelled`.
- **Supabase → Authentication → URL Configuration → Redirect URLs must contain `app.keepit.reader://auth-callback`** (added by the owner). Without it Supabase falls back to the Site URL and the app never receives the code.

**Known gaps in the app:**
- Content scripts on web pages do not apply; this is a reader app, not a browser.
- On Android, OCR, PDF and Office run through the bundled JS/WASM libraries in the WebView. A native engine (libtesseract, pdfium) can be added later behind the same API.

## Build

```bash
# toolchain
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130   # must match Cargo.lock

# core
cargo test -p keepit-core
scripts/build-wasm.sh

# differential tests (production JS vs Rust)
npm install --prefix /tmp/qa-deps fake-indexeddb@6
FAKE_IDB=/tmp/qa-deps/node_modules/fake-indexeddb tests/diff/run-all.sh
```

The differential tests load `../Keepit-OCR/js` directly (same realm, `require`) and compare outputs byte-for-byte across seeded random inputs and near-miss families. Each suite includes a negative control that must fail. Never put test outputs inside `Keepit-OCR`.

### App: desktop

```bash
# Linux deps (Debian/Ubuntu)
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev \
  libssl-dev libayatana-appindicator3-dev librsvg2-dev
cd app
npm install                 # @tauri-apps/cli
npm run dev                 # runs build-frontend.mjs, then opens the app
npm run build               # installers in src-tauri/target/release/bundle
```

`Keepit-OCR/vendor` (PDF, Office and OCR libraries) must be checked out. A sparse workspace without it still builds the app, but documents and OCR will not work. You can also point to a full copy with `KEEPIT_OCR=/path/to/Keepit-OCR`.

### App: Android (APK)

You need Android Studio (SDK, NDK, platform-tools), JDK 17, `ANDROID_HOME` and `NDK_HOME`, and these Rust targets:

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
cd app
npm run android:init        # generates src-tauri/gen/android (git-ignored)
npm run android:dev         # emulator or device
npm run icons               # Android/iOS/desktop icons from the extension SVG
npm run android:build       # → gen/android/app/build/outputs/apk/universal/release/*-unsigned.apk
# sign: zipalign -p 4 in.apk aligned.apk && apksigner sign --ks your.jks --out Keepit.apk aligned.apk
```

**CI (`.github/workflows/keepit-apk.yml`):** every push to `rust/tauri-core` that touches the app, `keepit-core` or `Keepit-OCR` builds a release arm64 APK, checks the deep link in its manifest, signs it and uploads the artifact `keepit-apk-v<version>`. `versionName` = first 3 parts of `Keepit-OCR/manifest.json`, `versionCode` = `A·10⁸ + B·10⁶ + C·10² + D` (3.5.750.4 → 305075004). Signing secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` (store = key password, PKCS12), `ANDROID_KEY_ALIAS`; without them the artifact is unsigned. A signed build is also published as the pre-release `keepit-apk-v<version>` with the APK attached (same version → APK replaced). The keystore is never committed; keep a backup, since updates must be signed with the same key.

On a 2 GB machine, `CARGO_BUILD_JOBS=1 CARGO_PROFILE_RELEASE_LTO=false` and `org.gradle.jvmargs=-Xmx1536m` in `gen/android/gradle.properties` are enough. `--target aarch64` builds only arm64. AGP downloads platform 37 and build-tools 36 itself once the licenses are accepted.

## Status

| Item | Verified |
|---|---|
| `keepit-core` unit tests | ✅ |
| WASM build | ✅ (~700 KB before `wasm-opt`) |
| Differential suite (payload, merge 56 scenarios, outbox) | ✅ byte-identical |
| App frontend + host (browser preview: dashboard, documents, storage persistence) | ✅ |
| Extension integration | ⛔ removed in 3.5.750.3 (not faster than JS) |
| CI workflow (GitHub Actions) | ✅ first run green (run 47015030875) |
| Replay of a real user backup | ⏳ script ready (synthetic 300 items: 0 mismatches); waiting for a real backup |
| `src-tauri`: `cargo build` + unit tests (store, popup), app launched (WebKitGTK), storage written by Rust | ✅ |
| Android APK (arm64, release) | ✅ built locally and in CI (`keepit-apk.yml`, first green run 47022977015, artifact 24.4 MB incl. OCR models, unsigned until the secrets exist); ❌ not run on a device or emulator |
| Android sign-in (Custom Tab + deep link) | ✅ URL rewrite/mapping unit-tested, intent filter checked in the APK; ⏳ needs the Supabase Redirect URL and a real device |
| Desktop installers (.deb/.AppImage/.msi/.dmg) | ❌ not built |
| Sign-in with a real Google account (desktop) | ❌ not tried; only the popup and redirect interception were tested |
