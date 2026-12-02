//! A JSON value with JavaScript semantics.
//!
//! The JS sources hash `canonical(value)` and compare canonical strings, so the
//! Rust port must reproduce JavaScript *exactly*:
//! * object property order (array-index keys first, ascending; then insertion order),
//! * `Array.prototype.sort()` string order (UTF-16 code units, not UTF-8 bytes),
//! * `JSON.stringify` number formatting (`Number.prototype.toString`) and escaping,
//! * truthiness and `String(value)` coercion used by `RegExp.prototype.test`.
//!
//! `undefined` is represented by `Option::None` at lookup sites.

use std::cmp::Ordering;
use std::fmt::Write as _;

#[derive(Clone, Debug, PartialEq)]
pub enum V {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<V>),
    Obj(Obj),
}

/// Ordered object following ECMAScript [[OwnPropertyKeys]] ordering.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Obj {
    entries: Vec<(String, V)>,
    /// Number of leading array-index keys in `entries`.
    index_keys: usize,
}

/// `true` when `key` is an ECMAScript array index (canonical uint32 < 2^32-1).
pub fn is_array_index(key: &str) -> bool {
    let b = key.as_bytes();
    if b.is_empty() || b.len() > 10 || !b.iter().all(u8::is_ascii_digit) {
        return false;
    }
    if b.len() > 1 && b[0] == b'0' {
        return false;
    }
    key.parse::<u64>().map(|n| n < 4_294_967_295).unwrap_or(false)
}

impl Obj {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn len(&self) -> usize {
        self.entries.len()
    }
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
    pub fn get(&self, key: &str) -> Option<&V> {
        self.entries.iter().find(|(k, _)| k == key).map(|(_, v)| v)
    }
    pub fn has(&self, key: &str) -> bool {
        self.get(key).is_some()
    }
    /// JS assignment `obj[key] = value`: replaces in place or appends per JS ordering.
    pub fn set(&mut self, key: impl Into<String>, value: V) {
        let key = key.into();
        if let Some(slot) = self.entries.iter_mut().find(|(k, _)| *k == key) {
            slot.1 = value;
            return;
        }
        if is_array_index(&key) {
            let n: u64 = key.parse().unwrap();
            let pos = self.entries[..self.index_keys]
                .iter()
                .position(|(k, _)| k.parse::<u64>().unwrap() > n)
                .unwrap_or(self.index_keys);
            self.entries.insert(pos, (key, value));
            self.index_keys += 1;
        } else {
            self.entries.push((key, value));
        }
    }
    pub fn remove(&mut self, key: &str) -> Option<V> {
        let pos = self.entries.iter().position(|(k, _)| k == key)?;
        if pos < self.index_keys {
            self.index_keys -= 1;
        }
        Some(self.entries.remove(pos).1)
    }
    pub fn keys(&self) -> impl Iterator<Item = &String> {
        self.entries.iter().map(|(k, _)| k)
    }
    pub fn values(&self) -> impl Iterator<Item = &V> {
        self.entries.iter().map(|(_, v)| v)
    }
    pub fn iter(&self) -> impl Iterator<Item = (&String, &V)> {
        self.entries.iter().map(|(k, v)| (k, v))
    }
}

impl FromIterator<(String, V)> for Obj {
    fn from_iter<T: IntoIterator<Item = (String, V)>>(iter: T) -> Self {
        let mut o = Obj::new();
        for (k, v) in iter {
            o.set(k, v);
        }
        o
    }
}

/// Builds an object literal: `obj![("a", V::Num(1.0))]`.
#[macro_export]
macro_rules! obj {
    ($(($k:expr, $v:expr)),* $(,)?) => {{
        #[allow(unused_mut)]
        let mut o = $crate::value::Obj::new();
        $( o.set($k, $v); )*
        $crate::value::V::Obj(o)
    }};
}

impl V {
    pub fn str(s: impl Into<String>) -> V {
        V::Str(s.into())
    }
    pub fn as_obj(&self) -> Option<&Obj> {
        match self {
            V::Obj(o) => Some(o),
            _ => None,
        }
    }
    pub fn as_obj_mut(&mut self) -> Option<&mut Obj> {
        match self {
            V::Obj(o) => Some(o),
            _ => None,
        }
    }
    pub fn as_str(&self) -> Option<&str> {
        match self {
            V::Str(s) => Some(s),
            _ => None,
        }
    }
    pub fn as_num(&self) -> Option<f64> {
        match self {
            V::Num(n) => Some(*n),
            _ => None,
        }
    }
    pub fn as_arr(&self) -> Option<&Vec<V>> {
        match self {
            V::Arr(a) => Some(a),
            _ => None,
        }
    }
    /// Property read on objects (`value.key`); anything else yields `undefined`.
    pub fn get(&self, key: &str) -> Option<&V> {
        self.as_obj().and_then(|o| o.get(key))
    }
    pub fn truthy(&self) -> bool {
        match self {
            V::Null => false,
            V::Bool(b) => *b,
            V::Num(n) => *n != 0.0 && !n.is_nan(),
            V::Str(s) => !s.is_empty(),
            V::Arr(_) | V::Obj(_) => true,
        }
    }
}

pub fn truthy(v: Option<&V>) -> bool {
    v.map(V::truthy).unwrap_or(false)
}

/// JS strict equality (`===`) for values that came from JSON: objects and arrays
/// are distinct references, so they are never strictly equal to anything.
pub fn strict_eq(a: Option<&V>, b: Option<&V>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(V::Null), Some(V::Null)) => true,
        (Some(V::Bool(x)), Some(V::Bool(y))) => x == y,
        (Some(V::Num(x)), Some(V::Num(y))) => x == y,
        (Some(V::Str(x)), Some(V::Str(y))) => x == y,
        _ => false,
    }
}

/// `Array.prototype.sort()` default comparison for strings (UTF-16 code units).
pub fn cmp_utf16(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// `String.prototype.length` (UTF-16 code units), short-circuiting for long ASCII.
pub fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// `Number.prototype.toString()` (also used by `JSON.stringify` for finite numbers).
pub fn num_to_string(n: f64) -> String {
    if n.is_nan() {
        return "NaN".into();
    }
    if n.is_infinite() {
        return if n > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    if n == 0.0 {
        return "0".into();
    }
    let mut buf = ryu_js::Buffer::new();
    buf.format_finite(n).to_string()
}

/// `String(value)` coercion.
pub fn js_to_string(v: Option<&V>) -> String {
    match v {
        None => "undefined".into(),
        Some(V::Null) => "null".into(),
        Some(V::Bool(b)) => b.to_string(),
        Some(V::Num(n)) => num_to_string(*n),
        Some(V::Str(s)) => s.clone(),
        Some(V::Arr(a)) => a
            .iter()
            .map(|x| match x {
                V::Null => String::new(),
                other => js_to_string(Some(other)),
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(V::Obj(_)) => "[object Object]".into(),
    }
}

/// `Number(value)` coercion (only the shapes reachable from JSON).
pub fn js_to_number(v: Option<&V>) -> f64 {
    match v {
        None => f64::NAN,
        Some(V::Null) => 0.0,
        Some(V::Bool(b)) => {
            if *b {
                1.0
            } else {
                0.0
            }
        }
        Some(V::Num(n)) => *n,
        Some(V::Str(s)) => {
            let t = s.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}');
            if t.is_empty() {
                0.0
            } else if let Some(h) = t.strip_prefix("0x").or_else(|| t.strip_prefix("0X")) {
                u64::from_str_radix(h, 16).map(|x| x as f64).unwrap_or(f64::NAN)
            } else if t == "Infinity" || t == "+Infinity" {
                f64::INFINITY
            } else if t == "-Infinity" {
                f64::NEG_INFINITY
            } else if t.bytes().all(|c| c.is_ascii_digit() || b"+-.eE".contains(&c)) {
                t.parse::<f64>().unwrap_or(f64::NAN)
            } else {
                f64::NAN
            }
        }
        Some(V::Arr(a)) => match a.len() {
            0 => 0.0,
            1 => js_to_number(Some(&V::Str(js_to_string(Some(&a[0]))))),
            _ => f64::NAN,
        },
        Some(V::Obj(_)) => f64::NAN,
    }
}

pub fn is_safe_integer(v: Option<&V>) -> bool {
    matches!(v, Some(V::Num(n)) if n.is_finite() && n.fract() == 0.0 && n.abs() <= 9_007_199_254_740_991.0)
}

/// Object spread `{...value}` for JSON-reachable shapes.
pub fn spread(v: Option<&V>) -> Obj {
    match v {
        Some(V::Obj(o)) => o.clone(),
        Some(V::Arr(a)) => a.iter().enumerate().map(|(i, x)| (i.to_string(), x.clone())).collect(),
        Some(V::Str(s)) => s
            .encode_utf16()
            .enumerate()
            .map(|(i, u)| (i.to_string(), V::Str(String::from_utf16_lossy(&[u]))))
            .collect(),
        _ => Obj::new(),
    }
}

// ---------------------------------------------------------------- JSON I/O

fn quote_into(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{08}' => out.push_str("\\b"),
            '\u{0c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

fn stringify_into(out: &mut String, v: &V, sorted: bool) {
    match v {
        V::Null => out.push_str("null"),
        V::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        V::Num(n) => {
            if n.is_finite() {
                out.push_str(&num_to_string(*n))
            } else {
                out.push_str("null")
            }
        }
        V::Str(s) => quote_into(out, s),
        V::Arr(a) => {
            out.push('[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                stringify_into(out, x, sorted);
            }
            out.push(']');
        }
        V::Obj(o) => {
            out.push('{');
            let mut first = true;
            let mut emit = |out: &mut String, k: &str, x: &V| {
                if !first {
                    out.push(',');
                }
                first = false;
                quote_into(out, k);
                out.push(':');
                stringify_into(out, x, sorted);
            };
            if sorted {
                // Object.fromEntries(Object.keys(o).sort().map(...)): sorted by UTF-16,
                // then the engine hoists array-index keys in numeric order.
                let mut keys: Vec<&(String, V)> = o.entries.iter().collect();
                keys.sort_by(|a, b| {
                    let (ai, bi) = (is_array_index(&a.0), is_array_index(&b.0));
                    match (ai, bi) {
                        (true, true) => a.0.parse::<u64>().unwrap().cmp(&b.0.parse::<u64>().unwrap()),
                        (true, false) => Ordering::Less,
                        (false, true) => Ordering::Greater,
                        (false, false) => cmp_utf16(&a.0, &b.0),
                    }
                });
                for (k, x) in keys {
                    emit(out, k, x);
                }
            } else {
                for (k, x) in &o.entries {
                    emit(out, k, x);
                }
            }
            out.push('}');
        }
    }
}

/// `JSON.stringify(value)` with the value's own (JS) property order.
pub fn stringify(v: &V) -> String {
    let mut s = String::new();
    stringify_into(&mut s, v, false);
    s
}

/// `KeepitSyncPayload.canonical(value)`: JSON with recursively sorted keys.
pub fn canonical(v: &V) -> String {
    let mut s = String::new();
    stringify_into(&mut s, v, true);
    s
}

/// `canonical(undefined)` is `undefined` in JS; model it as `None`.
pub fn canonical_opt(v: Option<&V>) -> Option<String> {
    v.map(canonical)
}

pub fn from_serde(v: serde_json::Value) -> V {
    match v {
        serde_json::Value::Null => V::Null,
        serde_json::Value::Bool(b) => V::Bool(b),
        serde_json::Value::Number(n) => V::Num(n.as_f64().unwrap_or(f64::NAN)),
        serde_json::Value::String(s) => V::Str(s),
        serde_json::Value::Array(a) => V::Arr(a.into_iter().map(from_serde).collect()),
        serde_json::Value::Object(m) => V::Obj(m.into_iter().map(|(k, v)| (k, from_serde(v))).collect()),
    }
}

/// `JSON.parse(text)`.
pub fn parse(text: &str) -> Result<V, String> {
    serde_json::from_str::<serde_json::Value>(text)
        .map(from_serde)
        .map_err(|e| format!("json-parse: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn js_key_order_and_canonical() {
        let v = parse(r#"{"b":1,"10":2,"a":3,"2":4,"01":5}"#).unwrap();
        assert_eq!(stringify(&v), r#"{"2":4,"10":2,"b":1,"a":3,"01":5}"#);
        assert_eq!(canonical(&v), r#"{"2":4,"10":2,"01":5,"a":3,"b":1}"#);
    }

    #[test]
    fn utf16_sort_differs_from_utf8() {
        // U+FF5E (BMP, high code unit) vs U+1F600 (surrogate pair 0xD83D…)
        assert_eq!(cmp_utf16("\u{ff5e}", "\u{1f600}"), Ordering::Greater);
        assert_eq!("\u{ff5e}".cmp("\u{1f600}"), Ordering::Less);
    }

    #[test]
    fn numbers_like_js() {
        for (n, s) in [(1.0, "1"), (-0.0, "0"), (0.1, "0.1"), (1e21, "1e+21"), (1e-7, "1e-7"), (123456789012345680000.0, "123456789012345680000"), (793.984375, "793.984375")] {
            assert_eq!(num_to_string(n), s);
        }
    }

    #[test]
    fn escaping_like_json_stringify() {
        assert_eq!(stringify(&V::str("a\"\\\n\u{1}\u{2028}é")), "\"a\\\"\\\\\\n\\u0001\u{2028}é\"");
    }
}
