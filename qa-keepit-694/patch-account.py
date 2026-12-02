from pathlib import Path
p=Path('/home/user/Workspace/Keepit-OCR/pages/dashboard.html');s=p.read_text();s=s.replace('id="upgradeActivateCta" class=', 'id="accountRefresh" class=',1).replace('<span data-i18n="upgradeToPro">Upgrade to Pro</span></button>','<span data-i18n="accountRefresh">Refresh plan</span></button>',1)
a=s.index('          <section class="upgrade-section">\n            <div class="upgrade-section-heading"><h3 data-i18n="usageStatusHeading"');b=s.index('\n        </section>',a)
s=s[:a]+'''          <section class="upgrade-section"><div class="upgrade-section-heading"><h3 data-i18n="accountCatalog">Plan limits</h3></div><p data-i18n="accountNoEnforcement">Catalog only. Server usage enforcement is not enabled yet.</p><div id="accountQuotaList"></div></section>
          <section class="upgrade-section"><div class="upgrade-section-heading"><h3 data-i18n="accountGifts">Your gifts</h3></div><div id="accountGiftList"></div><p id="accountStatusMessage" role="status" aria-live="polite"></p></section>
'''+s[b:];p.write_text(s)
p=Path('/home/user/Workspace/Keepit-OCR/js/dashboard/dashboard.js');s=p.read_text();a=s.index('async function refreshUsageLimitSettings()');b=s.index('\nfunction normalizeDisabledWebsite',a)
s=s[:a]+'''let usageSettingsRevision=0;
async function refreshUsageLimitSettings(force=false) {
  const revision=++usageSettingsRevision,profileId=demoProfile?.id||null;
  try {
    const status=await LHN_MESSAGING.sendMessage({type:force?'ACCOUNT_REFRESH':'USAGE_STATUS'});
    if(revision!==usageSettingsRevision||profileId!==(demoProfile?.id||null))return;
    const ready=status?.state==='ready'&&status.accountId===profileId&&!!profileId;
    const plan=ready?status.planId:profileId?'unknown':'free';
    SETTINGS_KIT.plan.set(plan);
    $('upgradePlanBadge').textContent=t(({pro:'usagePlanKeyA',ultra:'usagePlanKeyB',free:'usagePlanFree'})[plan]||'accountUnavailable');
    $('accountRefresh').disabled=!profileId;
    const list=$('accountQuotaList'),gifts=$('accountGiftList');list.replaceChildren();gifts.replaceChildren();
    if(!ready){$('usagePlanStatus').textContent=t(profileId?'accountUnavailable':'accountSignIn');return;}
    const e=status.entitlement,expiry=e.endsAt?new Date(e.endsAt).toLocaleString(currentLang):t('accountNoExpiry');
    $('usagePlanStatus').textContent=t('accountPlanInfo',{source:t('accountSource_'+e.source),expiry});
    const limits=[['pdf_day','accountQuotaPdf'],['ocr_pages_day','accountQuotaOcr'],['translate_day','accountQuotaTranslateDay'],['translate_month','accountQuotaTranslateMonth'],['tts_day','accountQuotaTtsDay'],['tts_month','accountQuotaTtsMonth'],['lessons_day','accountQuotaLessons'],['lesson_max_minutes','accountQuotaLessonMax'],['ai_minutes_day','accountQuotaAiDay'],['ai_minutes_month','accountQuotaAiMonth']];
    for(const [key,label] of limits){const row=document.createElement('div');row.className='settings-account-row';const name=document.createElement('span'),value=document.createElement('strong');name.textContent=t(label);value.textContent=e.quotas[key]===null?t('usageUnlimited'):new Intl.NumberFormat(currentLang).format(e.quotas[key]);row.append(name,value);list.append(row);}
    for(const [key,label]of [['syncData','accountSyncData'],['syncOriginals','accountSyncOriginals']]){const row=document.createElement('div');row.className='settings-account-row';const name=document.createElement('span'),value=document.createElement('strong');name.textContent=t(label);value.textContent=t(e[key]?'accountAllowed':'accountNotAllowed');row.append(name,value);list.append(row);}
    if(!status.pendingGifts.length){const text=document.createElement('p');text.textContent=t('accountNoGifts');gifts.append(text);}
    for(const gift of status.pendingGifts){const row=document.createElement('div');row.className='settings-account-row';const copy=document.createElement('span'),name=document.createElement('strong'),detail=document.createElement('small'),claim=document.createElement('button');name.textContent=gift.name;detail.textContent=t('accountGiftInfo',{days:gift.days,date:new Date(gift.claimBy).toLocaleString(currentLang)});copy.append(name,detail);claim.type='button';claim.className='settings-action-button settings-account-primary';claim.textContent=t('accountClaimGift');claim.onclick=async()=>{if(!confirm(t('accountGiftConfirm',{name:gift.name})))return;claim.disabled=true;try{const result=await LHN_MESSAGING.sendMessage({type:'ACCOUNT_CLAIM_GIFT',offer:gift.id});if(profileId!==(demoProfile?.id||null))return;$('accountStatusMessage').textContent=t(result?.ok?(result.queued?'accountGiftQueued':'accountGiftReceived'):result?.error||'accountUnavailable');await refreshUsageLimitSettings(true);}catch{$('accountStatusMessage').textContent=t('accountUnavailable');}finally{if(claim.isConnected)claim.disabled=false;}};row.append(copy,claim);gifts.append(row);}
  } catch {if(revision===usageSettingsRevision&&profileId===(demoProfile?.id||null)){$('usagePlanStatus').textContent=t('accountUnavailable');SETTINGS_KIT.plan.set(profileId?'unknown':'free');}}
}
'''+s[b:]
a=s.index('$("upgradeActivateCta").addEventListener');b=s.index('\nsetupWebsiteList(',a)
s=s[:a]+'''$('accountRefresh').addEventListener('click',async()=>{const button=$('accountRefresh');button.disabled=true;try{await refreshUsageLimitSettings(true);}finally{button.disabled=!demoProfile;}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&demoProfile&&$('dashboardSettingsDialog')?.open)void refreshUsageLimitSettings();});
'''+s[b:];p.write_text(s)
