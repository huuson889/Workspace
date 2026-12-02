//! Sans-I/O port of the decisions in `js/core/local-outbox.js`.
//!
//! The JS module performs these decisions inside one IndexedDB transaction. Here the
//! host (extension IndexedDB, Android SQLite via Tauri, …) reads the rows, calls a
//! pure function, and applies the returned writes in the SAME transaction.
//! Randomness (`crypto.randomUUID`) and time (`Date.now`) are injected.

use crate::error::{fail, R};
use crate::obj;
use crate::value::{canonical, is_safe_integer, spread, strict_eq, truthy, Obj, V};

pub const STATE: &str = "keepit-sync-state";
pub const OUTBOX: &str = "keepit-sync-outbox";

/// A write the host must apply inside the current transaction.
#[derive(Clone, Debug, PartialEq)]
pub enum Write {
    Put { store: &'static str, value: V },
    Delete { store: &'static str, key: V },
}

impl Write {
    pub fn to_value(&self) -> V {
        match self {
            Write::Put { store, value } => obj![("op", V::str("put")), ("store", V::str(*store)), ("value", value.clone())],
            Write::Delete { store, key } => obj![("op", V::str("delete")), ("store", V::str(*store)), ("key", key.clone())],
        }
    }
}

/// `{ deleted, parentId, source }` after the normalisation done by `mark()`.
#[derive(Clone, Debug, Default)]
pub struct MarkRow {
    pub deleted: bool,
    pub parent_id: Option<String>,
    pub source: Option<V>,
}

impl MarkRow {
    /// `{ deleted:Boolean(deleted), parentId:string|null, source:{url}|null }`
    pub fn normalize(deleted: Option<&V>, parent_id: Option<&V>, source: Option<&V>) -> Self {
        MarkRow {
            deleted: truthy(deleted),
            parent_id: parent_id.and_then(V::as_str).map(str::to_string),
            source: match source {
                Some(s) if s.truthy() => s.get("url").and_then(V::as_str).map(|u| obj![("url", V::str(u))]),
                _ => None,
            },
        }
    }
}

fn next_revision(state: Option<&V>) -> R<f64> {
    let rev = state.and_then(|s| s.get("revision"));
    let n = if truthy(rev) {
        match rev {
            Some(V::Num(n)) => n + 1.0,
            Some(V::Bool(true)) => 2.0,
            _ => return fail("outbox-abort"),
        }
    } else {
        1.0
    };
    if !is_safe_integer(Some(&V::Num(n))) {
        return fail("outbox-abort");
    }
    Ok(n)
}

fn or_null(v: Option<&V>) -> V {
    match v {
        Some(x) if x.truthy() => x.clone(),
        _ => V::Null,
    }
}

/// One `apply(row)` step of `mark()` for entity `[entity_type, entity_id]`.
/// Returns the new `(state, pending)` rows (both must be `put`).
#[allow(clippy::too_many_arguments)]
pub fn mark_apply(
    state: Option<&V>,
    pending: Option<&V>,
    row: &MarkRow,
    replica_id: &V,
    entity_type: &str,
    entity_id: &str,
    op_id: &str,
    now: f64,
) -> R<(V, V)> {
    if entity_id.is_empty() {
        return fail("Invalid local outbox identity");
    }
    let revision = next_revision(state)?;
    let prev = |k: &str| state.and_then(|s| s.get(k));
    let parent_id = if row.deleted && row.parent_id.is_none() {
        or_null(prev("parentId"))
    } else {
        row.parent_id.clone().map(V::Str).unwrap_or(V::Null)
    };
    let key = V::Arr(vec![V::str(entity_type), V::str(entity_id)]);
    let mut s = Obj::new();
    s.set("key", key);
    s.set("schema", V::Num(1.0));
    s.set("replicaId", replica_id.clone());
    s.set("accountId", V::Null);
    s.set("entityType", V::str(entity_type));
    s.set("entityId", V::str(entity_id));
    s.set("parentId", parent_id);
    s.set("revision", V::Num(revision));
    s.set("opId", V::str(op_id));
    s.set("previousOpId", or_null(prev("opId")));
    s.set("deleted", V::Bool(row.deleted));
    s.set("lastDeletedRevision", if row.deleted { V::Num(revision) } else { or_null(prev("lastDeletedRevision")) });
    if row.source.is_some() || truthy(prev("source")) {
        s.set("source", row.source.clone().unwrap_or_else(|| prev("source").cloned().unwrap()));
    }
    let mut p = s.clone();
    let base = match pending.and_then(|p| p.get("baseRevision")) {
        Some(V::Null) | None => {
            let r = prev("revision");
            if truthy(r) {
                r.cloned().unwrap()
            } else {
                V::Num(0.0)
            }
        }
        Some(b) => b.clone(),
    };
    p.set("baseRevision", base);
    p.set("operation", V::str(if row.deleted { "delete" } else { "upsert" }));
    p.set("updatedAt", V::Num(now));
    Ok((V::Obj(s), V::Obj(p)))
}

fn same(row: Option<&V>, expected: &V) -> bool {
    let Some(row) = row.filter(|r| r.truthy()) else { return false };
    ["replicaId", "revision", "opId"].iter().all(|k| strict_eq(row.get(k), expected.get(k)))
}

fn scoped(row: Option<&V>, expected: &V, checkpoint: &V) -> bool {
    same(row, expected)
        && ["payloadHash", "datasetId", "datasetEpoch", "accountId"]
            .iter()
            .all(|k| strict_eq(row.and_then(|r| r.get(k)), checkpoint.get(k)))
}

/// Decision of `offer()` (`completing=false`) / `acknowledge()` (`completing=true`).
/// Inputs are the rows at `key`, `key`(outbox), `['$offer',…key]` and `['$ack',…key]`.
pub fn settle(
    state: Option<&V>,
    pending: Option<&V>,
    offer: Option<&V>,
    previous: Option<&V>,
    expected: &V,
    checkpoint: &V,
    completing: bool,
) -> (&'static str, Vec<Write>) {
    if !same(state, expected) || !same(pending, expected) {
        let r = if completing && scoped(previous, expected, checkpoint) { "already-acknowledged" } else { "stale" };
        return (r, vec![]);
    }
    if same(offer, expected) && !scoped(offer, expected, checkpoint) {
        return ("source-changed", vec![]);
    }
    if completing && !scoped(offer, expected, checkpoint) {
        return ("not-offered", vec![]);
    }
    if !completing && scoped(offer, expected, checkpoint) {
        return ("offered", vec![]);
    }
    let et = expected.get("entityType").cloned().unwrap_or(V::Null);
    let ei = expected.get("entityId").cloned().unwrap_or(V::Null);
    let tag = if completing { "$ack" } else { "$offer" };
    let mut row = Obj::new();
    row.set("key", V::Arr(vec![V::str(tag), et.clone(), ei.clone()]));
    for k in ["replicaId", "revision", "opId"] {
        row.set(k, expected.get(k).cloned().unwrap_or(V::Null));
    }
    for k in ["payloadHash", "accountId", "datasetId", "datasetEpoch"] {
        row.set(k, checkpoint.get(k).cloned().unwrap_or(V::Null));
    }
    let mut writes = vec![Write::Put { store: STATE, value: V::Obj(row) }];
    if completing {
        writes.push(Write::Delete { store: OUTBOX, key: V::Arr(vec![et, ei]) });
        ("acknowledged", writes)
    } else {
        ("offered", writes)
    }
}

/// Trusted incoming-source commit (`receive()`): compare-and-swap on the state row.
/// `Err("incoming-stale-source")` means the host must abort the transaction.
pub fn receive(current: Option<&V>, identity: Option<&V>, entry: &V, op_id: &str) -> R<Vec<Write>> {
    let cur = canonical(current.unwrap_or(&V::Null));
    let exp = canonical(entry.get("expectedState").unwrap_or(&V::Null));
    let replica = identity.and_then(|i| i.get("replicaId"));
    if cur != exp || !truthy(replica) || !strict_eq(identity.and_then(|i| i.get("accountId")), Some(&V::Null)) {
        return fail("incoming-stale-source");
    }
    let key = entry.get("key").cloned().unwrap_or(V::Null);
    let part = |i: usize| key.as_arr().and_then(|a| a.get(i)).cloned().unwrap_or(V::Null);
    let checkpoint = entry.get("checkpoint");
    let record = checkpoint.and_then(|c| c.get("record"));
    let mut writes = Vec::new();
    if truthy(entry.get("changed")) {
        let revision = next_revision(current).map_err(|_| crate::Fail("incoming-revision-limit".into()))?;
        let deleted = strict_eq(record.and_then(|r| r.get("operation")), Some(&V::str("delete")));
        let mut s = Obj::new();
        s.set("key", key.clone());
        s.set("schema", V::Num(1.0));
        s.set("replicaId", replica.cloned().unwrap());
        s.set("accountId", V::Null);
        s.set("entityType", part(0));
        s.set("entityId", part(1));
        s.set("parentId", record.and_then(|r| r.get("parentId")).cloned().unwrap_or(V::Null));
        s.set("revision", V::Num(revision));
        s.set("opId", V::str(op_id));
        s.set("previousOpId", or_null(current.and_then(|c| c.get("opId"))));
        s.set("deleted", V::Bool(deleted));
        s.set(
            "lastDeletedRevision",
            if deleted { V::Num(revision) } else { or_null(current.and_then(|c| c.get("lastDeletedRevision"))) },
        );
        if truthy(entry.get("source")) {
            s.set("source", entry.get("source").cloned().unwrap());
        }
        writes.push(Write::Put { store: STATE, value: V::Obj(s) });
        writes.push(Write::Delete { store: OUTBOX, key: key.clone() });
    }
    let mut inc = spread(checkpoint);
    let mut k = vec![V::str("$incoming")];
    if let Some(a) = key.as_arr() {
        k.extend(a.iter().cloned());
    }
    inc.set("key", V::Arr(k));
    writes.push(Write::Put { store: STATE, value: V::Obj(inc) });
    Ok(writes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::value::parse;

    #[test]
    fn mark_then_acknowledge() {
        let row = MarkRow::normalize(Some(&V::Bool(false)), None, None);
        let (s, p) = mark_apply(None, None, &row, &V::str("rep"), "document", "d1", "op1", 10.0).unwrap();
        assert_eq!(s.get("revision"), Some(&V::Num(1.0)));
        assert_eq!(p.get("baseRevision"), Some(&V::Num(0.0)));
        let (s2, p2) = mark_apply(Some(&s), Some(&p), &row, &V::str("rep"), "document", "d1", "op2", 11.0).unwrap();
        assert_eq!(s2.get("previousOpId"), Some(&V::str("op1")));
        assert_eq!(p2.get("baseRevision"), Some(&V::Num(0.0)));
        let cp = parse(r#"{"payloadHash":"h","datasetId":"ds","datasetEpoch":1,"accountId":"acc"}"#).unwrap();
        let (r, w) = settle(Some(&s2), Some(&p2), None, None, &s2, &cp, false);
        assert_eq!(r, "offered");
        let offer = match &w[0] {
            Write::Put { value, .. } => value.clone(),
            _ => unreachable!(),
        };
        let (r, w) = settle(Some(&s2), Some(&p2), Some(&offer), None, &s2, &cp, true);
        assert_eq!(r, "acknowledged");
        assert_eq!(w.len(), 2);
    }
}
