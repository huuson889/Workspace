from pathlib import Path
r=Path('/home/user/Workspace/Keepit-OCR');p=r/'js/background/auth.js';s=p.read_text()
def repl(a,b):
 global s
 assert s.count(a)==1,(a[:80],s.count(a));s=s.replace(a,b)
repl('driveRefreshFlight = null, writeQueue', 'driveRefreshFlight = null, drivePrepareFlight = null, writeQueue')
repl("        if (drive) store.put(drive.value, 'drive');", """        if (!session) { store.delete('drive'); store.delete('drivePending'); }
        if (drive?.pending) {
          store.delete('drive'); store.put(drive.pending, 'drivePending');
        } else if (drive) {
          store.put(drive.value, 'drive'); store.delete('drivePending');
        }""")
repl("    // Supabase and Google credentials remain separate records; only verified Drive access is retained.","""    // Account success requires a verified Google-linked Auth identity, independent
    // of whether its Drive grant is ready or has failed.
    if (!user?.email_confirmed_at || typeof user.email !== 'string' || !Array.isArray(user.identities) || !user.identities.some(i => i.provider === 'google' && typeof i.identity_data?.sub === 'string' && i.identity_data.sub && typeof i.identity_data.email === 'string' && i.identity_data.email.toLowerCase() === user.email.toLowerCase())) throw fail('authFailed');
    // Supabase and Google credentials remain separate records; only verified Drive access is retained.""")
repl('    let keepAlive;','    let keepAlive, prepareAfterClose = false;')
repl("      logLogin('complete','ok',{reconnect:flow.reconnect});\n      return result;", "      logLogin('complete','ok',{reconnect:flow.reconnect});\n      prepareAfterClose = result.drivePending === true;\n      return result;")
repl('      closePopup(flow);\n    }\n  }\n  function callbackCode',"""      closePopup(flow);
      // This task cannot delay the account response/popup cleanup. A private,
      // durable candidate lets status/Drive access resume it after worker restart.
      if (prepareAfterClose) void driveAccess().catch(() => {});
    }
  }
  function callbackCode""")
repl("    loginStage(flow,'drive');\n    if (!data.provider_token)","""    if (CLOUD_DRIVE_CONNECTION && !driveIdentity) {
      let refresh = typeof data.provider_refresh_token === 'string' && data.provider_refresh_token ? data.provider_refresh_token : undefined;
      if (!refresh) {
        const prior = await transaction('readonly', store => store.get('drive'));
        if (prior?.accountId === session.profile.id && prior.email === session.profile.email && typeof prior.refresh === 'string' && prior.refresh) refresh = prior.refresh;
      }
      const pending = { accountId:session.profile.id, email:session.profile.email,
        ...(refresh ? {refresh} : {}), ...(!data.provider_token ? {error:'drivePermission',retryAt:0} : {}) };
      loginStage(flow,'persist');
      if (epoch !== generation || driveStamp !== driveGeneration) throw fail('authCancelled');
      // Account + candidate is atomic, but is NOT a claim that Drive is connected.
      // Delete the previous user's access before exposing the new identity.
      await write(session, epoch, { pending, stamp:driveStamp });
      if (epoch !== generation || driveStamp !== driveGeneration) throw fail('authCancelled');
      notify(); return { profile:session.profile, connected:false, drivePending:true };
    }
    loginStage(flow,'drive');
    if (!data.provider_token)""")
repl('        value = await cloudDriveWithGrant(session, refresh);',"""        value = await cloudDriveWithGrant(session, refresh, () => {
          if (epoch !== generation || driveStamp !== driveGeneration || (driveIdentity && !isIdentityCurrent(driveIdentity))) throw fail('authCancelled');
        });""")
a=s.index('  async function cloudDriveWithGrant(');b=s.index('  async function cloudDrive(session,',a)
s=s[:a]+"""  async function cloudDriveWithGrant(session, refresh, current = () => {}) {
    // Prefer the server grant; fence again before a missing-grant migration can
    // start a new store request after logout/disconnect/account replacement.
    current();
    try { const value = await cloudDrive(session,'access'); current(); return value; }
    catch (error) {
      current();
      if (error.authCode !== 'driveExpired' || !refresh) throw error;
      const value = await cloudDrive(session,'store',refresh); current(); return value;
    }
  }
"""+s[b:]
repl('  function saveDrive(value, expected) {','  function saveDrive(value, expected, pending = false) {')
repl("        return value ? store.put(value, 'drive') : store.delete('drive');", """        if (pending) return store.put(value, 'drivePending');
        store.delete('drivePending');
        return value ? store.put(value, 'drive') : store.delete('drive');""")
repl("    const value = await transaction('readonly', store => store.get('drive'));\n    if (!isIdentityCurrent(who)","""    const pending = await transaction('readonly', store => store.get('drivePending'));
    if (!isIdentityCurrent(who) || stamp !== driveGeneration) throw fail('authCancelled');
    if (pending) {
      if (pending.accountId !== who.accountId) throw fail('driveAccount');
      if (pending.error && (!pending.retryAt || pending.retryAt > Date.now())) throw fail(pending.error);
      if (!drivePrepareFlight || drivePrepareFlight.stamp !== stamp || drivePrepareFlight.epoch !== who.sessionEpoch) {
        const task = prepareDrive(pending,who,stamp), flight = {stamp,epoch:who.sessionEpoch,task};
        drivePrepareFlight = flight;
        task.finally(() => { if (drivePrepareFlight === flight) drivePrepareFlight = null; }).catch(() => {});
      }
      return drivePrepareFlight.task;
    }
    const value = await transaction('readonly', store => store.get('drive'));
    if (!isIdentityCurrent(who)""")
repl('  async function refreshDrive(value,who,stamp) {',"""  async function prepareDrive(pending,who,stamp) {
    const expected = {...who,driveStamp:stamp};
    const current = () => { if (stamp !== driveGeneration || !isIdentityCurrent(who)) throw fail('authCancelled'); };
    try {
      const session = await read(); current();
      if (session?.profile?.id !== who.accountId || session.profile.email !== pending.email) throw fail('driveAccount');
      const value = await cloudDriveWithGrant(session,pending.refresh,current); current();
      await saveDrive(value,expected); current();
      await logDriveRefresh('ok','auth.refresh-ok');
      return {...value,identity:who,stamp};
    } catch (error) {
      current();
      const code = ['driveExpired','driveAccount','drivePermission','driveNetwork'].includes(error.authCode) ? error.authCode : 'driveNetwork';
      // Keep the authenticated account. Do not repeatedly reopen OAuth or hammer
      // a failed initial grant from every settings/status refresh.
      await saveDrive({...pending,error:code,retryAt:code === 'driveNetwork' ? Date.now()+60000 : 0},expected,true);
      await logDriveRefresh(code,'auth.refresh-http');
      throw fail(code);
    }
  }
  async function refreshDrive(value,who,stamp) {""")
repl('const fresh=await cloudDriveWithGrant(session,value.refresh);','const fresh=await cloudDriveWithGrant(session,value.refresh,current);')
p.write_text(s)
p=r/'js/dashboard/drive-sync.js';s=p.read_text();a="if(!connected&&!busy){status=result.reason==='scope-signed-out'?'scope-signed-out':'driveReady';vars={};}";b="if(!connected&&!busy){status=LHN_LANGUAGES.MESSAGES.en[result.reason]?result.reason:'driveReady';vars={};}";assert a in s;s=s.replace(a,b,1);p.write_text(s)
p=r/'manifest.json';s=p.read_text();assert '"version": "3.5.721"'in s;p.write_text(s.replace('"version": "3.5.721"','"version": "3.5.722"'))
