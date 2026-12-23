'use strict';
(async () => {
  const to = new URLSearchParams(location.search).get('to') || '', ok = M.isWeb(to);
  let st = await ask('state'); paintAccent(st.cfg);
  $('#what').textContent = ok ? `Dejaste ${M.hostOf(to)} para después.` : '';
  const tick = () => { const ms = st.cfg.focusUntil - Date.now(); if (ms <= 0) { if (ok) location.replace(to); return; } const m = Math.ceil(ms / 60000); $('#left').textContent = m === 1 ? 'Queda 1 minuto' : `Quedan ${m} minutos`; };
  tick(); setInterval(tick, 1000);
  $('#back').onclick = () => { if (history.length > 1) history.back(); else location.replace(browser.runtime.getURL('newtab.html')); };
  $('#end').onclick = async () => { await ask('focus', { minutes: 0 }); st = await ask('state'); tick(); };
})();
