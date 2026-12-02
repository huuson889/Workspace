//! WebAssembly surface of `keepit-core`.
//!
//! Values cross the boundary as JSON text (`JSON.stringify` in, `JSON.parse` out);
//! `js/keepit-core.js` wraps this into the exact `KeepitSyncPayload` /
//! `KeepitSyncMerge` APIs. Failures throw `Error` objects carrying `.code`, like JS.

use keepit_core::merge::{self, Events, Evaluator as CoreEvaluator};
use keepit_core::outbox::{self, MarkRow};
use keepit_core::payload::{self, ProjectOptions};
use keepit_core::value::{self, V};
use keepit_core::Fail;
use wasm_bindgen::prelude::*;

fn throw(code: &str) -> JsValue {
    let e = js_sys::Error::new(code);
    let _ = js_sys::Reflect::set(&e, &"code".into(), &code.into());
    e.into()
}

fn err(f: Fail) -> JsValue {
    throw(f.code())
}

fn parse(text: &str) -> Result<V, JsValue> {
    value::parse(text).map_err(|e| throw(&e))
}

/// `undefined` crosses as an empty string.
fn parse_opt(text: &str) -> Result<Option<V>, JsValue> {
    if text.is_empty() {
        Ok(None)
    } else {
        parse(text).map(Some)
    }
}

fn ids(text: &str) -> Result<Vec<String>, JsValue> {
    match parse(text)? {
        V::Arr(a) => Ok(a.into_iter().map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| value::js_to_string(Some(&v)))).collect()),
        _ => Err(throw("merge-ids-shape")),
    }
}

fn out(v: Option<V>) -> String {
    v.map(|v| value::stringify(&v)).unwrap_or_else(|| "null".into())
}

#[wasm_bindgen(js_name = coreVersion)]
pub fn core_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

// ------------------------------------------------------------- payload

#[wasm_bindgen]
pub fn canonical(json: &str) -> Result<String, JsValue> {
    Ok(value::canonical(&parse(json)?))
}

#[wasm_bindgen]
pub fn hash(json: &str) -> Result<String, JsValue> {
    Ok(payload::hash(parse_opt(json)?.as_ref()))
}

#[wasm_bindgen]
pub fn digest(bytes: &[u8]) -> String {
    payload::digest(bytes)
}

/// `project(type, id, value, {deleted, parentId, source})`; each argument is JSON or "" for undefined.
#[wasm_bindgen]
pub fn project(ty: &str, id: &str, value_json: &str, options: &str) -> Result<String, JsValue> {
    let ty = parse_opt(ty)?;
    let id = parse_opt(id)?;
    let value = parse_opt(value_json)?;
    let options = parse_opt(options)?;
    let get = |k: &str| options.as_ref().and_then(|o| o.get(k)).cloned();
    let deleted = get("deleted");
    let parent = get("parentId");
    let source = get("source");
    let opts = ProjectOptions {
        deleted: value::truthy(deleted.as_ref()),
        parent_id: parent.as_ref(),
        source: source.as_ref().filter(|s| !matches!(s, V::Null)),
    };
    payload::project(ty.as_ref(), id.as_ref(), value.as_ref(), opts)
        .map(|v| value::stringify(&v))
        .map_err(err)
}

#[wasm_bindgen]
pub fn validate(record: &str) -> Result<String, JsValue> {
    payload::validate(&parse(record)?).map(|v| value::stringify(&v)).map_err(err)
}

// ------------------------------------------------------------- merge

/// Stateful evaluator (`KeepitSyncMerge.evaluator(events, {sameOriginals})`).
#[wasm_bindgen]
pub struct Evaluator {
    inner: CoreEvaluator<'static>,
}

#[wasm_bindgen]
impl Evaluator {
    #[wasm_bindgen(constructor)]
    pub fn new(events: &str, same_originals: bool) -> Result<Evaluator, JsValue> {
        let events = Events::from_value(&parse(events)?).map_err(err)?;
        Ok(Evaluator { inner: CoreEvaluator::owned(events, same_originals) })
    }

    /// Ancestor ids (insertion order of the JS `Set`).
    pub fn ancestors(&self, id: &str) -> Result<String, JsValue> {
        let a = self.inner.ancestors(id).map_err(err)?;
        Ok(value::stringify(&V::Arr(a.order.iter().map(V::str).collect())))
    }

    pub fn frontier(&self, ids_json: &str) -> Result<String, JsValue> {
        let f = self.inner.frontier(&ids(ids_json)?).map_err(err)?;
        Ok(value::stringify(&V::Arr(f.into_iter().map(V::Str).collect())))
    }

    pub fn project(&self, ids_json: &str) -> Result<String, JsValue> {
        let p = self.inner.project(&ids(ids_json)?).map_err(err)?;
        Ok(value::stringify(&p.to_value()))
    }
}

#[wasm_bindgen(js_name = documentImportResolution)]
pub fn document_import_resolution(events: &str, ids_json: &str) -> Result<String, JsValue> {
    let events = Events::from_value(&parse(events)?).map_err(err)?;
    merge::document_import_resolution(&events, &ids(ids_json)?).map(out).map_err(err)
}

#[wasm_bindgen(js_name = documentPositionResolution)]
pub fn document_position_resolution(events: &str, ids_json: &str) -> Result<String, JsValue> {
    let events = Events::from_value(&parse(events)?).map_err(err)?;
    merge::document_position_resolution(&events, &ids(ids_json)?).map(out).map_err(err)
}

// ------------------------------------------------------------- outbox (sans-I/O)

/// Returns `{state, pending}` for one `mark()` application.
#[wasm_bindgen(js_name = outboxMark)]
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
    let row = parse(row)?;
    let row = MarkRow::normalize(row.get("deleted"), row.get("parentId"), row.get("source"));
    let (s, p) = outbox::mark_apply(
        parse_opt(state)?.as_ref(),
        parse_opt(pending)?.as_ref(),
        &row,
        &parse(replica_id)?,
        entity_type,
        entity_id,
        op_id,
        now,
    )
    .map_err(err)?;
    Ok(value::stringify(&keepit_core::obj![("state", s), ("pending", p)]))
}

/// Returns `{result, writes}` for `offer()` / `acknowledge()`.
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
    let (r, w) = outbox::settle(
        parse_opt(state)?.as_ref(),
        parse_opt(pending)?.as_ref(),
        parse_opt(offer)?.as_ref(),
        parse_opt(previous)?.as_ref(),
        &parse(expected)?,
        &parse(checkpoint)?,
        completing,
    );
    Ok(value::stringify(&keepit_core::obj![
        ("result", V::str(r)),
        ("writes", V::Arr(w.iter().map(|x| x.to_value()).collect())),
    ]))
}

/// Returns the writes for a trusted incoming commit, or throws `incoming-stale-source`.
#[wasm_bindgen(js_name = outboxReceive)]
pub fn outbox_receive(current: &str, identity: &str, entry: &str, op_id: &str) -> Result<String, JsValue> {
    let w = outbox::receive(parse_opt(current)?.as_ref(), parse_opt(identity)?.as_ref(), &parse(entry)?, op_id).map_err(err)?;
    Ok(value::stringify(&V::Arr(w.iter().map(|x| x.to_value()).collect())))
}
