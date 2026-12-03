#!/usr/bin/env bash
# Builds keepit-core → WASM and installs it into the extension (Keepit-OCR/js/core/wasm/).
# The extension loads it from js/core/core-engine.js (mode: storage.local keepitCoreEngine).
set -euo pipefail
cd "$(dirname "$0")/.."
scripts/build-wasm.sh >/dev/null
DEST=../Keepit-OCR/js/core/wasm
mkdir -p "$DEST"
cp wasm-pkg/web/keepit_wasm.js wasm-pkg/web/keepit_wasm_bg.wasm wasm-pkg/web/keepit-core.js "$DEST/"
ls -la "$DEST"
