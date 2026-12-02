//! Port of `js/core/sync-merge.js`: timestamp-neutral causal evaluator plus the two
//! narrowly-checked resolution helpers. Semantics MUST stay byte-identical with JS:
//! existing immutable events hash their projected bases.
//!
//! Precondition (same as the JS callers): event records are validated portable
//! records (`payload::validate`). Upsert `data` is an object.

use crate::error::{fail, Fail, R};
use crate::obj;
use crate::payload::validate;
use crate::pattern as re;
use crate::value::{
    canonical, canonical_opt, cmp_utf16, is_safe_integer, js_to_number, js_to_string, spread, strict_eq, truthy, Obj, V,
};
use std::borrow::Cow;
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

fn type_error<T>() -> R<T> {
    Err(Fail("!TypeError".into()))
}

/// The causal event graph (`Map<opId, {opId, parents, record, intent}>`).
#[derive(Clone, Debug, Default)]
pub struct Events {
    order: Vec<String>,
    map: HashMap<String, V>,
}

impl Events {
    pub fn new() -> Self {
        Self::default()
    }
    /// From `[[id, event], …]` (JSON form of `[...map]`) or a plain `{id: event}` object.
    pub fn from_value(v: &V) -> R<Self> {
        let mut e = Events::new();
        match v {
            V::Arr(pairs) => {
                for p in pairs {
                    match p.as_arr().map(Vec::as_slice) {
                        Some([V::Str(id), ev]) => e.insert(id.clone(), ev.clone()),
                        _ => return fail("merge-events-shape"),
                    }
                }
            }
            V::Obj(o) => {
                for (k, ev) in o.iter() {
                    e.insert(k.clone(), ev.clone());
                }
            }
            _ => return fail("merge-events-shape"),
        }
        Ok(e)
    }
    pub fn to_value(&self) -> V {
        V::Arr(self.order.iter().map(|k| V::Arr(vec![V::str(k), self.map[k].clone()])).collect())
    }
    pub fn insert(&mut self, id: String, event: V) {
        if !self.map.contains_key(&id) {
            self.order.push(id.clone());
        }
        self.map.insert(id, event);
    }
    pub fn get(&self, id: &str) -> Option<&V> {
        self.map.get(id)
    }
    pub fn len(&self) -> usize {
        self.order.len()
    }
    pub fn is_empty(&self) -> bool {
        self.order.is_empty()
    }
    fn record(&self, id: &str) -> V {
        self.map.get(id).and_then(|e| e.get("record")).cloned().unwrap_or(V::Null)
    }
}

/// An insertion-ordered set of op ids (`new Set([...])`).
#[derive(Debug, Default)]
pub struct Ancestry {
    pub order: Vec<String>,
    set: HashSet<String>,
}

impl Ancestry {
    fn add(&mut self, id: &str) {
        if self.set.insert(id.to_string()) {
            self.order.push(id.to_string());
        }
    }
    pub fn has(&self, id: &str) -> bool {
        self.set.contains(id)
    }
    pub fn len(&self) -> usize {
        self.order.len()
    }
    pub fn is_empty(&self) -> bool {
        self.order.is_empty()
    }
}

/// `{ record, conflict }` — `conflict` is `{reason, fields, base, candidates}`.
#[derive(Clone, Debug)]
pub struct Projection {
    pub record: Option<V>,
    pub conflict: Option<V>,
}

impl Projection {
    pub fn to_value(&self) -> V {
        obj![
            ("record", self.record.clone().unwrap_or(V::Null)),
            ("conflict", self.conflict.clone().unwrap_or(V::Null)),
        ]
    }
}

pub struct Evaluator<'e> {
    events: Cow<'e, Events>,
    same_originals: bool,
    ancestry: RefCell<HashMap<String, Rc<Ancestry>>>,
    heights: RefCell<HashMap<String, usize>>,
    memo: RefCell<HashMap<String, Rc<Projection>>>,
    visiting: RefCell<HashSet<String>>,
}

impl<'e> Evaluator<'e> {
    pub fn new(events: &'e Events) -> Self {
        Self::with_options(events, true)
    }

    pub fn with_options(events: &'e Events, same_originals: bool) -> Self {
        Self::build(Cow::Borrowed(events), same_originals)
    }

    /// An evaluator that owns its graph (used by the WASM/Tauri bindings).
    pub fn owned(events: Events, same_originals: bool) -> Evaluator<'static> {
        Evaluator::build(Cow::Owned(events), same_originals)
    }

    fn build(events: Cow<'e, Events>, same_originals: bool) -> Self {
        Evaluator {
            events,
            same_originals,
            ancestry: RefCell::default(),
            heights: RefCell::default(),
            memo: RefCell::default(),
            visiting: RefCell::default(),
        }
    }

    pub fn ancestors(&self, id: &str) -> R<Rc<Ancestry>> {
        self.ancestors_at(id, 0)
    }

    fn ancestors_at(&self, id: &str, depth: usize) -> R<Rc<Ancestry>> {
        if let Some(a) = self.ancestry.borrow().get(id) {
            return Ok(a.clone());
        }
        if depth > 256 || self.visiting.borrow().contains(id) {
            return fail("merge-causal-cycle-or-depth");
        }
        let Some(event) = self.events.get(id) else { return fail("merge-missing-parent") };
        let parents = match event.get("parents") {
            Some(V::Arr(p)) => p.clone(),
            _ => return type_error(),
        };
        self.visiting.borrow_mut().insert(id.to_string());
        let mut out = Ancestry::default();
        out.add(id);
        let mut height = 0usize;
        for parent in &parents {
            let Some(pid) = parent.as_str() else { return fail("merge-missing-parent") };
            let anc = self.ancestors_at(pid, depth + 1)?;
            for v in &anc.order {
                out.add(v);
            }
            let ph = *self.heights.borrow().get(pid).unwrap_or(&0);
            height = height.max(ph + 1);
        }
        if height > 256 {
            return fail("merge-causal-cycle-or-depth");
        }
        self.visiting.borrow_mut().remove(id);
        self.heights.borrow_mut().insert(id.to_string(), height);
        let out = Rc::new(out);
        self.ancestry.borrow_mut().insert(id.to_string(), out.clone());
        Ok(out)
    }

    pub fn frontier(&self, ids: &[String]) -> R<Vec<String>> {
        let mut seen = HashSet::new();
        let mut unique: Vec<String> = ids.iter().filter(|x| seen.insert(x.as_str())).cloned().collect();
        unique.sort_by(|a, b| cmp_utf16(a, b));
        if unique.len() > 256 {
            return fail("merge-frontier-limit");
        }
        let mut out = Vec::new();
        'ids: for id in &unique {
            for other in &unique {
                if id != other && self.ancestors(other)?.has(id) {
                    continue 'ids;
                }
            }
            out.push(id.clone());
        }
        Ok(out)
    }

    pub fn project(&self, ids: &[String]) -> R<Rc<Projection>> {
        self.project_at(ids, 0)
    }

    fn project_at(&self, ids: &[String], depth: usize) -> R<Rc<Projection>> {
        if depth > 256 {
            return fail("merge-base-depth");
        }
        let heads = self.frontier(ids)?;
        let key = heads.join(",");
        if let Some(p) = self.memo.borrow().get(&key) {
            return Ok(p.clone());
        }
        if heads.len() > 64 {
            return fail("merge-frontier-limit");
        }
        let value = if heads.is_empty() {
            Projection { record: None, conflict: None }
        } else if heads.len() == 1 {
            Projection { record: Some(self.events.record(&heads[0])), conflict: None }
        } else {
            let records: Vec<V> = heads.iter().map(|h| self.events.record(h)).collect();
            let first = canonical(&records[0]);
            if records.iter().all(|r| canonical(r) == first) {
                Projection { record: Some(records[0].clone()), conflict: None }
            } else {
                let first_anc = self.ancestors(&heads[0])?;
                let mut common: Vec<String> = first_anc.order.clone();
                for head in &heads[1..] {
                    let own = self.ancestors(head)?;
                    common.retain(|id| own.has(id));
                }
                let base_heads = self.frontier(&common)?;
                let base = self.project_at(&base_heads, depth + 1)?;
                let conflict = |reason: &str, fields: Vec<String>| Projection {
                    record: None,
                    conflict: Some(obj![
                        ("reason", V::str(reason)),
                        ("fields", V::Arr(fields.into_iter().map(V::Str).collect())),
                        ("base", base.record.clone().unwrap_or(V::Null)),
                        (
                            "candidates",
                            V::Arr(
                                heads
                                    .iter()
                                    .zip(&records)
                                    .map(|(op, r)| obj![("opId", V::str(op)), ("record", r.clone())])
                                    .collect()
                            )
                        ),
                    ]),
                };
                if base.conflict.is_some() {
                    conflict("unresolved-common-base", vec![])
                } else if !base.record.as_ref().is_some_and(V::truthy) {
                    let joined = if self.same_originals {
                        let versions: Vec<&V> = heads.iter().map(|h| self.events.get(h).unwrap()).collect();
                        same_original(&records, &versions, false)?
                    } else {
                        None
                    };
                    match joined {
                        Some(r) => Projection { record: Some(r), conflict: None },
                        None => conflict("concurrent-create", vec![]),
                    }
                } else if records.iter().any(|r| strict_eq(r.get("operation"), Some(&V::str("delete")))) {
                    conflict("delete-edit", vec![])
                } else {
                    let base_rec = base.record.as_ref().unwrap();
                    if strict_eq(base_rec.get("operation"), Some(&V::str("delete"))) {
                        conflict("concurrent-restore", vec![])
                    } else {
                        self.field_merge(base_rec, &records, conflict)?
                    }
                }
            }
        };
        let value = Rc::new(value);
        self.memo.borrow_mut().insert(key, value.clone());
        Ok(value)
    }

    fn field_merge(
        &self,
        base_rec: &V,
        records: &[V],
        conflict: impl Fn(&str, Vec<String>) -> Projection,
    ) -> R<Projection> {
        let data_of = |r: &V| -> R<Obj> {
            match r.get("data") {
                Some(V::Obj(o)) => Ok(o.clone()),
                Some(V::Null) | None => type_error(),
                other => Ok(spread(other)),
            }
        };
        let base_data = data_of(base_rec)?;
        let datas: Vec<Obj> = records.iter().map(data_of).collect::<R<_>>()?;
        let mut all: Vec<String> = Vec::new();
        let mut seen = HashSet::new();
        for k in base_data.keys().chain(datas.iter().flat_map(|d| d.keys())) {
            if seen.insert(k.clone()) {
                all.push(k.clone());
            }
        }
        all.sort_by(|a, b| cmp_utf16(a, b));
        let diagnostics = ["updatedAt", "opened", "titleUpdatedAt"];
        let field = |d: &Obj, name: &str| -> V {
            match d.get(name) {
                Some(v) => obj![("present", V::Bool(true)), ("value", v.clone())],
                None => obj![("present", V::Bool(false))],
            }
        };
        let mut data = Obj::new();
        let mut fields: Vec<String> = Vec::new();
        for name in &all {
            let prior = field(&base_data, name);
            let prior_c = canonical(&prior);
            let mut unique: Vec<(String, V)> = Vec::new();
            for d in &datas {
                let f = field(d, name);
                let c = canonical(&f);
                if c != prior_c && !unique.iter().any(|(k, _)| *k == c) {
                    unique.push((c, f));
                }
            }
            if unique.len() > 1 {
                if !diagnostics.contains(&name.as_str()) {
                    fields.push(name.clone());
                }
                continue;
            }
            let selected = unique.into_iter().next().map(|(_, f)| f).unwrap_or(prior);
            if strict_eq(selected.get("present"), Some(&V::Bool(true))) {
                data.set(name.clone(), selected.get("value").cloned().unwrap());
            }
        }
        let parent = base_rec.get("parentId");
        if records.iter().any(|r| !strict_eq(r.get("parentId"), parent)) {
            fields.push("parentId".into());
        }
        if !fields.is_empty() {
            fields.sort_by(|a, b| cmp_utf16(a, b));
            return Ok(conflict("field-conflict", fields));
        }
        let mut rec = spread(Some(base_rec));
        rec.set("data", V::Obj(data));
        let rec = V::Obj(rec);
        // A field merge can produce a semantically invalid combination. Preserve both.
        if validate(&rec).is_err() {
            return Ok(conflict("incompatible-fields", vec![]));
        }
        Ok(Projection { record: Some(rec), conflict: None })
    }
}

/// Re-importing byte-identical originals on separate devices is the same document.
fn same_original(records: &[V], heads: &[&V], docx_layout: bool) -> R<Option<V>> {
    let first = &records[0];
    let id = first.get("entityId");
    let id_s = js_to_string(id);
    if !re::sha256_hex(&id_s) {
        return Ok(None);
    }
    let first_file = first.get("data").and_then(|d| d.get("file")).map(canonical);
    for r in records {
        if !strict_eq(r.get("entityType"), Some(&V::str("document")))
            || !strict_eq(r.get("entityId"), id)
            || !strict_eq(r.get("operation"), Some(&V::str("upsert")))
        {
            return Ok(None);
        }
        let file = match r.get("data") {
            Some(V::Null) | None => return type_error(),
            Some(d) => d.get("file"),
        };
        let Some(file) = file else { return type_error() };
        if !strict_eq(file.get("sha256"), id) || Some(canonical(file)) != first_file {
            return Ok(None);
        }
    }
    let values: Vec<&Obj> = records
        .iter()
        .map(|r| r.get("data").and_then(V::as_obj).ok_or(Fail("!TypeError".into())))
        .collect::<R<_>>()?;
    let base_name = |n: Option<&V>| -> String {
        let s = if truthy(n) { js_to_string(n) } else { String::new() };
        re::strip_extension(&s)
    };
    let root = |i: usize| -> bool {
        heads[i].get("parents").and_then(V::as_arr).is_some_and(Vec::is_empty)
            && strict_eq(heads[i].get("intent"), Some(&V::str("edit")))
    };
    let at_or_1 = |d: &Obj| -> f64 {
        let a = d.get("at");
        if truthy(a) {
            js_to_number(a)
        } else {
            1.0
        }
    };
    let custom_title = |d: &Obj| -> bool {
        let t = d.get("title");
        truthy(t)
            && !strict_eq(t, Some(&V::Str(base_name(d.get("name")))))
            && !strict_eq(t, d.get("name"))
    };

    let mut deleted: Vec<f64> = Vec::new();
    for d in &values {
        let n = js_to_number(d.get("deletedAt"));
        let n = if n == 0.0 || n.is_nan() { 0.0 } else { n };
        if !deleted.iter().any(|x| *x == n) {
            deleted.push(n);
        }
    }
    let trashed: Vec<f64> = deleted.iter().copied().filter(|x| *x != 0.0).collect();
    if trashed.len() > 1 {
        return Ok(None);
    }
    if deleted.len() > 1
        && values
            .iter()
            .enumerate()
            .any(|(i, d)| !truthy(d.get("deletedAt")) && (!root(i) || at_or_1(d) > 1.0 || custom_title(d)))
    {
        return Ok(None);
    }
    let mut titles: Vec<V> = Vec::new();
    for d in values.iter().filter(|d| custom_title(d)) {
        let t = d.get("title").unwrap();
        if !titles.iter().any(|x| strict_eq(Some(x), Some(t))) {
            titles.push(t.clone());
        }
    }
    let mut positions: Vec<f64> = Vec::new();
    for d in &values {
        if let Some(V::Num(at)) = d.get("at") {
            if at.is_finite() && *at > 1.0 && !positions.contains(at) {
                positions.push(*at);
            }
        }
    }
    if titles.len() > 1 || positions.len() > 1 {
        return Ok(None);
    }
    if let Some(t) = titles.first() {
        if values.iter().enumerate().any(|(i, d)| !root(i) && !strict_eq(d.get("title"), Some(t))) {
            return Ok(None);
        }
    }
    if let Some(p) = positions.first() {
        let at_value = |d: &Obj| if truthy(d.get("at")) { d.get("at").cloned().unwrap() } else { V::Num(1.0) };
        if values.iter().enumerate().any(|(i, d)| !root(i) && !strict_eq(Some(&at_value(d)), Some(&V::Num(*p)))) {
            return Ok(None);
        }
    }
    let layout = ["width", "height", "pages", "scan"];
    let mut ignored: Vec<&str> = vec!["title", "at", "opened", "imported", "updatedAt", "deletedAt"];
    if docx_layout {
        ignored.extend(layout);
    }
    let mut keys: Vec<String> = Vec::new();
    {
        let mut seen = HashSet::new();
        for d in &values {
            for k in d.keys() {
                if seen.insert(k.clone()) {
                    keys.push(k.clone());
                }
            }
        }
    }
    keys.sort_by(|a, b| cmp_utf16(a, b));
    let mut data = Obj::new();
    for key in &keys {
        if ignored.contains(&key.as_str()) {
            continue;
        }
        let mut variants: Vec<&V> = values.iter().filter_map(|d| d.get(key)).collect();
        let c0 = canonical(variants[0]);
        if key != "name" && variants.iter().any(|v| canonical(v) != c0) {
            return Ok(None);
        }
        variants.sort_by(|a, b| cmp_utf16(&canonical(a), &canonical(b)));
        data.set(key.clone(), variants[0].clone());
    }
    if values.iter().any(|d| d.has("title")) {
        let t = match titles.first() {
            Some(t) if t.truthy() => t.clone(),
            _ => V::Str(base_name(data.get("name"))),
        };
        data.set("title", t);
    }
    if values.iter().any(|d| d.has("at")) {
        data.set("at", V::Num(positions.first().copied().filter(|p| *p != 0.0).unwrap_or(1.0)));
    }
    if let Some(t) = trashed.first() {
        data.set("deletedAt", V::Num(*t));
    }
    if docx_layout {
        let mut layouts: Vec<Obj> = values
            .iter()
            .map(|d| layout.iter().filter_map(|k| d.get(k).map(|v| (k.to_string(), v.clone()))).collect())
            .collect();
        layouts.sort_by(|a, b| cmp_utf16(&canonical(&V::Obj(a.clone())), &canonical(&V::Obj(b.clone()))));
        for (k, v) in layouts[0].iter() {
            data.set(k.clone(), v.clone());
        }
    }
    let mut record = spread(Some(first));
    record.set("data", V::Obj(data));
    Ok(validate(&V::Obj(record)).ok())
}

fn intersection_of_ancestors(evaluation: &Evaluator, heads: &[String]) -> R<Vec<String>> {
    let mut common = evaluation.ancestors(&heads[0])?.order.clone();
    for head in &heads[1..] {
        let a = evaluation.ancestors(head)?;
        common.retain(|id| a.has(id));
    }
    Ok(common)
}

fn resolution(record: V, intent: &str) -> V {
    obj![("record", record), ("intent", V::str(intent))]
}

/// Narrowly checked new causal event for independent imports of the same original.
pub fn document_import_resolution(events: &Events, ids: &[String]) -> R<Option<V>> {
    let evaluation = Evaluator::new(events);
    let heads = evaluation.frontier(ids)?;
    if heads.len() < 2 {
        return Ok(None);
    }
    let versions: Vec<&V> = heads.iter().map(|h| events.get(h).unwrap()).collect();
    let records: Vec<V> = heads.iter().map(|h| events.record(h)).collect();
    if records.iter().any(|r| !strict_eq(r.get("entityType"), Some(&V::str("document")))) {
        return Ok(None);
    }
    if !intersection_of_ancestors(&evaluation, &heads)?.is_empty() {
        return Ok(None);
    }
    let projected = evaluation.project(&heads)?;
    if let Some(c) = &projected.conflict {
        if !strict_eq(c.get("reason"), Some(&V::str("concurrent-create"))) {
            return Ok(None);
        }
    }
    let docx = records.iter().all(|r| {
        strict_eq(r.get("operation"), Some(&V::str("upsert")))
            && strict_eq(r.get("data").and_then(|d| d.get("type")), Some(&V::str("docx")))
            && js_to_string(r.get("data").and_then(|d| d.get("format"))).to_uppercase() == "DOCX"
    });
    let record = same_original(&records, &versions, docx)?;
    Ok(record.map(|r| resolution(r, if projected.conflict.is_some() { "resolve" } else { "edit" })))
}

/// User-approved policy: only a document read-position conflict may use its saved reading clock.
pub fn document_position_resolution(events: &Events, ids: &[String]) -> R<Option<V>> {
    let evaluation = Evaluator::new(events);
    let heads = evaluation.frontier(ids)?;
    let projected = evaluation.project(&heads)?;
    let Some(conflict) = &projected.conflict else { return Ok(None) };
    if !strict_eq(conflict.get("reason"), Some(&V::str("field-conflict")))
        || canonical_opt(conflict.get("fields")).as_deref() != Some("[\"at\"]")
    {
        return Ok(None);
    }
    let base = conflict.get("base");
    let records: Vec<V> = heads.iter().map(|h| events.record(h)).collect();
    let Some(base) = base.filter(|b| b.truthy()) else { return Ok(None) };
    let base_data = base.get("data");
    if !strict_eq(base.get("entityType"), Some(&V::str("document")))
        || !strict_eq(base.get("operation"), Some(&V::str("upsert")))
        || !strict_eq(base.get("parentId"), Some(&V::Null))
        || truthy(base_data.and_then(|d| d.get("deletedAt")))
        || !re::sha256_hex(&js_to_string(base.get("entityId")))
    {
        return Ok(None);
    }
    let base_file = match base_data {
        Some(V::Null) | None => return type_error(),
        Some(d) => canonical_opt(d.get("file")),
    };
    for r in &records {
        let d = r.get("data");
        if !strict_eq(r.get("entityType"), Some(&V::str("document")))
            || !strict_eq(r.get("entityId"), base.get("entityId"))
            || !strict_eq(r.get("operation"), Some(&V::str("upsert")))
            || !strict_eq(r.get("parentId"), Some(&V::Null))
            || truthy(d.and_then(|d| d.get("deletedAt")))
            || canonical_opt(d.and_then(|d| d.get("file"))) != base_file
        {
            return Ok(None);
        }
        let d = match d {
            Some(V::Null) | None => return type_error(),
            Some(d) => d,
        };
        let file = d.get("file");
        let sha = match file {
            None | Some(V::Null) => None,
            Some(f) => f.get("sha256"),
        };
        let (at, pages, opened) = (d.get("at"), d.get("pages"), d.get("opened"));
        if !strict_eq(sha, base.get("entityId"))
            || !is_safe_integer(at)
            || at.unwrap().as_num().unwrap() < 1.0
            || !is_safe_integer(pages)
            || at.unwrap().as_num().unwrap() > pages.unwrap().as_num().unwrap()
            || !is_safe_integer(opened)
            || opened.unwrap().as_num().unwrap() <= 0.0
        {
            return Ok(None);
        }
    }
    let num = |r: &V, k: &str| r.get("data").and_then(|d| d.get(k)).and_then(V::as_num).unwrap();
    let opened = records.iter().map(|r| num(r, "opened")).fold(f64::NEG_INFINITY, f64::max);
    let latest: Vec<&V> = records.iter().filter(|r| num(r, "opened") == opened).collect();
    let at = num(latest[0], "at");
    if latest.iter().any(|r| num(r, "at") != at) {
        return Ok(None);
    }
    // A scratch graph normalises just at/opened so the SAME evaluator merges everything else.
    let mut scratch = events.clone();
    for id in &heads {
        let event = events.get(id).unwrap();
        let mut ev = spread(Some(event));
        let mut rec = spread(event.get("record"));
        let mut data = spread(rec.get("data"));
        data.set("at", V::Num(at));
        data.set("opened", V::Num(opened));
        rec.set("data", V::Obj(data));
        ev.set("record", V::Obj(rec));
        scratch.insert(id.clone(), V::Obj(ev));
    }
    let joined = Evaluator::new(&scratch).project(&heads)?;
    if joined.conflict.is_some() || !joined.record.as_ref().is_some_and(V::truthy) {
        return Ok(None);
    }
    Ok(validate(joined.record.as_ref().unwrap()).ok().map(|r| resolution(r, "resolve")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::value::parse;

    #[test]
    fn linear_history_projects_head() {
        let ev = parse(
            r#"[["a",{"opId":"a","parents":[],"intent":"edit","record":{"n":1}}],
                ["b",{"opId":"b","parents":["a"],"intent":"edit","record":{"n":2}}]]"#,
        )
        .unwrap();
        let events = Events::from_value(&ev).unwrap();
        let e = Evaluator::new(&events);
        assert_eq!(e.frontier(&["a".into(), "b".into()]).unwrap(), vec!["b".to_string()]);
        let p = e.project(&["a".into(), "b".into()]).unwrap();
        assert_eq!(canonical(p.record.as_ref().unwrap()), r#"{"n":2}"#);
    }

    #[test]
    fn cycle_is_rejected() {
        let ev = parse(r#"{"a":{"parents":["b"]},"b":{"parents":["a"]}}"#).unwrap();
        let events = Events::from_value(&ev).unwrap();
        let e = Evaluator::new(&events);
        assert_eq!(e.ancestors("a").unwrap_err().code(), "merge-causal-cycle-or-depth");
    }
}
