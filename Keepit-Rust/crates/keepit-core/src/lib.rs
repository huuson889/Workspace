//! Keepit shared core: platform-neutral, sans-I/O logic used by
//! * the browser extension through WebAssembly (`keepit-wasm`), and
//! * the Tauri 2 desktop/Android app natively (`app/src-tauri`).
//!
//! Every function here is a byte-exact port of the corresponding JS module in
//! `Keepit-OCR/js/`, verified by the differential test-suite in `tests/diff/`.

pub mod api;
pub mod error;
pub mod merge;
pub mod outbox;
pub mod pattern;
pub mod payload;
pub mod value;

pub use error::{Fail, R};
pub use value::V;

/// Version of the portable sync schema implemented by this crate.
pub const SYNC_SCHEMA: u32 = 1;
