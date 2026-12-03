//! Persistent backing for `browser.storage.local` / `.sync` / `.session` in the app.
//!
//! One JSON document `{ area: { key: value } }` in the app data directory, written
//! atomically (temp file + rename) after every change. The web host keeps an
//! in-memory mirror for synchronous reads and emits `storage.onChanged` itself.

use serde_json::{Map, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

pub struct Store {
    path: PathBuf,
    data: Mutex<Map<String, Value>>,
}

impl Store {
    pub fn open(path: PathBuf) -> std::io::Result<Self> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let data = fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
            .and_then(|v| v.as_object().cloned())
            .unwrap_or_default();
        let mut data = data;
        data.remove("session");
        Ok(Store { path, data: Mutex::new(data) })
    }

    fn persist(&self, data: &Map<String, Value>) -> Result<(), String> {
        let tmp = self.path.with_extension("json.tmp");
        // `session` lives only for the app run, like the extension's storage.session.
        let durable: Map<String, Value> = data.iter().filter(|(k, _)| k.as_str() != "session").map(|(k, v)| (k.clone(), v.clone())).collect();
        let bytes = serde_json::to_vec(&durable).map_err(|e| e.to_string())?;
        fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &self.path).map_err(|e| e.to_string())
    }

    fn with_area<T>(&self, area: &str, mutate: bool, f: impl FnOnce(&mut Map<String, Value>) -> T) -> Result<T, String> {
        let area = match area {
            "local" | "sync" | "session" | "managed" => area,
            _ => return Err("storage-area".into()),
        };
        let mut data = self.data.lock().map_err(|_| "storage-lock")?;
        let entry = data.entry(area.to_string()).or_insert_with(|| Value::Object(Map::new()));
        if !entry.is_object() {
            *entry = Value::Object(Map::new());
        }
        let out = f(entry.as_object_mut().unwrap());
        if mutate && area != "session" {
            self.persist(&data)?;
        }
        Ok(out)
    }
}

/// Whole area snapshot (the host loads it once at start-up).
#[tauri::command]
pub async fn kv_load(store: State<'_, Store>, area: String) -> Result<Value, String> {
    store.with_area(&area, false, |m| Value::Object(m.clone()))
}

#[tauri::command]
pub async fn kv_set(store: State<'_, Store>, area: String, items: Map<String, Value>) -> Result<(), String> {
    store.with_area(&area, true, |m| {
        for (k, v) in items {
            m.insert(k, v);
        }
    })
}

#[tauri::command]
pub async fn kv_remove(store: State<'_, Store>, area: String, keys: Vec<String>) -> Result<(), String> {
    store.with_area(&area, true, |m| {
        for k in keys {
            m.remove(&k);
        }
    })
}

#[tauri::command]
pub async fn kv_clear(store: State<'_, Store>, area: String) -> Result<(), String> {
    store.with_area(&area, true, |m| m.clear())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn persists_durable_areas_only() {
        let dir = std::env::temp_dir().join(format!("keepit-store-{}", std::process::id()));
        let path = dir.join("s.json");
        let _ = fs::remove_file(&path);
        let store = Store::open(path.clone()).unwrap();
        store.with_area("local", true, |m| { m.insert("a".into(), Value::from(1)); }).unwrap();
        store.with_area("session", true, |m| { m.insert("s".into(), Value::from(2)); }).unwrap();
        assert!(store.with_area("bogus", false, |_| ()).is_err());
        let reopened = Store::open(path.clone()).unwrap();
        assert_eq!(reopened.with_area("local", false, |m| m.get("a").cloned()).unwrap(), Some(Value::from(1)));
        assert_eq!(reopened.with_area("session", false, |m| m.len()).unwrap(), 0);
        let _ = fs::remove_dir_all(dir);
    }
}
