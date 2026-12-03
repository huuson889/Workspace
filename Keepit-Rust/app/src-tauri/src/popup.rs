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
//! Mobile (Android/iOS): Tauri has a single webview and Google refuses sign-in inside an
//! embedded WebView. The "popup" is virtual: the Supabase authorize URL opens in the system
//! browser (Custom Tab) with `redirect_to` = [`AUTH_CALLBACK`] (must be listed in Supabase
//! Redirect URLs). The deep link back is mapped to the identity redirect URL the extension
//! expects and reported with the same `keepit-popup-navigation` event, so `auth.js` and the
//! host stay unchanged. Returning to the app without the callback closes the popup
//! (`keepit-popup-closed` → `authCancelled`).

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Url};

/// Deep link the system browser returns to on mobile (Supabase Redirect URLs entry).
pub const AUTH_CALLBACK: &str = "app.keepit.reader://auth-callback";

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

/// The Supabase authorize URL with its identity `redirect_to` replaced by [`AUTH_CALLBACK`];
/// returns it with the original identity redirect. Anything else is refused.
#[cfg_attr(not(mobile), allow(dead_code))]
fn external_authorize(url: &Url) -> Option<(Url, String)> {
    if url.scheme() != "https" || !url.path().ends_with("/auth/v1/authorize") {
        return None;
    }
    let pairs: Vec<(String, String)> = url.query_pairs().into_owned().collect();
    let redirects: Vec<&String> = pairs.iter().filter(|(k, _)| k == "redirect_to").map(|(_, v)| v).collect();
    let [redirect] = redirects.as_slice() else { return None };
    let identity: Url = redirect.parse().ok()?;
    if !is_identity_redirect(&identity) || identity.path() != "/" || identity.query().is_some() || identity.fragment().is_some() {
        return None;
    }
    let mut out = url.clone();
    out.set_fragment(None);
    out.query_pairs_mut().clear().extend_pairs(pairs.iter().map(|(k, v)| (k.as_str(), if k == "redirect_to" { AUTH_CALLBACK } else { v.as_str() })));
    Some((out, identity.to_string()))
}

/// Maps the deep link `app.keepit.reader://auth-callback?…` to `<identity redirect>?…`.
/// Only the query is carried over; an `error` that Supabase put in the fragment becomes a
/// query `error` (auth.js rejects fragments and treats `error` as a cancelled sign-in).
#[cfg_attr(not(mobile), allow(dead_code))]
fn identity_callback(callback: &Url, identity: &str) -> Option<String> {
    let expected: Url = AUTH_CALLBACK.parse().ok()?;
    if callback.scheme() != expected.scheme() || callback.host_str() != expected.host_str() {
        return None;
    }
    let mut out: Url = identity.parse().ok()?;
    let mut pairs: Vec<(String, String)> = callback.query_pairs().into_owned().collect();
    if !pairs.iter().any(|(k, _)| k == "code" || k == "error") {
        if let Some(fragment) = callback.fragment() {
            let fragment: Vec<(String, String)> = url::form_urlencoded::parse(fragment.as_bytes()).into_owned().collect();
            if let Some((_, e)) = fragment.iter().find(|(k, _)| k == "error") {
                pairs.push(("error".into(), e.clone()));
            }
        }
    }
    if !pairs.is_empty() {
        out.query_pairs_mut().extend_pairs(pairs.iter().map(|(k, v)| (k.as_str(), v.as_str())));
    }
    Some(out.to_string())
}

#[cfg(mobile)]
pub use mobile::{on_auth_links, watch_app_focus};

#[cfg(mobile)]
mod mobile {
    use super::*;
    use std::sync::Mutex;
    use tauri_plugin_opener::OpenerExt;

    /// Grace period after the app is resumed before a sign-in without callback counts as cancelled.
    const RESUME_GRACE: std::time::Duration = std::time::Duration::from_secs(5);

    struct Pending {
        label: String,
        identity: Option<String>, // set once the browser was opened, cleared when the callback arrived
        left_app: bool,
    }

    #[derive(Default)]
    pub struct MobileAuth(Mutex<Option<Pending>>);

    fn state(app: &AppHandle) -> tauri::State<'_, MobileAuth> {
        if app.try_state::<MobileAuth>().is_none() {
            app.manage(MobileAuth::default());
        }
        app.state::<MobileAuth>()
    }

    pub(super) fn open_external(app: &AppHandle, label: &str, url: &str) -> Result<(), String> {
        let url = parse(url)?;
        let (external, identity) = external_authorize(&url).ok_or("popup-unsupported")?;
        {
            let auth = state(app);
            let mut pending = auth.0.lock().unwrap();
            let p = pending.as_mut().filter(|p| p.label == label).ok_or("popup-missing")?;
            p.identity = Some(identity);
            p.left_app = false;
        }
        app.opener().open_url(external.as_str(), Some("inAppBrowser")).map_err(|e| e.to_string())
    }

    pub(super) fn begin(app: &AppHandle, label: &str) {
        *state(app).0.lock().unwrap() = Some(Pending { label: label.to_string(), identity: None, left_app: false });
    }

    pub(super) fn end(app: &AppHandle, label: &str) {
        let auth = state(app);
        let mut pending = auth.0.lock().unwrap();
        if pending.as_ref().is_some_and(|p| p.label == label) {
            *pending = None;
        }
    }

    /// Deep links (tauri-plugin-deep-link): the sign-in callback of the pending popup.
    pub fn on_auth_links(app: &AppHandle, urls: Vec<Url>) {
        let auth = state(app);
        let mut pending = auth.0.lock().unwrap();
        let Some(p) = pending.as_mut() else { return };
        let Some(identity) = p.identity.clone() else { return };
        if let Some(url) = urls.iter().find_map(|u| identity_callback(u, &identity)) {
            p.identity = None;
            let _ = app.emit_to("main", "keepit-popup-navigation", PopupEvent { label: p.label.clone(), url });
        }
    }

    /// Back in the app without a callback (e.g. Back from the browser) → the popup closed.
    pub fn watch_app_focus(app: &AppHandle) {
        let Some(main) = app.get_webview_window("main") else { return };
        let app = app.clone();
        main.on_window_event(move |event| match event {
            tauri::WindowEvent::Suspended => {
                if let Some(p) = state(&app).0.lock().unwrap().as_mut().filter(|p| p.identity.is_some()) {
                    p.left_app = true;
                }
            }
            tauri::WindowEvent::Resumed => {
                let label = match state(&app).0.lock().unwrap().as_ref() {
                    Some(p) if p.left_app && p.identity.is_some() => p.label.clone(),
                    _ => return,
                };
                let app = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(RESUME_GRACE);
                    let auth = state(&app);
                    let mut pending = auth.0.lock().unwrap();
                    if pending.as_ref().is_some_and(|p| p.label == label && p.left_app && p.identity.is_some()) {
                        *pending = None;
                        let _ = app.emit_to("main", "keepit-popup-closed", PopupEvent { label, url: String::new() });
                    }
                });
            }
            _ => {}
        });
    }
}

#[cfg(mobile)]
#[tauri::command]
pub async fn popup_open(app: AppHandle, label: String, url: String, _width: Option<f64>, _height: Option<f64>) -> Result<(), String> {
    checked_label(&label)?;
    parse(&url)?;
    mobile::begin(&app, &label);
    if url == "about:blank" { Ok(()) } else { mobile::open_external(&app, &label, &url) }
}

#[cfg(mobile)]
#[tauri::command]
pub async fn popup_navigate(app: AppHandle, label: String, url: String) -> Result<(), String> {
    checked_label(&label)?;
    mobile::open_external(&app, &label, &url)
}

#[cfg(mobile)]
#[tauri::command]
pub async fn popup_close(app: AppHandle, label: String) -> Result<(), String> {
    checked_label(&label)?;
    mobile::end(&app, &label);
    Ok(())
}

#[cfg(desktop)]
#[tauri::command]
pub async fn popup_navigate(app: AppHandle, label: String, url: String) -> Result<(), String> {
    checked_label(&label)?;
    let url = parse(&url)?;
    let window = app.get_webview_window(&label).ok_or("popup-missing")?;
    window.navigate(url).map_err(|e| e.to_string())
}

#[cfg(desktop)]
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

    #[test]
    fn mobile_authorize_and_callback() {
        let id = "https://llccaghalhdccagffjggkjjfghjcphbm.chromiumapp.org/";
        let authorize: Url = format!("https://x.supabase.co/auth/v1/authorize?provider=google&redirect_to={}&code_challenge=abc&scopes=openid+email", url::form_urlencoded::byte_serialize(id.as_bytes()).collect::<String>()).parse().unwrap();
        let (external, identity) = external_authorize(&authorize).unwrap();
        assert_eq!(identity, id);
        let q: Vec<(String, String)> = external.query_pairs().into_owned().collect();
        assert_eq!(q, vec![("provider".into(), "google".into()), ("redirect_to".into(), AUTH_CALLBACK.into()), ("code_challenge".into(), "abc".into()), ("scopes".into(), "openid email".into())]);
        // refused: other redirects, other paths, http, duplicate redirect_to
        assert!(external_authorize(&"https://x.supabase.co/auth/v1/authorize?redirect_to=https%3A%2F%2Fevil.com%2F".parse().unwrap()).is_none());
        assert!(external_authorize(&format!("https://x.supabase.co/other?redirect_to={id}").parse().unwrap()).is_none());
        assert!(external_authorize(&format!("http://x.supabase.co/auth/v1/authorize?redirect_to={id}").parse().unwrap()).is_none());
        assert!(external_authorize(&format!("https://x.supabase.co/auth/v1/authorize?redirect_to={id}&redirect_to={id}").parse().unwrap()).is_none());
        // callback mapping
        let cb = |s: &str| identity_callback(&s.parse().unwrap(), id);
        assert_eq!(cb("app.keepit.reader://auth-callback?code=XYZ").unwrap(), format!("{id}?code=XYZ"));
        assert_eq!(cb("app.keepit.reader://auth-callback#error=access_denied&error_description=x").unwrap(), format!("{id}?error=access_denied"));
        assert_eq!(cb("app.keepit.reader://auth-callback?code=1#access_token=secret").unwrap(), format!("{id}?code=1"));
        assert_eq!(cb("app.keepit.reader://auth-callback").unwrap(), id);
        assert!(cb("app.keepit.reader://other?code=1").is_none());
        assert!(cb("https://auth-callback/?code=1").is_none());
    }
}
