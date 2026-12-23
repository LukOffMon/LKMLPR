/* Marea: pure logic, shared by every page and by the tests (no browser APIs here). */
(function (root) {
  'use strict';
  const DEFAULTS = {
    accent: '#3d8bff', name: '', clean: true, trackers: true, consent: true, sleep: true, sleepMin: 45,
    allow: [], dark: [], speed: {}, bridge: false, scene: true,
    focusSites: ['tiktok.com', 'instagram.com', 'facebook.com', 'x.com', 'reddit.com'], focusUntil: 0,
  };
  const COLORS = ['#3d8bff', '#22c55e', '#f59e0b', '#ec4899', '#a78bfa', '#14b8a6', '#ef4444', '#eab308'];
  const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const isWeb = (u) => /^https?:/i.test(u || '');
  const inDomain = (host, d) => host === d || host.endsWith('.' + d);
  const inList = (host, list) => !!host && (list || []).some((d) => inDomain(host, d));

  function config(raw) {
    const o = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
    for (const k of ['clean', 'trackers', 'consent', 'sleep', 'bridge', 'scene']) o[k] = !!o[k];
    o.sleepMin = Math.min(720, Math.max(5, Number(o.sleepMin) || DEFAULTS.sleepMin));
    o.accent = /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : DEFAULTS.accent;
    const hosts = (l) => [...new Set((Array.isArray(l) ? l : []).map((h) => cleanHost(h)).filter(Boolean))].slice(0, 300);
    o.allow = hosts(o.allow); o.dark = hosts(o.dark); o.focusSites = hosts(o.focusSites);
    o.speed = o.speed && typeof o.speed === 'object' && !Array.isArray(o.speed) ? o.speed : {};
    o.focusUntil = Number(o.focusUntil) || 0;
    o.name = String(o.name || '').slice(0, 30);
    return o;
  }
  // "https://www.Reddit.com/r/x" or "reddit.com" -> "reddit.com"
  function cleanHost(v) {
    const s = String(v || '').trim().toLowerCase();
    const h = hostOf(/^[a-z]+:\/\//.test(s) ? s : 'https://' + s);
    return /^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(h) || /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h === 'localhost' ? h : '';
  }

  // ---------- links without tracking tags. Only names that never change what the page shows.
  const TAGS = new Set(['fbclid', 'gclid', 'gbraid', 'wbraid', 'dclid', 'msclkid', 'yclid', 'twclid', 'ttclid', 'igshid', 'igsh', 'mc_eid', 'mc_cid', '_hsenc', '_hsmi', 'vero_id', 'vero_conv', 'oly_enc_id', 'oly_anon_id', 'mkt_tok', '__s', 'srsltid']);
  function cleanUrl(url) {
    if (!isWeb(url) || url.indexOf('?') < 0) return url;
    const i = url.indexOf('?'), h = url.indexOf('#', i);
    const base = url.slice(0, i), query = h < 0 ? url.slice(i + 1) : url.slice(i + 1, h), hash = h < 0 ? '' : url.slice(h);
    const parts = query.split('&');
    const keep = parts.filter((p) => { const k = p.split('=')[0].toLowerCase(); return !(TAGS.has(k) || /^utm_[a-z_]+$/.test(k)); });
    // untouched links come back byte for byte: re-encoding can break signed URLs
    return keep.length === parts.length ? url : base + (keep.length ? '?' + keep.join('&') : '') + hash;
  }

  // ---------- trackers: a short list of services that only measure or profile. Not an ad blocker.
  const TRACKERS = ['google-analytics.com', 'analytics.google.com', 'doubleclick.net', 'scorecardresearch.com', 'quantserve.com', 'hotjar.com', 'hotjar.io', 'mouseflow.com', 'fullstory.com', 'clarity.ms', 'bat.bing.com',
    'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'adnxs.com', 'rubiconproject.com', 'pubmatic.com', 'openx.net', 'casalemedia.com', 'bluekai.com', 'demdex.net', 'everesttech.net', 'krxd.net', 'mathtag.com', 'rlcdn.com',
    'agkn.com', 'adsrvr.org', 'crwdcntrl.net', 'exelator.com', 'eyeota.net', 'tapad.com', 'moatads.com', 'chartbeat.com', 'chartbeat.net', 'mixpanel.com', 'amplitude.com', 'segment.io', 'analytics.tiktok.com', 'analytics.twitter.com', 'ads-twitter.com', 'px.ads.linkedin.com', 'ct.pinterest.com', 'tr.snapchat.com', 'mc.yandex.ru', 'luckyorange.com', 'crazyegg.com', 'inspectlet.com', 'smartadserver.com', 'sharethrough.com'];
  function isTracker(url, pageUrl) {
    const h = hostOf(url), p = hostOf(pageUrl);
    if (!h || !p) return false;
    const two = (x) => x.split('.').slice(-2).join('.');
    if (two(h) === two(p)) return false; // the site's own domain always works
    if (inList(h, TRACKERS)) return true;
    return inDomain(h, 'facebook.com') && /^https?:\/\/[^/]+\/tr\/?(\?|$)/.test(url);
  }

  // ---------- which tabs may sleep
  function canSleep(tab, now, minutes) {
    if (!tab || tab.active || tab.audible || tab.pinned || tab.discarded || tab.status === 'loading' || !isWeb(tab.url)) return false;
    return now - (tab.lastAccessed || now) >= minutes * 60000;
  }
  // Extra copies of the same page: keeps the active or most recent one of each.
  function duplicates(tabs) {
    const by = new Map(), drop = [];
    for (const t of tabs) {
      if (!isWeb(t.url) || t.pinned) continue;
      const k = `${t.cookieStoreId || ''}|${cleanUrl(t.url)}`, o = by.get(k);
      if (!o) { by.set(k, t); continue; }
      const better = t.active || (!o.active && (t.lastAccessed || 0) > (o.lastAccessed || 0));
      drop.push(better ? o.id : t.id); if (better) by.set(k, t);
    }
    return drop;
  }

  // ---------- search: every word must appear; earlier and in the title counts more
  function score(q, title, url) {
    const words = norm(q).split(/\s+/).filter(Boolean); if (!words.length) return 0;
    const t = norm(title), u = norm(url).replace(/^https?:\/\/(www\.)?/, '');
    let s = 0;
    for (const w of words) {
      const a = t.indexOf(w), b = u.indexOf(w);
      if (a < 0 && b < 0) return 0;
      s += a === 0 ? 4 : a > 0 && /[\s\-·|/(]/.test(t[a - 1]) ? 3 : a > 0 ? 2 : 0;
      s += b === 0 ? 2 : b > 0 ? 1 : 0;
    }
    return s / words.length;
  }
  const rank = (q, items) => items.map((x) => ({ x, s: score(q, x.title, x.url || '') + (x.boost || 0) })).filter((r) => score(q, r.x.title, r.x.url || '') > 0).sort((a, b) => b.s - a.s).map((r) => r.x);
  // Text typed in a search box: a web address, or null when it is a search
  function asUrl(text) {
    const s = String(text || '').trim();
    if (/^https?:\/\/\S+$/i.test(s)) return s;
    if (/^localhost(:\d+)?(\/\S*)?$/i.test(s)) return 'http://' + s;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(s)) return 'https://' + s;
    return null;
  }
  const fileName = (title, ext) => (String(title || 'pagina').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 80) || 'pagina') + ext;
  const focusOn = (cfg, now) => cfg.focusUntil > now;

  const api = { DEFAULTS, COLORS, TRACKERS, norm, hostOf, isWeb, inList, cleanHost, config, cleanUrl, isTracker, canSleep, duplicates, score, rank, asUrl, fileName, focusOn };
  root.Marea = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
