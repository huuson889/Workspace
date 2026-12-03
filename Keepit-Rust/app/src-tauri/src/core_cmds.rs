//! Tauri commands exposing `keepit_core::api` natively. Arguments and results are JSON
//! text, exactly like the WASM build, so `host/keepit-host.js` (`browser.keepitNative`) can offer the same API
//! shapes as `js/keepit-core.js` (async here, because IPC is async).

use keepit_core::api;

type Out = Result<String, String>;

#[tauri::command]
pub fn core_info() -> serde_json::Value {
    serde_json::json!({
        "core": env!("CARGO_PKG_VERSION"),
        "syncSchema": keepit_core::SYNC_SCHEMA,
        "target": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
    })
}

#[tauri::command]
pub fn core_canonical(json: String) -> Out {
    api::canonical(&json)
}

#[tauri::command]
pub fn core_hash(json: Option<String>) -> Out {
    api::hash(json.as_deref())
}

#[tauri::command(rename_all = "camelCase")]
pub fn core_project(ty: Option<String>, id: Option<String>, value: Option<String>, options: Option<String>) -> Out {
    api::project(ty.as_deref(), id.as_deref(), value.as_deref(), options.as_deref())
}

#[tauri::command]
pub fn core_validate(record: String) -> Out {
    api::validate(&record)
}

#[tauri::command]
pub fn merge_ancestors(events: String, id: String) -> Out {
    api::merge_ancestors(&events, &id)
}

#[tauri::command]
pub fn merge_frontier(events: String, ids: String) -> Out {
    api::merge_frontier(&events, &ids)
}

#[tauri::command(rename_all = "camelCase")]
pub fn merge_project(events: String, ids: String, same_originals: Option<bool>) -> Out {
    api::merge_project(&events, &ids, same_originals.unwrap_or(true))
}

#[tauri::command]
pub fn merge_import_resolution(events: String, ids: String) -> Out {
    api::document_import_resolution(&events, &ids)
}

#[tauri::command]
pub fn merge_position_resolution(events: String, ids: String) -> Out {
    api::document_position_resolution(&events, &ids)
}

#[tauri::command(rename_all = "camelCase")]
#[allow(clippy::too_many_arguments)]
pub fn outbox_mark(
    state: Option<String>,
    pending: Option<String>,
    row: String,
    replica_id: String,
    entity_type: String,
    entity_id: String,
    op_id: String,
    now: f64,
) -> Out {
    api::outbox_mark(state.as_deref(), pending.as_deref(), &row, &replica_id, &entity_type, &entity_id, &op_id, now)
}

#[tauri::command]
pub fn outbox_settle(
    state: Option<String>,
    pending: Option<String>,
    offer: Option<String>,
    previous: Option<String>,
    expected: String,
    checkpoint: String,
    completing: bool,
) -> Out {
    api::outbox_settle(
        state.as_deref(),
        pending.as_deref(),
        offer.as_deref(),
        previous.as_deref(),
        &expected,
        &checkpoint,
        completing,
    )
}

#[tauri::command(rename_all = "camelCase")]
pub fn outbox_receive(current: Option<String>, identity: Option<String>, entry: String, op_id: String) -> Out {
    api::outbox_receive(current.as_deref(), identity.as_deref(), &entry, &op_id)
}
