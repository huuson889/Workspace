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
├── scripts/sync-extension.sh  build + install the WASM into Keepit-OCR/js/core/wasm/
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

### Using it in the extension

- `scripts/sync-extension.sh` copies `keepit_wasm.js`, `keepit_wasm_bg.wasm` (~410 KB after `wasm-opt`) and `keepit-core.js` into `Keepit-OCR/js/core/wasm/`. These files are generated; do not edit them by hand.
- The background loads them before `sync-payload.js`, followed by `js/core/core-engine.js` (`KeepitCoreEngine`). `KeepitSyncPayload` and `KeepitSyncMerge` export routed functions. The CSP already allows `'wasm-unsafe-eval'`.
- The mode is stored in `storage.local.keepitCoreEngine`:

  | Mode | Behaviour |
  |---|---|
  | `shadow` (default) | Runs both and returns the JS result. Differences are counted in `keepitCoreEngineReport`, which holds function names and error codes only, never user data. |
  | `rust` | Returns the Rust result. A WASM trap falls back to JS and disables Rust for the session. Domain errors such as `payload-*` are thrown like JS. |
  | `js` | Never loads the WASM. |

  Switch to `rust` only after real devices report zero mismatches in `shadow`. Example, from the background console: `browser.storage.local.set({keepitCoreEngine:'rust'})`.
- Only top-level calls are routed: a call made inside a routed call runs the JS directly.
- The outbox (IndexedDB transactions) still runs in JS. Its Rust decisions are tested and available to hosts.
- Diagnostics: in `shadow` the report also sums per-function timings (`timed`, `jsMs`, `rustMs`). Each mismatch or WASM error is appended to the existing diagnostic log (`LHN_ERROR_LOGGER`, code `core.engine`) on the 1st, 10th, 100th… occurrence per function. **Settings › About › Export log** includes the sanitised report as `coreEngine`. Nothing from user data is logged.

## Testing

| What | Command | Notes |
|---|---|---|
| Rust unit tests | `cargo test -p keepit-core` | |
| Differential suite | `tests/diff/run-all.sh` | needs `scripts/build-wasm.sh` and `FAKE_IDB=<node_modules>/fake-indexeddb` |
| Diagnostics / no user data in the export | `node tests/diff/diagnostics.cjs` | |
| Benchmark JS vs Rust (extension `rust` path) | `node tests/bench/bench.cjs [--quick] [--json out.json]` | outputs are checked identical first |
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

**Known gaps in the app:**

- **Android sign-in:** Tauri mobile has a single webview, and Google blocks OAuth inside Android WebView. Android needs the system browser plus a deep link (`app.keepit.reader://…`), which means adding a Supabase redirect URL. The project rules forbid changing the Supabase callback without approval, so this is not done. On Android, `popup_open` returns `popup-unsupported` and `auth.js` reports its normal sign-in error.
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

`run-all.sh` also runs payload and merge with `ENGINE=rust` and `ENGINE=shadow`. In those runs, the Rust side is the extension's own routed globals: `core-engine.js` plus `js/core/wasm/*`, using the optimised `.wasm`. The runs require 0 mismatches and 0 WASM errors.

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

On a 2 GB machine, `CARGO_BUILD_JOBS=1 CARGO_PROFILE_RELEASE_LTO=false` and `org.gradle.jvmargs=-Xmx1536m` in `gen/android/gradle.properties` are enough. `--target aarch64` builds only arm64. AGP downloads platform 37 and build-tools 36 itself once the licenses are accepted.

## Status

| Item | Verified |
|---|---|
| `keepit-core` unit tests | ✅ |
| WASM build | ✅ (~700 KB before `wasm-opt`) |
| Differential suite (payload, merge 56 scenarios, outbox) | ✅ byte-identical |
| App frontend + host (browser preview: dashboard, documents, storage persistence) | ✅ |
| Extension routing (`ENGINE=rust` / `ENGINE=shadow` in `run-all.sh`), 0 mismatches | ✅ |
| Diagnostics (timings, `core.engine` log, sanitised `coreEngine` export) | ✅ |
| CI workflow (GitHub Actions) | ✅ first run green (run 47015030875) |
| Replay of a real user backup | ⏳ script ready (synthetic 300 items: 0 mismatches); waiting for a real backup |
| `src-tauri`: `cargo build` + unit tests (store, popup), app launched (WebKitGTK), storage written by Rust | ✅ |
| Android APK (arm64, release, debug-signed for testing) | ✅ built; ❌ not run on a device or emulator |
| Desktop installers (.deb/.AppImage/.msi/.dmg) | ❌ not built |
| Sign-in with a real Google account (desktop) | ❌ not tried; only the popup and redirect interception were tested |
