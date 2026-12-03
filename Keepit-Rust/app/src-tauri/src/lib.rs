//! Keepit app entry point (desktop `main.rs` and Android/iOS `mobile_entry_point`).
//!
//! * The UI is the unchanged extension UI (copied into `dist/` by
//!   `app/scripts/build-frontend.mjs`), hosted by `host/keepit-host.js` (injected first into every page), which provides
//!   the `browser.*` / `chrome.*` APIs the pages expect.
//! * `browser.storage.*` persists through [`store`] (a JSON file in the app data dir).
//! * Sign-in popups reproduce the extension identity redirect: [`popup`] (desktop: an app
//!   window; mobile: system browser + `app.keepit.reader://auth-callback` deep link).
//! * The heavy shared logic runs natively through [`core_cmds`] → `keepit_core::api`,
//!   the same façade the extension uses through WebAssembly.

mod core_cmds;
mod popup;
mod store;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_deep_link::init());
    builder
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            app.manage(store::Store::open(dir.join("keepit-storage.json"))?);
            #[cfg(mobile)]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| popup::on_auth_links(&handle, event.urls()));
                popup::watch_app_focus(app.handle());
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            store::kv_load,
            store::kv_set,
            store::kv_remove,
            store::kv_clear,
            core_cmds::core_info,
            core_cmds::core_canonical,
            core_cmds::core_hash,
            core_cmds::core_project,
            core_cmds::core_validate,
            core_cmds::merge_ancestors,
            core_cmds::merge_frontier,
            core_cmds::merge_project,
            core_cmds::merge_import_resolution,
            core_cmds::merge_position_resolution,
            core_cmds::outbox_mark,
            core_cmds::outbox_settle,
            core_cmds::outbox_receive,
            popup::popup_open,
            popup::popup_navigate,
            popup::popup_close,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Keepit");
}
