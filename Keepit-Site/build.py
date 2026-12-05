#!/usr/bin/env python3
"""Keepit public site (English): Privacy Policy, Terms of Use, home — static files for Cloudflare Pages.

Edit the text in content/*.html, then run:  python3 build.py
Output: public/ (upload this folder, or the ZIP, to Cloudflare Pages). No external resources:
CSS and logo are inlined so every page works on its own.
"""
import html, os, re, shutil, subprocess, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, OUT = os.path.join(HERE, 'content'), os.path.join(HERE, 'public')
VERSION = '1.3'
UPDATED = '5 December 2026'
CONTACT = 'huuson889@gmail.com'

LOGO = ('<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="kpm" x1="0" y1="1" x2="1" y2="0">'
        '<stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>'
        '<rect width="32" height="32" rx="8" fill="url(#kpm)"/><g transform="translate(32 0) scale(-1 1)">'
        '<g transform="translate(-4.187 -2.393) scale(0.299065)"><path fill="#fff" d="M 35 32 C 34 32 33.5 34 33.2 37 C 31.3 51 34.3 65 42 74 '
        'C 48.5 81.5 57 84.6 67 84.5 C 77.5 84.4 84.2 80.3 89.7 73.4 C 92.5 77.3 94.3 81.5 95.4 86.8 C 95.9 89.6 97.8 90.9 99.9 90.2 '
        'C 102.1 89.5 102.9 87.5 101.8 84.7 C 98.6 75.9 93.3 69.4 85.4 65.1 C 79.7 62 72.9 61.1 66.1 59.6 C 58.9 58 53.1 54.9 51.6 49.4 '
        'C 55.3 52.8 60.2 54.8 67.5 55.8 C 78.7 57.3 87.7 58.3 94.7 65 C 97.3 54.1 92 44.5 82.5 39.9 C 75.4 36.4 68 36.8 59.7 37.6 '
        'C 48.6 38.8 41.9 38.6 36.5 32.8 C 36 32.3 35.5 32 35 32 Z"/></g></g></svg>')

CSS = """
:root{--bg:#f7f7fb;--card:#fff;--tx:#17171c;--mu:#5b5b66;--line:#e4e4ec;--brand:#6d5ce6;--brand-tx:#5b4bd6;--soft:#f1effe;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#0f0f13;--card:#17171d;--tx:#ececf1;--mu:#a3a3b0;--line:#2a2a33;--brand:#8b7cf6;--brand-tx:#b4a9ff;--soft:#1f1b33}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
a{color:var(--brand-tx);text-underline-offset:2px}a:hover{text-decoration-thickness:2px}
.top{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}
.top-in{max-width:880px;margin:0 auto;padding:10px 20px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:9px;color:var(--tx);text-decoration:none;font-weight:700;font-size:17px}.brand svg{width:28px;height:28px}
.nav{display:flex;gap:4px;margin-left:auto;flex-wrap:wrap}.nav a{padding:6px 10px;border-radius:8px;color:var(--mu);text-decoration:none;font-size:14.5px;font-weight:500}
.nav a:hover{background:var(--soft);color:var(--tx)}.nav a[aria-current=page]{color:var(--brand-tx);background:var(--soft)}
main{max-width:880px;margin:0 auto;padding:32px 20px 64px}
.doc{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:36px 40px}
@media (max-width:640px){.doc{padding:24px 20px;border-radius:14px}main{padding:20px 12px 48px}}
.kicker{margin:0 0 6px;color:var(--brand-tx);font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
h1{margin:0 0 6px;font-size:32px;line-height:1.2;letter-spacing:-.02em}.meta{margin:0 0 24px;color:var(--mu);font-size:14px}
h2{margin:36px 0 10px;font-size:21px;line-height:1.3;letter-spacing:-.01em;scroll-margin-top:80px}h3{margin:22px 0 6px;font-size:16.5px}
p,ul,ol{margin:0 0 12px}li{margin:4px 0}
.lead{padding:14px 16px;border-radius:12px;background:var(--soft);border:1px solid color-mix(in srgb,var(--brand) 25%,transparent)}
.toc{margin:0 0 8px;padding:14px 18px;border:1px solid var(--line);border-radius:12px}.toc ol{margin:0;padding-left:20px;columns:2;column-gap:28px}.toc li{margin:0;padding:3px 0;break-inside:avoid}@media (max-width:640px){.toc ol{columns:1}}
.table{overflow-x:auto;margin:0 0 14px;border:1px solid var(--line);border-radius:12px}
table{border-collapse:collapse;width:100%;font-size:14.5px}th,td{padding:9px 12px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
th{background:var(--soft);font-weight:650}tr:last-child td{border-bottom:0}
code{font:13.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--soft);padding:1px 5px;border-radius:5px;overflow-wrap:anywhere}
.foot{max-width:880px;margin:0 auto;padding:0 20px 40px;color:var(--mu);font-size:13.5px;display:flex;gap:14px;flex-wrap:wrap}.foot a{color:var(--mu)}
.hero{text-align:center;padding:28px 0 8px}.hero svg{width:64px;height:64px}.hero h1{font-size:38px;margin-top:14px}.hero p{color:var(--mu);font-size:17.5px;max-width:620px;margin:8px auto 0}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin-top:28px}
.card{display:block;padding:18px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--tx);text-decoration:none}.card:hover{border-color:var(--brand)}
.card b{display:block;font-size:16px;margin-bottom:4px}.card span{color:var(--mu);font-size:14.5px}
.nf{max-width:600px;margin:16px auto 0;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:34px 34px 32px;box-shadow:0 1px 2px rgba(0,0,0,.04),0 24px 48px -28px rgba(91,75,214,.45)}
.nf-art svg{width:100%;max-width:252px;height:auto;display:block;margin:0 auto;overflow:visible}
.nf-tile{transform-box:fill-box;transform-origin:center;animation:nf-float 6s ease-in-out infinite}
.nf-badge{fill:url(#nfA);stroke:var(--card);stroke-width:2.5}
@keyframes nf-float{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-7px) rotate(2deg)}}
@media (prefers-reduced-motion:reduce){.nf-tile{animation:none}}
.nf-code{display:inline-block;margin:2px 0 12px;padding:3px 13px;border-radius:999px;background:var(--soft);color:var(--brand-tx);font:700 13px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.16em}
.nf h1{font-size:30px;margin:0 0 8px}
.nf-text{color:var(--mu);font-size:16.5px;max-width:430px;margin:0 auto 24px}
.nf-actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.btn{display:inline-block;padding:10px 18px;border-radius:11px;border:1px solid var(--line);background:var(--card);color:var(--tx);text-decoration:none;font-weight:600;font-size:14.5px;line-height:1.4}
.btn:hover{border-color:var(--brand);color:var(--brand-tx)}
.btn-primary{background:linear-gradient(135deg,#7c6cf0,#5b4bd6);border-color:transparent;color:#fff;box-shadow:0 8px 18px -10px rgba(91,75,214,.9)}
.btn-primary:hover{color:#fff;filter:brightness(1.06);border-color:transparent}
.nf-hint{margin:22px 0 0;color:var(--mu);font-size:13.5px}
@media (max-width:640px){.nf{padding:26px 20px 26px;border-radius:16px;margin-top:4px}.nf h1{font-size:25px}.nf-text{font-size:15.5px}.nf-actions{flex-direction:column;align-items:stretch}.nf-actions .btn{width:100%}}
@media print{.top,.foot{display:none}.doc{border:0;padding:0}}
"""

NAV = [('/', 'Home', 'home'), ('/privacy/', 'Privacy Policy', 'privacy'), ('/terms/', 'Terms of Use', 'terms')]
TITLES = {'home': 'Keepit — Translate, learn and ask AI on any web page', 'privacy': 'Privacy Policy — Keepit',
          'terms': 'Terms of Use — Keepit', '404': 'Page not found — Keepit'}
DESC = {'home': 'Keepit is a browser extension for bilingual translation, notes, dictionary, video study and Ask AI.',
        'privacy': 'How the Keepit browser extension handles your data, including Google sign-in and Google Drive.',
        'terms': 'Terms of Use for the Keepit browser extension and Keepit accounts.',
        '404': 'Page not found.'}

def fill(text):
    return text.replace('{{UPDATED}}', UPDATED).replace('{{CONTACT}}', CONTACT).replace('{{LOGO}}', LOGO)

def page(key, body):
    links = ''.join(f'<a href="{h}"{" aria-current=page" if k == key else ""}>{html.escape(t)}</a>' for h, t, k in NAV)
    foot = f'© 2026 Keepit · <a href="mailto:{CONTACT}">{CONTACT}</a> · ' + ' · '.join(f'<a href="{h}">{html.escape(t)}</a>' for h, t, k in NAV[1:])
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(TITLES[key])}</title>
<meta name="description" content="{html.escape(DESC[key])}">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<style>{CSS.strip()}</style>
</head>
<body>
<!--email_off-->
<header class="top"><div class="top-in"><a class="brand" href="/">{LOGO}<span>Keepit</span></a><nav class="nav" aria-label="Keepit">{links}</nav></div></header>
<main>
{fill(body)}
</main>
<footer class="foot"><div>{foot}</div></footer>
<!--/email_off-->
</body>
</html>
'''

def relative(text, path):
    """Absolute site links -> relative file links, so pages work both on Cloudflare and opened from disk (file://).
    /privacy/ -> privacy/index.html (Cloudflare serves it, then tidies the address to /privacy/)."""
    up = '../' * path.count('/')
    def fix(m):
        target, frag = m.group(1), m.group(2) or ''
        target = target[1:]
        if target == '' or target.endswith('/'): target += 'index.html'
        return f'href="{up}{target}{frag}"'
    return re.sub(r'href="(/[^"#]*)(#[^"]*)?"', fix, text)

def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()

def main():
    if os.path.isdir(OUT): shutil.rmtree(OUT)
    os.makedirs(OUT)
    files = {'index.html': 'home', 'privacy/index.html': 'privacy', 'terms/index.html': 'terms', '404.html': '404'}
    for path, key in files.items():
        os.makedirs(os.path.dirname(os.path.join(OUT, path)) or OUT, exist_ok=True)
        text = page(key, read(f'{key}.html'))
        if key != '404':   # 404.html is served at any depth, so it keeps absolute links
            text = relative(text, path)
        assert '{{' not in text, f'unfilled placeholder in {path}'
        with open(os.path.join(OUT, path), 'w', encoding='utf-8') as f: f.write(text)
    with open(os.path.join(OUT, 'icon.svg'), 'w', encoding='utf-8') as f:
        f.write(LOGO.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" ', 1).replace(' aria-hidden="true"', ''))
    for name in ('_redirects', '_headers'):
        shutil.copy(os.path.join(HERE, name), os.path.join(OUT, name))
    # static/: files served byte-for-byte (e.g. Google Search Console verification file)
    for name in sorted(os.listdir(os.path.join(HERE, 'static'))):
        shutil.copy(os.path.join(HERE, 'static', name), os.path.join(OUT, name))
    # 120×120 logo for Google Auth Platform → Branding (also served at /logo-120.png).
    # ImageMagick's SVG renderer drops gradients, so: gradient square + white leaf.
    png, tmp = os.path.join(OUT, 'logo-120.png'), os.path.join(HERE, '.leaf.svg')
    leaf = re.search(r'<g transform="translate\(32 0\).*</g></g>', LOGO).group(0)
    with open(tmp, 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 32 32">{leaf}</svg>')
    try:
        # Full-bleed square, NO transparency: Google rounds/crops the logo itself, and transparent
        # corners show up as black in its preview (v1.2 fix). 8-bit RGB, no alpha.
        subprocess.run(['convert', '-size', '120x120', '-define', 'gradient:direction=NorthEast', 'gradient:#4f46e5-#8b5cf6',
                        '(', '-background', 'none', tmp, ')',
                        '-compose', 'Over', '-composite', '-alpha', 'off', '-depth', '8', '-strip', png], check=True)
    finally:
        os.remove(tmp)
    zip_path = os.path.join(HERE, f'Keepit-Site-v{VERSION}.zip')
    if os.path.exists(zip_path): os.remove(zip_path)
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
        for root, _, names in os.walk(OUT):
            for n in sorted(names):
                full = os.path.join(root, n); z.write(full, os.path.relpath(full, OUT))
    print('built', sorted(os.path.relpath(os.path.join(r, n), OUT) for r, _, ns in os.walk(OUT) for n in ns), '->', os.path.basename(zip_path))

if __name__ == '__main__':
    main()
