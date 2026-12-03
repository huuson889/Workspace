#!/usr/bin/env bash
# Differential suite: production JS (Keepit-OCR/js) vs keepit-core WASM.
# Prerequisite: scripts/build-wasm.sh,
# and `npm install fake-indexeddb` (FAKE_IDB=<path>/node_modules/fake-indexeddb).
# JS vs wasm-pkg/node bindings through js/keepit-core.js (same JSON transport an embedder uses).
set -euo pipefail
cd "$(dirname "$0")"
status=0
for t in payload merge outbox; do node "$t.cjs" || status=1; done
exit $status
