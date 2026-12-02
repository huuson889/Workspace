//! Hand-written equivalents of the regular expressions used by the JS sources.
//! (No regex engine keeps the WASM build small; each function documents its JS regex.)

/// Characters matched by `.` in JS regexes (everything except line terminators).
fn dot(c: char) -> bool {
    !matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')
}

fn ascii_run(s: &str, min: usize, max: usize, ok: impl Fn(u8) -> bool) -> bool {
    (min..=max).contains(&s.len()) && s.bytes().all(ok)
}

/// `/^[A-Za-z0-9_.:-]{1,512}$/`
pub fn entity_id(s: &str) -> bool {
    ascii_run(s, 1, 512, |c| c.is_ascii_alphanumeric() || b"_.:-".contains(&c))
}

/// `/^[A-Za-z0-9_-]{6,256}$/`
pub fn source_id(s: &str) -> bool {
    ascii_run(s, 6, 256, |c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

/// `/^web-[0-9a-f]{1,8}$/`
pub fn web_study_id(s: &str) -> bool {
    s.strip_prefix("web-")
        .map(|h| ascii_run(h, 1, 8, |c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)))
        .unwrap_or(false)
}

/// `/^[a-f0-9]{64}$/`
pub fn sha256_hex(s: &str) -> bool {
    ascii_run(s, 64, 64, |c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

/// `/^\d+$/`
pub fn digits(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit())
}

/// `/^(?:rule|spelling|…|other|[A-Za-z_-]{1,48})$/` — every named alternative is
/// itself matched by the final character class, so the class alone is equivalent.
pub fn error_type(s: &str) -> bool {
    ascii_run(s, 1, 48, |c| c.is_ascii_alphabetic() || c == b'_' || c == b'-')
}

fn dots(s: &str, min: usize, max: usize) -> bool {
    let mut n = 0usize;
    for c in s.chars() {
        if !dot(c) {
            return false;
        }
        n += 1;
        if n > max {
            return false;
        }
    }
    n >= min
}

/// `/^w:.{1,256}$/u`
pub fn word_key(s: &str) -> bool {
    s.strip_prefix("w:").map(|r| dots(r, 1, 256)).unwrap_or(false)
}

/// `/^v:.{0,256}$/u`
pub fn variant_key(s: &str) -> bool {
    s.strip_prefix("v:").map(|r| dots(r, 0, 256)).unwrap_or(false)
}

/// `/^o:\d+:\d+:.{1,256}$/u` (`\d+` cannot contain `:`, so matching is deterministic).
pub fn occurrence_key(s: &str) -> bool {
    let Some(rest) = s.strip_prefix("o:") else { return false };
    let mut parts = rest.splitn(3, ':');
    let (Some(a), Some(b), Some(tail)) = (parts.next(), parts.next(), parts.next()) else { return false };
    digits(a) && digits(b) && dots(tail, 1, 256)
}

/// `/^(web|youtube):(.+)$/` → `(kind, rest)`
pub fn study_session_split(s: &str) -> Option<(&'static str, &str)> {
    let (kind, rest) = if let Some(r) = s.strip_prefix("web:") {
        ("web", r)
    } else if let Some(r) = s.strip_prefix("youtube:") {
        ("youtube", r)
    } else {
        return None;
    };
    (!rest.is_empty() && rest.chars().all(dot)).then_some((kind, rest))
}

/// `/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i`
pub fn mime(s: &str) -> bool {
    let ok = |c: u8| c.is_ascii_alphanumeric() || b".+-".contains(&c);
    match s.split_once('/') {
        Some((a, b)) => !a.is_empty() && !b.is_empty() && a.bytes().all(ok) && b.bytes().all(ok),
        None => false,
    }
}

/// Query-parameter names that must never travel:
/// `/(?:token|secret|password|passwd|authorization|credential|signature|session|api[-_]?key|access[-_]?key|^sig$|^key$|^code$|^auth$|^jwt$)/i`
/// (non-Unicode `/i` folds ASCII only).
pub fn private_param(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    const SUB: [&str; 14] = [
        "token", "secret", "password", "passwd", "authorization", "credential", "signature", "session",
        "apikey", "api-key", "api_key", "accesskey", "access-key", "access_key",
    ];
    SUB.iter().any(|p| k.contains(p)) || matches!(k.as_str(), "sig" | "key" | "code" | "auth" | "jwt")
}

/// `String(name || '').replace(/\.[^.]+$/, '')`
pub fn strip_extension(name: &str) -> String {
    match name.rfind('.') {
        Some(i) if i + 1 < name.len() => name[..i].to_string(),
        _ => name.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn patterns() {
        assert!(occurrence_key("o:1:22:abc:d"));
        assert!(!occurrence_key("o:1:x:abc"));
        assert!(!word_key("w:"));
        assert!(word_key("w:don't"));
        assert!(!word_key("w:a\nb"));
        assert!(variant_key("v:"));
        assert_eq!(study_session_split("web:web-1f"), Some(("web", "web-1f")));
        assert_eq!(study_session_split("youtube:"), None);
        assert!(private_param("X-Amz-Signature"));
        assert!(private_param("Code"));
        assert!(!private_param("zipcode2"));
        assert!(!private_param("q"));
        assert_eq!(strip_extension("A.b.docx"), "A.b");
        assert_eq!(strip_extension("A."), "A.");
        assert_eq!(strip_extension(".env"), "");
        assert!(mime("Application/PDF"));
    }
}
