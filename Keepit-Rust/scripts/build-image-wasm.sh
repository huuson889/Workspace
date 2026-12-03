#!/usr/bin/env bash
# Experiment build: keepit-image → WASM for the OCR pre-processing benchmark page.
#   experiments/ocr-preprocess/pkg/       scalar
#   experiments/ocr-preprocess/pkg-simd/  +simd128 (auto-vectorised)
# Output is git-ignored. Requires wasm32 target + wasm-bindgen-cli (Cargo.lock version).
set -euo pipefail
cd "$(dirname "$0")/.."
TARGET_DIR="${CARGO_TARGET_DIR:-target}"
OUT=experiments/ocr-preprocess
build() {  # $1 = out dir, $2 = extra RUSTFLAGS
  RUSTFLAGS="${2:-}" cargo build -p keepit-image --release --target wasm32-unknown-unknown
  rm -rf "$OUT/$1"
  wasm-bindgen "$TARGET_DIR/wasm32-unknown-unknown/release/keepit_image.wasm" --out-dir "$OUT/$1" --target web --no-typescript
  if command -v wasm-opt >/dev/null; then
    wasm-opt -O3 --enable-bulk-memory --enable-nontrapping-float-to-int ${2:+--enable-simd} -o "$OUT/$1/keepit_image_bg.wasm" "$OUT/$1/keepit_image_bg.wasm"
  fi
}
build pkg ""
build pkg-simd "-C target-feature=+simd128"
ls -la "$OUT"/pkg*/keepit_image_bg.wasm
