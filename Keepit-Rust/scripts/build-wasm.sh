#!/usr/bin/env bash
# Builds keepit-core for the browser extension and for Node-based differential tests.
#   wasm-pkg/web   → wasm-bindgen --target no-modules (classic scripts, MV3 service worker)
#   wasm-pkg/node  → wasm-bindgen --target nodejs   (tests/diff)
# Requires: rustup target wasm32-unknown-unknown, wasm-bindgen-cli matching Cargo.lock.
set -euo pipefail
cd "$(dirname "$0")/.."
TARGET_DIR="${CARGO_TARGET_DIR:-target}"
cargo build -p keepit-wasm --release --target wasm32-unknown-unknown
WASM="$TARGET_DIR/wasm32-unknown-unknown/release/keepit_wasm.wasm"
rm -rf wasm-pkg
wasm-bindgen "$WASM" --out-dir wasm-pkg/web --target no-modules --no-typescript
wasm-bindgen "$WASM" --out-dir wasm-pkg/node --target nodejs --no-typescript
cp js/keepit-core.js wasm-pkg/web/
if command -v wasm-opt >/dev/null; then
  wasm-opt -Oz --enable-bulk-memory --enable-nontrapping-float-to-int -o wasm-pkg/web/keepit_wasm_bg.wasm wasm-pkg/web/keepit_wasm_bg.wasm
fi
ls -la wasm-pkg/web
