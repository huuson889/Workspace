# Keepit public site (English)

Static Privacy Policy + Terms of Use for Google OAuth Branding and store listings. Hosted on Cloudflare Pages (separate project from Keepit-Admin).

- Edit text in `content/*.html` (`{{UPDATED}}`, `{{CONTACT}}`, `{{LOGO}}` are filled by the build). Change the date/contact/version at the top of `build.py`.
- `python3 build.py` → `public/` + `Keepit-Site-v<VERSION>.zip` (needs ImageMagick `convert` for `logo-120.png`).
- Upload: Cloudflare → Workers & Pages → Create → Pages → Upload assets → drop the ZIP (or `public/`). Later updates: project → Create deployment.
- URLs: `/privacy/`, `/terms/`; `logo-120.png` is the 120×120 logo for Google Auth Platform → Branding.
- `_redirects` keeps old addresses working (301) if paths ever change; `_headers` sets a strict CSP (no scripts, no external resources).
- Links are relative (`privacy/index.html`), so pages also work opened straight from disk. `<!--email_off-->` stops Cloudflare Scrape Shield from replacing e-mails with “[email protected]”.
- `static/google40970ee963c6ce65.html` = Google Search Console ownership file for https://getkeepit.pages.dev/ (needed by Google Auth Platform brand verification). Byte-for-byte copy, served with 200 via the first `_redirects` rule. **Never delete either** — Google re-checks it.
