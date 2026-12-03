# Keepit-Rust

A shared Rust core for Keepit's heavy, data-critical logic. The same code serves:

- **the browser extension** (`Keepit-OCR`), through WebAssembly (`crates/keepit-wasm`),
- **the desktop and Android app** (`app/`, Tauri 2), natively over Tauri IPC.

The extension in `Keepit-OCR/` has **not** been modified. Its JavaScript implementation is still the reference. A differential test suite checks that the Rust core produces the same bytes as the JS.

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

### Using it in the extension (planned rollout)

1. `scripts/build-wasm.sh` produces `wasm-pkg/web/keepit_wasm.js`, `keepit_wasm_bg.wasm` and `keepit-core.js`.
2. Load `wasm_bindgen` lazily and then call `KeepitCoreRust.install(wasm_bindgen)`. The extension CSP must allow `'wasm-unsafe-eval'`.
3. Put it behind a flag with the JS fallback. Keep the differential suite in CI until the JS can be retired.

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

**Known gaps in the app:**

- Google sign-in and Drive sync need an OAuth flow for the app: a desktop loopback redirect and an Android custom scheme. `identity.*` currently throws a clear error.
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
npm run android:build       # signed with your keystore → .apk
```

## Status

| Item | Verified |
|---|---|
| `keepit-core` unit tests | ✅ |
| WASM build | ✅ (~700 KB before `wasm-opt`) |
| Differential suite (payload, merge 56 scenarios, outbox) | ✅ byte-identical |
| App frontend + host (browser preview: dashboard, documents, storage persistence) | ✅ |
| `src-tauri`: `cargo build` + store unit test (Linux), app launched (WebKitGTK) showing the dashboard, storage written by Rust | ✅ |
| Desktop bundle, Android APK | ❌ not built yet (needs the full toolchain or Android SDK/NDK) |
