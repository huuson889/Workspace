from pathlib import Path
import json
r=Path('/home/user/Workspace/Keepit-OCR');p=r/'js/background/auth.js';s=p.read_text()
def replace(a,b):
 global s
 assert s.count(a)==1,(a[:100],s.count(a));s=s.replace(a,b)
replace("  const DB = 'KeepitAuth', STORE = 'credentials';","  const DB = 'KeepitAuth', STORE = 'credentials';\n  // Enable ONLY after deploying docs/supabase/DRIVE_CONNECTION.md on this project.\n  const CLOUD_DRIVE_CONNECTION = false;")
replace('async function login(parentWindowId, driveIdentity = null) {','async function login(parentWindowId, driveIdentity = null, consentAccount = null) {')
replace("prompt:'consent select_account'","prompt:!CLOUD_DRIVE_CONNECTION||consentAccount?'consent select_account':'select_account'")
replace('epoch, driveIdentity, driveStamp, flow);','epoch, driveIdentity, driveStamp, flow, consentAccount);')
replace('async function completeLogin(returned, redirect, verifier, epoch, driveIdentity, driveStamp, flow) {','async function completeLogin(returned, redirect, verifier, epoch, driveIdentity, driveStamp, flow, consentAccount) {')
replace("    const session = await verifiedSession(data, flow);","    const session = await verifiedSession(data, flow);\n    if (consentAccount && session.profile.id !== consentAccount) throw fail('driveAccount');")
replace('    const value = await verifiedDrive(data, session);','    let value = await verifiedDrive(data, session);')
replace("    logLogin('drive','ok',{reconnect:flow.reconnect,hasRefreshToken:!!value.refresh});", """    if (CLOUD_DRIVE_CONNECTION) {
      try {
        value = await cloudDrive(session, value.refresh ? 'store' : 'access', value.refresh);
      } catch (error) {
        // Retry consent at most once, only after a verified missing/invalid grant.
        // Never convert network/config/auth failures into a Google permission prompt.
        if (error.authCode === 'driveExpired' && !consentAccount) throw Object.assign(fail('driveGrantRequired'), { accountId:session.profile.id });
        throw error;
      }
    }
    logLogin('drive','ok',{reconnect:flow.reconnect,hasRefreshToken:CLOUD_DRIVE_CONNECTION||!!value.refresh});""")
# Helper retry stays under single loginFlight and cannot outlive logout/account changes.
pos='  async function logout() {'
helper="""  async function loginWithConnection(parentWindowId, driveIdentity = null) {
    const epoch = generation, stamp = driveGeneration;
    try { return await login(parentWindowId, driveIdentity); }
    catch (error) {
      if (!CLOUD_DRIVE_CONNECTION || error.authCode !== 'driveGrantRequired') throw error;
      if (epoch !== generation || stamp !== driveGeneration) throw fail('authCancelled');
      return login(parentWindowId, driveIdentity, error.accountId);
    }
  }
  async function cloudDrive(session, action, refresh) {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 22000);
    try {
      const response = await fetch(BASE+'/functions/v1/drive-connection', {
        method:'POST', credentials:'omit', cache:'no-store', redirect:'error', signal:abort.signal,
        headers:{apikey:KEY, 'Content-Type':'application/json', Authorization:'Bearer '+session.access},
        body:JSON.stringify({action, ...(action === 'store' ? {refresh_token:refresh} : {})})
      });
      // Only the authenticated endpoint's explicit missing-grant response may request consent.
      if (!response.ok) {
        if (response.status === 428) {
          const body = await response.json();
          if (body?.error === 'grant_required') throw fail('driveExpired');
        }
        throw fail([401,403].includes(response.status) ? 'drivePermission' : 'driveNetwork');
      }
      const data = await response.json();
      if (action === 'disconnect') {
        if (data?.connected !== false || typeof data.revoked !== 'boolean') throw fail('driveNetwork');
        return data;
      }
      if (typeof data?.access_token !== 'string' || !data.access_token || !Number.isFinite(data.expires_in) || data.expires_in < 300 || data.expires_in > 86400) throw fail('drivePermission');
      const value = await verifiedDrive({provider_token:data.access_token}, session);
      value.expires = Date.now()+Math.min(3000000,(data.expires_in-120)*1000);
      return value; // Never persist/return a provider refresh token in cloud mode.
    } catch (error) { throw error.authCode ? error : fail('driveNetwork'); }
    finally { clearTimeout(timer); }
  }
"""
replace(pos,helper+pos)
replace('    if (value.expires <= Date.now()+120000 && value.refresh) {','    if (value.expires <= Date.now()+120000 && (CLOUD_DRIVE_CONNECTION || value.refresh)) {')
replace("      // Same-project authenticated relay; no Google client secret in this bundle.","""      if (CLOUD_DRIVE_CONNECTION) {
        reason='auth.refresh-http';
        const fresh=await cloudDrive(session,'access');
        current(); await saveDrive(fresh,expected); current();
        await logDriveRefresh('ok','auth.refresh-ok'); current();
        return {...fresh,identity:who,stamp};
      }
      // Same-project authenticated relay; no Google client secret in this bundle.""")
replace("      else if (message.type === 'KEEPIT_AUTH_DRIVE_DISCONNECT') { driveGeneration++; await saveDrive(null); value = { connected:false }; }", """      else if (message.type === 'KEEPIT_AUTH_DRIVE_DISCONNECT') {
        await status();
        const who = await localIdentity(), session = who ? await read() : null;
        if (!who || session?.profile?.id !== who.accountId || !isIdentityCurrent(who)) throw fail('scope-signed-out');
        driveGeneration++;
        try { value = CLOUD_DRIVE_CONNECTION ? await cloudDrive(session,'disconnect') : {connected:false}; }
        finally { await saveDrive(null); }
      }""")
replace('return login(sender.tab?.windowId, { ...who, driveStamp:driveGeneration });','return loginWithConnection(sender.tab?.windowId, { ...who, driveStamp:driveGeneration });')
replace('const flight = login(sender.tab?.windowId);','const flight = loginWithConnection(sender.tab?.windowId);')
p.write_text(s)
p=r/'manifest.json';d=json.loads(p.read_text());assert d['version']=='3.5.718';p.write_text(p.read_text().replace('"version": "3.5.718"','"version": "3.5.719"'))
