// Display only. No OAuth code, session, callback URL or authentication message is read here.
(() => {
  const media = matchMedia('(prefers-color-scheme: dark)');
  let settings = {};
  function render() {
    const language = LHN_LANGUAGES.languageFor(settings);
    const dark = settings.sidebarTheme === 'dark' || (settings.sidebarTheme !== 'light' && media.matches);
    const root = document.documentElement, tokens = LHN_THEME.TOKENS;
    root.lang = language;
    root.style.colorScheme = dark ? 'dark' : 'light';
    root.style.setProperty('--auth-wait-bg', tokens[dark ? 'pop-d' : 'pop-l']);
    root.style.setProperty('--auth-wait-tx', tokens[dark ? 'tx-d' : 'tx-l']);
    const title = LHN_LANGUAGES.t('authCompleting', {}, language);
    document.title = 'Keepit · ' + title;
    document.getElementById('authCompletingTitle').textContent = title;
    document.getElementById('authCompletingHelp').textContent = LHN_LANGUAGES.t('authCompletingHelp', {}, language);
  }
  render();
  LHN_SETTINGS.get().then(value => { settings = value; render(); }).catch(() => {});
  LHN_SETTINGS.subscribe(value => { settings = value; render(); });
  media.addEventListener('change', render);
})();
