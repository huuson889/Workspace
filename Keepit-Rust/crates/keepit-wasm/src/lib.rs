//! WebAssembly surface of `keepit-core` (thin wrapper over `keepit_core::api`,
//! the same façade the Tauri app calls natively).
//!
//! Values cross the boundary as JSON text (`JSON.stringify` in, `JSON.parse` out);
//! `js/keepit-core.js` wraps this into the exact `KeepitSyncPayload` /
//! `KeepitSyncMerge` APIs. Failures throw `Error` objects carrying `.code`, like JS.

use keepit_core::api;
use keepit_core::merge::{Evaluator as CoreEvaluator, Events};
use keepit_core::value::{self, V};
use wasm_bindgen::prelude::*;

fn throw(code: &str) -> JsValue {
    let e = js_sys::Error::new(code);
    let _ = js_sys::Reflect::set(&e, &"code".into(), &code.into());
    e.into()
}

fn js(r: api::ApiResult) -> Result<String, JsValue> {
    r.map_err(|c| throw(&c))
}

/// `undefined` crosses as an empty string.
fn opt(s: &str) -> Option<&str> {
    (!s.is_empty()).then_some(s)
}

fn ids(text: &str) -> Result<Vec<String>, JsValue> {
    match value::parse(text).map_err(|e| throw(&e))? {
        V::Arr(a) => Ok(a
            .into_iter()
            .map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| value::js_to_string(Some(&v))))
            .collect()),
        _ => Err(throw("merge-ids-shape")),
    }
}

#[wasm_bindgen(js_name = coreVersion)]
pub fn core_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[wasm_bindgen]
pub fn canonical(json: &str) -> Result<String, JsValue> {
    js(api::canonical(json))
}

#[wasm_bindgen]
pub fn hash(json: &str) -> Result<String, JsValue> {
    js(api::hash(opt(json)))
}

#[wasm_bindgen]
pub fn digest(bytes: &[u8]) -> String {
    keepit_core::payload::digest(bytes)
}

/// `project(type, id, value, {deleted, parentId, source})`; each argument is JSON or "" for undefined.
#[wasm_bindgen]
pub fn project(ty: &str, id: &str, value_json: &str, options: &str) -> Result<String, JsValue> {
    js(api::project(opt(ty), opt(id), opt(value_json), opt(options)))
}

#[wasm_bindgen]
pub fn validate(record: &str) -> Result<String, JsValue> {
    js(api::validate(record))
}

/// Stateful evaluator (`KeepitSyncMerge.evaluator(events, {sameOriginals})`): memo and
/// traversal state persist across calls exactly like the JS closure.
#[wasm_bindgen]
pub struct Evaluator {
    inner: CoreEvaluator<'static>,
}

#[wasm_bindgen]
impl Evaluator {
    #[wasm_bindgen(constructor)]
    pub fn new(events: &str, same_originals: bool) -> Result<Evaluator, JsValue> {
        let v = value::parse(events).map_err(|e| throw(&e))?;
        let events = Events::from_value(&v).map_err(|f| throw(f.code()))?;
        Ok(Evaluator { inner: CoreEvaluator::owned(events, same_originals) })
    }

    pub fn ancestors(&self, id: &str) -> Result<String, JsValue> {
        let a = self.inner.ancestors(id).map_err(|f| throw(f.code()))?;
        Ok(value::stringify(&V::Arr(a.order.iter().map(V::str).collect())))
    }

    pub fn frontier(&self, ids_json: &str) -> Result<String, JsValue> {
        let f = self.inner.frontier(&ids(ids_json)?).map_err(|f| throw(f.code()))?;
        Ok(value::stringify(&V::Arr(f.into_iter().map(V::Str).collect())))
    }

    pub fn project(&self, ids_json: &str) -> Result<String, JsValue> {
        let p = self.inner.project(&ids(ids_json)?).map_err(|f| throw(f.code()))?;
        Ok(value::stringify(&p.to_value()))
    }
}

#[wasm_bindgen(js_name = documentImportResolution)]
pub fn document_import_resolution(events: &str, ids_json: &str) -> Result<String, JsValue> {
    js(api::document_import_resolution(events, ids_json))
}

#[wasm_bindgen(js_name = documentPositionResolution)]
pub fn document_position_resolution(events: &str, ids_json: &str) -> Result<String, JsValue> {
    js(api::document_position_resolution(events, ids_json))
}

#[wasm_bindgen(js_name = outboxMark)]
#[allow(clippy::too_many_arguments)]
pub fn outbox_mark(
    state: &str,
    pending: &str,
    row: &str,
    replica_id: &str,
    entity_type: &str,
    entity_id: &str,
    op_id: &str,
    now: f64,
) -> Result<String, JsValue> {
    js(api::outbox_mark(opt(state), opt(pending), row, replica_id, entity_type, entity_id, op_id, now))
}

#[wasm_bindgen(js_name = outboxSettle)]
pub fn outbox_settle(
    state: &str,
    pending: &str,
    offer: &str,
    previous: &str,
    expected: &str,
    checkpoint: &str,
    completing: bool,
) -> Result<String, JsValue> {
    js(api::outbox_settle(opt(state), opt(pending), opt(offer), opt(previous), expected, checkpoint, completing))
}

#[wasm_bindgen(js_name = outboxReceive)]
pub fn outbox_receive(current: &str, identity: &str, entry: &str, op_id: &str) -> Result<String, JsValue> {
    js(api::outbox_receive(opt(current), opt(identity), entry, op_id))
}
