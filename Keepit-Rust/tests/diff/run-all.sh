#!/usr/bin/env bash
# Differential suite: production JS (Keepit-OCR/js) vs keepit-core WASM.
# Prerequisite: scripts/build-wasm.sh (and scripts/sync-extension.sh for the engine runs),
# and `npm install fake-indexeddb` (FAKE_IDB=<path>/node_modules/fake-indexeddb).
#  1. direct: JS vs wasm-pkg/node bindings;
#  2. ENGINE=rust|shadow: JS vs the extension's routed globals (js/core/core-engine.js +
#     js/core/wasm/*, optimised .wasm), with zero mismatches / WASM errors required.
set -euo pipefail
cd "$(dirname "$0")"
status=0
for t in payload merge outbox; do node "$t.cjs" || status=1; done
for mode in rust shadow; do
  for t in payload merge; do ENGINE=$mode node "$t.cjs" | grep -E '^(PASS|FAIL)' || status=1; done
done
node diagnostics.cjs | grep -E '^(PASS|FAIL)' || status=1
exit $status
