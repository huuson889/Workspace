//! Port of `js/core/sync-payload.js` (portable schema v1).
//! Explicit allowlists only; malformed/oversized inputs fail with the same codes as JS.

use crate::error::{fail, Fail, R};
use crate::obj;
use crate::pattern as re;
use crate::value::{canonical, is_safe_integer, js_to_string, spread, strict_eq, truthy, utf16_len, Obj, V};
use sha2::{Digest, Sha256};
use std::sync::OnceLock;

// ---------------------------------------------------------------- schema

#[derive(Clone, Copy)]
enum Pat {
    Digits,
    Word,
    Variant,
    Occurrence,
    ErrorType,
}

impl Pat {
    fn test(self, k: &str) -> bool {
        match self {
            Pat::Digits => re::digits(k),
            Pat::Word => re::word_key(k),
            Pat::Variant => re::variant_key(k),
            Pat::Occurrence => re::occurrence_key(k),
            Pat::ErrorType => re::error_type(k),
        }
    }
}

enum S {
    Text,
    Num,
    Bool,
    List(Box<S>),
    Pick(Vec<(&'static str, S)>),
    Map(Pat, Box<S>),
    Nullable(Box<S>),
    Rect,
}

fn list(s: S) -> S {
    S::List(Box::new(s))
}
fn map(p: Pat, s: S) -> S {
    S::Map(p, Box::new(s))
}
fn nullable(s: S) -> S {
    S::Nullable(Box::new(s))
}

pub(crate) fn object(v: Option<&V>) -> R<&Obj> {
    match v {
        Some(V::Obj(o)) => Ok(o),
        _ => fail("payload-object"),
    }
}

pub(crate) fn text(v: Option<&V>) -> R<&str> {
    match v {
        Some(V::Str(s)) if s.len() <= 2_000_000 || utf16_len(s) <= 2_000_000 => Ok(s),
        _ => fail("payload-text"),
    }
}

impl S {
    fn apply(&self, v: &V) -> R<V> {
        match self {
            S::Text => text(Some(v)).map(V::str),
            S::Num => match v {
                V::Num(n) if n.is_finite() => Ok(V::Num(*n)),
                _ => fail("payload-number"),
            },
            S::Bool => match v {
                V::Bool(b) => Ok(V::Bool(*b)),
                _ => fail("payload-boolean"),
            },
            S::List(item) => match v {
                V::Arr(a) if a.len() <= 100_000 => a.iter().map(|x| item.apply(x)).collect::<R<Vec<_>>>().map(V::Arr),
                _ => fail("payload-list"),
            },
            S::Pick(fields) => {
                let o = object(Some(v))?;
                let mut out = Obj::new();
                for (key, s) in fields {
                    if let Some(x) = o.get(key) {
                        out.set(*key, s.apply(x)?);
                    }
                }
                Ok(V::Obj(out))
            }
            S::Map(pat, item) => {
                let o = object(Some(v))?;
                if o.len() > 100_000 {
                    return fail("payload-map");
                }
                let mut out = Obj::new();
                for (k, x) in o.iter() {
                    if !pat.test(k) {
                        return fail("payload-map-key");
                    }
                    out.set(k.clone(), item.apply(x)?);
                }
                Ok(V::Obj(out))
            }
            S::Nullable(inner) => match v {
                V::Null => Ok(V::Null),
                other => inner.apply(other),
            },
            S::Rect => {
                let a = list(S::Num).apply(v)?;
                if a.as_arr().map(Vec::len) != Some(4) {
                    return fail("payload-rect");
                }
                Ok(a)
            }
        }
    }
}

struct Schemas {
    segment: S,
    anchor: S,
    notes: S,
    lesson: S,
    session: S,
    meta: S,
    document_note: S,
    ocr: S,
    favorite_media: S,
}

fn segment() -> S {
    S::Pick(vec![
        ("page", S::Num),
        ("index", S::Num),
        ("paragraphIndex", S::Num),
        ("logicalParagraph", S::Bool),
        ("start", S::Num),
        ("end", S::Num),
        ("quote", S::Text),
    ])
}

fn progress() -> S {
    S::Pick(vec![("current", S::Num), ("solved", list(S::Num))])
}

fn context() -> S {
    S::Pick(vec![
        ("before", S::Text),
        ("typed", S::Text),
        ("after", S::Text),
        ("expected", S::Text),
        ("target", S::Text),
        ("lastAt", S::Num),
    ])
}

fn word_stats() -> S {
    S::Pick(vec![
        ("version", S::Num),
        (
            "words",
            map(
                Pat::Word,
                S::Pick(vec![
                    ("word", S::Text),
                    ("errors", S::Num),
                    ("corrections", S::Num),
                    ("lastErrorType", S::Text),
                    ("lastResult", S::Text),
                    ("lastAt", S::Num),
                    (
                        "variants",
                        map(
                            Pat::Variant,
                            S::Pick(vec![("text", S::Text), ("count", S::Num), ("typeCounts", map(Pat::ErrorType, S::Num))]),
                        ),
                    ),
                    (
                        "occurrences",
                        map(
                            Pat::Occurrence,
                            S::Pick(vec![("pending", S::Bool), ("wrongStreak", S::Num), ("errorType", S::Text)]),
                        ),
                    ),
                    ("typeCounts", map(Pat::ErrorType, S::Num)),
                    ("typeFixes", map(Pat::ErrorType, S::Num)),
                    ("errorContext", nullable(context())),
                    ("errorExamples", map(Pat::ErrorType, context())),
                ]),
            ),
        ),
    ])
}

fn schemas() -> &'static Schemas {
    static CELL: OnceLock<Schemas> = OnceLock::new();
    CELL.get_or_init(|| {
        let review = S::Pick(vec![
            ("dueAt", S::Num),
            ("intervalDays", S::Num),
            ("easeFactor", S::Num),
            ("reps", S::Num),
            ("lapses", S::Num),
            ("reviewedAt", S::Num),
        ]);
        Schemas {
            segment: segment(),
            anchor: S::Pick(vec![
                ("documentId", S::Text),
                ("page", S::Num),
                ("fileLevel", S::Bool),
                ("legacyId", S::Text),
                ("segments", list(segment())),
            ]),
            notes: S::Pick(vec![
                ("quote", S::Text),
                ("note", S::Text),
                ("contextNote", S::Text),
                ("title", S::Text),
                ("hostname", S::Text),
                ("prefix", S::Text),
                ("suffix", S::Text),
                ("color", S::Text),
                ("tags", list(S::Text)),
                ("createdAt", S::Num),
                ("updatedAt", S::Num),
                ("deletedAt", S::Num),
                ("pageOrder", S::Num),
                ("dictionaryOnly", S::Bool),
                ("review", review),
            ]),
            lesson: S::Pick(vec![
                ("version", S::Num),
                ("title", S::Text),
                ("titleUpdatedAt", S::Num),
                ("current", S::Num),
                ("solved", list(S::Num)),
                ("totalCount", S::Num),
                ("progressByMode", S::Pick(vec![("typing", progress()), ("speaking", progress())])),
                ("notes", map(Pat::Digits, S::Pick(vec![("note", S::Text)]))),
                ("lessonNote", S::Text),
                (
                    "unifiedScores",
                    S::Pick(vec![("typing", map(Pat::Digits, S::Num)), ("speaking", map(Pat::Digits, S::Num))]),
                ),
                ("wrongWordStats", word_stats()),
                ("speakingWrongWordStats", word_stats()),
            ]),
            session: S::Pick(vec![
                ("title", S::Text),
                ("currentIndex", S::Num),
                ("totalCount", S::Num),
                ("solvedCount", S::Num),
                ("updatedAt", S::Num),
                ("status", S::Text),
                ("deletedAt", S::Num),
            ]),
            meta: S::Pick(vec![
                ("name", S::Text),
                ("title", S::Text),
                ("type", S::Text),
                ("image", S::Bool),
                ("format", S::Text),
                ("bytes", S::Num),
                ("pages", S::Num),
                ("at", S::Num),
                ("opened", S::Num),
                ("imported", S::Num),
                ("width", S::Num),
                ("height", S::Num),
                ("scan", S::Bool),
                ("deletedAt", nullable(S::Num)),
            ]),
            document_note: S::Pick(vec![
                ("documentId", S::Text),
                ("page", S::Num),
                ("kind", S::Text),
                ("quote", S::Text),
                ("note", S::Text),
                ("createdAt", S::Num),
                ("updatedAt", S::Num),
                ("segments", list(segment())),
            ]),
            ocr: S::Pick(vec![
                ("documentId", S::Text),
                ("page", S::Num),
                ("schema", S::Num),
                ("engine", S::Text),
                ("updatedAt", S::Num),
                (
                    "result",
                    S::Pick(vec![
                        ("text", S::Text),
                        ("edited", S::Bool),
                        ("mode", S::Text),
                        ("boxes", list(S::Pick(vec![("text", S::Text), ("rect", S::Rect)]))),
                    ]),
                ),
            ]),
            favorite_media: S::Pick(vec![("title", S::Text), ("channel", S::Text), ("addedAt", S::Num)]),
        }
    })
}

// ---------------------------------------------------------------- helpers

/// Public HTTP(S) URL without credentials or secret-looking query keys; fragment dropped.
pub fn url(v: Option<&V>) -> R<String> {
    let s = text(v)?;
    if utf16_len(s) > 8192 {
        return fail("payload-url");
    }
    let mut u = url::Url::parse(s).map_err(|_| Fail("payload-url".into()))?;
    if !matches!(u.scheme(), "https" | "http")
        || !u.username().is_empty()
        || u.password().is_some_and(|p| !p.is_empty())
        || u.query_pairs().any(|(k, _)| re::private_param(&k))
    {
        return fail("payload-private-url");
    }
    u.set_fragment(None);
    Ok(u.to_string())
}

fn source_id(v: Option<&V>) -> R<String> {
    match v {
        Some(V::Str(s)) if re::source_id(s) => Ok(s.clone()),
        _ => fail("payload-source-id"),
    }
}

/// `studySource(id, value, hint)`
fn study_source(id: &str, value: Option<&V>, hint: Option<&V>) -> R<V> {
    if re::web_study_id(id) {
        let a = value.and_then(|v| v.get("url"));
        let b = hint.and_then(|v| v.get("url"));
        let empty = V::str("");
        let pick = if truthy(a) { a } else if truthy(b) { b } else { Some(&empty) };
        return Ok(obj![("kind", V::str("web")), ("url", V::Str(url(pick)?))]);
    }
    Ok(obj![("kind", V::str("youtube")), ("videoId", V::Str(source_id(Some(&V::str(id)))?))])
}

fn study_identity(source: &V) -> String {
    if source.get("kind").and_then(V::as_str) == Some("web") {
        format!("web:{}", source.get("url").and_then(V::as_str).unwrap_or(""))
    } else {
        format!("youtube:{}", source.get("videoId").and_then(V::as_str).unwrap_or(""))
    }
}

const PARENTED: [&str; 5] = ["annotation", "document", "document-note", "ocr", "favorite-note"];

/// Options of `project(type, id, value, { deleted, parentId, source })`.
#[derive(Default, Clone, Copy)]
pub struct ProjectOptions<'a> {
    pub deleted: bool,
    /// `None` = default `null`.
    pub parent_id: Option<&'a V>,
    pub source: Option<&'a V>,
}

/// Outgoing projection: local entity → portable record.
pub fn project(ty: Option<&V>, id: Option<&V>, value: Option<&V>, opts: ProjectOptions) -> R<V> {
    let id = text(id)?;
    if id.is_empty() {
        return fail("payload-id");
    }
    let ty_s = ty.and_then(V::as_str).unwrap_or("\u{0}");
    let parented = PARENTED.contains(&ty_s);
    if parented && !re::entity_id(id) {
        return fail("payload-id");
    }
    let null = V::Null;
    let parent = opts.parent_id.unwrap_or(&null);
    match parent {
        V::Null => {}
        V::Str(p) if re::entity_id(p) => {}
        _ => return fail("payload-parent"),
    }
    let mut entity_id = id.to_string();
    let mut reference: Option<V> = None;
    match ty_s {
        "study-lesson" | "study-session" => {
            let split = if ty_s == "study-session" {
                match re::study_session_split(id) {
                    Some(x) => Some(x),
                    None => return fail("payload-source-id"),
                }
            } else {
                None
            };
            let sid = split.map(|(_, rest)| rest).unwrap_or(id);
            let r = study_source(sid, value, opts.source)?;
            if let Some((kind, _)) = split {
                if r.get("kind").and_then(V::as_str) != Some(kind) {
                    return fail("payload-source-id");
                }
            }
            entity_id = study_identity(&r);
            reference = Some(r);
        }
        "favorite-page" => entity_id = url(Some(&V::str(id)))?,
        "favorite-media" => {
            if let Some(rest) = id.strip_prefix("video:") {
                entity_id = format!("video:{}", source_id(Some(&V::str(rest)))?);
            } else if let Some(rest) = id.strip_prefix("url:") {
                entity_id = format!("url:{}", url(Some(&V::str(rest)))?);
            } else {
                return fail("payload-source-id");
            }
        }
        _ if parented => {}
        _ => return fail("payload-type"),
    }
    let mut data = V::Null;
    if !opts.deleted {
        let value = match value {
            None | Some(V::Null) => return fail("payload-missing-source"),
            Some(v) => v,
        };
        let s = schemas();
        data = match ty_s {
            "annotation" => {
                let mut d = s.notes.apply(value)?;
                let o = d.as_obj_mut().unwrap();
                let thumb = value.get("thumbnailUrl");
                if truthy(thumb) {
                    if let Ok(u) = url(thumb) {
                        o.set("thumbnailUrl", V::Str(u));
                    }
                }
                let anchor = value.get("documentAnchor");
                if truthy(anchor) {
                    let a = s.anchor.apply(anchor.unwrap())?;
                    let doc = a.get("documentId").cloned();
                    if !truthy(doc.as_ref()) || !strict_eq(doc.as_ref(), Some(parent)) {
                        return fail("payload-anchor");
                    }
                    o.set("documentAnchor", a);
                    o.set("source", obj![("kind", V::str("document")), ("documentId", doc.unwrap())]);
                } else {
                    o.set("source", obj![("kind", V::str("web")), ("url", V::Str(url(value.get("url"))?))]);
                }
                if truthy(value.get("_keepitDocumentTrash")) {
                    o.set("parentDeleted", V::Bool(true));
                }
                d
            }
            "document" => s.meta.apply(value)?,
            "document-note" => s.document_note.apply(value)?,
            "ocr" => {
                if let Some(sv) = value.get("schema") {
                    if !strict_eq(Some(sv), Some(&V::Num(1.0))) {
                        return fail("payload-ocr-version");
                    }
                }
                s.ocr.apply(value)?
            }
            "study-lesson" => {
                if let Some(v) = value.get("version") {
                    if !strict_eq(Some(v), Some(&V::Num(1.0))) {
                        return fail("payload-lesson-version");
                    }
                }
                for key in ["wrongWordStats", "speakingWrongWordStats"] {
                    let stats = value.get(key);
                    if truthy(stats) && !strict_eq(stats.and_then(|x| x.get("version")), Some(&V::Num(3.0))) {
                        return fail("payload-stats-version");
                    }
                }
                let mut d = s.lesson.apply(value)?;
                d.as_obj_mut().unwrap().set("source", reference.clone().unwrap());
                d
            }
            "study-session" => {
                if let Some(v) = value.get("version") {
                    if !strict_eq(Some(v), Some(&V::Num(1.0))) {
                        return fail("payload-session-version");
                    }
                }
                let mut d = s.session.apply(value)?;
                d.as_obj_mut().unwrap().set("source", reference.clone().unwrap());
                d
            }
            "favorite-media" => s.favorite_media.apply(value)?,
            _ => V::Obj(Obj::new()),
        };
        if matches!(ty_s, "document-note" | "ocr") {
            let doc = data.get("documentId");
            if !truthy(doc) || !strict_eq(doc, Some(parent)) {
                return fail("payload-parent");
            }
        }
    }
    Ok(obj![
        ("schema", V::Num(1.0)),
        ("entityType", V::str(ty_s)),
        ("entityId", V::Str(entity_id)),
        ("parentId", if parent.truthy() { parent.clone() } else { V::Null }),
        ("operation", V::str(if opts.deleted { "delete" } else { "upsert" })),
        ("data", data),
    ])
}

fn walk(v: &V, depth: usize, nodes: &mut usize) -> R<()> {
    *nodes += 1;
    if *nodes > 200_000 || depth > 32 {
        return fail("payload-complexity");
    }
    match v {
        V::Arr(a) => {
            if a.len() > 100_000 {
                return fail("payload-list");
            }
            for x in a {
                walk(x, depth + 1, nodes)?;
            }
        }
        V::Obj(o) => {
            for x in o.values() {
                walk(x, depth + 1, nodes)?;
            }
        }
        V::Num(n) if !n.is_finite() => return fail("payload-object"),
        _ => {}
    }
    Ok(())
}

/// Incoming records must round-trip EXACTLY through the portable allowlist.
pub fn validate(record: &V) -> R<V> {
    walk(record, 0, &mut 0)?;
    let rec = object(Some(record))?;
    let op = rec.get("operation");
    let is_delete = strict_eq(op, Some(&V::str("delete")));
    if !is_delete && !strict_eq(op, Some(&V::str("upsert"))) {
        return fail("payload-operation");
    }
    let ty = rec.get("entityType");
    let id = rec.get("entityId");
    let parent_id = rec.get("parentId");
    let data = rec.get("data");
    let ty_s = ty.and_then(V::as_str).unwrap_or("\u{0}");

    let mut local_id: Option<V> = id.cloned();
    let mut value: Option<V> = data.cloned();
    let mut source: Option<V> = None;
    if ty_s == "study-lesson" || ty_s == "study-session" {
        let Some(V::Str(id_s)) = id else { return fail("payload-source-id") };
        if let Some(u) = id_s.strip_prefix("web:") {
            source = Some(obj![("url", V::str(u))]);
            local_id = Some(V::str(if ty_s == "study-session" { "web:web-0" } else { "web-0" }));
            if truthy(data) {
                let mut o = spread(data);
                o.set("url", V::str(u));
                value = Some(V::Obj(o));
            }
        } else if let Some(rest) = id_s.strip_prefix("youtube:") {
            local_id = Some(V::str(if ty_s == "study-session" { id_s.as_str() } else { rest }));
        } else {
            return fail("payload-source-id");
        }
    } else if ty_s == "annotation" && truthy(data) {
        let d = data.unwrap();
        let src = d.get("source");
        let kind = src.and_then(|s| s.get("kind"));
        if strict_eq(kind, Some(&V::str("web"))) {
            let mut o = spread(data);
            match src.and_then(|s| s.get("url")) {
                Some(u) => o.set("url", u.clone()),
                None => {
                    o.remove("url");
                }
            }
            value = Some(V::Obj(o));
        } else if !strict_eq(kind, Some(&V::str("document"))) {
            return fail("payload-source");
        }
        if truthy(d.get("parentDeleted")) {
            let mut o = spread(value.as_ref());
            match parent_id {
                Some(p) => o.set("_keepitDocumentTrash", p.clone()),
                None => {
                    o.remove("_keepitDocumentTrash");
                }
            }
            value = Some(V::Obj(o));
        }
    } else if ty_s == "favorite-page" || ty_s == "favorite-note" {
        value = id.cloned();
    }
    let mut expected = project(
        ty,
        local_id.as_ref(),
        value.as_ref(),
        ProjectOptions { deleted: is_delete, parent_id, source: source.as_ref() },
    )?;
    if ty_s == "document" && !is_delete {
        let file = data.and_then(|d| d.get("file"));
        let ok = match file {
            Some(V::Obj(f)) => {
                let mut keys: Vec<&String> = f.keys().collect();
                keys.sort_by(|a, b| crate::value::cmp_utf16(a, b));
                let bytes = f.get("bytes");
                keys.iter().map(|k| k.as_str()).collect::<Vec<_>>().join(",") == "bytes,mime,sha256"
                    && re::sha256_hex(&js_to_string(f.get("sha256")))
                    && is_safe_integer(bytes)
                    && bytes.and_then(V::as_num).is_some_and(|b| (0.0..=64.0 * 1024.0 * 1024.0).contains(&b))
                    && f.get("mime").and_then(V::as_str).is_some_and(re::mime)
            }
            _ => false,
        };
        if !ok {
            return fail("payload-file");
        }
        let f = file.unwrap();
        let db = data.and_then(|d| d.get("bytes"));
        if db.is_some() && !strict_eq(db, f.get("bytes")) {
            return fail("payload-file-size");
        }
        if let Some(o) = expected.as_obj_mut().and_then(|e| match e.get("data") {
            Some(V::Obj(_)) => Some(e),
            _ => None,
        }) {
            let mut d = o.get("data").cloned().unwrap();
            d.as_obj_mut().unwrap().set("file", f.clone());
            o.set("data", d);
        }
    }
    let rc = canonical(record);
    if rc != canonical(&expected) {
        return fail("payload-nonportable-fields");
    }
    if rc.len() > 8 * 1024 * 1024 {
        return fail("payload-size");
    }
    Ok(expected)
}

/// `digest(bytes)` → lowercase hex SHA-256.
pub fn digest(bytes: &[u8]) -> String {
    let out = Sha256::digest(bytes);
    let mut s = String::with_capacity(64);
    for b in out {
        s.push_str(&format!("{b:02x}"));
    }
    s
}

/// `hash(value)` = SHA-256 of the canonical JSON (`undefined` hashes the empty string).
pub fn hash(v: Option<&V>) -> String {
    digest(v.map(canonical).unwrap_or_default().as_bytes())
}

pub fn equal(a: &V, b: &V) -> bool {
    canonical(a) == canonical(b)
}

#[allow(dead_code)]
fn _segment_schema_is_used() -> &'static S {
    &schemas().segment
}
