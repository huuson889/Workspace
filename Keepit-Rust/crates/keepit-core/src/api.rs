//! JSON-text façade shared by every binding (WASM for the extension, Tauri commands
//! for desktop/Android). Inputs are JSON text; `None` stands for JS `undefined`.
//! Errors are the JS failure codes (`payload-…`, `merge-…`, `incoming-…`).

use crate::merge::{self, Events, Evaluator};
use crate::outbox::{self, MarkRow};
use crate::payload::{self, ProjectOptions};
use crate::value::{self, V};
use crate::{obj, Fail};

pub type ApiResult = Result<String, String>;

fn code(f: Fail) -> String {
    f.0
}

fn parse(text: &str) -> Result<V, String> {
    value::parse(text)
}

fn parse_opt(text: Option<&str>) -> Result<Option<V>, String> {
    match text {
        None | Some("") => Ok(None),
        Some(t) => parse(t).map(Some),
    }
}

fn ids(text: &str) -> Result<Vec<String>, String> {
    match parse(text)? {
        V::Arr(a) => Ok(a
            .into_iter()
            .map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| value::js_to_string(Some(&v))))
            .collect()),
        _ => Err("merge-ids-shape".into()),
    }
}

fn events(text: &str) -> Result<Events, String> {
    Events::from_value(&parse(text)?).map_err(code)
}

fn out(v: Option<V>) -> String {
    v.map(|v| value::stringify(&v)).unwrap_or_else(|| "null".into())
}

pub fn canonical(json: &str) -> ApiResult {
    Ok(value::canonical(&parse(json)?))
}

pub fn hash(json: Option<&str>) -> ApiResult {
    Ok(payload::hash(parse_opt(json)?.as_ref()))
}

pub fn project(ty: Option<&str>, id: Option<&str>, value_json: Option<&str>, options: Option<&str>) -> ApiResult {
    let ty = parse_opt(ty)?;
    let id = parse_opt(id)?;
    let value = parse_opt(value_json)?;
    let options = parse_opt(options)?;
    let get = |k: &str| options.as_ref().and_then(|o| o.get(k)).cloned();
    let (deleted, parent, source) = (get("deleted"), get("parentId"), get("source"));
    let opts = ProjectOptions {
        deleted: value::truthy(deleted.as_ref()),
        parent_id: parent.as_ref(),
        source: source.as_ref().filter(|s| !matches!(s, V::Null)),
    };
    payload::project(ty.as_ref(), id.as_ref(), value.as_ref(), opts).map(|v| value::stringify(&v)).map_err(code)
}

pub fn validate(record: &str) -> ApiResult {
    payload::validate(&parse(record)?).map(|v| value::stringify(&v)).map_err(code)
}

pub fn merge_ancestors(events_json: &str, id: &str) -> ApiResult {
    let ev = events(events_json)?;
    let a = Evaluator::new(&ev).ancestors(id).map_err(code)?;
    Ok(value::stringify(&V::Arr(a.order.iter().map(V::str).collect())))
}

pub fn merge_frontier(events_json: &str, ids_json: &str) -> ApiResult {
    let ev = events(events_json)?;
    let f = Evaluator::new(&ev).frontier(&ids(ids_json)?).map_err(code)?;
    Ok(value::stringify(&V::Arr(f.into_iter().map(V::Str).collect())))
}

pub fn merge_project(events_json: &str, ids_json: &str, same_originals: bool) -> ApiResult {
    let ev = events(events_json)?;
    let p = Evaluator::with_options(&ev, same_originals).project(&ids(ids_json)?).map_err(code)?;
    Ok(value::stringify(&p.to_value()))
}

pub fn document_import_resolution(events_json: &str, ids_json: &str) -> ApiResult {
    merge::document_import_resolution(&events(events_json)?, &ids(ids_json)?).map(out).map_err(code)
}

pub fn document_position_resolution(events_json: &str, ids_json: &str) -> ApiResult {
    merge::document_position_resolution(&events(events_json)?, &ids(ids_json)?).map(out).map_err(code)
}

#[allow(clippy::too_many_arguments)]
pub fn outbox_mark(
    state: Option<&str>,
    pending: Option<&str>,
    row: &str,
    replica_id: &str,
    entity_type: &str,
    entity_id: &str,
    op_id: &str,
    now: f64,
) -> ApiResult {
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
    .map_err(code)?;
    Ok(value::stringify(&obj![("state", s), ("pending", p)]))
}

#[allow(clippy::too_many_arguments)]
pub fn outbox_settle(
    state: Option<&str>,
    pending: Option<&str>,
    offer: Option<&str>,
    previous: Option<&str>,
    expected: &str,
    checkpoint: &str,
    completing: bool,
) -> ApiResult {
    let (r, w) = outbox::settle(
        parse_opt(state)?.as_ref(),
        parse_opt(pending)?.as_ref(),
        parse_opt(offer)?.as_ref(),
        parse_opt(previous)?.as_ref(),
        &parse(expected)?,
        &parse(checkpoint)?,
        completing,
    );
    Ok(value::stringify(&obj![
        ("result", V::str(r)),
        ("writes", V::Arr(w.iter().map(|x| x.to_value()).collect())),
    ]))
}

pub fn outbox_receive(current: Option<&str>, identity: Option<&str>, entry: &str, op_id: &str) -> ApiResult {
    let w = outbox::receive(parse_opt(current)?.as_ref(), parse_opt(identity)?.as_ref(), &parse(entry)?, op_id)
        .map_err(code)?;
    Ok(value::stringify(&V::Arr(w.iter().map(|x| x.to_value()).collect())))
}
