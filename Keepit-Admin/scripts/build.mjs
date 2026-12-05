import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
const root=new URL('../',import.meta.url),site=new URL('site/',root);
const {version}=JSON.parse(await readFile(new URL('package.json',root),'utf8'));const js='app-'+version+'.js',css='styles-'+version+'.css';
await rm(site,{recursive:true,force:true});await mkdir(site,{recursive:true});
await build({entryPoints:[new URL('web/app.js',root).pathname],outfile:new URL(js,site).pathname,bundle:true,format:'esm',platform:'browser',target:['es2022'],minify:true,sourcemap:false,legalComments:'eof',define:{'process.env.NODE_ENV':'"production"'}});
let html=await readFile(new URL('web/index.html',root),'utf8');html=html.replace('./app.js','./'+js).replace('./styles.css','./'+css);await writeFile(new URL('index.html',site),html);await copyFile(new URL('web/styles.css',root),new URL(css,site));
await writeFile(new URL('_headers',site),`/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://lh3.googleusercontent.com; connect-src https://*.supabase.co; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Cache-Control: no-store
`);
await writeFile(new URL('DEPLOY.txt',site),`KEEPIT ADMIN WEB ${version}

UPGRADE FROM 0.2.11 (SQL005 already installed):
Unzip this package and upload ALL SIX static files to the existing Cloudflare deployment.
index.html must be at root. Verify UI version ${version}. No build/GitHub needed on Cloudflare.
0.2.22 (no SQL): login/MFA/TOTP cards are vertically centred on phones and small windows too (were pinned to the top); a card taller than the screen still starts at the top and scrolls. Stacked TOTP card centres the authenticator name.
0.2.21 (no SQL): compact TOTP setup card — QR + manual key on the left, authenticator name, notice, 6-digit code and buttons on the right (stacks on narrow screens); duplicate ADMIN CONSOLE eyebrow hidden on all auth cards. Fits one laptop screen without scrolling.
0.2.20 (no SQL): login/MFA/TOTP cards centred like the login card (logo, title, text, full-width buttons). New TOTP setups are named \"Keepit Admin: <email>\" in Google Authenticator (issuer was the Supabase Site URL host localhost:3000). TOTP QR is drawn locally from the same otpauth URI with the Keepit logo in the centre (error correction H; bundles qrcode-generator 2.0.4, MIT). Existing authenticator entries keep their old name (rename in the app).
0.2.19 NEEDS SQL013 ONCE (Keepit-Backend-AdminTeam-013.zip): run Keepit-Admin/migrations/013_admin_team.sql AFTER 012. No Edge deploy, no extension change.
0.2.19: Quản trị viên page is real: team list (Google name/photo, role, Admin status, MFA, last Admin use, added by), invitations by e-mail (7 days, no automatic e-mail; accepted when that Google e-mail signs in + sets TOTP), change role manager/support, disable/enable, remove, reset MFA, transfer owner (single owner). Owner only, reason required, audited.
0.2.18 (no SQL): the signed-in admin shows their Google name + photo (Quản trị viên row, top-right and sidebar avatars; initials if no photo). CSP img-src adds https://lh3.googleusercontent.com.
0.2.17 NEEDS SQL012 ONCE (Keepit-Backend-TrialReset-012.zip): run Keepit-Admin/migrations/012_trial_reset.sql AFTER 011. No Edge deploy.
0.2.17: delete form option \"Cho dùng thử lại khi đăng ký lại\" (owner): resets the trial mark first, then deletes, so the same Google account signs up again like a brand-new account (gets the Ultra trial). Disabled together with \"Chặn đăng ký lại\". Audited as trial_reset.
0.2.16: all toasts appear at the top centre (were bottom centre), matching the Keepit extension. No SQL change.
0.2.15: trial settings form never fails silently: Lưu disabled until something changed + reason given, live hint explains why/what happens (with number of running trials), toast after save. No SQL change (SQL011 stays).
0.2.14 NEEDS SQL011 ONCE (Keepit-Backend-Trial-011.zip): run Keepit-Admin/migrations/011_new_account_trial.sql AFTER 010 in the Supabase SQL Editor. No Edge deploy, no extension change. Without SQL011 the trial card shows \"Cần SQL011\" and nobody gets a trial.
0.2.14: \"Ultra cho tài khoản mới\" is real: owner turns it on/off and sets 1-30 days (default 7, ON), audited (trial_settings). First Keepit sign-in grants Ultra for N days (source trial, Ultra daily quotas), once per Google account even after deletion (hash only). Existing accounts that never had a trial get it on their next sign-in. Changing days affects only new trials.
0.2.13 NEEDS SQL010 ONCE (Keepit-Backend-AccountDeletion-010.zip): run Keepit-Admin/migrations/010_account_deletion.sql AFTER 009, enable Auth Hook "Before User Created" -> public.keepit_before_user_created_hook, deploy Edge keepit-account-purge (Verify JWT OFF) and the hourly cron from its README. Without SQL010 the old 0.2.12 delete RPC would still delete immediately.
0.2.13: Admin delete waits 30 days (owner restores everything; owner-only "Xoá ngay"), optional block re-registration (hash only), status filter + badges, "Đã xoá" list with unblock, user self-delete requests from extension 3.5.786 shown as pending.
0.2.12 NEEDS SQL007 ONCE: run Keepit-Admin/migrations/007_account_moderation.sql (Keepit-Backend-Moderation-007.zip) in the Supabase SQL Editor BEFORE using ban/delete. No Edge deploy. Do not rerun 001-006.
0.2.12: Account ban (owner/manager: 1/7/30 days or permanent, unban) and delete (owner only, type email, immediate). Server-side role/target/reason/audit/idempotency. Admin members cannot be banned/deleted.
Do NOT upload SQL/source/tests. Do not reset or reinstall the database.
Also keeps the approved account detail drawer: avatar, source and sync rights, grant history,
inline manual grant form, disabled reference activity/usage. Real RPCs/ACL/audit/retry remain in use.
0.2.11: Support mailbox huuson889@gmail.com explicitly chosen by the user. Gmail shortcut selects this account using authuser; Gmail login/access is still required. Adds scoped16px spacing above the Gmail button. No Gmail API/server/storage. Fixed Keepit connection and auth behavior unchanged.
Keeps 0.2.7 in-place audit filters, responsive filter grid, compact sidebar identity, MFA back-to-login/autofocus, centered skeleton loading.

Keeps the session key for the same project, theme and Google-first login. Old local connection settings are left untouched but no longer select the project. No forced logout.
Public Project URL + publishable key match the existing Keepit extension and are bundled from web/deployment.js. These are public identifiers, not secrets. NEVER embed service_role/password/Google client secret. Future support email changes belong in deployment settings, not lower-role UI.
Admin still requires verified enabled membership + real TOTP/AAL2. No Auth callback or credential changes. Use extension3.5.731 for automatic plan/toggle reconciliation.
Plan editing requires owner and SQL 003. Without 003, reading remains available but save is disabled with an upgrade notice.
Policy004 enforces service quotas; upgrade005 adds service admission rate limits. Deploy updated keepit-usage with this release for precise rate-limit errors. API gift budget editing remains disabled reference values.
User screenshots confirm hosted manual grant/revoke and audit. Hosted gifts and independent ACL acceptance remain pending. Local QA uses mocked Auth + real SQL in PGlite, not hosted acceptance.
`);
const lock=JSON.parse(await readFile(new URL('package-lock.json',root),'utf8'));let notices='Keepit Admin — bundled runtime dependencies\n\n';
for(const [path,info]of Object.entries(lock.packages)){if(!path||info.dev)continue;notices+=path.replace('node_modules/','')+' '+info.version+' ('+info.license+')\n';for(const f of ['LICENSE','LICENSE.md','LICENSE.txt','CopyrightNotice.txt']){try{notices+=await readFile(new URL(path+'/'+f,root),'utf8')+'\n'}catch{}}notices+='\n'}
// qrcode-generator ships no LICENSE file; its MIT header (dist/qrcode.mjs) carries the copyright notice.
if(lock.packages['node_modules/qrcode-generator'])notices+='\nqrcode-generator: Copyright (c) 2009 Kazuhiko Arase. Licensed under the MIT license (https://opensource.org/licenses/MIT). The word \'QR Code\' is a registered trademark of DENSO WAVE INCORPORATED.\n';
await writeFile(new URL('THIRD-PARTY-NOTICES.txt',site),notices);
const bytes=(await readFile(new URL(js,site))).length;console.log('Built site/ with root index.html; JS '+bytes+' bytes. No credential file.');
