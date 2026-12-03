//! Sign-in popup windows (desktop).
//!
//! The extension signs in through Supabase/Google with the identity redirect
//! `https://<extension-id>.chromiumapp.org/`, which Chrome intercepts and never loads.
//! The app reproduces that: a separate window shows the provider pages, and every
//! navigation to `*.chromiumapp.org` is blocked and reported to the host page as the
//! `keepit-popup-navigation` event (`host/keepit-host.js` turns it into the
//! `tabs.onUpdated` / `webNavigation` events the extension's `auth.js` listens to).
//! The popup loads remote pages only and has no IPC capability (see capabilities/).
//!
//! Mobile: Tauri has a single webview window there, so these commands return an error
//! and the extension code reports its normal sign-in failure.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Url};

#[derive(Clone, Serialize)]
struct PopupEvent {
    label: String,
    url: String,
}

fn is_identity_redirect(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str().is_some_and(|h| h.ends_with(".chromiumapp.org"))
}

fn parse(url: &str) -> Result<Url, String> {
    let url: Url = url.parse().map_err(|_| "popup-url".to_string())?;
    match url.scheme() {
        "https" | "http" | "about" => Ok(url),
        _ => Err("popup-url".into()),
    }
}

fn checked_label(label: &str) -> Result<(), String> {
    let ok = label.strip_prefix("popup-").is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
    if ok { Ok(()) } else { Err("popup-label".into()) }
}

#[cfg(desktop)]
#[tauri::command]
pub async fn popup_open(app: AppHandle, label: String, url: String, width: Option<f64>, height: Option<f64>) -> Result<(), String> {
    use tauri::{WebviewUrl, WebviewWindowBuilder, WindowEvent};
    checked_label(&label)?;
    let start = parse(&url)?;
    let (nav_app, nav_label) = (app.clone(), label.clone());
    let window = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(start))
        .title("Keepit")
        .inner_size(width.unwrap_or(520.0).clamp(320.0, 1200.0), height.unwrap_or(680.0).clamp(400.0, 1200.0))
        .center()
        .focused(true)
        .on_navigation(move |url| {
            if !is_identity_redirect(url) {
                return true;
            }
            let _ = nav_app.emit_to("main", "keepit-popup-navigation", PopupEvent { label: nav_label.clone(), url: url.to_string() });
            false
        })
        .build()
        .map_err(|e| e.to_string())?;
    let (close_app, close_label) = (app.clone(), label.clone());
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            let _ = close_app.emit_to("main", "keepit-popup-closed", PopupEvent { label: close_label.clone(), url: String::new() });
        }
    });
    Ok(())
}

#[cfg(mobile)]
#[tauri::command]
pub async fn popup_open(_app: AppHandle, _label: String, _url: String, _width: Option<f64>, _height: Option<f64>) -> Result<(), String> {
    Err("popup-unsupported".into())
}

#[tauri::command]
pub async fn popup_navigate(app: AppHandle, label: String, url: String) -> Result<(), String> {
    checked_label(&label)?;
    let url = parse(&url)?;
    let window = app.get_webview_window(&label).ok_or("popup-missing")?;
    window.navigate(url).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn popup_close(app: AppHandle, label: String) -> Result<(), String> {
    checked_label(&label)?;
    if let Some(window) = app.get_webview_window(&label) {
        window.destroy().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identity_redirects_and_labels() {
        assert!(is_identity_redirect(&"https://llccaghalhdccagffjggkjjfghjcphbm.chromiumapp.org/?code=1".parse().unwrap()));
        assert!(!is_identity_redirect(&"http://x.chromiumapp.org/".parse().unwrap()));
        assert!(!is_identity_redirect(&"https://chromiumapp.org.evil.com/".parse().unwrap()));
        assert!(parse("javascript:alert(1)").is_err());
        assert!(parse("about:blank").is_ok());
        assert!(checked_label("popup-12").is_ok());
        assert!(checked_label("main").is_err() && checked_label("popup-").is_err() && checked_label("popup-1a").is_err());
    }
}
