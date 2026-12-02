// One account-menu definition for Dashboard and home; public avatar also serves the Keepit tools sheet.
(() => {
  "use strict";
  const guest = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';
  const escape = v => String(v || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const name = p => String(p?.displayName || p?.username || p?.email?.split("@")[0] || "").trim();
  const avatar = p => !p ? guest : (/^data:image\/(png|jpeg|webp);base64,/.test(p.avatarDataUrl || "") ? `<img src="${escape(p.avatarDataUrl)}" alt="">` : escape(Array.from(name(p) || "?")[0].toLocaleUpperCase()));
  // Shared badge presentation only; existing USAGE_STATUS decides entitlement and plan.
  function plan(id,t) {
    const plans = {free:["usagePlanFree",'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3zm0 2.18l6 2.25v4.57c0 4.54-3.2 8.91-6 10.08-2.8-1.17-6-5.54-6-10.08V6.43l6-2.25z" fill="currentColor"></path></svg>'],trial:["usagePlanTrial",'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.2 2.3a.6.6 0 0 1 1.05.5L12.9 10h6.3a.6.6 0 0 1 .46.98l-8.86 10.7a.6.6 0 0 1-1.05-.5L11.1 14H4.8a.6.6 0 0 1-.46-.98z"/></svg>'],keyA:["usagePlanKeyA",'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.2 2.3a.6.6 0 0 1 1.05.5L12.9 10h6.3a.6.6 0 0 1 .46.98l-8.86 10.7a.6.6 0 0 1-1.05-.5L11.1 14H4.8a.6.6 0 0 1-.46-.98z"/></svg>'],keyB:["usagePlanKeyB",'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2.6 7.4a.8.8 0 0 1 1.26-.83l4.3 3.3 3.15-5.3a.8.8 0 0 1 1.38 0l3.15 5.3 4.3-3.3a.8.8 0 0 1 1.26.83l-2.1 10.1a1.2 1.2 0 0 1-1.18.95H5.88a1.2 1.2 0 0 1-1.18-.95z"/></svg>']};
    plans.pro=plans.keyA;plans.ultra=plans.keyB;plans.unknown=["accountUnknown",plans.free[1]];
    id = Object.hasOwn(plans,id) ? id : "free"; const [key,svg] = plans[id];
    return {id,key,svg,html:svg+`<span data-i18n="${key}">${escape(t(key))}</span>`};
  }
  const markup = () => `<div id="profileMenu" class="dashboard-avatar-popover" hidden>
        <div class="dashboard-avatar-identity">
          <div class="dashboard-avatar-identity-copy"><strong id="profilePopoverName">Bạn</strong><span id="profilePopoverStatus" data-i18n="profileSignInToSync">Đăng nhập để đồng bộ</span><span id="profilePopoverEmail" hidden></span></div>
          <span id="profileMenuPlan" class="kp-plan-badge" data-plan="free"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3zm0 2.18l6 2.25v4.57c0 4.54-3.2 8.91-6 10.08-2.8-1.17-6-5.54-6-10.08V6.43l6-2.25z" fill="currentColor"/></svg><span data-i18n="usagePlanFree">Miễn phí</span></span>
        </div>
        <div class="dashboard-avatar-options">
          <a href="#" class="dashboard-avatar-item" data-profile-menu-action="account"><span class="dashboard-avatar-menu-icon" data-settings-menu-icon="account">${globalThis.LHN_ICONS.profile("account")}</span><span data-i18n="profileItemAccount">Hồ sơ cá nhân</span></a>
          
          <button id="profileAppearanceToggle" class="dashboard-avatar-item" type="button" data-profile-menu-action="appearance"><span class="dashboard-avatar-menu-icon" data-settings-menu-icon="appearance">${globalThis.LHN_ICONS.profile("appearance")}</span><span data-i18n="appearance">Giao diện</span></button>
          <a href="#" class="dashboard-avatar-item" data-profile-menu-action="shortcuts"><span class="dashboard-avatar-menu-icon" data-settings-menu-icon="shortcuts">${globalThis.LHN_ICONS.profile("shortcuts")}</span><span data-i18n="keyboardShortcuts">Phím tắt</span></a>
          <a id="profileMenuSyncItem" data-profile-menu-action="backup" href="#" class="dashboard-avatar-item" hidden><span class="dashboard-avatar-menu-icon" data-settings-menu-icon="backup">${globalThis.LHN_ICONS.profile("backup")}</span><span data-i18n="profileItemSync">Đồng bộ dữ liệu</span></a>
          <a id="profileMenuHelpItem" href="#" class="dashboard-avatar-item" data-profile-menu-action="about" hidden><span class="dashboard-avatar-menu-icon" data-settings-menu-icon="about">${globalThis.LHN_ICONS.profile("about")}</span><span data-i18n="profileItemHelp">Trợ giúp &amp; Phản hồi</span></a>
        </div>
        <div class="dashboard-avatar-logout"><a id="profileMenuLogoutAction" href="#" class="dashboard-avatar-item" data-profile-menu-action="logout" hidden><svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
  <polyline points="16 17 21 12 16 7" />
  <line x1="21" x2="9" y1="12" y2="12" /></svg><span data-i18n="profileLogout">Đăng xuất</span></a><button id="profileMenuGuestLogin" class="dashboard-avatar-item dashboard-avatar-guest-login" type="button" data-profile-menu-action="login"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/></svg><span data-i18n="profileLogin">Đăng nhập</span></button></div>
      </div>`;
  const trigger = () => `<button id="dashboardHeaderProfileToggle" class="dashboard-header-profile-toggle" type="button" aria-haspopup="true" aria-controls="profileMenu" aria-expanded="false"><span id="dashboardHeaderProfileAvatar" class="profile-avatar profile-avatar-guest">${guest}</span></button>`;
  const identityBindings = new WeakSet();
  function render(root, profile, t) {
    const menu = root.querySelector("#profileMenu"); if (!menu) return;
    for (const el of menu.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
    root.querySelector("#profilePopoverName").textContent = profile ? name(profile) : t("profileGuest");
    const email = root.querySelector("#profilePopoverEmail"); email.textContent = profile?.email || ""; email.hidden = !profile?.email;
    root.querySelector("#profilePopoverStatus").hidden = !!profile;
    const identity = menu.querySelector(".dashboard-avatar-identity");
    identity.classList.toggle("is-guest", !profile);
    for (const [key, value] of Object.entries({ role:"button", tabindex:"0", "aria-haspopup":"dialog", "aria-label":t("profileLogin"), "data-profile-menu-action":"login" })) {
      if (profile) identity.removeAttribute(key); else identity.setAttribute(key, value);
    }
    if (!identityBindings.has(identity)) {
      identityBindings.add(identity);
      identity.addEventListener("keydown", event => {
        if (event.target === identity && identity.dataset.profileMenuAction === "login" && ["Enter", " "].includes(event.key)) {
          event.preventDefault(); identity.click();
        }
      });
    }
    for (const id of ["profileMenuSyncItem","profileMenuHelpItem","profileMenuLogoutAction"]) root.querySelector("#"+id).hidden = !profile;
    root.querySelector("#profileMenuGuestLogin").hidden = !!profile;
    for (const el of root.querySelectorAll("#dashboardHeaderProfileAvatar, #profileMenuToggleAvatar")) { el.innerHTML = avatar(profile); el.classList.toggle("profile-avatar-guest", !profile); }
    const button = root.querySelector("#dashboardHeaderProfileToggle"); if (button) { button.title = t("profileMenuToggleTitle"); button.setAttribute("aria-label", t("profileMenuToggleTitle")); }
  }
  function attachHome(root, {t, notify}) {
    const menu = root.querySelector("#profileMenu"), button = root.querySelector("#dashboardHeaderProfileToggle");
    let revision = 0, disposed = false, refreshTimer=null;
    const close = (focus = false) => { clearTimeout(refreshTimer);refreshTimer=null;menu.hidden = true; button.setAttribute("aria-expanded", "false"); if (focus) button.focus(); };
    const badgeFor=id=>{const badge=plan(id,t),el=root.querySelector("#profileMenuPlan");el.dataset.plan=badge.id;el.innerHTML=badge.html;};
    async function refresh() {
      const stamp = ++revision;
      try { const [r,usage] = await Promise.all([LHN_MESSAGING.sendMessage({type:"KEEPIT_AUTH_STATUS"}),LHN_MESSAGING.sendMessage({type:"USAGE_STATUS"}).catch(()=>null)]); if (!disposed && stamp === revision && r?.ok) { render(root,r.profile,t); const badge=plan(r.profile ? (usage?.state==='ready'&&usage.accountId===r.profile.id ? usage.planId : "unknown") : "free",t),el=root.querySelector("#profileMenuPlan"); el.dataset.plan=badge.id;el.innerHTML=badge.html; clearTimeout(refreshTimer);if(r.profile&&!menu.hidden&&document.visibilityState==="visible"&&navigator.onLine!==false)refreshTimer=setTimeout(()=>void refresh(),Math.max(1000,Math.min(300000,Number.isFinite(usage?.refreshAfterMs)?usage.refreshAfterMs:300000))); } } catch { if(!disposed&&stamp===revision)badgeFor("unknown"); }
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
        try { const r = await LHN_MESSAGING.sendMessage({type:"KEEPIT_AUTH_SIGN_OUT"}); if (disposed) return; if (r?.ok) { render(root,null,t); badgeFor("free"); notify(t(r.revoked === false ? "authSignedOutLocal" : "kpSignedOut")); } else notify(t(r?.error || "authFailed")); } catch { if (!disposed) notify(t("authNetwork")); }
      } else if (action === "login") void LHN_MESSAGING.sendMessage({type:"OPEN_DASHBOARD_ACCOUNT"});
      else void LHN_MESSAGING.sendMessage({type:"OPEN_DASHBOARD_SETTINGS",settingsTab:action});
    });
    const outside = event => {
      const path = event.composedPath();
      // Outside a closed ShadowRoot, the path hides the menu/button behind its host.
      // Internal pointer events are classified at the root, not again at document.
      if (event.currentTarget === document && path.includes(root.host)) return;
      if (!path.includes(button) && !path.includes(menu)) close();
    };
    const key = event => { if (event.key === "Escape" && !menu.hidden) { event.preventDefault(); close(true); } };
    const changed = (message,sender) => { if (message?.type === "KEEPIT_AUTH_CHANGED") { badgeFor("unknown");void refresh(); } else if(message?.type==='KEEPIT_PLAN_CHANGED'&&sender?.id===browser.runtime.id&&(!sender.url||sender.url===browser.runtime.getURL('js/background/background.js'))){void refresh();} };
    const visible = () => { clearTimeout(refreshTimer);refreshTimer=null;if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("pointerdown",outside); root.addEventListener("pointerdown",outside); root.addEventListener("keydown",key); window.addEventListener("resize",close); window.addEventListener("scroll",close,{passive:true}); window.addEventListener("blur",close); document.addEventListener("visibilitychange",visible);
    LHN_MESSAGING.onMessage.addListener(changed);
    render(root,null,t); void refresh();
    return () => { disposed = true;clearTimeout(refreshTimer); ++revision; document.removeEventListener("pointerdown",outside); root.removeEventListener("pointerdown",outside); root.removeEventListener("keydown",key); window.removeEventListener("resize",close); window.removeEventListener("scroll",close); window.removeEventListener("blur",close); document.removeEventListener("visibilitychange",visible); LHN_MESSAGING.onMessage.removeListener(changed); };
  }
  globalThis.LHN_PROFILE_MENU = Object.freeze({markup,trigger,render,avatar,name,plan,attachHome});
  const mount = document.getElementById("profileMenuMount"); if (mount) mount.outerHTML = markup();
  const header = document.getElementById("profileHeaderMount"); if (header) header.outerHTML = trigger();
})();
