# Keepit APK (`com.keepit.app`)

Android app that runs the Keepit extension (`../Keepit-OCR`) unchanged. The extension folder is copied into the APK at build time; nothing here forks extension code.

- One WebView = the app's single tab. "Open in new tab" from the extension opens in that tab; popups (`windows.create`, e.g. Google sign-in) are a layer on top; Android Back closes the popup / open sheet first, then goes back, then leaves from Home.
- `app/src/main/assets/apk/bridge.js` provides `browser.*` / `chrome.*`; `Hub.kt` routes messages, storage, tabs/windows, scripting, fetch, files and speech; `ExtAssets.kt` serves the extension from `https://appassets.androidplatform.net/` and injects the manifest content scripts.
- Google sign-in uses the extension's own flow and redirect `https://llccaghalhdccagffjggkjjfghjcphbm.chromiumapp.org/`, intercepted in the popup layer.
- Version = `Keepit-OCR/manifest.json` version.

Build: JDK 17, Android SDK 35, Gradle 8.9 — `gradle assembleRelease` in this folder.
Release: GitHub Actions workflow `.github/workflows/keepit-apk.yml` (needs secrets `KEEPIT_KEYSTORE_B64`, `KEEPIT_KEYSTORE_PASSWORD`, `KEEPIT_KEY_ALIAS`, `KEEPIT_KEY_PASSWORD`). The keystore is never committed.
