/// A coded failure, mirroring `Object.assign(new Error(code), { code })` in the JS sources.
/// Codes that start with `!` stand for uncoded JS exceptions (e.g. `!TypeError`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fail(pub String);

impl Fail {
    pub fn code(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Display for Fail {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Fail {}

pub type R<T> = Result<T, Fail>;

pub fn fail<T>(code: &str) -> R<T> {
    Err(Fail(code.to_string()))
}
