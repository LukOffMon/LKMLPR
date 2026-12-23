/* Says «no» to cookie notices, using each notice's own reject button. If there isn't one, it leaves it alone. */
(async () => {
  'use strict';
  const { cfg } = await browser.storage.local.get('cfg');
  const host = location.hostname.replace(/^www\./, '');
  if (cfg && (cfg.consent === false || (cfg.allow || []).some((d) => host === d || host.endsWith('.' + d)))) return;
  const KNOWN = ['#onetrust-reject-all-handler', '.ot-pc-refuse-all-handler', '#CybotCookiebotDialogBodyButtonDecline', '#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll', '#didomi-notice-disagree-button', '.didomi-continue-without-agreeing', '.cky-btn-reject', '.cmplz-btn.cmplz-deny', '#tarteaucitronAllDenied2', '.osano-cm-denyAll', '.iubenda-cs-reject-btn', '#axeptio_btn_dismiss', '[data-testid="uc-deny-all-button"]', '.qc-cmp2-summary-buttons button[mode="secondary"]', '.cc-deny', '#truste-consent-required', '.sp_choice_type_REJECT_ALL', '#cookiescript_reject', '.moove-gdpr-infobar-reject-btn', '.fc-cta-do-not-consent'];
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const find = () => {
    const roots = [document]; const uc = document.querySelector('#usercentrics-root, #usercentrics-cmp-ui'); if (uc && uc.openOrClosedShadowRoot) roots.push(uc.openOrClosedShadowRoot);
    for (const r of roots) for (const s of KNOWN) { const e = r.querySelector(s); if (e && shown(e)) return e; }
    return null;
  };
  let tries = 0;
  const timer = setInterval(() => { const b = find(); if (b) b.click(); if (b || ++tries > 16) clearInterval(timer); }, 500);
})();
