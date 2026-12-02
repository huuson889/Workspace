from pathlib import Path
import re,json
R=Path('/home/user/Workspace/Keepit-OCR')
def edit(n,a,b):
 p=R/n;s=p.read_text();assert a in s,(n,a[:80]);p.write_text(s.replace(a,b,1))
# Move the existing menu, not a second home-only copy. IDs and dashboard plan/action integration remain.
p=R/'pages/dashboard.html';s=p.read_text();a=s.index('      <div id="profileMenu"');b=s.index('\n    </div>',a);markup=s[a:b].strip();s=s[:a]+'      <div id="profileMenuMount"></div>'+s[b:];p.write_text(s)
# Icons come from shared registry on both pages (same paths currently used by Settings).
icons={}
for k in ['account','appearance','shortcuts','backup','about']:
 row=re.search(r'<button class="settings-nav-item[^\n]+data-settings-tab="'+k+r'"[^\n]+',s).group();icons[k]=re.search(r'<svg[^>]*>(.*?)</svg>',row).group(1)
p=R/'js/shared/icons.js';s=p.read_text();s=s.replace('const ICON_PATHS = {','const ICON_PATHS = {\n'+''.join('  '+json.dumps('profile-'+k)+': '+json.dumps(v)+',\n' for k,v in icons.items()),1);p.write_text(s)
markup=re.sub(r'<span class="dashboard-avatar-menu-icon" data-settings-menu-icon="([^"]+)" aria-hidden="true"></span>',lambda m:'<span class="dashboard-avatar-menu-icon">${globalThis.LHN_ICONS.render("profile-'+m[1]+'")}</span>',markup)
markup=markup.replace('id="profileMenuSyncItem" href="#"','id="profileMenuSyncItem" data-profile-menu-action="backup" href="#"')
# Extract canonical menu styles and header avatar styles to stylesheet shared by Dashboard and home ShadowRoot.
p=R/'css/dashboard/dashboard.css';s=p.read_text();a=s.index('#profileMenu.dashboard-avatar-popover {');b=s.index('\n#dashboardSidebar',a);block=s[a:b];# intervening sidebar dark rules must remain
lines=block.splitlines();shared=[];remain=[];continuation=False
for line in lines:
 if '#profileMenu' in line or continuation:
  shared.append(line);continuation=line.rstrip().endswith(',')
 else:remain.append(line)
s=s[:a]+'\n'.join(remain)+s[b:];p.write_text(s)
p=R/'css/dashboard/overview.css';s=p.read_text();a=s.index('#dashboardSharedTopbar .dashboard-header-profile-toggle {');b=s.index('\n\n',a);header=s[a:b].replace('#dashboardSharedTopbar ','');s=s[:a]+s[b:];p.write_text(s)
styles='''/* Shared account menu: Dashboard sidebar/header and home. Keep layout and states in one place. */
'''+ '\n'.join(shared)+'\n'+header+'\n'+'''
.dashboard-header-profile-toggle .profile-avatar{display:grid;place-items:center;width:32px;height:32px;flex:none;border:0;border-radius:50%;overflow:hidden;background:var(--lhn-ui-brand,#7262df);color:#fff;font:650 14px/1 system-ui;box-shadow:inset 0 2px 5px #0002}
.dashboard-header-profile-toggle .profile-avatar-guest{border:2px solid #cbd5e1;background:transparent;color:#71717a;box-shadow:none}
.dark .dashboard-header-profile-toggle .profile-avatar-guest{border-color:#55555c;color:#a1a1aa}
.dashboard-header-profile-toggle .profile-avatar svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.dashboard-header-profile-toggle .profile-avatar img{width:100%;height:100%;object-fit:cover;border-radius:inherit}
#profileMenu{box-sizing:border-box;--lhn-app-font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
#profileMenu *{box-sizing:border-box}
#profileMenu [hidden]{display:none!important}
#profileMenu .kp-plan-badge{display:inline-flex;align-items:center;gap:4px;flex:none;padding:3px 8px;border:1px solid #b9b3ff;border-radius:999px;background:#f2efff;color:#6b5ce0;font:600 10.5px/1 system-ui;white-space:nowrap}
#profileMenu .kp-plan-badge svg{width:12px;height:12px;fill:currentColor}
.dark #profileMenu .kp-plan-badge{border-color:rgba(165,169,255,.6);background:rgba(165,169,255,.12);color:#b9b3ff}
'''
styles=styles.replace('html.dark #profileMenu','.dark #profileMenu')
(R/'css/shared/profile-menu.css').write_text(styles)
# Shared module markup, presentation, and home lifecycle. Dashboard retains auth/sync/subscription controllers.
module='''// One account-menu definition for Dashboard and home; public avatar also serves the Keepit tools sheet.
(() => {
  "use strict";
  const guest = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';
  const escape = v => String(v || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const name = p => String(p?.displayName || p?.username || p?.email?.split("@")[0] || "").trim();
  const avatar = p => !p ? guest : (/^data:image\\/(png|jpeg|webp);base64,/.test(p.avatarDataUrl || "") ? `<img src="${escape(p.avatarDataUrl)}" alt="">` : escape(Array.from(name(p) || "?")[0].toLocaleUpperCase()));
  const markup = () => `'''+markup+'''`;
  const trigger = () => `<button id="dashboardHeaderProfileToggle" class="dashboard-header-profile-toggle" type="button" aria-haspopup="true" aria-controls="profileMenu" aria-expanded="false"><span id="dashboardHeaderProfileAvatar" class="profile-avatar profile-avatar-guest">${guest}</span></button>`;
  function render(root, profile, t) {
    const menu = root.querySelector("#profileMenu"); if (!menu) return;
    for (const el of menu.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
    root.querySelector("#profilePopoverName").textContent = profile ? name(profile) : t("profileGuest");
    const email = root.querySelector("#profilePopoverEmail"); email.textContent = profile?.email || ""; email.hidden = !profile?.email;
    root.querySelector("#profilePopoverStatus").hidden = !!profile;
    menu.querySelector(".dashboard-avatar-identity").classList.toggle("is-guest", !profile);
    for (const id of ["profileMenuSyncItem","profileMenuHelpItem","profileMenuLogoutAction"]) root.querySelector("#"+id).hidden = !profile;
    root.querySelector("#profileMenuGuestLogin").hidden = !!profile;
    for (const el of root.querySelectorAll("#dashboardHeaderProfileAvatar, #profileMenuToggleAvatar")) { el.innerHTML = avatar(profile); el.classList.toggle("profile-avatar-guest", !profile); }
    const button = root.querySelector("#dashboardHeaderProfileToggle"); if (button) { button.title = t("profileMenuToggleTitle"); button.setAttribute("aria-label", t("profileMenuToggleTitle")); }
  }
  function attachHome(root, {t, notify}) {
    const menu = root.querySelector("#profileMenu"), button = root.querySelector("#dashboardHeaderProfileToggle");
    let revision = 0, disposed = false;
    const close = (focus = false) => { menu.hidden = true; button.setAttribute("aria-expanded", "false"); if (focus) button.focus(); };
    async function refresh() {
      const stamp = ++revision;
      try { const r = await LHN_MESSAGING.sendMessage({type:"KEEPIT_AUTH_STATUS"}); if (!disposed && stamp === revision && r?.ok) render(root,r.profile,t); } catch { /* retain last verified UI while offline */ }
    }
    button.addEventListener("click", event => {
      event.stopPropagation(); const open = menu.hidden; close(); if (!open) return;
      menu.hidden = false; button.setAttribute("aria-expanded","true");
      const r = button.getBoundingClientRect(), gap = 12, width = menu.offsetWidth;
      const top = Math.max(gap, Math.min(r.bottom + 8, innerHeight - gap - 80));
      menu.style.setProperty("--profile-menu-top",top+"px"); menu.style.setProperty("--profile-menu-left",Math.max(gap, Math.min(r.right-width,innerWidth-gap-width))+"px");
      menu.style.setProperty("--profile-menu-max-height",Math.max(0,innerHeight-top-gap)+"px");
      if (!event.detail) menu.querySelector("[data-profile-menu-action]")?.focus();
      void refresh();
    });
    menu.addEventListener("click", async event => {
      const action = event.target.closest("[data-profile-menu-action]")?.dataset.profileMenuAction; if (!action) return;
      event.preventDefault(); close();
      if (action === "logout") {
        ++revision;
        try { const r = await LHN_MESSAGING.sendMessage({type:"KEEPIT_AUTH_SIGN_OUT"}); if (disposed) return; if (r?.ok) { render(root,null,t); notify(t(r.revoked === false ? "authSignedOutLocal" : "kpSignedOut")); } else notify(t(r?.error || "authFailed")); } catch { if (!disposed) notify(t("authNetwork")); }
      } else if (action === "login") void LHN_MESSAGING.sendMessage({type:"OPEN_DASHBOARD_ACCOUNT"});
      else void LHN_MESSAGING.sendMessage({type:"OPEN_DASHBOARD_SETTINGS",settingsTab:action});
    });
    const outside = event => { if (!event.composedPath().includes(button) && !event.composedPath().includes(menu)) close(); };
    const key = event => { if (event.key === "Escape" && !menu.hidden) { event.preventDefault(); close(true); } };
    const changed = message => { if (message?.type === "KEEPIT_AUTH_CHANGED") void refresh(); };
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("pointerdown",outside); root.addEventListener("keydown",key); window.addEventListener("resize",close); window.addEventListener("scroll",close,{passive:true}); window.addEventListener("blur",close); document.addEventListener("visibilitychange",visible);
    LHN_MESSAGING.onMessage.addListener(changed);
    render(root,null,t); void refresh();
    return () => { disposed = true; ++revision; document.removeEventListener("pointerdown",outside); root.removeEventListener("keydown",key); window.removeEventListener("resize",close); window.removeEventListener("scroll",close); window.removeEventListener("blur",close); document.removeEventListener("visibilitychange",visible); LHN_MESSAGING.onMessage.removeListener(changed); };
  }
  globalThis.LHN_PROFILE_MENU = Object.freeze({markup,trigger,render,avatar,name,attachHome});
  const mount = document.getElementById("profileMenuMount"); if (mount) mount.outerHTML = markup();
})();
'''
(R/'js/shared/profile-menu.js').write_text(module)
# Entry points
edit('pages/dashboard.html','<link rel="stylesheet" href="../css/dashboard/dashboard.css">','<link rel="stylesheet" href="../css/dashboard/dashboard.css"><link rel="stylesheet" href="../css/shared/profile-menu.css">')
edit('pages/dashboard.html','<script src="../js/content/keepit-bar-css.js">','<script src="../js/shared/profile-menu.js"></script><script src="../js/content/keepit-bar-css.js">')
edit('pages/home.html','<script src="../js/content/keepit-bar-css.js">','<script src="../js/shared/profile-menu.js"></script><script src="../js/content/keepit-bar-css.js">')
p=R/'manifest.json';s=p.read_text().replace('"version": "3.5.715"','"version": "3.5.716"').replace('"js/content/keepit-bar.js",','"js/shared/profile-menu.js",\n        "js/content/keepit-bar.js",');p.write_text(s)
# Dashboard shared rendering replaces duplicated popover/avatar presentation; retain all controller hooks.
p=R/'js/dashboard/dashboard.js';s=p.read_text();a=s.index('  if (popoverName) popoverName.textContent');b=s.index('  const guestAvatar =',a);s=s[:a]+'''  if (menuToggleEmail) { menuToggleEmail.textContent = activeEmail; menuToggleEmail.hidden = !activeEmail; }
  LHN_PROFILE_MENU.render(document, demoProfile, t);
'''+s[b:];a=s.index('// Both avatar triggers reuse #profileMenu;');b=s.index('// v3.5.542: thanh Keepit',a);s=s[:a]+s[b:];s=s.replace('  else if (action === "about")','  else if (action === "backup") openDashboardSettings("backup");\n  else if (action === "about")',1);s=s.replace('$("profileMenuSyncItem").addEventListener("click", event => { event.preventDefault(); closeMenus(); openDashboardSettings("backup"); toast(t("driveManualHelp")); });\n','');s=s.replace('if (message?.type === "OPEN_DASHBOARD_SETTINGS") { openDashboardSettings();','if (message?.type === "OPEN_DASHBOARD_SETTINGS") { openDashboardSettings(DASHBOARD_SETTINGS_TAB_NAMES.has(message.settingsTab) ? message.settingsTab : "account");');p.write_text(s)
# Existing settings routing, allowlisted tabs. Existing-tab path must match fresh-tab path.
edit('js/background/background.js','openAccount ? "OPEN_DASHBOARD_ACCOUNT" : "OPEN_DASHBOARD_SETTINGS" });','openAccount ? "OPEN_DASHBOARD_ACCOUNT" : "OPEN_DASHBOARD_SETTINGS", settingsTab });')
edit('js/background/background.js','if (message.type === "OPEN_DASHBOARD_SETTINGS") return openDashboard(true);','if (message.type === "OPEN_DASHBOARD_SETTINGS") return openDashboard(true, false, ["account","appearance","shortcuts","backup","about"].includes(message.settingsTab) ? message.settingsTab : "account");')
# Home is a trusted extension page for status/logout only. No Google login, provider tokens or Drive scopes exposed.
p=R/'js/background/auth.js';s=p.read_text();s=s.replace("'KEEPIT_AUTH_STATUS','KEEPIT_AUTH_GOOGLE'","'KEEPIT_AUTH_PROFILE_VIEW','KEEPIT_AUTH_STATUS','KEEPIT_AUTH_GOOGLE'",1);a="    if (sender?.id !== browser.runtime.id || typeof sender.url !== 'string' || sender.url.split(/[?#]/, 1)[0] !== browser.runtime.getURL('pages/dashboard.html')) return { ok:false, error:'authForbidden' };";assert a in s;s=s.replace(a,'''    const page = typeof sender?.url === 'string' ? sender.url.split(/[?#]/, 1)[0] : '';
    const dashboard = page === browser.runtime.getURL('pages/dashboard.html');
    const home = page === browser.runtime.getURL('pages/home.html');
    if (sender?.id !== browser.runtime.id || (!dashboard && !(home && ['KEEPIT_AUTH_STATUS','KEEPIT_AUTH_SIGN_OUT'].includes(message.type)) && !(message.type === 'KEEPIT_AUTH_PROFILE_VIEW' && (/^https?:\\/\\//.test(page) || page.startsWith(browser.runtime.getURL('pages/')))))) return { ok:false, error:'authForbidden' };
    if (message.type === 'KEEPIT_AUTH_PROFILE_VIEW') {
      try {
        const identity = await localIdentity(), session = identity ? await read() : null;
        const p = session?.profile;
        return { ok:true, profile:p?.id === identity?.accountId && isIdentityCurrent(identity) ? { displayName:p.displayName, username:p.username } : null };
      } catch { return { ok:false, error:'authStorage' }; }
    }''',1);p.write_text(s)
# Home mounts same menu within existing header; dispose listeners when language/theme redraws.
edit('js/home/home-ui.js','let homeRoot = null, edit = false;','let homeRoot = null, edit = false, disposeProfile = null;')
edit('js/home/home-ui.js','.hbh{padding-top:', '.home-profile-row{display:flex;align-items:center;justify-content:space-between;gap:16px}.home-profile-row .top{margin:0}\n.hbh{padding-top:')
edit('js/home/home-ui.js','<div class="top"><span style="width:30px;height:30px;display:block">${LOGO}</span>Keepit</div>','<div class="home-profile-row"><div class="top"><span style="width:30px;height:30px;display:block">${LOGO}</span>Keepit</div>${globalThis.LHN_PROFILE_MENU.trigger()}</div>')
edit('js/home/home-ui.js','const dev = homeDev(); dev.innerHTML = homeHTML(); document.title = "Keepit";','''disposeProfile?.();
    const dev = homeDev(); dev.innerHTML = homeHTML() + globalThis.LHN_PROFILE_MENU.markup(); document.title = "Keepit";
    homeRoot.querySelector("#profileMenu").classList.add("is-header-menu");
    disposeProfile = globalThis.LHN_PROFILE_MENU.attachHome(homeRoot, {t:key => LHN_LANGUAGES.t(key,{},lang()),notify:text => snack(text)});''')
edit('js/home/home-ui.js','homeRoot.innerHTML = `<style>${HOME_CSS}</style><div class="dev"></div>`;','homeRoot.innerHTML = `<link rel="stylesheet" href="${API.runtime.getURL("css/shared/profile-menu.css")}"><style>${HOME_CSS}</style><div class="dev"></div>`;')
# Tools menu: public projection only, queried each opening/visibility; sequence fence prevents late stale responses.
edit('js/content/keepit-bar.js','  let sheetPaneDrawn = "";','''  let sheetProfile = null, sheetProfileRevision = 0;
  function accountChip() {
    const label = sheetProfile ? (globalThis.LHN_PROFILE_MENU.name(sheetProfile) || globalThis.LHN_LANGUAGES.t("account",{},langCode())) : t("login");
    return `<button class="lchip${sheetProfile ? " signed-in" : ""}" type="button" data-q="account" title="${esc(label)}" aria-label="${esc(label)}"><span class="av">${globalThis.LHN_PROFILE_MENU.avatar(sheetProfile)}</span>${sheetProfile ? "" : esc(t("login"))}</button>`;
  }
  async function refreshSheetProfile() {
    const stamp = ++sheetProfileRevision;
    const r = await send("KEEPIT_AUTH_PROFILE_VIEW");
    if (stamp !== sheetProfileRevision || !r?.ok) return;
    sheetProfile = r.profile || null;
    if (mounted && $("sheet")?.classList.contains("open")) renderSheet();
  }
  let sheetPaneDrawn = "";''')
p=R/'js/content/keepit-bar.js';s=p.read_text();old='<button class="lchip" type="button" data-q="account"><span class="av">${ic("user")}</span>${esc(t("login"))}</button>';assert s.count(old)==2;s=s.replace(old,'${accountChip()}');s=s.replace('    S.documentsSheet = documents;','    void refreshSheetProfile();\n    S.documentsSheet = documents;',1);s=s.replace('if (document.visibilityState === "visible") refreshTabs();','if (document.visibilityState === "visible") { refreshTabs(); void refreshSheetProfile(); }',1);p.write_text(s)
# Colors from shared theme tokens; change original styles, no appended patch.
edit('js/shared/theme-tokens.js','    "drive-neutral-l":','    "avatar-bg":"#7262df", "avatar-text":"#fff",\n    "drive-neutral-l":')
edit('js/content/keepit-bar-css.js','.lchip .av svg{width:15px;height:15px;color:inherit}','''.lchip .av svg{width:15px;height:15px;color:inherit}
.lchip.signed-in{width:32px;padding:0;border:0;justify-content:center}
.lchip.signed-in .av{width:28px;height:28px;margin:0;overflow:hidden;background:var(--kp-avatar-bg);color:var(--kp-avatar-text);font-size:13px}
.lchip .av img{width:100%;height:100%;object-fit:cover;border-radius:inherit}''')
