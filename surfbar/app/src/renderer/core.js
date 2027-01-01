/* SurfBar core: natural-language intents, math, units, time zones, fuzzy matching.
   Pure functions (no DOM, no Electron) so they run in the renderer and in node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SurfCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- text helpers ----------
  const norm = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Fuzzy score 0..1: exact > prefix > word prefix > initials > subsequence.
  function fuzzy(query, target) {
    const q = norm(query), t = norm(target);
    if (!q || !t) return 0;
    if (t === q) return 1;
    if (t.startsWith(q)) return 0.95 - Math.min(0.15, (t.length - q.length) / 100);
    const words = t.split(/[\s\-_.()]+/).filter(Boolean);
    if (words.some((w) => w.startsWith(q))) return 0.85;
    const initials = words.map((w) => w[0]).join('');
    if (initials.startsWith(q)) return 0.8;
    // camelCase-ish initials on the original string (VSCode -> vsc)
    const caps = String(target).replace(/[^A-Z]/g, '').toLowerCase();
    if (caps.length > 1 && caps.startsWith(q)) return 0.78;
    if (t.includes(q)) return 0.7;
    // subsequence with gap penalty
    let ti = 0, gaps = 0, last = -1;
    for (const ch of q) {
      const idx = t.indexOf(ch, ti);
      if (idx < 0) return 0;
      if (last >= 0) gaps += idx - last - 1;
      last = idx; ti = idx + 1;
    }
    const score = 0.6 - gaps / (t.length * 2);
    return q.length >= 2 ? Math.max(0.05, score) : 0;
  }
  // typo-tolerant fallback ("spotfy" -> Spotify, "crome" -> Chrome): compare against each word and the whole name
  function fuzzyTypo(query, target) {
    const s = fuzzy(query, target);
    if (s > 0) return s;
    const q = norm(query);
    if (q.length < 4) return 0;
    const cands = [norm(target), ...norm(target).split(/[\s\-_.()]+/)].filter(Boolean);
    for (const c of cands) {
      const part = c.slice(0, Math.max(q.length, Math.min(c.length, q.length + 1)));
      const d = Math.min(lev(q, c), lev(q, part));
      if (d <= (q.length >= 7 ? 2 : 1)) return 0.55;
    }
    return 0;
  }

  // Levenshtein for typo-tolerant keyword matching.
  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  // ---------- math ----------
  const FUNCS = {
    sqrt: Math.sqrt, raiz: Math.sqrt, sin: Math.sin, sen: Math.sin, cos: Math.cos, tan: Math.tan,
    log: Math.log10, ln: Math.log, abs: Math.abs, round: Math.round, redondear: Math.round,
    floor: Math.floor, ceil: Math.ceil, exp: Math.exp,
  };
  const CONSTS = { pi: Math.PI, e: Math.E };

  function tokenize(src) {
    let s = String(src).toLowerCase().replace(/×|·/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi').replace(/\s+/g, '');
    s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2'); // thousands separator
    s = s.replace(/(\d),(\d)/g, '$1.$2'); // decimal comma
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/[0-9.]/.test(c)) {
        let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++;
        const num = s.slice(i, j);
        if ((num.match(/\./g) || []).length > 1) return null;
        out.push({ t: 'n', v: parseFloat(num) }); i = j; continue;
      }
      if (/[a-z]/.test(c)) {
        let j = i; while (j < s.length && /[a-z]/.test(s[j])) j++;
        const w = s.slice(i, j);
        if (w === 'x' ) { out.push({ t: 'o', v: '*' }); i = j; continue; }
        if (w === 'de' || w === 'of') { out.push({ t: 'o', v: 'of' }); i = j; continue; }
        if (w === 'mod') { out.push({ t: 'o', v: 'mod' }); i = j; continue; }
        if (FUNCS[w]) { out.push({ t: 'f', v: w }); i = j; continue; }
        if (w in CONSTS) { out.push({ t: 'n', v: CONSTS[w] }); i = j; continue; }
        return null;
      }
      if ('+-*/^%()'.includes(c)) {
        if (c === '*' && s[i + 1] === '*') { out.push({ t: 'o', v: '^' }); i += 2; continue; }
        out.push({ t: c === '(' || c === ')' ? c : 'o', v: c }); i++; continue;
      }
      return null;
    }
    return out;
  }

  // Recursive-descent parser: expr := term (('+'|'-') term)*
  function evalMath(src) {
    const toks = tokenize(src);
    if (!toks || !toks.length) return null;
    let p = 0;
    const peek = () => toks[p];
    const eat = () => toks[p++];
    function primary() {
      const t = eat();
      if (!t) throw 0;
      if (t.t === 'n') return t.v;
      if (t.t === '(') { const v = expr(); if (!peek() || peek().t !== ')') throw 0; eat(); return v; }
      if (t.t === 'f') {
        let v;
        if (peek() && peek().t === '(') { eat(); v = expr(); if (!peek() || peek().t !== ')') throw 0; eat(); }
        else v = unary();
        return FUNCS[t.v](v);
      }
      if (t.t === 'o' && (t.v === '-' || t.v === '+')) { const v = unary(); return t.v === '-' ? -v : v; }
      throw 0;
    }
    function postfix() {
      let v = primary();
      while (peek() && peek().t === 'o' && peek().v === '%') {
        // "20%" -> 0.2 unless it's a binary modulo (followed by a number/paren)
        const nx = toks[p + 1];
        if (nx && (nx.t === 'n' || nx.t === '(' || nx.t === 'f')) break;
        eat(); v = v / 100;
      }
      return v;
    }
    function power() {
      const b = postfix();
      if (peek() && peek().t === 'o' && peek().v === '^') { eat(); return Math.pow(b, unary()); }
      return b;
    }
    function unary() {
      const t = peek();
      if (t && t.t === 'o' && (t.v === '-' || t.v === '+')) { eat(); const v = unary(); return t.v === '-' ? -v : v; }
      return power();
    }
    function term() {
      let v = unary();
      for (;;) {
        const t = peek();
        if (t && t.t === 'o' && (t.v === '*' || t.v === '/' || t.v === 'mod' || t.v === '%' || t.v === 'of')) {
          eat();
          const r = unary();
          if (t.v === '*' || t.v === 'of') v *= r;
          else if (t.v === '/') v /= r;
          else v = v % r;
        } else if (t && (t.t === '(' || t.t === 'f')) { v *= unary(); } // implicit multiply 2(3)
        else return v;
      }
    }
    function expr() {
      let v = term();
      for (;;) {
        const t = peek();
        if (t && t.t === 'o' && (t.v === '+' || t.v === '-')) {
          eat();
          const r = term();
          // "200 + 15%" -> 230 (percent of left side), like calculators
          const prevTok = toks[p - 1];
          const isPct = prevTok && prevTok.t === 'o' && prevTok.v === '%';
          const rv = isPct ? v * r : r;
          v = t.v === '+' ? v + rv : v - rv;
        } else return v;
      }
    }
    try {
      const v = expr();
      if (p !== toks.length || !isFinite(v)) return null;
      return v;
    } catch (_) { return null; }
  }

  function looksLikeMath(q) {
    const s = String(q).trim();
    if (!/\d|pi|π/.test(s)) return false;
    if (/^[-+]?[\d.,]+$/.test(s)) return false; // a bare number isn't a question
    return /[+\-*/^%×÷()x]|sqrt|raiz|sin|sen|cos|tan|log|ln|abs|\bde\b|\bof\b|mod/.test(s.toLowerCase());
  }

  function fmtNum(v, max = 10) {
    if (Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-9 && v !== 0)) return v.toExponential(6);
    const r = parseFloat(v.toPrecision(12));
    return r.toLocaleString('en-US', { maximumFractionDigits: max, useGrouping: Math.abs(r) >= 10000 });
  }

  // ---------- units & currency ----------
  const UNITS = {
    length: { m: 1, mm: 0.001, cm: 0.01, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344, nmi: 1852 },
    mass: { kg: 1, g: 0.001, mg: 1e-6, t: 1000, lb: 0.45359237, oz: 0.028349523125, st: 6.35029318 },
    volume: { l: 1, ml: 0.001, gal: 3.785411784, qt: 0.946352946, pt: 0.473176473, cup: 0.2365882365, floz: 0.0295735295625, m3: 1000 },
    data: { b: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12, kib: 1024, mib: 1048576, gib: 1073741824 },
    speed: { kmh: 1, mph: 1.609344, ms: 3.6, kn: 1.852 },
    time: { s: 1, min: 60, h: 3600, d: 86400, wk: 604800, ms_: 0.001 },
    area: { m2: 1, km2: 1e6, ha: 1e4, ft2: 0.09290304, acre: 4046.8564224 },
    temp: { c: 1, f: 1, k: 1 },
  };
  const UNIT_ALIASES = {
    m: 'm', meter: 'm', meters: 'm', metre: 'm', metres: 'm', metro: 'm', metros: 'm',
    mm: 'mm', millimeter: 'mm', millimeters: 'mm', milimetro: 'mm', milimetros: 'mm',
    cm: 'cm', centimeter: 'cm', centimeters: 'cm', centimetro: 'cm', centimetros: 'cm',
    km: 'km', kilometer: 'km', kilometers: 'km', kilometro: 'km', kilometros: 'km', kms: 'km',
    in: 'in', inch: 'in', inches: 'in', pulgada: 'in', pulgadas: 'in', '"': 'in',
    ft: 'ft', foot: 'ft', feet: 'ft', pie: 'ft', pies: 'ft',
    yd: 'yd', yard: 'yd', yards: 'yd', yarda: 'yd', yardas: 'yd',
    mi: 'mi', mile: 'mi', miles: 'mi', milla: 'mi', millas: 'mi',
    kg: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg', kilogramo: 'kg', kilogramos: 'kg',
    g: 'g', gram: 'g', grams: 'g', gramo: 'g', gramos: 'g', gr: 'g',
    mg: 'mg', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb', libra: 'lb', libras: 'lb',
    oz: 'oz', ounce: 'oz', ounces: 'oz', onza: 'oz', onzas: 'oz', ton: 't', tons: 't', tonelada: 't', toneladas: 't',
    l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l', litro: 'l', litros: 'l', lt: 'l',
    ml: 'ml', milliliter: 'ml', milliliters: 'ml', mililitro: 'ml', mililitros: 'ml',
    gal: 'gal', gallon: 'gal', gallons: 'gal', galon: 'gal', galones: 'gal',
    cup: 'cup', cups: 'cup', taza: 'cup', tazas: 'cup', floz: 'floz', qt: 'qt', pt: 'pt',
    b: 'b', byte: 'b', bytes: 'b', kb: 'kb', mb: 'mb', gb: 'gb', tb: 'tb', kib: 'kib', mib: 'mib', gib: 'gib',
    'km/h': 'kmh', kmh: 'kmh', kph: 'kmh', mph: 'mph', 'm/s': 'ms', kn: 'kn', knots: 'kn', nudos: 'kn',
    s: 's', sec: 's', secs: 's', second: 's', seconds: 's', segundo: 's', segundos: 's',
    min: 'min', mins: 'min', minute: 'min', minutes: 'min', minuto: 'min', minutos: 'min',
    h: 'h', hr: 'h', hrs: 'h', hour: 'h', hours: 'h', hora: 'h', horas: 'h',
    d: 'd', day: 'd', days: 'd', dia: 'd', dias: 'd', week: 'wk', weeks: 'wk', semana: 'wk', semanas: 'wk',
    m2: 'm2', 'm²': 'm2', km2: 'km2', ha: 'ha', hectarea: 'ha', hectareas: 'ha', ft2: 'ft2', acre: 'acre', acres: 'acre',
    c: 'c', '°c': 'c', celsius: 'c', centigrados: 'c', f: 'f', '°f': 'f', fahrenheit: 'f', k: 'k', kelvin: 'k',
  };
  const CURRENCIES = ['USD', 'EUR', 'MXN', 'GBP', 'JPY', 'CNY', 'CAD', 'AUD', 'CHF', 'ARS', 'COP', 'CLP', 'PEN', 'BRL',
    'UYU', 'BOB', 'PYG', 'VES', 'GTQ', 'CRC', 'DOP', 'HNL', 'NIO', 'PAB', 'KRW', 'INR', 'RUB', 'TRY', 'SEK', 'NOK', 'DKK',
    'PLN', 'CZK', 'HUF', 'ZAR', 'NZD', 'SGD', 'HKD', 'TWD', 'THB', 'AED', 'SAR', 'ILS', 'BTC'];
  const CUR_ALIASES = {
    $: 'USD', dollar: 'USD', dollars: 'USD', dolar: 'USD', dolares: 'USD', 'us$': 'USD',
    '€': 'EUR', euro: 'EUR', euros: 'EUR', peso: 'MXN', pesos: 'MXN', 'pesos mexicanos': 'MXN',
    '£': 'GBP', sterling: 'GBP', '¥': 'JPY', yen: 'JPY', yenes: 'JPY', yuan: 'CNY', yuanes: 'CNY',
    real: 'BRL', reales: 'BRL', franco: 'CHF', francos: 'CHF', rupia: 'INR', rupias: 'INR', won: 'KRW',
    bitcoin: 'BTC', btc: 'BTC',
  };
  const CUR_SYMBOL = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', MXN: '$', CNY: '¥', KRW: '₩', INR: '₹', BTC: '₿' };

  function unitOf(word) {
    const w = norm(word).replace(/\.$/, '');
    if (!w) return null;
    if (CUR_ALIASES[w]) return { kind: 'currency', code: CUR_ALIASES[w] };
    if (CURRENCIES.includes(w.toUpperCase()) && w.length === 3) return { kind: 'currency', code: w.toUpperCase() };
    const u = UNIT_ALIASES[w];
    if (!u) return null;
    for (const [dim, table] of Object.entries(UNITS)) if (u in table) return { kind: 'unit', dim, code: u };
    return null;
  }

  function convertUnit(v, from, to) {
    if (from.dim !== to.dim) return null;
    if (from.dim === 'temp') {
      const c = from.code === 'c' ? v : from.code === 'f' ? (v - 32) * 5 / 9 : v - 273.15;
      return to.code === 'c' ? c : to.code === 'f' ? c * 9 / 5 + 32 : c + 273.15;
    }
    const t = UNITS[from.dim];
    return (v * t[from.code]) / t[to.code];
  }

  const CONV_RE = /^(?:(?:convert|convierte|convertir|cuanto (?:es|son))\s+)?([-+]?[\d.,]+)\s*([^\d\s][^\s]*(?:\s(?:mexicanos))?)\s+(?:to|in|into|en|a|as|->|=|→)\s+([^\s]+)\s*\??$/;
  const CONV_RE_LEAD = /^([$€£¥])\s*([\d.,]+)\s+(?:to|in|en|a|->|→)\s+([^\s]+)$/;

  function parseConversion(q) {
    const s = norm(q).replace(/(\d)([a-z$€£¥°])/g, '$1 $2');
    let m = s.match(CONV_RE), amount, a, b;
    if (m) { amount = m[1]; a = m[2]; b = m[3]; }
    else if ((m = String(q).trim().toLowerCase().match(CONV_RE_LEAD))) { a = m[1]; amount = m[2]; b = m[3]; }
    else return null;
    const value = parseFloat(String(amount).replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
    if (!isFinite(value)) return null;
    const from = unitOf(a), to = unitOf(b);
    if (!from || !to) return null;
    if (from.kind === 'currency' && to.kind === 'currency') return { kind: 'currency', amount: value, from: from.code, to: to.code };
    if (from.kind === 'unit' && to.kind === 'unit' && from.dim === to.dim) {
      const r = convertUnit(value, from, to);
      return { kind: 'unit', amount: value, from: from.code, to: to.code, result: r, dim: from.dim };
    }
    return null;
  }

  function fmtMoney(v, code) {
    const sym = CUR_SYMBOL[code];
    const n = v.toLocaleString('en-US', { minimumFractionDigits: code === 'BTC' ? 6 : 2, maximumFractionDigits: code === 'BTC' ? 8 : 2 });
    return sym ? `${sym}${n}${code === 'MXN' ? ' MXN' : ''}` : `${n} ${code}`;
  }

  // ---------- time zones ----------
  const CITIES = {
    'tokyo': ['Asia/Tokyo', 'Tokio'], 'tokio': ['Asia/Tokyo', 'Tokio'], 'osaka': ['Asia/Tokyo', 'Osaka'],
    'seoul': ['Asia/Seoul', 'Seúl'], 'seul': ['Asia/Seoul', 'Seúl'], 'beijing': ['Asia/Shanghai', 'Pekín'], 'pekin': ['Asia/Shanghai', 'Pekín'],
    'shanghai': ['Asia/Shanghai', 'Shanghái'], 'shanghai ': ['Asia/Shanghai', 'Shanghái'], 'hong kong': ['Asia/Hong_Kong', 'Hong Kong'],
    'singapore': ['Asia/Singapore', 'Singapur'], 'singapur': ['Asia/Singapore', 'Singapur'], 'bangkok': ['Asia/Bangkok', 'Bangkok'],
    'dubai': ['Asia/Dubai', 'Dubái'], 'delhi': ['Asia/Kolkata', 'Delhi'], 'new delhi': ['Asia/Kolkata', 'Nueva Delhi'], 'mumbai': ['Asia/Kolkata', 'Bombay'],
    'india': ['Asia/Kolkata', 'India'], 'moscow': ['Europe/Moscow', 'Moscú'], 'moscu': ['Europe/Moscow', 'Moscú'], 'istanbul': ['Europe/Istanbul', 'Estambul'],
    'estambul': ['Europe/Istanbul', 'Estambul'], 'london': ['Europe/London', 'Londres'], 'londres': ['Europe/London', 'Londres'],
    'paris': ['Europe/Paris', 'París'], 'madrid': ['Europe/Madrid', 'Madrid'], 'barcelona': ['Europe/Madrid', 'Barcelona'], 'spain': ['Europe/Madrid', 'España'], 'espana': ['Europe/Madrid', 'España'],
    'berlin': ['Europe/Berlin', 'Berlín'], 'rome': ['Europe/Rome', 'Roma'], 'roma': ['Europe/Rome', 'Roma'], 'lisbon': ['Europe/Lisbon', 'Lisboa'], 'lisboa': ['Europe/Lisbon', 'Lisboa'],
    'amsterdam': ['Europe/Amsterdam', 'Ámsterdam'], 'zurich': ['Europe/Zurich', 'Zúrich'], 'athens': ['Europe/Athens', 'Atenas'], 'atenas': ['Europe/Athens', 'Atenas'],
    'cairo': ['Africa/Cairo', 'El Cairo'], 'el cairo': ['Africa/Cairo', 'El Cairo'], 'lagos': ['Africa/Lagos', 'Lagos'], 'johannesburg': ['Africa/Johannesburg', 'Johannesburgo'],
    'new york': ['America/New_York', 'Nueva York'], 'nueva york': ['America/New_York', 'Nueva York'], 'nyc': ['America/New_York', 'Nueva York'],
    'miami': ['America/New_York', 'Miami'], 'boston': ['America/New_York', 'Boston'], 'toronto': ['America/Toronto', 'Toronto'],
    'chicago': ['America/Chicago', 'Chicago'], 'houston': ['America/Chicago', 'Houston'], 'dallas': ['America/Chicago', 'Dallas'], 'denver': ['America/Denver', 'Denver'],
    'los angeles': ['America/Los_Angeles', 'Los Ángeles'], 'la': ['America/Los_Angeles', 'Los Ángeles'], 'san francisco': ['America/Los_Angeles', 'San Francisco'],
    'seattle': ['America/Los_Angeles', 'Seattle'], 'vancouver': ['America/Vancouver', 'Vancouver'], 'las vegas': ['America/Los_Angeles', 'Las Vegas'],
    'mexico': ['America/Mexico_City', 'Ciudad de México'], 'ciudad de mexico': ['America/Mexico_City', 'Ciudad de México'], 'cdmx': ['America/Mexico_City', 'CDMX'],
    'mexico city': ['America/Mexico_City', 'Ciudad de México'], 'guadalajara': ['America/Mexico_City', 'Guadalajara'], 'monterrey': ['America/Monterrey', 'Monterrey'],
    'cancun': ['America/Cancun', 'Cancún'], 'tijuana': ['America/Tijuana', 'Tijuana'], 'bogota': ['America/Bogota', 'Bogotá'], 'colombia': ['America/Bogota', 'Colombia'],
    'lima': ['America/Lima', 'Lima'], 'peru': ['America/Lima', 'Perú'], 'santiago': ['America/Santiago', 'Santiago'], 'chile': ['America/Santiago', 'Chile'],
    'buenos aires': ['America/Argentina/Buenos_Aires', 'Buenos Aires'], 'argentina': ['America/Argentina/Buenos_Aires', 'Argentina'],
    'sao paulo': ['America/Sao_Paulo', 'São Paulo'], 'rio': ['America/Sao_Paulo', 'Río de Janeiro'], 'brasil': ['America/Sao_Paulo', 'Brasil'], 'brazil': ['America/Sao_Paulo', 'Brasil'],
    'caracas': ['America/Caracas', 'Caracas'], 'montevideo': ['America/Montevideo', 'Montevideo'], 'quito': ['America/Guayaquil', 'Quito'],
    'havana': ['America/Havana', 'La Habana'], 'la habana': ['America/Havana', 'La Habana'], 'panama': ['America/Panama', 'Panamá'],
    'guatemala': ['America/Guatemala', 'Guatemala'], 'san jose': ['America/Costa_Rica', 'San José'], 'costa rica': ['America/Costa_Rica', 'Costa Rica'],
    'santo domingo': ['America/Santo_Domingo', 'Santo Domingo'], 'puerto rico': ['America/Puerto_Rico', 'Puerto Rico'], 'san juan': ['America/Puerto_Rico', 'San Juan'],
    'sydney': ['Australia/Sydney', 'Sídney'], 'sidney': ['Australia/Sydney', 'Sídney'], 'melbourne': ['Australia/Melbourne', 'Melbourne'],
    'auckland': ['Pacific/Auckland', 'Auckland'], 'honolulu': ['Pacific/Honolulu', 'Honolulu'], 'hawaii': ['Pacific/Honolulu', 'Hawái'],
    'utc': ['UTC', 'UTC'], 'gmt': ['UTC', 'GMT'],
  };
  const TIME_RE = [
    /^(?:what(?:'s| is)? (?:the )?)?time (?:in|at) (.+?)\??$/,
    /^(?:que |qué )?hora (?:es )?(?:en|de) (.+?)\??$/,
    /^(.+?) (?:time|hora)$/,
    /^hora (.+)$/,
  ];

  function parseTimeQuery(q) {
    const s = norm(q).replace(/[¿?]/g, '').trim();
    for (const re of TIME_RE) {
      const m = s.match(re);
      if (m) {
        const city = m[1].trim();
        if (CITIES[city]) return { tz: CITIES[city][0], city: CITIES[city][1] };
        // fuzzy city
        let best = null, bs = 0;
        for (const k of Object.keys(CITIES)) { const sc = fuzzy(city, k); if (sc > bs) { bs = sc; best = k; } }
        if (best && bs >= 0.8) return { tz: CITIES[best][0], city: CITIES[best][1] };
      }
    }
    return null;
  }

  function tzOffsetMinutes(tz, date) {
    const d = date || new Date();
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(d).reduce((a, p) => (a[p.type] = p.value, a), {});
    const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute);
    return Math.round((asUTC - Math.floor(d.getTime() / 60000) * 60000) / 60000);
  }

  function timeIn(tz, date, hour12 = true) {
    const d = date || new Date();
    const time = new Intl.DateTimeFormat('es-MX', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12 }).format(d).replace(/\s?a\.?\s?m\.?/i, ' am').replace(/\s?p\.?\s?m\.?/i, ' pm');
    const day = new Intl.DateTimeFormat('es-MX', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
    const diffMin = tzOffsetMinutes(tz, d) - (-d.getTimezoneOffset());
    const h = diffMin / 60;
    const rel = diffMin === 0 ? 'misma hora que tú' : `${h > 0 ? '+' : '−'}${fmtNum(Math.abs(h), 2)} h respecto a ti`;
    return { time, day, rel };
  }

  // ---------- settings vocabulary ----------
  const COLORS = {
    pink: '#ff3d7f', rosa: '#ff3d7f', rosado: '#ff3d7f', magenta: '#e83cf0', red: '#ff3b3b', rojo: '#ff3b3b', roja: '#ff3b3b',
    orange: '#ff8a1f', naranja: '#ff8a1f', anaranjado: '#ff8a1f', yellow: '#ffcc1f', amarillo: '#ffcc1f', amarilla: '#ffcc1f',
    green: '#22c55e', verde: '#22c55e', lime: '#9be22d', lima: '#9be22d', teal: '#14b8a6', turquesa: '#14b8a6', cyan: '#22d3ee', cian: '#22d3ee',
    blue: '#3d8bff', azul: '#3d8bff', navy: '#2848c8', marino: '#2848c8', indigo: '#6366f1', purple: '#8b5cf6', morado: '#8b5cf6', morada: '#8b5cf6',
    violet: '#a855f7', violeta: '#a855f7', lila: '#c084fc', white: '#e8edf5', blanco: '#e8edf5', blanca: '#e8edf5', gray: '#94a3b8', grey: '#94a3b8', gris: '#94a3b8',
    gold: '#e8b923', dorado: '#e8b923', dorada: '#e8b923', coral: '#ff6f61', mint: '#3ee6b0', menta: '#3ee6b0', sky: '#38bdf8', celeste: '#38bdf8',
  };
  const COLOR_NAME_ES = { '#ff3d7f': 'Rosa', '#e83cf0': 'Magenta', '#ff3b3b': 'Rojo', '#ff8a1f': 'Naranja', '#ffcc1f': 'Amarillo', '#22c55e': 'Verde',
    '#9be22d': 'Lima', '#14b8a6': 'Turquesa', '#22d3ee': 'Cian', '#3d8bff': 'Azul', '#2848c8': 'Azul marino', '#6366f1': 'Índigo', '#8b5cf6': 'Morado',
    '#a855f7': 'Violeta', '#c084fc': 'Lila', '#e8edf5': 'Blanco', '#94a3b8': 'Gris', '#e8b923': 'Dorado', '#ff6f61': 'Coral', '#3ee6b0': 'Menta', '#38bdf8': 'Celeste' };

  const SETTINGS = {
    radius: { label: 'Radio de esquinas', min: 0, max: 100, step: 10, unit: '%', words: ['corner radius', 'radius', 'corners', 'corner', 'rounded', 'roundness', 'radio de esquinas', 'radio', 'esquinas', 'redondez', 'bordes', 'redondeo'] },
    dockSize: { label: 'Tamaño del dock', min: 40, max: 100, step: 10, unit: '%', words: ['dock size', 'bar size', 'size', 'taskbar size', 'tamano del dock', 'tamano de la barra', 'tamano', 'tamano dock', 'altura'] },
    magnification: { label: 'Magnificación', min: 1, max: 3, step: 0.2, unit: '×', words: ['magnification', 'magnification size', 'magnify', 'zoom', 'lupa', 'magnificacion', 'ampliacion', 'aumento'] },
    opacity: { label: 'Opacidad', min: 30, max: 100, step: 10, unit: '%', words: ['opacity', 'transparency', 'opacidad', 'transparencia'] },
    volume: { label: 'Volumen', min: 0, max: 100, step: 10, unit: '%', system: true, words: ['volume', 'vol', 'volumen', 'sound', 'sonido'] },
    accent: { label: 'Color de acento', color: true, words: ['accent colour', 'accent color', 'accent', 'colour', 'color', 'color de acento', 'acento'] },
  };

  function matchSettingName(text) {
    const t = norm(text);
    if (!t || /^(the )?(dock|barra|bar|taskbar)$/.test(t)) return null;
    let best = null, bs = 0;
    for (const [key, def] of Object.entries(SETTINGS)) {
      for (const w of def.words) {
        let sc = 0;
        if (t === w) sc = 1;
        else if (w.startsWith(t) && t.length >= 3) sc = 0.8 + t.length / w.length * 0.15;
        else if (t.length >= 4 && lev(t, w) <= (w.length > 6 ? 2 : 1)) sc = 0.75;
        if (sc > bs) { bs = sc; best = key; }
      }
    }
    return bs >= 0.75 ? best : null;
  }

  const TOGGLES = {
    wifi: { label: 'Wi-Fi', words: ['wifi', 'wi-fi', 'wi fi', 'wireless', 'red inalambrica'] },
    bluetooth: { label: 'Bluetooth', words: ['bluetooth', 'bt'] },
    airplane: { label: 'Modo avión', words: ['airplane', 'airplane mode', 'avion', 'modo avion', 'flight mode'] },
    mute: { label: 'Silencio', words: ['mute', 'silence', 'silencio', 'silenciar', 'sound off'] },
    mic: { label: 'Micrófono', words: ['mic', 'microphone', 'microfono', 'micro'] },
    awake: { label: 'Mantener despierto', words: ['keep awake', 'awake', 'caffeine', 'no dormir', 'mantener despierto', 'despierto', 'cafeina'] },
    desktopIcons: { label: 'Iconos del escritorio', words: ['desktop icons', 'icons', 'iconos', 'iconos del escritorio', 'escritorio'] },
    darkMode: { label: 'Modo oscuro', words: ['dark mode', 'modo oscuro', 'dark theme', 'tema oscuro de windows'] },
    dnd: { label: 'No molestar', words: ['do not disturb', 'dnd', 'no molestar', 'focus'] },
    nightLight: { label: 'Luz nocturna', words: ['night light', 'luz nocturna', 'night mode', 'modo noche'] },
    hotspot: { label: 'Zona con cobertura', words: ['hotspot', 'mobile hotspot', 'zona con cobertura', 'punto de acceso', 'compartir internet'] },
  };

  const WIDGETS = {
    search: { label: 'Búsqueda', desc: 'Busca apps, archivos, ajustes y respuestas', words: ['search', 'busqueda', 'buscar'] },
    toggles: { label: 'Interruptores rápidos', desc: 'Wi-Fi, Bluetooth y más en el dock', words: ['toggles', 'quick toggles', 'interruptores', 'switches'] },
    volume: { label: 'Volumen', desc: 'Control de altavoces con arrastre y rueda', words: ['volume', 'volumen', 'audio'] },
    apps: { label: 'Apps', desc: 'Tus apps con magnificación estilo Mac', words: ['apps', 'aplicaciones', 'dock apps'] },
    lang: { label: 'Idioma del teclado', desc: 'En qué idioma escribes · clic para el siguiente', words: ['idioma del teclado', 'teclado', 'keyboard language', 'layout'] },
    clock: { label: 'Reloj', desc: 'Hora con segundos y fecha · abre el calendario', words: ['clock', 'reloj', 'hora'] },
    system: { label: 'Rendimiento', desc: 'CPU y memoria en vivo', words: ['system', 'cpu', 'ram', 'memory', 'memoria', 'rendimiento', 'sistema', 'performance'] },
    screentime: { label: 'Tiempo en pantalla', desc: 'Cuánto llevas hoy frente a la PC', words: ['screen time', 'tiempo en pantalla', 'screentime', 'uso'] },
    weather: { label: 'Clima', desc: 'Temperatura y cielo de tu ciudad', words: ['weather', 'clima', 'tiempo', 'temperatura', 'forecast', 'pronostico'] },
    media: { label: 'Reproductor', desc: 'Liquid, o la música de cualquier app', words: ['media', 'music', 'musica', 'player', 'reproductor', 'now playing', 'spotify'] },
    pomodoro: { label: 'Pomodoro', desc: 'Temporizador de enfoque 25:00', words: ['pomodoro', 'timer', 'temporizador', 'focus timer'] },
    network: { label: 'Red', desc: 'Velocidad de bajada y subida', words: ['network', 'red', 'internet', 'speed', 'velocidad', 'net'] },
    battery: { label: 'Batería', desc: 'Carga y estado de la batería', words: ['battery', 'bateria', 'pila', 'carga'] },
    date: { label: 'Fecha', desc: 'Día y mes grandes', words: ['date', 'fecha', 'dia'] },
    worldclock: { label: 'Reloj mundial', desc: 'La hora en otra ciudad', words: ['world clock', 'reloj mundial', 'otra ciudad', 'zona horaria'] },
    disk: { label: 'Disco', desc: 'Espacio libre en tu disco', words: ['disk', 'disco', 'storage', 'almacenamiento', 'espacio'] },
    notes: { label: 'Notas', desc: 'Una nota rápida siempre a mano', words: ['notes', 'notas', 'nota', 'note', 'apuntes'] },
    calendar: { label: 'Próximo evento', desc: 'Tu siguiente evento del calendario', words: ['calendar', 'calendario', 'agenda', 'eventos', 'next event', 'proximo evento'] },
    start: { label: 'Inicio', desc: 'Botón de Inicio de Windows', words: ['start', 'inicio', 'start menu', 'menu inicio'] },
    stopwatch: { label: 'Cronómetro', desc: 'Mide tiempo con un clic', words: ['stopwatch', 'cronometro', 'chrono'] },
    countdown: { label: 'Cuenta regresiva', desc: 'Días que faltan para tu fecha', words: ['countdown', 'cuenta regresiva', 'dias para', 'faltan'] },
    clipboard: { label: 'Portapapeles', desc: 'Historial de lo último que copiaste', words: ['clipboard', 'portapapeles', 'historial del portapapeles', 'copiados'] },
    todo: { label: 'Tareas', desc: 'Tu lista de pendientes', words: ['todo', 'to do', 'tareas', 'pendientes', 'lista de tareas', 'tasks'] },
    water: { label: 'Agua', desc: 'Vasos de agua de hoy y recordatorio', words: ['water', 'agua', 'hidratacion', 'vasos'] },
    breaks: { label: 'Pausas activas', desc: 'Te avisa cuándo descansar la vista', words: ['breaks', 'pausas', 'pausa activa', 'descanso', 'descansos'] },
    quote: { label: 'Frase del día', desc: 'Una frase distinta cada día', words: ['quote', 'frase', 'frase del dia', 'cita del dia', 'motivacion'] },
    fx: { label: 'Tipo de cambio', desc: 'Dólar, euro o la moneda que elijas', words: ['fx', 'tipo de cambio', 'dolar', 'exchange rate', 'divisas'] },
    crypto: { label: 'Bitcoin', desc: 'Precio de BTC en dólares', words: ['crypto', 'bitcoin', 'btc', 'cripto'] },
    weeknum: { label: 'Semana del año', desc: 'Número de semana ISO', words: ['week number', 'semana', 'numero de semana', 'semana del ano'] },
    dayprogress: { label: 'Progreso del día', desc: 'Cuánto del día ya pasó', words: ['day progress', 'progreso del dia', 'dia'] },
    yearprogress: { label: 'Progreso del año', desc: 'Cuánto del año ya pasó', words: ['year progress', 'progreso del ano', 'ano'] },
    weekend: { label: 'Fin de semana', desc: 'Cuánto falta para el viernes por la tarde', words: ['weekend', 'fin de semana', 'viernes'] },
    moon: { label: 'Fase lunar', desc: 'La luna de hoy', words: ['moon', 'luna', 'fase lunar', 'moon phase'] },
    sun: { label: 'Amanecer y atardecer', desc: 'Horas de sol en tu ciudad', words: ['sun', 'sunrise', 'sunset', 'amanecer', 'atardecer', 'sol'] },
    wind: { label: 'Viento y humedad', desc: 'Detalles del clima', words: ['wind', 'viento', 'humedad', 'humidity'] },
    uv: { label: 'Índice UV', desc: 'Protégete del sol', words: ['uv', 'indice uv', 'rayos uv', 'radiacion'] },
    air: { label: 'Calidad del aire', desc: 'Índice AQI de tu ciudad', words: ['air', 'aqi', 'calidad del aire', 'contaminacion', 'aire'] },
    ip: { label: 'Dirección IP', desc: 'Tu IP en la red local', words: ['ip', 'direccion ip', 'mi ip', 'ip address'] },
    ping: { label: 'Latencia', desc: 'Qué tan rápido responde internet', words: ['ping', 'latencia', 'latency'] },
    uptime: { label: 'Tiempo encendida', desc: 'Desde cuándo está prendida la PC', words: ['uptime', 'tiempo encendida', 'encendida'] },
    screenshot: { label: 'Captura', desc: 'Botón de captura de pantalla', words: ['screenshot button', 'boton captura', 'recortes'] },
    map: { label: 'Mapa del escritorio', desc: 'Dónde quedó cada ventana en el escritorio infinito', words: ['mapa', 'mapa del escritorio', 'escritorio infinito', 'centrar'] },
    settings: { label: 'Ajustes', desc: 'Un clic para abrir los Ajustes de SurfBar', words: ['ajustes', 'settings', 'configuracion', 'engrane', 'opciones'] },
    showdesktop: { label: 'Mostrar escritorio', desc: 'Minimiza todo con un clic', words: ['show desktop button', 'boton escritorio', 'mostrar escritorio'] },
    lock: { label: 'Bloquear', desc: 'Bloquea la PC con un clic', words: ['lock button', 'boton bloquear', 'candado'] },
    shelf: { label: 'Repisa', desc: 'Suelta archivos aquí y llévalos a donde quieras', words: ['repisa', 'shelf', 'bandeja de archivos'] },
    trash: { label: 'Papelera', desc: 'Abre o vacía la papelera', words: ['trash button', 'papelera', 'reciclaje', 'recycle bin'] },
    downloads: { label: 'Descargas', desc: 'Lo último que bajaste, listo para abrir o arrastrar', words: ['downloads', 'descargas', 'carpeta de descargas'] },
    power: { label: 'Energía', desc: 'Suspender, reiniciar o apagar', words: ['power', 'energia', 'apagado', 'power menu'] },
    darkmode: { label: 'Modo oscuro', desc: 'Cambia Windows a claro u oscuro', words: ['dark mode button', 'boton modo oscuro', 'tema de windows'] },
    tray: { label: 'Bandeja del sistema', desc: 'Los iconos de NVIDIA, Discord, Steam, antivirus… con su clic y su menú', words: ['tray', 'bandeja', 'system tray', 'iconos ocultos', 'bandeja del sistema', 'iconos de la bandeja', 'notification area', 'area de notificacion'] },
    wintray: { label: 'Asomar la barra de Windows', desc: 'Muestra un momento la barra de Windows original', words: ['asomar barra', 'barra de windows', 'mostrar barra de windows'] },
    devices: { label: 'Dispositivos', desc: 'Bluetooth, sonido, gráficos, impresoras y el Administrador de dispositivos', words: ['devices', 'dispositivos', 'hardware', 'device manager', 'administrador de dispositivos'] },
    notifications: { label: 'Notificaciones', desc: 'Abre el centro de notificaciones de Windows', words: ['notifications', 'notificaciones', 'centro de notificaciones', 'notification center'] },
    taskview: { label: 'Vista de tareas', desc: 'Todas las ventanas y los escritorios virtuales', words: ['task view', 'vista de tareas', 'escritorios virtuales', 'virtual desktops'] },
    cleaner: { label: 'Limpieza', desc: 'Cuánto espacio puedes recuperar', words: ['cleaner', 'widget limpieza', 'espacio recuperable'] },
    usb: { label: 'USB', desc: 'Expulsa memorias USB con un clic', words: ['usb', 'memoria usb', 'expulsar', 'pendrive', 'eject'] },
    claude: { label: 'Claude Code', desc: 'Tokens de hoy y de las últimas 5 horas, leídos de tu PC', words: ['claude', 'claude code', 'uso de claude', 'tokens', 'ia', 'ai usage'] },
    topmem: { label: 'Más memoria', desc: 'La app que más memoria usa ahora', words: ['memoria', 'ram', 'top ram', 'mas memoria', 'proceso', 'que consume'] },
    spacer: { label: 'Espacio', desc: 'Separa grupos de widgets', words: ['spacer', 'espacio', 'hueco'] },
    separator: { label: 'Separador', desc: 'Una línea fina entre widgets', words: ['separator', 'separador', 'linea'] },
  };

  // ---------- desktop gadgets (1.5): small windows that live on the desktop ----------
  // w/h are the medium size in DIP; "multi" gadgets can be added more than once (one note per idea).
  const GADGETS = {
    clock: { label: 'Reloj analógico', desc: 'Manecillas, fecha y segundero', w: 200, h: 224, words: ['reloj analogico', 'analog clock', 'reloj de manecillas', 'reloj'] },
    bigclock: { label: 'Reloj grande', desc: 'Hora y fecha en grande', w: 330, h: 150, words: ['reloj grande', 'big clock', 'reloj digital', 'hora grande'] },
    calendar: { label: 'Calendario', desc: 'El mes, con puntos en los días con eventos', w: 280, h: 300, words: ['calendario', 'calendar', 'mes', 'agenda'] },
    weather: { label: 'Clima', desc: 'Ahora, próximas horas y 5 días', w: 300, h: 260, words: ['clima', 'weather', 'pronostico', 'tiempo'] },
    system: { label: 'Monitor del sistema', desc: 'CPU, memoria y disco en vivo', w: 290, h: 196, words: ['monitor', 'sistema', 'system', 'cpu', 'ram', 'rendimiento'] },
    network: { label: 'Red', desc: 'Bajada y subida con gráfica', w: 270, h: 150, words: ['red', 'network', 'internet', 'velocidad'] },
    note: { label: 'Nota adhesiva', desc: 'Una nota de color en tu escritorio', w: 240, h: 240, multi: true, words: ['nota', 'note', 'nota adhesiva', 'sticky', 'post it', 'postit'] },
    todo: { label: 'Tareas', desc: 'Tu lista de pendientes, la misma del dock', w: 280, h: 320, words: ['tareas', 'todo', 'pendientes', 'tasks'] },
    pomodoro: { label: 'Pomodoro', desc: 'Enfoque de 25 min y pausa de 5', w: 220, h: 250, words: ['pomodoro', 'enfoque', 'focus'] },
    countdown: { label: 'Cuenta regresiva', desc: 'Días para tu fecha importante', w: 250, h: 160, multi: true, words: ['cuenta regresiva', 'countdown', 'dias para', 'faltan'] },
    worldclock: { label: 'Relojes del mundo', desc: 'La hora en tres ciudades', w: 280, h: 214, words: ['relojes del mundo', 'reloj mundial', 'world clock', 'zonas horarias'] },
    quote: { label: 'Frase del día', desc: 'Una frase distinta cada día', w: 310, h: 150, words: ['frase', 'frase del dia', 'quote', 'cita'] },
    photo: { label: 'Marco de fotos', desc: 'Las fotos de una carpeta, una tras otra', w: 300, h: 220, multi: true, words: ['fotos', 'marco', 'marco de fotos', 'photo', 'photos', 'imagenes'] },
    disks: { label: 'Discos', desc: 'Espacio libre de cada unidad', w: 270, h: 180, words: ['discos', 'disco', 'disks', 'almacenamiento', 'espacio'] },
    progress: { label: 'Progreso', desc: 'Cuánto va del día, semana, mes y año', w: 320, h: 150, words: ['progreso', 'progress', 'progreso del ano', 'progreso del dia'] },
    moon: { label: 'Luna y sol', desc: 'Fase lunar, amanecer y atardecer', w: 250, h: 170, words: ['luna', 'moon', 'sol', 'amanecer', 'atardecer'] },
    media: { label: 'Reproductor', desc: 'Liquid, o la música que suene en Windows', w: 310, h: 150, words: ['reproductor', 'musica', 'media', 'player', 'spotify', 'liquid'] },
    cassette: { label: 'Casetera', desc: 'Tu música en un casete con carretes que giran', w: 330, h: 216, words: ['casetera', 'casete', 'cassette', 'cinta'] },
    calc: { label: 'Calculadora', desc: 'Cuentas rápidas con historial', w: 240, h: 300, words: ['calculadora', 'calculator', 'calc', 'cuentas'] },
    habits: { label: 'Hábitos', desc: 'Marca tus hábitos de cada día', w: 310, h: 240, words: ['habitos', 'habits', 'rutina', 'racha'] },
    stopwatch: { label: 'Cronómetro', desc: 'Mide tiempo y marca vueltas', w: 230, h: 210, words: ['cronometro', 'stopwatch', 'vueltas'] },
    battery: { label: 'Batería', desc: 'Carga y tiempo restante', w: 230, h: 140, words: ['bateria', 'battery', 'pila', 'carga'] },
    screentime: { label: 'Tiempo en pantalla', desc: 'Hoy, hora por hora', w: 310, h: 170, words: ['tiempo en pantalla', 'screen time', 'uso de hoy'] },
    water: { label: 'Agua', desc: 'Vasos de agua de hoy', w: 240, h: 150, words: ['agua', 'water', 'hidratacion', 'vasos'] },
    launcher: { label: 'Accesos', desc: 'Tus apps ancladas en una cuadrícula', w: 280, h: 200, words: ['accesos', 'lanzador', 'launcher', 'apps', 'atajos'] },
    zone: { label: 'Zona', desc: 'Una carpeta en el escritorio: sus archivos y accesos, a un clic', w: 320, h: 240, multi: true, words: ['zona', 'zonas', 'fences', 'carpeta en el escritorio', 'grupo', 'agrupar iconos', 'cajon'] },
    buddy: { label: 'Ola', desc: 'Una ola que te acompaña: baila con tu música y duerme de noche', w: 220, h: 220, words: ['ola', 'mascota', 'companera', 'compania', 'buddy', 'carita'] },
    visualizer: { label: 'Visualizador', desc: 'Barras que bailan con lo que suena en tu PC', w: 380, h: 150, words: ['visualizador', 'visualizer', 'ecualizador', 'barras de audio', 'espectro', 'cava'] },
  };

  // ---------- audio visualizer ----------
  // Bytes of an AnalyserNode (0..255 per FFT bin) -> n bands from lo to hi Hz on a log scale, each 0..1.
  // Store apps: an app id like "Claude_pzs8sxrjxfjjc!Claude" -> { name: "claude", publisher: "pzs8sxrjxfjjc" }
  function storePackage(appId) {
    const m = /^([^!\\/]+)_([a-z0-9]{13})!/i.exec(appId || '');
    return m ? { name: m[1].toLowerCase(), publisher: m[2].toLowerCase() } : null;
  }
  // is this exe path inside that package (WindowsApps\<name>_<version>_<arch>__<publisher>\...)?
  function inStorePackage(path, pkg) {
    const p = String(path || '').toLowerCase().replace(/\//g, '\\');
    const i = p.indexOf('\\windowsapps\\' + pkg.name + '_');
    if (i < 0) return false;
    const dir = p.slice(i + 13).split('\\')[0];
    return dir.endsWith('__' + pkg.publisher);
  }
  function vizState(prev, sound, now) {
    const quiet = sound ? null : prev?.quiet ?? now, asleep = quiet != null && now - quiet >= 1500;
    return { quiet, asleep, clear: asleep && !prev?.asleep, delay: asleep ? 250 : 34 };
  }
  // From 9 on the version is shown with four parts. Inside it stays 9.0.99: updates and npm only understand three.
  const versionName = (v) => String(v || '').replace(/^9\.0\.(\d+)$/, '9.0.0.$1');
  function mousePoll(x, y, rects, moved) {
    let near = false, hit = false;
    for (const r of rects) {
      const d = Math.max(r.left - x, x - r.right, r.top - y, y - r.bottom);
      if (d <= 100) near = true;
      if (d <= 0) { hit = true; break; }
    }
    return { hit, delay: !moved ? 40 : near ? 8 : 16 };
  }
  function tickDiff(prev, next) {
    const changes = {};
    for (const k in next) {
      const a = prev?.[k], b = next[k];
      if (a !== b && (typeof b !== 'object' || JSON.stringify(a) !== JSON.stringify(b))) changes[k] = b;
    }
    return changes;
  }
  function vizBands(bytes, sampleRate, fftSize, n, lo = 50, hi = 12000, out = new Array(n).fill(0)) {
    if (!bytes || !bytes.length || !n) return out;
    const hz = sampleRate / fftSize;
    const top = Math.min(hi, sampleRate / 2);
    for (let i = 0; i < n; i++) {
      const f0 = lo * Math.pow(top / lo, i / n), f1 = lo * Math.pow(top / lo, (i + 1) / n);
      let a = Math.floor(f0 / hz), b = Math.max(a + 1, Math.ceil(f1 / hz));
      a = Math.min(a, bytes.length - 1); b = Math.min(b, bytes.length);
      let peak = 0, sum = 0;
      for (let k = a; k < b; k++) { const v = bytes[k]; sum += v; if (v > peak) peak = v; }
      const avg = sum / Math.max(1, b - a);
      // highs carry less energy: lift them a little so the right side of the bars is not always flat
      const tilt = 0.8 + 0.75 * Math.pow(i / n, 1.4);
      out[i] = clamp(((peak * 0.6 + avg * 0.4) / 255) * tilt, 0, 1);
    }
    return out;
  }
  // Rise fast, fall slowly: the bars look alive without flickering.
  function vizSmooth(prev, next, rise = 0.6, fall = 0.12, out = new Array(next.length)) {
    if (!prev || prev.length !== next.length) return next.slice();
    for (let i = 0; i < next.length; i++) { const p = prev[i], v = next[i]; out[i] = p + (v - p) * (v > p ? rise : fall); }
    return out;
  }

  // a random picture of the gallery, never the one already on the desktop
  function randomPic(list, current) {
    const l = list.filter((x) => 'art:' + x.id !== current);
    return l.length ? 'art:' + l[Math.floor(Math.random() * l.length)].id : '';
  }
  // ---------- colors taken from the wallpaper ----------
  const rgbToHsl = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  };
  const hslToRgb = (h, s, l) => {
    const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
  };
  const toHex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  // pixels: RGBA or BGRA bytes (Electron's toBitmap() is BGRA on Windows). Returns null for a gray picture.
  // A copied link without what only serves to follow you. Anything that is not exactly one link comes back as it was.
  const TRACK = /^(utm_\w+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|igsh|igshid|mc_eid|mc_cid|_hsenc|_hsmi|vero_id|mkt_tok|ref_src|ref_url|oly_\w+)$/i;
  function cleanLink(t) {
    if (!/^https?:\/\/\S+$/i.test(t)) return t;
    const i = t.indexOf('?'); if (i < 0) return t;
    const h = t.indexOf('#', i), hash = h < 0 ? '' : t.slice(h), si = /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be|spotify\.com)\//i.test(t);
    const all = t.slice(i + 1, h < 0 ? undefined : h).split('&'), keep = all.filter((p) => { const k = p.split('=')[0]; return !TRACK.test(k) && !(si && k === 'si'); });
    return keep.length === all.length ? t : t.slice(0, i) + (keep.length ? '?' + keep.join('&') : '') + hash;
  }
  // «Informe - Word» beside Word's icon: «Informe»
  function shortTitle(title, app) {
    const t = String(title || '').replace(/^\(\d+\+?\)\s*/, '').trim(), i = Math.max(t.lastIndexOf(' - '), t.lastIndexOf(' — '), t.lastIndexOf(' – '));
    return i > 0 && (t.length - i < 28 || (app && t.slice(i + 3).toLowerCase().includes(app.toLowerCase()))) ? t.slice(0, i).trim() : t || app || '';
  }
  // «microphone|Discord» per line, as the helper says it -> [{ k: 'mic' | 'cam', app }], SurfBar left out
  function usingNow(text) {
    return String(text || '').split('\n').map((l) => l.split('|')).filter((p) => p.length === 2 && p[1] && !/^(surfbar|electron)$/i.test(p[1]))
      .map(([k, app]) => ({ k: k === 'webcam' ? 'cam' : 'mic', app: app.slice(0, 40).replace(/^[a-z]/, (c) => c.toUpperCase()) }));
  }
  function paletteFromPixels(px, opts = {}) {
    const bgra = opts.bgra !== false;
    const buckets = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    let lum = 0, count = 0;
    const step = Math.max(4, Math.floor(px.length / 4 / 6000) * 4);
    for (let i = 0; i + 3 < px.length; i += step) {
      const r = bgra ? px[i + 2] : px[i], g = px[i + 1], b = bgra ? px[i] : px[i + 2];
      const [h, s, l] = rgbToHsl(r, g, b);
      lum += l; count++;
      if (s < 0.15 || l < 0.1 || l > 0.92) continue;
      const w = s * (1 - Math.abs(l - 0.5) * 1.4);
      if (w <= 0) continue;
      const k = buckets[Math.floor(h / 15) % 24];
      k.w += w; k.r += r * w; k.g += g * w; k.b += b * w;
    }
    if (!count) return null;
    // neighbouring hues belong together: score each bucket with its two neighbours
    let best = -1, bestW = 0;
    for (let i = 0; i < 24; i++) { const w = buckets[i].w + 0.5 * (buckets[(i + 23) % 24].w + buckets[(i + 1) % 24].w); if (w > bestW) { bestW = w; best = i; } }
    const share = bestW / count;
    const light = lum / count > 0.55;
    if (best < 0 || share < 0.02) return { accent: null, surface: null, panel: null, light };
    const k = buckets[best];
    const [h, s] = rgbToHsl(k.r / k.w, k.g / k.w, k.b / k.w);
    const accent = toHex(hslToRgb(h, clamp(s, 0.55, 0.9), 0.66));
    const surface = hslToRgb(h, Math.min(s, 0.28), 0.075);
    const panel = hslToRgb(h, Math.min(s, 0.24), 0.1);
    return { accent, surface, panel, light };
  }
  const QUOTES = [['La simplicidad es la máxima sofisticación.', 'Leonardo da Vinci'], ['Hecho es mejor que perfecto.', 'Anónimo'], ['No cuentes los días, haz que los días cuenten.', 'Muhammad Ali'], ['El secreto para avanzar es empezar.', 'Mark Twain'], ['La mejor forma de predecir el futuro es crearlo.', 'Peter Drucker'], ['Lo que no se mide no se puede mejorar.', 'Peter Drucker'], ['Un viaje de mil millas comienza con un paso.', 'Lao Tsé'], ['Haz hoy lo que otros no quieren, mañana vivirás como otros no pueden.', 'Jerry Rice'], ['La disciplina es el puente entre metas y logros.', 'Jim Rohn'], ['Si puedes soñarlo, puedes hacerlo.', 'Walt Disney'], ['La creatividad es la inteligencia divirtiéndose.', 'Albert Einstein'], ['Cae siete veces, levántate ocho.', 'Proverbio japonés'], ['El tiempo es lo más valioso que puedes gastar.', 'Theophrastus'], ['La suerte es lo que sucede cuando la preparación se encuentra con la oportunidad.', 'Séneca'], ['Menos, pero mejor.', 'Dieter Rams'], ['Sé el cambio que quieres ver en el mundo.', 'Gandhi'], ['El éxito es la suma de pequeños esfuerzos repetidos día tras día.', 'Robert Collier'], ['Todo parece imposible hasta que se hace.', 'Nelson Mandela'], ['Enfócate en el progreso, no en la perfección.', 'Anónimo'], ['Las olas no se detienen, pero puedes aprender a surfear.', 'Jon Kabat-Zinn'], ['Lo que haces cada día importa más que lo que haces de vez en cuando.', 'Gretchen Rubin'], ['No esperes. El momento nunca será el justo.', 'Napoleon Hill'], ['La calma es un superpoder.', 'Anónimo'], ['Primero haz lo necesario, luego lo posible, y de pronto harás lo imposible.', 'Francisco de Asís'], ['Quien tiene un porqué para vivir puede soportar casi cualquier cómo.', 'Friedrich Nietzsche'], ['La paciencia es amarga, pero su fruto es dulce.', 'Jean-Jacques Rousseau'], ['El mejor momento para plantar un árbol fue hace 20 años; el segundo mejor es ahora.', 'Proverbio chino'], ['Haz una cosa a la vez, y hazla bien.', 'Anónimo'], ['Descansar también es avanzar.', 'Anónimo'], ['La curiosidad es la mecha en la vela del aprendizaje.', 'William Arthur Ward']];
  const GADGET_SCALE = { s: 0.8, m: 1, l: 1.3 };

  // Desktop themes: a whole set of gadgets laid out in one click. Each item names a corner or the center;
  // items in the same spot stack away from the edge in the order given.
  const DESK_THEMES = {
    company: { label: 'Con compañía', desc: 'La Ola, tu música y la hora', items: [['bigclock', 'm', 'tl'], ['buddy', 'l', 'br'], ['media', 'm', 'bl']] },
    minimal: { label: 'Mínimo', desc: 'Solo un reloj grande en el centro', items: [['bigclock', 'l', 'c']] },
    dashboard: { label: 'Panel', desc: 'Reloj, clima, calendario, tareas y tu equipo', items: [['bigclock', 'm', 'tl'], ['weather', 'm', 'tl'], ['calendar', 'm', 'tr'], ['todo', 'm', 'tr'], ['system', 'm', 'bl']] },
    music: { label: 'Estación de música', desc: 'Reproductor y visualizador con la hora', items: [['bigclock', 'm', 'tl'], ['media', 'l', 'bc'], ['visualizer', 'l', 'bc']] },
    monitor: { label: 'Monitor del sistema', desc: 'CPU, red, discos, batería y tiempo en pantalla', items: [['system', 'm', 'tr'], ['network', 'm', 'tr'], ['disks', 'm', 'tr'], ['screentime', 'm', 'br'], ['battery', 'm', 'br']] },
    desk: { label: 'Reloj de escritorio', desc: 'Reloj analógico, relojes del mundo, calendario y la luna', items: [['clock', 'l', 'tl'], ['worldclock', 'm', 'tl'], ['calendar', 'm', 'tr'], ['moon', 'm', 'tr']] },
    focus: { label: 'Enfoque', desc: 'Pomodoro, tareas, hábitos y agua', items: [['pomodoro', 'm', 'tl'], ['todo', 'm', 'tl'], ['habits', 'm', 'tr'], ['water', 'm', 'tr']] },
  };
  // [{ type, size, x, y }] inside `area` ({ x, y, width, height }), nothing overlapping or off the screen.
  function deskLayout(name, area, margin = 32, gap = 18) {
    const th = DESK_THEMES[name]; if (!th) return [];
    const stacks = {};
    const out = [];
    for (const [type, size, spot] of th.items) {
      const sz = gadgetSize(type, size); if (!sz) continue;
      const used = stacks[spot] || 0;
      const top = spot[0] === 't' || spot === 'c';
      const left = spot.endsWith('l'), right = spot.endsWith('r');
      let x = left ? area.x + margin : right ? area.x + area.width - margin - sz.w : area.x + Math.round((area.width - sz.w) / 2);
      let y = spot === 'c' ? area.y + Math.round((area.height - sz.h) / 2) + used
        : top ? area.y + margin + used : area.y + area.height - margin - used - sz.h;
      let r = placeGadget({ x, y, width: sz.w, height: sz.h }, area, 0);
      stacks[spot] = used + sz.h + gap;
      // a small screen: the stack ran into another one, so take the first free spot, or leave it out
      const taken = out.map((g) => { const s = gadgetSize(g.type, g.size); return { x: g.x, y: g.y, width: s.w, height: s.h }; });
      const hits = (a) => taken.some((t) => a.x < t.x + t.width && a.x + a.width > t.x && a.y < t.y + t.height && a.y + a.height > t.y);
      if (hits(r)) {
        const f = freeSpot(sz, taken, area, gap);
        r = { x: f.x, y: f.y, width: sz.w, height: sz.h };
        if (hits(r)) continue;
      }
      out.push({ type, size, x: Math.round(r.x), y: Math.round(r.y) });
    }
    return out;
  }
  // Token counts as people read them: "1.2 M", "34 k", "812".
  function fmtTokens(n) {
    if (!(n > 0)) return '0';
    if (n >= 1e9) return `${(n / 1e9).toFixed(1)} B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} M`;
    if (n >= 1e3) return `${Math.round(n / 1e3)} k`;
    return String(Math.round(n));
  }
  // SurfBar from a terminal, a shortcut or a script:
  //   SurfBar.exe --run "perfil noche"     SurfBar.exe --run=volumen 30
  // Returns the text to run, or '' when the command line asks for nothing.
  function cliRunText(argv) {
    const a = Array.isArray(argv) ? argv.map(String) : [];
    for (let i = 0; i < a.length; i++) {
      if (a[i].startsWith('--run=')) return a[i].slice(6).trim().slice(0, 300);
      if (a[i] === '--run') return a.slice(i + 1).filter((x) => !x.startsWith('--')).join(' ').trim().slice(0, 300);
    }
    return '';
  }
  function matchDeskTheme(text) {
    const q = norm(text).replace(/^(el |la )/, '');
    if (!q) return null;
    for (const [k, t] of Object.entries(DESK_THEMES)) if (norm(t.label) === q || k === q) return k;
    for (const [k, t] of Object.entries(DESK_THEMES)) if (norm(t.label).startsWith(q) || q.length >= 4 && norm(t.label).includes(q)) return k;
    return null;
  }
  function gadgetSize(type, size) {
    const g = GADGETS[type]; if (!g) return null;
    const k = GADGET_SCALE[size] || 1;
    return { w: Math.round(g.w * k), h: Math.round(g.h * k) };
  }
  // Snap a dropped gadget to a grid and keep it fully inside the work area.
  function placeGadget(rect, area, grid) {
    let { x, y } = rect;
    if (grid > 1) { x = area.x + Math.round((x - area.x) / grid) * grid; y = area.y + Math.round((y - area.y) / grid) * grid; }
    x = clamp(x, area.x, area.x + Math.max(0, area.width - rect.width));
    y = clamp(y, area.y, area.y + Math.max(0, area.height - rect.height));
    return { x, y, width: rect.width, height: rect.height };
  }
  // First free spot for a new gadget: columns from the right edge, top to bottom, no overlap.
  function freeSpot(size, taken, area, gap = 16) {
    const hit = (r) => taken.some((t) => r.x < t.x + t.width + gap && r.x + r.width + gap > t.x && r.y < t.y + t.height + gap && r.y + r.height + gap > t.y);
    for (let x = area.x + area.width - size.w - 24; x >= area.x; x -= 32) {
      for (let y = area.y + 24; y + size.h <= area.y + area.height; y += 32) {
        const r = { x, y, width: size.w, height: size.h };
        if (!hit(r)) return { x, y };
      }
    }
    return { x: area.x + area.width - size.w - 24, y: area.y + 24 };
  }
  // Habit streak: consecutive days done, ending today (or yesterday if today is not marked yet).
  function streak(days, today) {
    const set = new Set(days || []);
    const d = new Date(today + 'T12:00:00');
    if (!set.has(ymd(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (set.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  // Moon phase (0 new … 0.5 full) from a known new moon.
  function moonAge(date) {
    const syn = 29.530588853;
    const days = (date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
    return ((days % syn) + syn) % syn / syn;
  }

  function matchWord(text, dict) {
    const t = norm(text);
    let best = null, bs = 0;
    for (const [key, def] of Object.entries(dict)) {
      for (const w of def.words) {
        let sc = 0;
        if (t === w) sc = 1;
        else if (t.length >= 3 && w.startsWith(t)) sc = 0.75 + (t.length / w.length) * 0.2;
        else if (t.length >= 5 && lev(t, w) <= 1) sc = 0.72;
        if (sc > bs) { bs = sc; best = key; }
      }
    }
    return bs >= 0.72 ? { key: best, score: bs } : null;
  }

  // ---------- natural dates (for "evento mañana 5pm dentista") ----------
  const WEEKDAYS = { sunday: 0, domingo: 0, monday: 1, lunes: 1, tuesday: 2, martes: 2, wednesday: 3, miercoles: 3, thursday: 4, jueves: 4, friday: 5, viernes: 5, saturday: 6, sabado: 6 };

  function parseWhen(text, now) {
    const base = now ? new Date(now) : new Date();
    let s = ' ' + norm(text) + ' ';
    let date = null, time = null;
    const take = (re) => { const m = s.match(re); if (m) s = s.replace(m[0], ' '); return m; };
    let m;
    if ((m = take(/\s(pasado manana|day after tomorrow)\s/))) date = addDays(base, 2);
    else if ((m = take(/\s(manana|tomorrow)\s/))) date = addDays(base, 1);
    else if ((m = take(/\s(hoy|today|tonight|esta noche)\s/))) { date = addDays(base, 0); if (/noche|tonight/.test(m[1])) time = '20:00'; }
    else if ((m = take(/\s(?:el |next |on |este |proximo )?(domingo|lunes|martes|miercoles|jueves|viernes|sabado|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s/))) {
      const wd = WEEKDAYS[m[1]];
      let diff = (wd - base.getDay() + 7) % 7; if (diff === 0) diff = 7;
      date = addDays(base, diff);
    } else if ((m = take(/\s(?:el )?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\s/))) {
      const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : base.getFullYear();
      date = new Date(y, +m[2] - 1, +m[1]);
      if (!m[3] && date < startOfDay(base)) date.setFullYear(y + 1);
    } else if ((m = take(/\s(?:en |in )(\d+)\s*(dias|days|dia|day)\s/))) date = addDays(base, +m[1]);
    if ((m = take(/\s(?:a las |at |@ ?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)\s/))) {
      let h = +m[1] % 12; if (/p/.test(m[3])) h += 12;
      time = `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
    } else if ((m = take(/\s(?:a las |at |@ ?)(\d{1,2})(?::(\d{2}))?\s/)) || (m = take(/\s(\d{1,2}):(\d{2})\s/))) {
      time = `${String(+m[1] % 24).padStart(2, '0')}:${m[2] || '00'}`;
    }
    if (!date && !time) return null;
    if (!date) date = addDays(base, 0);
    return { date: ymd(date), time, rest: s.replace(/\s+/g, ' ').trim() };
  }
  function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  // ---------- intent engine ----------
  // Returns { answer?, actions: [...] } where each action is a plain object the renderer can execute.
  // ctx: { settings, toggles: {id: bool}, volume }
  // Profiles: a named snapshot of how SurfBar looks (colors, bar, widgets, animated background), to switch
  // between "trabajo", "noche" or "juego" in one step. Only these keys are saved and restored.
  const PROFILE_KEYS = ['colorSource', 'dailyAccent', 'dayTheme', 'accent', 'radius', 'dockSize', 'magnification', 'opacity', 'theme', 'position', 'dockStyle', 'autoHideDock', 'glass', 'glassBlur', 'glassShine', 'iconStyle', 'wallColors', 'accentFromWindows', 'wallpaper', 'widgets', 'compact', 'textScale', 'gadgetsShown', 'dockGap', 'dockPlate', 'dockFont', 'iconSpace', 'iconShape', 'iconGray', 'runMark', 'magReach', 'dimIdle', 'dateStyle'];
  const PROFILE_MAX = 8;
  const profileName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  function profileSnapshot(settings) {
    const o = {};
    for (const k of PROFILE_KEYS) if (settings && settings[k] !== undefined) o[k] = JSON.parse(JSON.stringify(settings[k]));
    return o;
  }
  function findProfile(profiles, name) {
    const n = norm(profileName(name));
    if (!n || !Array.isArray(profiles)) return null;
    return profiles.find((p) => norm(p.name) === n) || profiles.find((p) => norm(p.name).startsWith(n)) || null;
  }
  // Save (replacing one with the same name), newest last, at most PROFILE_MAX.
  function saveProfile(profiles, name, settings) {
    const nm = profileName(name);
    const list = (Array.isArray(profiles) ? profiles : []).filter((p) => norm(p.name) !== norm(nm));
    list.push({ name: nm, s: profileSnapshot(settings) });
    return list.slice(-PROFILE_MAX);
  }

  function interpret(query, ctx = {}) {
    const raw = String(query || '').trim();
    const q = norm(raw).replace(/[¿?¡!.]+$/g, '').replace(/^[¿¡]/, '');
    const out = { answer: null, actions: [] };
    if (!q) return out;
    const S = ctx.settings || {};
    const push = (a) => { if (!out.actions.some((b) => b.key === a.key)) out.actions.push(a); };
    const setAct = (key, value, verb) => {
      const def = SETTINGS[key];
      let v = value;
      if (def.color) {
        const name = COLOR_NAME_ES[v] || v.toUpperCase();
        return { key: `set:${key}:${v}`, type: 'setting', setting: key, value: v, icon: 'spark', title: `${verb || 'Cambiar'} ${def.label.toLowerCase()} a ${name}`, sub: 'Acción · ajuste del dock', done: `${def.label}: ${name}`, primary: 'Aplicar', swatch: v };
      }
      v = clamp(Math.round(v / (def.unit === '×' ? 0.1 : 1)) * (def.unit === '×' ? 0.1 : 1), def.min, def.max);
      v = def.unit === '×' ? Math.round(v * 10) / 10 : Math.round(v);
      const shown = def.unit === '×' ? `${fmtNum(v, 1)} ×` : `${v}%`;
      return { key: `set:${key}:${v}`, type: def.system ? 'volume' : 'setting', setting: key, value: v, icon: 'spark', title: `Poner ${def.label.toLowerCase()} en ${shown}`, sub: def.system ? 'Acción · sistema' : 'Acción · ajuste del dock', done: `${def.label} ${shown}`, primary: 'Aplicar' };
    };
    const stepAct = (key, dir) => {
      const def = SETTINGS[key];
      const cur = key === 'volume' ? (ctx.volume ?? 50) : (S[key] ?? def.min);
      const a = setAct(key, cur + dir * def.step);
      a.key = `step:${key}:${dir}`;
      a.title = `${dir > 0 ? 'Subir' : 'Bajar'} ${def.label.toLowerCase()}`;
      return a;
    };

    // 1. Math
    if (looksLikeMath(raw)) {
      const v = evalMath(raw);
      if (v !== null) out.answer = { type: 'math', value: v, text: fmtNum(v), sub: raw.replace(/\s+/g, ''), icon: 'calc', copy: String(parseFloat(v.toPrecision(12))) };
    }

    // 2. Conversions
    const conv = parseConversion(raw);
    if (conv) {
      if (conv.kind === 'unit') out.answer = { type: 'unit', value: conv.result, text: `${fmtNum(conv.result, 4)} ${conv.to}`, sub: `${fmtNum(conv.amount)} ${conv.from} = ${fmtNum(conv.result, 6)} ${conv.to}`, icon: 'ruler', copy: fmtNum(conv.result, 6) };
      else out.answer = { type: 'currency', pending: true, amount: conv.amount, from: conv.from, to: conv.to, icon: 'money' };
    }

    // 3. Time zones
    const tq = parseTimeQuery(raw);
    if (tq) {
      const t = timeIn(tq.tz, ctx.now, S.clock24 ? false : true);
      out.answer = { type: 'time', text: t.time, sub: `${tq.city} · ${t.day} · ${t.rel}`, icon: 'clock', copy: t.time, tz: tq.tz, city: tq.city };
    }

    // 4. Settings & system commands
    const num = (() => { const m = q.match(/(-?\d+(?:[.,]\d+)?)\s*(%|x|×)?/); return m ? { v: parseFloat(m[1].replace(',', '.')), suf: m[2] } : null; })();
    const textNoNum = q.replace(/(-?\d+(?:[.,]\d+)?)\s*(%|x|×)?/g, ' ').replace(/\b(set|to|al|a|en|poner|pon|ponlo|ponla|cambia|cambiar|change|make|it|the|el|la|del|de|hazlo|hazla|haz|que|sea|mas|more|bit|un|poco)\b/g, ' ').replace(/\s+/g, ' ').trim();

    // colors: "make it pink", "ponlo rosa", "accent blue", "#ff00aa"
    const hex = q.match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/);
    const colorWord = q.split(' ').map((w) => w.replace(/[^a-z]/g, '')).find((w) => COLORS[w]);
    if (hex || colorWord) {
      let h = hex ? '#' + hex[1] : COLORS[colorWord];
      if (h.length === 4) h = '#' + h.slice(1).split('').map((c) => c + c).join('');
      const a = setAct('accent', h);
      a.title = `Color de acento: ${COLOR_NAME_ES[h] || h.toUpperCase()}`;
      push(a);
    }

    // explicit setting + number: "corner radius 100", "dock size 70", "magnification 3x", "volume 30"
    let settingKey = matchSettingName(textNoNum) || matchSettingName(q.replace(/[\d.,%x×]+/g, '').trim());
    if (!settingKey && textNoNum) {
      // try each word / pair of words
      const ws = textNoNum.split(' ');
      for (let i = 0; i < ws.length && !settingKey; i++) {
        settingKey = matchSettingName(ws.slice(i, i + 2).join(' ')) || matchSettingName(ws[i]);
      }
    }
    if (settingKey === 'accent' && !hex && !colorWord) settingKey = 'accent';
    const up = /\b(raise|increase|bigger|larger|more|up|sube|subir|aumenta|aumentar|mas grande|agranda|mayor)\b/.test(q);
    const down = /\b(lower|decrease|smaller|less|down|baja|bajar|reduce|reducir|disminuye|mas pequeno|achica|menor|menos)\b/.test(q);
    if (settingKey && settingKey !== 'accent') {
      const def = SETTINGS[settingKey];
      if (num) {
        let v = num.v;
        if (settingKey === 'magnification' && v > 3 && v <= 300) v = v / 100; // "150%" -> 1.5x
        push(setAct(settingKey, v));
      }
      if (up && !num) push(stepAct(settingKey, +1));
      if (down && !num) push(stepAct(settingKey, -1));
      if (!num) { push(stepAct(settingKey, +1)); push(stepAct(settingKey, -1)); }
      if (settingKey === 'dockSize' && num) {
        const mag = clamp(S.magnification || 1.6, 1, 3);
        push({ ...setAct('magnification', num.v > 3 ? 3 : mag), key: 'set:magnification:hint' });
      }
      if (!def.system) push({ key: `open:${settingKey}`, type: 'openSettings', section: 'appearance', focus: settingKey, icon: 'gear', title: def.label, sub: `Ajustes · dock · ahora ${settingKey === 'magnification' ? fmtNum(S[settingKey] ?? 1, 1) + ' ×' : (S[settingKey] ?? '') + '%'}`, primary: 'Abrir' });
    } else if (settingKey === 'accent' && !hex && !colorWord) {
      for (const c of ['#3d8bff', '#ff3d7f', '#22c55e', '#8b5cf6', '#ff8a1f']) push(setAct('accent', c));
    }

    // size shortcuts without a setting name
    if (!settingKey) {
      if (/^(bigger|larger|mas grande|agrandar|agranda)( dock| barra)?$/.test(q)) push(stepAct('dockSize', 1));
      if (/^(smaller|mas pequeno|mas chico|achicar|achica)( dock| barra)?$/.test(q)) push(stepAct('dockSize', -1));
      if (/^(rounder|mas redondo|redondo|round|pill|pildora)$/.test(q)) push(setAct('radius', 100));
      if (/^(square|cuadrado|recto|sharp|sin esquinas)$/.test(q)) push(setAct('radius', 0));
    }

    // dock theme & position
    if (/\b(light|claro|clara)\b/.test(q) && /\b(theme|tema|dock|barra|mode|modo)\b/.test(q) && !/windows/.test(q))
      push({ key: 'theme:light', type: 'setting', setting: 'theme', value: 'light', icon: 'sun', title: 'Tema claro del dock', sub: 'Acción · apariencia', done: 'Tema claro', primary: 'Aplicar' });
    if (/\b(dark|oscuro|oscura)\b/.test(q) && /\b(theme|tema|dock|barra)\b/.test(q))
      push({ key: 'theme:dark', type: 'setting', setting: 'theme', value: 'dark', icon: 'moon', title: 'Tema oscuro del dock', sub: 'Acción · apariencia', done: 'Tema oscuro', primary: 'Aplicar' });
    if (/\b(top|arriba)\b/.test(q) && /\b(dock|barra|bar|move|mueve|mover|pon|position|posicion)\b/.test(q))
      push({ key: 'pos:top', type: 'setting', setting: 'position', value: 'top', icon: 'up', title: 'Mover el dock arriba', sub: 'Acción · posición', done: 'Dock arriba', primary: 'Aplicar' });
    if (/\b(bottom|abajo)\b/.test(q) && /\b(dock|barra|bar|move|mueve|mover|pon|position|posicion)\b/.test(q))
      push({ key: 'pos:bottom', type: 'setting', setting: 'position', value: 'bottom', icon: 'down', title: 'Mover el dock abajo', sub: 'Acción · posición', done: 'Dock abajo', primary: 'Aplicar' });
    if (/\b(left|izquierda|izq)\b/.test(q) && /\b(dock|barra|bar|move|mueve|mover|pon|position|posicion|lado)\b/.test(q))
      push({ key: 'pos:left', type: 'setting', setting: 'position', value: 'left', icon: 'prev', title: 'Mover el dock a la izquierda', sub: 'Acción · posición', done: 'Dock a la izquierda', primary: 'Aplicar' });
    if (/\b(right|derecha|der)\b/.test(q) && /\b(dock|barra|bar|move|mueve|mover|pon|position|posicion|lado)\b/.test(q))
      push({ key: 'pos:right', type: 'setting', setting: 'position', value: 'right', icon: 'next', title: 'Mover el dock a la derecha', sub: 'Acción · posición', done: 'Dock a la derecha', primary: 'Aplicar' });
    if (/\b(seconds|segundos)\b/.test(q) && !/\d/.test(q)) {
      const on = !/\b(off|hide|sin|quita|oculta|no)\b/.test(q);
      push({ key: 'sec', type: 'setting', setting: 'showSeconds', value: on, icon: 'clock', title: on ? 'Mostrar segundos en el reloj' : 'Ocultar segundos del reloj', sub: 'Acción · reloj', done: on ? 'Segundos visibles' : 'Segundos ocultos', primary: 'Aplicar' });
    }
    if (/\b(24h|24 h|24 horas|24 hours|military)\b/.test(q)) push({ key: 'c24', type: 'setting', setting: 'clock24', value: true, icon: 'clock', title: 'Reloj de 24 horas', sub: 'Acción · reloj', done: 'Reloj 24 h', primary: 'Aplicar' });
    if (/\b(12h|12 h|12 horas|am pm|am\/pm)\b/.test(q)) push({ key: 'c12', type: 'setting', setting: 'clock24', value: false, icon: 'clock', title: 'Reloj de 12 horas', sub: 'Acción · reloj', done: 'Reloj 12 h', primary: 'Aplicar' });
    if (/^(reset|restablecer|restaurar|valores por defecto|default settings|reset dock|reiniciar ajustes)$/.test(q))
      push({ key: 'reset', type: 'reset', icon: 'undo', title: 'Restablecer el aspecto del dock', sub: 'Acción · vuelve a los valores de fábrica', done: 'Aspecto restablecido', primary: 'Restablecer' });

    // toggles: "wifi off", "apaga el bluetooth", "mute", "keep awake"
    const offWord = /\b(off|disable|apaga|apagar|desactiva|desactivar|quita|quitar|sin|stop|deten)\b/.test(q);
    const onWord = /\b(on|enable|enciende|encender|prende|prender|activa|activar|pon|start)\b/.test(q);
    const tw = textNoNum.replace(/\b(off|on|disable|enable|apaga|apagar|enciende|encender|prende|prender|activa|activar|desactiva|desactivar|turn|el|la|los|las)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const tg = matchWord(tw || q, TOGGLES);
    if (tg && (tg.score >= 0.9 || offWord || onWord)) {
      const cur = ctx.toggles ? ctx.toggles[tg.key] : undefined;
      let target = offWord ? false : onWord ? true : !(cur ?? false);
      if (tg.key === 'mute' && /\b(unmute|desilenciar|con sonido)\b/.test(q)) target = false;
      const def = TOGGLES[tg.key];
      push({ key: `tog:${tg.key}`, type: 'toggle', toggle: tg.key, value: target, icon: 'toggle', title: `${target ? 'Activar' : 'Desactivar'} ${def.label}`, sub: `Interruptor rápido · ahora ${cur === undefined ? '—' : cur ? 'activado' : 'desactivado'}`, done: `${def.label}: ${target ? 'activado' : 'desactivado'}`, primary: target ? 'Activar' : 'Desactivar' });
    }
    if (/^(unmute|desilenciar|quitar silencio)$/.test(q)) push({ key: 'tog:mute', type: 'toggle', toggle: 'mute', value: false, icon: 'toggle', title: 'Quitar silencio', sub: 'Sistema · audio', done: 'Sonido activado', primary: 'Aplicar' });

    // media
    const media = [
      [/^(play|reproducir|reproduce|resume|continuar|play music|pon musica)$/, 'play', 'Reproducir'],
      [/^(pause|pausa|pausar|stop music|deten la musica|para la musica)$/, 'pause', 'Pausar'],
      [/^(play\/pause|play pause|playpause)$/, 'toggle', 'Reproducir / pausar'],
      [/^(next|siguiente|next song|siguiente cancion|skip|salta|saltar)$/, 'next', 'Siguiente canción'],
      [/^(previous|prev|anterior|cancion anterior|previous song|back)$/, 'prev', 'Canción anterior'],
    ];
    for (const [re, cmd, title] of media) if (re.test(q)) push({ key: `media:${cmd}`, type: 'media', cmd, icon: 'music', title, sub: 'Multimedia · la app que esté sonando', done: title, primary: 'Ejecutar' });

    // widgets: "weather", "add weather widget", "quita el clima"
    const wAdd = /\b(add|agrega|agregar|anade|anadir|pon|show|muestra|mostrar)\b/.test(q);
    const wRem = /\b(remove|quita|quitar|elimina|eliminar|hide|oculta|ocultar)\b/.test(q);
    const ww = q.replace(/\b(add|agrega|agregar|anade|anadir|pon|show|muestra|mostrar|remove|quita|quitar|elimina|eliminar|hide|oculta|ocultar|widget|widgets|el|la|al|del|dock|to|the|from|a|de)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const wm = ww ? matchWord(ww, WIDGETS) : null;
    if (wm) out.widget = wm.key;
    if (wm && (wm.score >= 0.8 || wAdd || wRem || /widget/.test(q))) {
      const on = (S.widgets || []).includes(wm.key);
      if (!wRem && !on) push({ key: `w:add:${wm.key}`, type: 'widget', widget: wm.key, value: true, icon: 'widget', title: `Agregar ${WIDGETS[wm.key].label} al dock`, sub: `Widget · ${WIDGETS[wm.key].desc}`, done: `${WIDGETS[wm.key].label} en el dock`, primary: 'Agregar al dock' });
      if (on && !wAdd) push({ key: `w:rem:${wm.key}`, soft: !wRem, type: 'widget', widget: wm.key, value: false, icon: 'widget', title: `Quitar ${WIDGETS[wm.key].label} del dock`, sub: 'Widget · en tu dock', done: `${WIDGETS[wm.key].label} quitado`, primary: 'Quitar' });
      if (wm.key === 'weather') push({ key: 'panel:weather', type: 'panel', panel: 'weather', icon: 'cloud', title: 'Ver el pronóstico del clima', sub: 'Acción · tarjeta del dock', primary: 'Abrir' });
      if (wm.key === 'calendar') push({ key: 'panel:calendar', type: 'panel', panel: 'calendar', icon: 'calendar', title: 'Abrir el calendario', sub: 'Acción · agenda', primary: 'Abrir' });
      if (wm.key === 'notes') push({ key: 'panel:notes', type: 'panel', panel: 'notes', icon: 'note', title: 'Abrir notas', sub: 'Acción · notas rápidas', primary: 'Abrir' });
      if (wm.key === 'system') push({ key: 'panel:system', type: 'panel', panel: 'system', icon: 'chip', title: 'Ver rendimiento del sistema', sub: 'Acción · CPU, memoria, red, disco', primary: 'Abrir' });
      if (wm.key === 'screentime') push({ key: 'panel:screentime', type: 'panel', panel: 'screentime', icon: 'hourglass', title: 'Ver tiempo en pantalla', sub: 'Acción · hoy y últimos 7 días', primary: 'Abrir' });
    }

    // timers: "timer 5", "temporizador 10 min", "pomodoro"
    let m;
    if ((m = q.match(/^(?:timer|temporizador|alarma en|alarm in|cuenta regresiva|countdown)\s*(?:de |for |of )?(\d+(?:[.,]\d+)?)\s*(s|sec|seg|segundos|seconds|m|min|mins|minutos|minutes|h|hr|hora|horas|hours)?$/))) {
      const n = parseFloat(m[1].replace(',', '.'));
      const u = m[2] || 'min';
      const secs = Math.round(/^s/.test(u) ? n : /^h/.test(u) ? n * 3600 : n * 60);
      const lbl = secs % 60 === 0 ? (secs >= 3600 && secs % 3600 === 0 ? `${secs / 3600} h` : `${secs / 60} min`) : `${secs} s`;
      push({ key: `timer:${secs}`, type: 'timer', seconds: secs, icon: 'timer', title: `Temporizador de ${lbl}`, sub: 'Acción · te aviso al terminar', done: `Temporizador ${lbl}`, primary: 'Iniciar' });
    } else if (/^(pomodoro|focus|enfoque|concentracion)$/.test(q)) {
      push({ key: 'timer:1500', type: 'timer', seconds: 1500, pomodoro: true, icon: 'timer', title: 'Pomodoro de 25 min', sub: 'Acción · enfoque sin distracciones', done: 'Pomodoro 25:00', primary: 'Iniciar' });
    }

    // notes: "nota comprar leche", "note call mom"
    if ((m = raw.match(/^(?:nota|note|apunta|anota|recuerda|remember)[:\s]+(.{2,})$/i))) {
      push({ key: 'note', type: 'note', text: m[1].trim(), icon: 'note', title: `Guardar nota: «${m[1].trim()}»`, sub: 'Acción · notas rápidas', done: 'Nota guardada', primary: 'Guardar' });
    }

    // events: "evento mañana 5pm dentista", "meeting friday 3pm with Ana"
    if ((m = raw.match(/^(?:evento|event|cita|reunion|reunión|meeting|recordatorio|reminder|agenda|agendar)[:\s]+(.+)$/i))) {
      const when = parseWhen(m[1], ctx.now);
      if (when) {
        const title = when.rest ? when.rest.charAt(0).toUpperCase() + when.rest.slice(1) : (norm(raw).split(' ')[0] === 'cita' ? 'Cita' : 'Evento');
        const d = new Date(when.date + 'T12:00:00');
        const dayTxt = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
        push({ key: 'event', type: 'event', event: { date: when.date, time: when.time, title }, icon: 'calendar', title: `Agendar «${title}»`, sub: `Calendario · ${dayTxt}${when.time ? ' · ' + when.time : ''}`, done: 'Evento agendado', primary: 'Agendar' });
      }
    }

    // system commands
    const sys = [
      [/^(lock|lock screen|bloquear|bloquea|bloquear pantalla|bloquear pc)$/, 'lock', 'Bloquear la PC', 'lock'],
      [/^(screenshot|captura|captura de pantalla|recorte|snip)$/, 'screenshot', 'Captura de pantalla', 'camera'],
      [/^(settings|ajustes|configuracion|preferencias|preferences|surfbar settings|ajustes de surfbar)$/, 'surfSettings', 'Ajustes de SurfBar', 'gear'],
      [/^(windows settings|configuracion de windows|ajustes de windows|panel de control)$/, 'winSettings', 'Configuración de Windows', 'gear'],
      [/^(trash|recycle bin|papelera|papelera de reciclaje)$/, 'trash', 'Abrir la papelera', 'trash'],
      [/^(downloads|descargas)$/, 'downloads', 'Abrir Descargas', 'folder'],
      [/^(documents|documentos)$/, 'documents', 'Abrir Documentos', 'folder'],
      [/^(desktop|escritorio)$/, 'desktop', 'Abrir Escritorio', 'folder'],
      [/^(task manager|administrador de tareas)$/, 'taskmgr', 'Administrador de tareas', 'chip'],
      [/^(show desktop|mostrar escritorio|minimizar todo|minimize all)$/, 'showDesktop', 'Mostrar el escritorio', 'desktop'],
      [/^(calendar|calendario|agenda)$/, 'calendar', 'Abrir el calendario', 'calendar'],
      [/^(toggles|quick toggles|interruptores)$/, 'toggles', 'Interruptores rápidos', 'toggle'],
      [/^(empty trash|vaciar papelera|vacia la papelera)$/, 'emptyTrash', 'Vaciar la papelera', 'trash'],
      [/^(quit surfbar|salir de surfbar|cerrar surfbar)$/, 'quit', 'Salir de SurfBar', 'power'],
      [/^(restart surfbar|reiniciar surfbar)$/, 'restart', 'Reiniciar SurfBar', 'undo'],
    ];
    for (const [re, cmd, title, icon] of sys) if (re.test(q)) push({ key: `sys:${cmd}`, type: 'system', cmd, icon, title, sub: 'Sistema', primary: 'Ejecutar', done: title });

    extraCommands(raw, q, push, out, ctx);

    // Direct commands beat "add widget" suggestions (stable sort).
    const rank = (a) => (a.soft ? 2 : a.direct ? -1 : a.type === 'widget' || a.type === 'panel' ? 1 : 0);
    out.actions = out.actions.map((a, i) => [a, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map((x) => x[0]);
    return out;
  }

  // ---------- more commands: Windows settings pages, web shortcuts, utilities, power, productivity ----------
  const SETTINGS_PAGES = [
    [/^(display|pantalla|resolucion|resolution|escala|monitor|brillo|brightness)( settings| de pantalla)?$/, 'ms-settings:display', 'Pantalla'],
    [/^(sound|sonido|audio|altavoces|speakers)( settings)?$/, 'ms-settings:sound', 'Sonido'],
    [/^(bluetooth settings|ajustes bluetooth|configuracion bluetooth|bluetooth y dispositivos|agregar dispositivo|agregar bluetooth|add device)$/, 'ms-settings:bluetooth', 'Bluetooth y dispositivos'],
    [/^(wifi settings|red|redes|network|network settings|internet settings|ajustes de red|red e internet)$/, 'ms-settings:network', 'Red e internet'],
    [/^(update|updates|windows update|actualizar windows|actualizaciones|buscar actualizaciones de windows)$/, 'ms-settings:windowsupdate', 'Windows Update'],
    [/^(apps settings|aplicaciones instaladas|desinstalar|uninstall|programas instalados|installed apps)$/, 'ms-settings:appsfeatures', 'Aplicaciones instaladas'],
    [/^(power settings|energia|bateria settings|ahorro de energia|power and battery|energia y bateria)$/, 'ms-settings:powersleep', 'Energía y batería'],
    [/^(wallpaper|fondo|fondo de pantalla|personalizar|personalization|personalizacion)$/, 'ms-settings:personalization-background', 'Fondo de pantalla'],
    [/^(privacy|privacidad|permisos)$/, 'ms-settings:privacy', 'Privacidad y seguridad'],
    [/^(storage|almacenamiento|espacio en disco|liberar espacio)$/, 'ms-settings:storagesense', 'Almacenamiento'],
    [/^(notifications|notificaciones)$/, 'ms-settings:notifications', 'Notificaciones'],
    [/^(mouse|raton|cursor)$/, 'ms-settings:mousetouchpad', 'Mouse'],
    [/^(keyboard|teclado|idioma del teclado)$/, 'ms-settings:typing', 'Escritura y teclado'],
    [/^(printers|impresoras|impresora|printer|printers settings|configuracion de impresoras|agregar impresora|add printer|escaneres|scanners)$/, 'ms-settings:printers', 'Impresoras y escáneres'],
    [/^(date and time|fecha y hora|hora del sistema|zona horaria del sistema)$/, 'ms-settings:dateandtime', 'Fecha y hora'],
    [/^(accounts|cuentas|mi cuenta|account)$/, 'ms-settings:yourinfo', 'Cuentas'],
    [/^(gaming|juegos|modo juego|game mode)$/, 'ms-settings:gaming-gamemode', 'Modo de juego'],
    [/^(accessibility|accesibilidad)$/, 'ms-settings:easeofaccess', 'Accesibilidad'],
    [/^(startup apps|apps de inicio|inicio automatico|programas al inicio)$/, 'ms-settings:startupapps', 'Apps de inicio'],
  ];
  const WEB = [
    [/^(?:youtube|yt)\s+(.+)$/, (x) => `https://www.youtube.com/results?search_query=${encodeURIComponent(x)}`, 'YouTube'],
    [/^(?:maps|mapa|mapas|como llegar a|directions to)\s+(.+)$/, (x) => `https://www.google.com/maps/search/${encodeURIComponent(x)}`, 'Google Maps'],
    [/^(?:wiki|wikipedia)\s+(.+)$/, (x) => `https://es.wikipedia.org/w/index.php?search=${encodeURIComponent(x)}`, 'Wikipedia'],
    [/^(?:traduce|traducir|translate)\s+(.+?)(?:\s+(?:al|a|to)\s+(ingles|english|espanol|spanish|frances|french|portugues|aleman|italiano|japones))?$/, (x, l) => `https://translate.google.com/?sl=auto&tl=${({ ingles: 'en', english: 'en', espanol: 'es', spanish: 'es', frances: 'fr', french: 'fr', portugues: 'pt', aleman: 'de', italiano: 'it', japones: 'ja' })[l] || 'en'}&text=${encodeURIComponent(x)}`, 'Google Translate'],
    [/^(?:github|gh)\s+(.+)$/, (x) => `https://github.com/search?q=${encodeURIComponent(x)}`, 'GitHub'],
    [/^(?:imagenes|images|fotos de)\s+(.+)$/, (x) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(x)}`, 'Imágenes'],
    [/^(?:noticias|news)\s+(.+)$/, (x) => `https://news.google.com/search?q=${encodeURIComponent(x)}&hl=es-419`, 'Noticias'],
    [/^(?:amazon)\s+(.+)$/, (x) => `https://www.amazon.com.mx/s?k=${encodeURIComponent(x)}`, 'Amazon'],
    [/^(?:mercado libre|mercadolibre|ml)\s+(.+)$/, (x) => `https://listado.mercadolibre.com.mx/${encodeURIComponent(x.replace(/\s+/g, '-'))}`, 'Mercado Libre'],
    [/^(?:spotify)\s+(.+)$/, (x) => `https://open.spotify.com/search/${encodeURIComponent(x)}`, 'Spotify'],
  ];
  const rnd = (n) => {
    const c = typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues ? globalThis.crypto : null;
    if (c) { const a = new Uint32Array(1); c.getRandomValues(a); return a[0] % n; }
    return Math.floor(Math.random() * n);
  };
  const b64enc = (t) => (typeof Buffer !== 'undefined' ? Buffer.from(t, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(t))));
  const b64dec = (t) => (typeof Buffer !== 'undefined' ? Buffer.from(t, 'base64').toString('utf8') : decodeURIComponent(escape(atob(t))));
  function isoWeek(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
    return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  }
  // "25/12", "25/12/2027", "navidad", "año nuevo", "mañana", "viernes", "2027-03-01"
  function parseDate(text, now) {
    const base = now ? new Date(now) : new Date();
    const t = norm(text);
    const y = base.getFullYear();
    const fixed = { navidad: [12, 25], christmas: [12, 25], 'ano nuevo': [1, 1], 'new year': [1, 1], 'san valentin': [2, 14], valentines: [2, 14], halloween: [10, 31], 'dia de muertos': [11, 2] };
    for (const [k, [m, d]] of Object.entries(fixed)) if (t === k) { let x = new Date(y, m - 1, d); if (x <= startOfDay(base)) x = new Date(y + 1, m - 1, d); return x; }
    let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = t.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
    if (m) { const yy = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : y; let x = new Date(yy, +m[2] - 1, +m[1]); if (!m[3] && x < startOfDay(base)) x.setFullYear(yy + 1); return x; }
    const w = parseWhen(t, base); if (w) return new Date(w.date + 'T00:00:00');
    return null;
  }
  const dayDiff = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / 86400000);
  const fmtLong = (d) => new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);

  // ---------- 3.2: the web ----------
  const ENGINES = {
    google: ['Google', 'https://www.google.com/search?q='], bing: ['Bing', 'https://www.bing.com/search?q='], duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q='],
    brave: ['Brave', 'https://search.brave.com/search?q='], ecosia: ['Ecosia', 'https://www.ecosia.org/search?q='], startpage: ['Startpage', 'https://www.startpage.com/sp/search?query='],
  };
  const engineOf = (id) => ENGINES[Object.hasOwn(ENGINES, id) ? id : 'google'];
  const engineUrl = (id, q) => engineOf(id)[1] + encodeURIComponent(q);
  // endings that are also file types (.py, .rs, .md, .sh, .zip) need a www. or a path to count as a site
  const TLD = /^(com|org|net|edu|gob|gov|io|dev|app|ai|co|me|tv|info|biz|xyz|site|online|store|shop|blog|cloud|tech|gg|to|fm|ly|link|page|news|wiki|studio|design|games|live|world|mx|es|ar|cl|pe|ve|uy|ec|bo|cr|pa|gt|hn|sv|ni|do|cu|pr|us|uk|ca|br|pt|fr|de|it|nl|be|ch|at|eu|se|no|dk|fi|ie|jp|kr|cn|in|au|nz|ru|ua|tr|il|za)$/i;
  // «github.com/x», «localhost:3000», «https://…» → the full address; '' when it is not one
  function webAddress(text) {
    const t = String(text || '').trim(); if (!t || /\s/.test(t)) return '';
    const ok = (s) => { try { const u = new URL(s); return /^https?:$/.test(u.protocol) && u.hostname && !u.username ? u.href : ''; } catch { return ''; } };
    if (/^https?:\/\//i.test(t)) return ok(t);
    const m = t.match(/^(localhost|\d{1,3}(?:\.\d{1,3}){3}|(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+([a-z]{2,24}))(:\d{1,5})?([/?#].*)?$/iu); if (!m) return '';
    if (m[2]) return TLD.test(m[2]) || /^www\./i.test(t) || (m[4] && m[4].length > 1) ? ok('https://' + t) : '';
    return m[1].split('.').every((n) => !/^\d+$/.test(n) || +n <= 255) ? ok('http://' + t) : ''; // this PC and home devices
  }
  function webCommands(raw, q, push, ctx) {
    const S = ctx.settings || {}, go = (a) => push({ type: 'web', icon: 'globe', sub: 'Navegador', primary: 'Abrir', ...a });
    const target = (t) => { const u = webAddress(t); return u ? [u, `Abrir ${t}`] : [engineUrl(S.searchEngine, t), `Buscar «${t}»`]; };
    const u = webAddress(raw); if (u) push({ key: 'url:' + u, type: 'url', url: u, icon: 'globe', title: `Abrir ${raw.replace(/^https?:\/\//i, '').slice(0, 70)}`, sub: 'Sitio web', primary: 'Abrir', direct: true });
    if (/^(?:abrir? |abre (?:una )?)?(?:ventana privada|ventana de incognito|incognito|modo incognito|navegacion privada|private window)$/.test(q)) go({ key: 'web:private', mode: 'private', icon: 'lock', title: 'Abrir una ventana privada' });
    if (/^(?:abrir navegador|abre el navegador|abrir el navegador|(?:nueva ventana|ventana nueva) del? navegador)$/.test(q)) go({ key: 'web:window', mode: 'window', title: 'Abrir una ventana nueva del navegador' });
    let m = raw.match(/^(?:en privado|privado|inc[oó]gnito)\s+(\S.*)$/i);
    if (m) { const [url, t] = target(m[1]); go({ key: 'web:private:' + url, url, mode: 'private', icon: 'lock', title: `${t} en privado`, sub: 'Ventana privada: no queda en tu historial' }); }
    m = raw.match(/^(?:(?:abre|abrir|busca|buscar)\s+)?(\S.*?)\s+(?:en|con)\s+(\S+)$/i);
    const b = m && (ctx.browsers || []).find((x) => norm(x.name) === norm(m[2]));
    if (b) { const [url, t] = target(m[1]); go({ key: `web:${b.id}:${url}`, url, id: b.id, title: `${t} con ${b.name}` }); }
  }

  function extraCommands(raw, q, push, out, ctx) {
    webCommands(raw, q, push, ctx);
    const now = ctx.now ? new Date(ctx.now) : new Date();
    const ans = (text, sub, icon, copy) => { if (!out.answer) out.answer = { type: 'util', text: String(text), sub, icon: icon || 'spark', copy: copy == null ? String(text) : String(copy) }; };
    const url = (u, title, sub) => push({ key: 'url:' + u, type: 'url', url: u, icon: u.startsWith('ms-settings') ? 'gear' : 'globe', title, sub, primary: 'Abrir', done: title });
    let m;
    if (/^(navegador|navegador predeterminado|usar firefox|firefox predeterminado|default browser)$/.test(q)) push({ key: 'settings:browser', type: 'openSettings', section: 'browser', icon: 'globe', title: 'Navegador de SurfBar', sub: 'Qué navegador usa, marcadores e historial', primary: 'Abrir', direct: true });
    // Windows settings pages
    for (const [re, u, label] of SETTINGS_PAGES) if (re.test(q)) url(u, `Configuración: ${label}`, 'Windows · abre la página de configuración');
    // web shortcuts
    for (const [re, fn, label] of WEB) { const mm = q.match(re); if (mm) url(fn(mm[1], mm[2]), `Buscar «${mm[1]}» en ${label}`, `Web · ${label}`); }
    // random number / coin / dice / uuid / password
    if ((m = q.match(/^(?:random|aleatorio|numero aleatorio|al azar)(?:\s+(?:entre|between|de|from)?\s*(-?\d+)\s*(?:y|and|a|to|-)\s*(-?\d+))?$/))) {
      const lo = m[1] ? Math.min(+m[1], +m[2]) : 1, hi = m[1] ? Math.max(+m[1], +m[2]) : 100;
      ans(lo + rnd(hi - lo + 1), `Número al azar entre ${lo} y ${hi} · escribe de nuevo para otro`, 'spark');
    }
    if (/^(coin|flip a coin|moneda|lanza una moneda|cara o cruz|aguila o sol|volado)$/.test(q)) { const r = rnd(2) ? 'Cara' : 'Cruz'; ans(r, 'Lanzaste una moneda', 'money'); }
    if ((m = q.match(/^(?:dice|dado|dados|tira (?:un|el) dado|roll)(?:\s+(\d+))?$/))) { const n = Math.min(10, +(m[1] || 1)); const r = Array.from({ length: n }, () => 1 + rnd(6)); ans(r.join(' + ') + (n > 1 ? ` = ${r.reduce((a, b) => a + b, 0)}` : ''), `${n === 1 ? 'Un dado' : n + ' dados'} de 6 caras`, 'spark'); }
    if (/^(uuid|guid|genera un uuid)$/.test(q)) { const h = '0123456789abcdef'; let u = ''; for (let i = 0; i < 36; i++) u += [8, 13, 18, 23].includes(i) ? '-' : i === 14 ? '4' : i === 19 ? h[8 + rnd(4)] : h[rnd(16)]; ans(u, 'UUID v4 · Enter para copiar', 'spark'); }
    if ((m = q.match(/^(?:password|contrasena|clave segura|genera una contrasena|genera contrasena)(?:\s+(?:de\s+)?(\d+))?$/))) {
      const n = Math.max(8, Math.min(64, +(m[1] || 16)));
      const cs = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?-_';
      let p = ''; for (let i = 0; i < n; i++) p += cs[rnd(cs.length)];
      ans(p, `Contraseña de ${n} caracteres · Enter para copiar`, 'lock');
    }
    // text tools (keep the user's original casing)
    if ((m = raw.match(/^\s*(?:base64|codifica base64|encode base64|base64 encode)\s+(.+)$/i))) ans(b64enc(m[1]), 'Texto codificado en Base64', 'spark');
    if ((m = raw.match(/^\s*(?:decodifica base64|decode base64|base64 decode)\s+(.+)$/i))) { try { ans(b64dec(m[1].trim()), 'Base64 decodificado', 'spark'); } catch { ans('No es Base64 válido', '', 'x', ''); } }
    if ((m = raw.match(/^\s*(?:mayusculas|mayúsculas|uppercase|upper)\s+(.+)$/i))) ans(m[1].toUpperCase(), 'En mayúsculas', 'spark');
    if ((m = raw.match(/^\s*(?:minusculas|minúsculas|lowercase|lower)\s+(.+)$/i))) ans(m[1].toLowerCase(), 'En minúsculas', 'spark');
    if ((m = raw.match(/^\s*(?:cuenta palabras|contar palabras|count words|word count|palabras)\s*[:]?\s+(.+)$/i))) { const t = m[1].trim(); ans(`${t.split(/\s+/).filter(Boolean).length} palabras`, `${t.length} caracteres (${t.replace(/\s/g, '').length} sin espacios)`, 'note', t.split(/\s+/).filter(Boolean).length); }
    // dates
    if ((m = q.match(/^(?:dias (?:hasta|para|que faltan para)|cuanto falta para|days (?:until|till|to))\s+(.+)$/))) {
      const d = parseDate(m[1], now);
      if (d) { const n = dayDiff(d, now); ans(`${n} ${Math.abs(n) === 1 ? 'día' : 'días'}`, `Hasta el ${fmtLong(d)}`, 'calendar', n); }
    }
    if ((m = q.match(/^(?:hoy|today|fecha|date)?\s*(?:\+|mas|plus|en)\s*(\d+)\s*(dias|days|semanas|weeks|meses|months)$/))) {
      const n = +m[1], d = new Date(now);
      if (/^(dias|days)$/.test(m[2])) d.setDate(d.getDate() + n); else if (/^(semanas|weeks)$/.test(m[2])) d.setDate(d.getDate() + 7 * n); else d.setMonth(d.getMonth() + n);
      ans(fmtLong(d), `Hoy + ${n} ${m[2]}`, 'calendar');
    }
    if (/^(que semana es|week number|numero de semana|semana del ano|en que semana estamos)$/.test(q)) ans(`Semana ${isoWeek(now)}`, `${now.getFullYear()} · semana ISO`, 'calendar', isoWeek(now));
    if (/^(que dia es hoy|fecha de hoy|what day is it|today's date|que fecha es)$/.test(q.replace(/[?¿]/g, ''))) ans(cap(fmtLong(now)), `Semana ${isoWeek(now)}`, 'calendar');
    if ((m = q.match(/^(?:edad|age|cuantos anos tengo si naci el|cuantos anos tiene alguien nacido el)\s+(.+)$/))) {
      const d = parseDate(m[1], new Date(1900, 0, 1)); // allow past dates
      if (d && d < now) { let a = now.getFullYear() - d.getFullYear(); if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) a--; ans(`${a} años`, `Nacido el ${fmtLong(d)}`, 'calendar', a); }
    }
    // money helpers
    if ((m = q.match(/^(?:propina|tip)\s+(?:del?\s+)?(\d+(?:[.,]\d+)?)\s*%?\s*(?:de|of|sobre|on)\s+\$?(\d+(?:[.,]\d+)?)$/))) {
      const pct = +m[1].replace(',', '.'), base = +m[2].replace(',', '.'), tip = base * pct / 100;
      ans(`$${fmtNum(tip, 2)}`, `Propina del ${fmtNum(pct)}% sobre $${fmtNum(base, 2)} · total $${fmtNum(base + tip, 2)}`, 'money', tip.toFixed(2));
    }
    if ((m = q.match(/^(?:divide|dividir|split|repartir)\s+\$?(\d+(?:[.,]\d+)?)\s+(?:entre|en|between|by|among)\s+(\d+)(?:\s+personas|\s+people)?$/))) {
      const tot = +m[1].replace(',', '.'), n = +m[2];
      if (n > 0) ans(`$${fmtNum(tot / n, 2)} c/u`, `$${fmtNum(tot, 2)} entre ${n} personas`, 'money', (tot / n).toFixed(2));
    }
    if ((m = q.match(/^(?:de|from)\s+(-?\d+(?:[.,]\d+)?)\s+(?:a|to)\s+(-?\d+(?:[.,]\d+)?)$/))) {
      const a = +m[1].replace(',', '.'), b = +m[2].replace(',', '.');
      if (a !== 0) { const c = ((b - a) / Math.abs(a)) * 100; ans(`${c >= 0 ? '+' : ''}${fmtNum(c, 2)}%`, `Cambio porcentual de ${fmtNum(a)} a ${fmtNum(b)}`, 'calc', fmtNum(c, 2)); }
    }
    // colors
    if ((m = q.match(/^(?:color\s+)?#([0-9a-f]{6}|[0-9a-f]{3})(?:\s+(?:a|to|en)\s+rgb)?$/)) && /rgb|color/.test(q)) {
      let h = m[1]; if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      const n = parseInt(h, 16); ans(`rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`, `#${h.toUpperCase()}`, 'spark');
    }
    if ((m = q.match(/^rgb\s*\(?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)?(?:\s+(?:a|to|en)\s+hex)?$/))) {
      const v = [m[1], m[2], m[3]].map((x) => clamp(+x, 0, 255));
      ans('#' + v.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase(), `rgb(${v.join(', ')})`, 'spark');
    }
    // network info (filled in asynchronously by the UI)
    if (/^(ip|mi ip|my ip|direccion ip|ip address|cual es mi ip)$/.test(q)) out.answer = out.answer || { type: 'ip', pending: true, icon: 'globe' };
    if (/^(ping|latencia|latency|test de velocidad|prueba de conexion|tengo internet)$/.test(q)) out.answer = out.answer || { type: 'ping', pending: true, icon: 'globe' };
    // power
    const power = [[/^(apagar|apaga la pc|apagar pc|shutdown|shut down|apagar computadora)$/, 'shutdown', 'Apagar la PC'], [/^(reiniciar|reinicia|restart|reboot|reiniciar pc)$/, 'restart', 'Reiniciar la PC'], [/^(suspender|sleep|dormir|suspende|modo suspension)$/, 'sleep', 'Suspender la PC'], [/^(cerrar sesion|sign out|log out|logout|signout)$/, 'signout', 'Cerrar sesión']];
    for (const [re, cmd, title] of power) if (re.test(q)) push({ key: 'power:' + cmd, type: 'power', cmd, icon: 'power', title, sub: 'Energía · te pide confirmación', primary: 'Continuar' });
    // taskbar / tray
    if (/^(mostrar bandeja de windows|barra de windows|mostrar la barra de windows|show taskbar)$/.test(q)) push({ key: 'peek', type: 'peek', icon: 'desktop', title: 'Mostrar la barra de Windows un momento', sub: 'Para ver la bandeja y sus iconos · se oculta sola', primary: 'Mostrar', done: 'Barra de Windows visible' });
    if (/^(importar barra|importar apps|import taskbar|importar ancladas|importar de la barra de windows|copiar apps de la barra)$/.test(q)) push({ key: 'importpins', type: 'importpins', icon: 'pin', title: 'Importar las apps ancladas de la barra de Windows', sub: 'Las agrega al dock sin duplicar', primary: 'Importar' });
    // clipboard
    if (/^(clipboard|portapapeles|historial del portapapeles|clipboard history|lo que copie|copiados)$/.test(q)) push({ key: 'panel:clipboard', type: 'panel', panel: 'clipboard', icon: 'copy', title: 'Historial del portapapeles', sub: 'Lo último que copiaste', primary: 'Abrir' });
    if (/^(limpiar portapapeles|borrar portapapeles|clear clipboard|vaciar portapapeles)$/.test(q)) push({ key: 'clipclear', type: 'clipclear', icon: 'trash', title: 'Vaciar el portapapeles', sub: 'Borra lo copiado y el historial', primary: 'Vaciar', done: 'Portapapeles vacío' });
    // brightness
    if ((m = q.match(/^(?:brillo|brightness)\s+(\d{1,3})\s*%?$/))) { const v = clamp(+m[1], 0, 100); push({ key: 'bri', type: 'brightness', value: v, icon: 'sun', title: `Brillo de la pantalla al ${v}%`, sub: 'Sistema · portátiles y monitores compatibles', primary: 'Aplicar', done: `Brillo ${v}%` }); }
    if (/^(sube|subir|mas|aumenta|raise)\s+(el\s+)?brillo$|^brillo\s+(arriba|\+)$/.test(q)) push({ key: 'bri+', type: 'brightness', step: 10, icon: 'sun', title: 'Subir el brillo', sub: 'Sistema', primary: 'Subir', done: 'Brillo +10' });
    if (/^(baja|bajar|menos|reduce|lower)\s+(el\s+)?brillo$|^brillo\s+(abajo|-)$/.test(q)) push({ key: 'bri-', type: 'brightness', step: -10, icon: 'sun', title: 'Bajar el brillo', sub: 'Sistema', primary: 'Bajar', done: 'Brillo −10' });
    // discounts: "30% de descuento en 500", "500 menos 30%", "30% off 500"
    if ((m = q.match(/^(\d+(?:[.,]\d+)?)\s*%\s*(?:de\s+)?(?:descuento|off|desc)\s+(?:en|a|de|sobre|on)?\s*\$?(\d+(?:[.,]\d+)?)$/)) || (m = q.match(/^\$?(\d+(?:[.,]\d+)?)\s+(?:menos|-|con)\s+(\d+(?:[.,]\d+)?)\s*%(?:\s+(?:de\s+)?descuento)?$/))) {
      let pct, base;
      if (/^\d+(?:[.,]\d+)?\s*%/.test(q)) { pct = +m[1].replace(',', '.'); base = +m[2].replace(',', '.'); } else { base = +m[1].replace(',', '.'); pct = +m[2].replace(',', '.'); }
      const off = base * pct / 100;
      ans(`$${fmtNum(base - off, 2)}`, `${fmtNum(pct)}% de descuento sobre $${fmtNum(base, 2)} · ahorras $${fmtNum(off, 2)}`, 'money', (base - off).toFixed(2));
    }
    // productivity
    if ((m = raw.match(/^\s*(?:tarea|todo|to do|pendiente|agrega tarea|add task|task)[:\s]+(.{2,})$/i))) {
      const when = parseWhen(m[1], ctx.now);
      const words = m[1].trim().split(/\s+/);
      const text = when ? (words.filter((w) => (' ' + when.rest + ' ').includes(' ' + norm(w) + ' ')).join(' ') || m[1].trim()) : m[1].trim();
      const due = when ? when.date : null;
      push({ key: 'todo', type: 'todo', text, due, icon: 'check', title: `Agregar tarea: «${text}»`, sub: due ? `Tareas · para el ${new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(due + 'T12:00:00'))}` : 'Tareas · lista de pendientes', primary: 'Agregar', done: 'Tarea agregada' });
    }
    if (/^(tareas|todos|pendientes|mis tareas|lista de tareas|to do list)$/.test(q)) push({ key: 'panel:todo', type: 'panel', panel: 'todo', icon: 'check', title: 'Ver mis tareas', sub: 'Lista de pendientes', primary: 'Abrir' });
    if (/^(cronometro|stopwatch|inicia cronometro|start stopwatch)$/.test(q)) push({ key: 'sw', type: 'stopwatch', icon: 'timer', title: 'Iniciar cronómetro', sub: 'Se agrega al dock', primary: 'Iniciar', done: 'Cronómetro en marcha' });
    if (/^(agua|tome agua|bebi agua|un vaso de agua|water|drank water|vaso de agua)$/.test(q)) push({ key: 'water', type: 'water', icon: 'drop', title: 'Sumar un vaso de agua', sub: 'Hidratación de hoy', primary: 'Sumar', done: 'Vaso de agua sumado' });
    if (/^(pausa|pausa activa|descanso|break|take a break|descansa la vista)$/.test(q)) push({ key: 'break', type: 'timer', seconds: 300, label: 'Pausa activa', icon: 'coffee', title: 'Pausa activa de 5 min', sub: 'Levántate, estira y mira lejos', primary: 'Iniciar', done: 'Pausa de 5 min' });
    // desktop & system care (1.4)
    if (/^(ordenar escritorio|ordena el escritorio|acomodar escritorio|acomoda el escritorio|organizar escritorio|organiza el escritorio|limpiar escritorio|tidy desktop|organize desktop)$/.test(q)) push({ key: 'panel:desktop:org', type: 'panel', panel: 'desktop', opts: { focus: 'organize' }, icon: 'desktop', title: 'Ordenar el escritorio', sub: 'Agrupa archivos sueltos en carpetas por tipo · se puede deshacer', primary: 'Abrir' });
    if (/^(centrar|centra|centrar escritorio|centra el escritorio|centrar ventanas|centra las ventanas|volver al centro|center desktop)$/.test(q)) push({ key: 'canvascenter', type: 'canvascenter', icon: 'target', title: 'Centrar el escritorio', sub: 'Regresa cada ventana a donde estaba antes de moverte', primary: 'Centrar' });
    if (/^(mapa|mapa del escritorio|escritorio infinito|donde estan mis ventanas|dónde están mis ventanas|desktop map)$/.test(q)) push({ key: 'panel:map', type: 'panel', panel: 'map', icon: 'map', title: 'Mapa del escritorio', sub: 'Mira dónde quedó cada ventana · clic para traerla', primary: 'Abrir' });
    if (/^(deshacer orden|deshacer ordenar|deshacer ordenar escritorio|undo desktop)$/.test(q)) push({ key: 'deskundo', type: 'deskundo', icon: 'undo', title: 'Deshacer el orden del escritorio', sub: 'Devuelve los archivos a su lugar', primary: 'Deshacer' });
    if (/^(fondo animado|fondos animados|fondo de surfbar|wallpaper|live wallpaper|escritorio|personalizar escritorio|iconos del escritorio|iconos|tamano de iconos|iconos grandes|iconos pequenos|iconos medianos|cuadricula|organizar iconos|zonas|zona)$/.test(q)) push({ key: 'panel:desktop', type: 'panel', panel: 'desktop', icon: 'desktop', title: 'Escritorio: iconos, orden y fondo animado', sub: 'Tamaño de iconos, cuadrícula, ordenar, zonas y fondo animado', primary: 'Abrir' });
    if ((m = q.match(/^(?:fondo|wallpaper)\s+(olas|waves|aurora|particulas|particles|degradado|gradient|nieve|snow|montanas|mountains|estrellas|stars)$/))) { const st = { nieve: 'snow', snow: 'snow', montanas: 'mountains', mountains: 'mountains', estrellas: 'stars', stars: 'stars', olas: 'waves', waves: 'waves', aurora: 'aurora', particulas: 'particles', particles: 'particles', degradado: 'gradient', gradient: 'gradient' }[m[1]]; push({ key: 'wp:' + st, type: 'wallpaper', style: st, enabled: true, icon: 'desktop', title: `Fondo animado: ${m[1]}`, sub: 'Detrás de los iconos del escritorio', primary: 'Aplicar', done: 'Fondo animado activado' }); }
    // gallery: «galería», «otro fondo», «fondo dunas de noche»
    const gal = typeof SurfGallery === 'object' && SurfGallery ? SurfGallery.LIST : [];
    if (/^(galeria|galeria de fondos|fondos|mis fondos|fondos minimalistas)$/.test(q)) push({ key: 'gallery', type: 'openSettings', section: 'look', focus: 'gallery', icon: 'image', title: 'Galería de fondos', sub: '35 fondos minimalistas y tus propias imágenes', primary: 'Abrir' });
    if (gal.length && /^(otro fondo|cambia el fondo|cambiar fondo|fondo aleatorio|fondo al azar|sorprendeme con un fondo)$/.test(q)) push({ key: 'gallery:rand', type: 'wallpaper', style: 'gallery', pic: randomPic(gal), enabled: true, icon: 'image', title: 'Poner otro fondo de la galería', sub: 'Uno al azar · tu fondo de Windows no cambia', primary: 'Poner', done: 'Fondo nuevo' });
    if ((m = q.match(/^fondo\s+(.{3,})$/))) gal.filter((x) => norm(x.name).startsWith(m[1])).slice(0, 4).forEach((x) => push({ key: 'gallery:' + x.id, type: 'wallpaper', style: 'gallery', pic: 'art:' + x.id, enabled: true, icon: 'image', title: `Fondo «${x.name}»`, sub: 'Galería de SurfBar', primary: 'Poner', done: `Fondo «${x.name}»` }));
    if (/^(quitar fondo animado|desactivar fondo animado|fondo normal|sin fondo animado)$/.test(q)) push({ key: 'wp:off', type: 'wallpaper', enabled: false, icon: 'desktop', title: 'Quitar el fondo animado', sub: 'Vuelve tu fondo de pantalla normal', primary: 'Quitar', done: 'Fondo animado desactivado' });
    if (/^(letra|letras|la letra|letra de (la|esta) cancion|lyrics|karaoke)$/.test(q)) push({ key: 'panel:lyrics', type: 'panel', panel: 'media', opts: { tab: 'lyrics' }, icon: 'music', title: 'Letra de la canción', sub: 'Sigue lo que está sonando', primary: 'Abrir' });
    if (q === 'modo turbo') push({ key: 'panel:optimize:surf', type: 'panel', panel: 'optimize', opts: { tab: 'surf' }, icon: 'bolt', title: 'Modo turbo', sub: 'Rendimiento de SurfBar', primary: 'Abrir' });
    if (/^(limpiar|limpieza|limpiar pc|limpia la pc|optimizar|optimiza|acelerar|acelerar pc|acelera la pc|mantenimiento|optimizar pc|liberar espacio|archivos temporales|borrar temporales)$/.test(q)) push({ key: 'panel:optimize', type: 'panel', panel: 'optimize', opts: { tab: /^optimiz/.test(q) ? 'summary' : 'clean' }, icon: 'spark', title: 'Optimizar: limpieza y rendimiento', sub: 'Temporales, apps al iniciar, procesos, energía', primary: 'Abrir' });
    if (/^(procesos|procesos pesados|que consume memoria|que esta lento|que consume|administrador de procesos)$/.test(q)) push({ key: 'panel:optimize:procs', type: 'panel', panel: 'optimize', opts: { tab: 'procs' }, icon: 'chip', title: 'Procesos que más memoria usan', sub: 'Cierra lo que no necesites', primary: 'Abrir' });
    if (/^(apps al iniciar|programas al inicio|apps de inicio|que abre al iniciar|inicio de windows)$/.test(q)) push({ key: 'panel:optimize:startup', type: 'panel', panel: 'optimize', opts: { tab: 'startup' }, icon: 'power', title: 'Apps que abren al iniciar Windows', sub: 'Desactívalas para arrancar más rápido', primary: 'Abrir' });
    if ((m = q.match(/^(?:modo |plan )?(alto rendimiento|rendimiento maximo|equilibrado|ahorro de energia|economizador)$/))) { const key = /alto|maximo/.test(m[1]) ? 'high' : /equilibrado/.test(m[1]) ? 'balanced' : 'saver'; push({ key: 'plan:' + key, type: 'powerplan', plan: key, icon: 'bolt', title: `Plan de energía: ${m[1]}`, sub: 'Windows · se puede cambiar cuando quieras', primary: 'Aplicar', done: `Plan: ${m[1]}` }); }
    // 1.6: what the Windows taskbar gave and SurfBar didn't
    const panel = (key, panelName, opts, icon, title, sub) => push({ key, type: 'panel', panel: panelName, opts, icon, title, sub, primary: 'Abrir', direct: true });
    // 3.3
    if (/^(centro de control|control center|controles|panel de control rapido)$/.test(q)) panel('panel:control', 'toggles', {}, 'toggle', 'Centro de control', 'Música, volumen, brillo, temporizador e interruptores');
    if (/^(calculadora|calculator|calc)$/.test(q)) panel('panel:calc', 'calc', {}, 'calc', 'Abrir la calculadora', 'En el dock, con teclado');
    if (/^(ecualizador|equalizer|eq|graves|agudos)$/.test(q)) panel('panel:eq', 'media', { tab: 'eq' }, 'wave', 'Ecualizador de Liquid', '10 bandas y 8 estilos');
    const ICONS = [['glass', 'de vidrio', /^(iconos de (vidrio|cristal)|iconos transparentes|glass icons)$/], ['tint', 'teñidos', /^(iconos (tenidos|de color|del color de acento)|tinted icons)$/], ['dark', 'oscuros', /^(iconos oscuros|dark icons)$/], ['normal', 'normales', /^(iconos (normales|originales)|normal icons)$/]];
    for (const [v, l, re] of ICONS) if (re.test(q)) push({ key: 'icons:' + v, type: 'setting', setting: 'iconStyle', value: v, icon: 'icons', title: `Iconos ${l} en el dock`, sub: 'Acción · apariencia', done: `Iconos ${l}`, primary: 'Aplicar', direct: true });
    if (/^(dispositivos|devices|mis dispositivos|hardware|ver dispositivos|equipo conectado|que tengo conectado)$/.test(q)) panel('panel:devices', 'devices', null, 'chip', 'Dispositivos de esta PC', 'Bluetooth, sonido, gráficos, impresoras, USB y problemas');
    if (/^(administrador de dispositivos|device manager|devmgmt|drivers|controladores|ver drivers|ver controladores)$/.test(q)) { panel('panel:devices:all', 'devices', { tab: 'all' }, 'chip', 'Todos los dispositivos y sus controladores', 'Como el Administrador de dispositivos, con detalles'); push({ key: 'sys:devmgmt', type: 'system', cmd: 'devmgmt', icon: 'gear', title: 'Abrir el Administrador de dispositivos', sub: 'Windows', primary: 'Abrir', done: 'Administrador de dispositivos' }); }
    if (/^(dispositivos con problemas|problemas de hardware|drivers con error|controladores con error|algo no funciona|dispositivo no funciona)$/.test(q)) panel('panel:devices:problems', 'devices', { tab: 'all', problems: true }, 'chip', 'Dispositivos con problemas', 'Los que Windows marca con error y por qué');
    if (/^(panel (de )?(control )?(de )?nvidia|nvidia( control panel| panel| app)?|geforce|geforce experience|panel de amd|amd|radeon|adrenalin|amd software|intel graphics|graficos intel|panel de graficos|tarjeta de video|tarjeta grafica|gpu|graficos|drivers de video)$/.test(q)) panel('panel:devices:gpu', 'devices', { tab: 'gpu' }, 'chip', 'Gráficos: tarjeta de video y su panel de control', 'NVIDIA, AMD o Intel · driver y memoria');
    if (/^(dispositivos bluetooth|mis dispositivos bluetooth|mis audifonos|audifonos|auriculares|bateria (de los )?(audifonos|auriculares|mouse|control)|emparejar|conectar audifonos|conectar bluetooth)$/.test(q)) panel('panel:devices:bt', 'devices', { tab: 'bt' }, 'bluetooth', 'Dispositivos Bluetooth', 'Conectados, emparejados y su batería');
    if (/^(sonido|mezclador|mezclador de volumen|volume mixer|mixer|volumen por app|volumen de apps|salida de audio|cambiar salida de audio|cambiar audifonos|cambiar bocinas|altavoces|bocinas|microfonos?|cambiar microfono|entrada de audio|audio output)$/.test(q)) panel('panel:sound', 'sound', null, 'vol', 'Sonido: salida, micrófono y volumen por app', 'Como el mezclador de Windows');
    if (/^(impresoras?|printers?|imprimir|cola de impresion|impresora predeterminada)$/.test(q)) panel('panel:devices:print', 'devices', { tab: 'print' }, 'chip', 'Impresoras', 'Predeterminada, cola de impresión');
    if (/^(wifi|wi-fi|redes|redes wifi|redes wi-fi|conectar wifi|conectar a wifi|conectarme a wifi|red|internet|mi conexion|conexion|estoy conectado)$/.test(q)) panel('panel:network', 'network', null, 'wifi', 'Red e internet', 'Conexión actual, redes Wi-Fi y tu IP');
    if (/^(bandeja|bandeja del sistema|iconos ocultos|system tray|tray|iconos de la bandeja)$/.test(q)) panel('panel:tray', 'tray', null, 'chevronUp', 'Bandeja del sistema', 'Iconos de NVIDIA, Discord, Steam y otras apps');
    const winCmds = [
      [/^(proyectar|project|win p|win\+p|segunda pantalla|duplicar pantalla|extender pantalla|conectar proyector)$/, 'project', 'Proyectar: duplicar o extender pantalla', 'desktop'],
      [/^(vista de tareas|task view|win tab|win\+tab|todas las ventanas)$/, 'taskView', 'Vista de tareas', 'icons'],
      [/^(notificaciones|centro de notificaciones|notifications|notification center|win n)$/, 'notifications', 'Centro de notificaciones de Windows', 'spark'],
      [/^(configuracion rapida|quick settings|acciones rapidas|win a)$/, 'quickSettings', 'Configuración rápida de Windows', 'toggle'],
      [/^(transmitir|cast|transmitir pantalla|miracast|win k)$/, 'cast', 'Transmitir a una pantalla inalámbrica', 'desktop'],
      [/^(emoji|emojis|emoticones|panel de emojis)$/, 'emoji', 'Panel de emojis', 'spark'],
      [/^(historial de windows|portapapeles de windows|win v)$/, 'winClipboard', 'Portapapeles de Windows', 'copy'],
      [/^(widgets de windows|win w)$/, 'widgets', 'Widgets de Windows', 'icons'],
      [/^(nuevo escritorio|nuevo escritorio virtual|new desktop|crear escritorio)$/, 'newDesktop', 'Nuevo escritorio virtual', 'desktop'],
      [/^(siguiente escritorio|escritorio siguiente|next desktop)$/, 'nextDesktop', 'Siguiente escritorio virtual', 'desktop'],
      [/^(escritorio anterior|previous desktop|prev desktop)$/, 'prevDesktop', 'Escritorio virtual anterior', 'desktop'],
      [/^(cerrar escritorio|cerrar escritorio virtual|close desktop)$/, 'closeDesktop', 'Cerrar este escritorio virtual', 'desktop'],
      [/^(teclado en pantalla|teclado virtual|on screen keyboard|osk)$/, 'osk', 'Teclado en pantalla', 'spark'],
      [/^(panel de control clasico|control panel|panel de control)$/, 'controlPanel', 'Panel de control', 'gear'],
      [/^(panel de sonido|sonido clasico|mmsys|dispositivos de sonido)$/, 'soundPanel', 'Panel de sonido clásico', 'vol'],
      [/^(conexiones de red|adaptadores de red|ncpa|network connections)$/, 'netConnections', 'Conexiones de red', 'wifi'],
      [/^(quitar hardware|quitar hardware de forma segura|safely remove)$/, 'safeRemove', 'Quitar hardware de forma segura', 'usb'],
      [/^(dxdiag|diagnostico de directx|directx)$/, 'dxdiag', 'Herramienta de diagnóstico de DirectX', 'chip'],
      [/^(informacion del sistema|msinfo|msinfo32|specs|especificaciones|mi pc|caracteristicas de mi pc)$/, 'msinfo', 'Información del sistema', 'chip'],
      [/^(terminal|cmd|powershell|consola|simbolo del sistema)$/, 'terminal', 'Terminal', 'spark'],
    ];
    for (const [re, cmd, title, icon] of winCmds) if (re.test(q)) push({ key: `sys:${cmd}`, type: 'system', cmd, icon, title, sub: 'Windows', primary: 'Abrir', done: title });
    if (/^(expulsar|expulsar usb|sacar usb|eject|quitar usb|expulsar memoria)$/.test(q)) push({ key: 'panel:usb', type: 'panel', panel: 'usb', icon: 'usb', title: 'Expulsar una memoria USB', sub: 'Quitar hardware de forma segura', primary: 'Abrir' });
    if (/^(actualizar|actualizar surfbar|actualiza surfbar|update|update surfbar|buscar actualizaciones|nueva version|actualizacion de surfbar|hay actualizaciones)$/.test(q)) push({ key: 'panel:update', type: 'panel', panel: 'update', icon: 'import', title: 'Actualizar SurfBar', sub: 'Busca, descarga e instala la versión nueva', primary: 'Abrir' });
    if (/^(ayuda|help|que puedes hacer|comandos|commands|funciones|que sabes hacer|\?)$/.test(q)) push({ key: 'help', type: 'panel', panel: 'help', icon: 'spark', title: 'Todo lo que puedes pedirle a SurfBar', sub: 'Más de 100 comandos con ejemplos', primary: 'Ver' });
    moreCommands(raw, q, push, ans, now);
    profileCommands(raw, q, push, (ctx && ctx.settings) || {});
    deskCommands(raw, q, push);
    const osx = typeof SurfOS !== 'undefined' ? SurfOS : typeof require === 'function' ? require('./os.js') : null; // 3.0: Archivos, ventanas y sistemas
    if (osx) osx.commands(raw, q, push, ctx || {});
  }

  // ---------- 1.5: desktop gadgets + more answers ----------
  const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  function toRoman(n) { if (!(n >= 1 && n <= 3999) || n % 1) return null; let s = ''; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return s; }
  function fromRoman(s) {
    const t = String(s).toUpperCase(); if (!/^[MDCLXVI]+$/.test(t)) return null;
    let n = 0, i = 0; for (const [v, r] of ROMAN) while (t.startsWith(r, i)) { n += v; i += r.length; }
    return i === t.length && toRoman(n) === t ? n : null;
  }
  function factorize(n) { const f = []; let x = n; for (let p = 2; p * p <= x; p++) while (x % p === 0) { f.push(p); x /= p; } if (x > 1) f.push(x); return f; }
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  const numList = (s) => (String(s).match(/-?\d+(?:[.,]\d+)?/g) || []).map((x) => parseFloat(x.replace(',', '.')));
  const LOREM = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.';
  const toMin = (h, m) => (+h) * 60 + (+m || 0);
  const fmtHM = (min) => { const s = min < 0 ? '−' : ''; min = Math.abs(min); return `${s}${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`; };

  // Which player the dock, the panel and the gadget show: Liquid when it plays (or was the last thing used),
  // otherwise whatever Windows reports. With nothing at all, Liquid is ready to start.
  function pickPlayer(L, M, enabled) {
    const sys = M && M.title && !/surfbar/i.test(String(M.app || '')) ? M : null;
    const liq = enabled !== false && L && L.track ? L : null;
    if (liq && liq.playing) return 'liquid';
    if (sys && sys.playing) return 'system';
    if (liq) return 'liquid';
    if (sys) return 'system';
    return enabled !== false ? 'liquid' : 'none';
  }

  // "tema de escritorio panel", "escritorio mínimo", "temas de escritorio"; "uso de claude".
  function deskCommands(raw, q, push) {
    let m;
    if ((m = q.match(/^(?:tema(?: de escritorio)?|escritorio|pon el escritorio|acomoda el escritorio(?: como)?)\s+(.+)$/))) {
      const k = matchDeskTheme(m[1]);
      if (k) push({ key: `desk:${k}`, type: 'deskTheme', theme: k, icon: 'desktop', title: `Tema de escritorio «${DESK_THEMES[k].label}»`, sub: `Gadgets · ${DESK_THEMES[k].desc}. Puedes deshacerlo`, primary: 'Aplicar', done: `Escritorio «${DESK_THEMES[k].label}»` });
    }
    if (/^(temas de escritorio|temas del escritorio|desktop themes|presets de gadgets)$/.test(q)) push({ key: 'panel:deskthemes', type: 'panel', panel: 'settings', opts: { tab: 'gadgets' }, icon: 'desktop', title: 'Temas de escritorio', sub: Object.values(DESK_THEMES).map((t) => t.label).join(' · '), primary: 'Ver' });
    if (/^(uso de claude|claude code|tokens de claude|cuanto claude|claude usage|uso de ia)$/.test(q)) push({ key: 'panel:claude', type: 'panel', panel: 'claude', icon: 'spark', title: 'Tu uso de Claude Code', sub: 'Tokens de hoy, últimas 5 horas y la semana · leído de tu PC', primary: 'Ver' });
  }

  // "guarda perfil trabajo", "perfil trabajo" (or just "trabajo"), "borra perfil trabajo", "perfiles".
  function profileCommands(raw, q, push, S) {
    const profiles = Array.isArray(S.profiles) ? S.profiles : [];
    let pm;
    if ((pm = raw.match(/^\s*(?:guarda|guardar|crea|crear|nuevo)\s+(?:el\s+|un\s+)?perfil\s+(?:como\s+)?(.+)$/i)) && profileName(pm[1])) {
      const nm = profileName(pm[1]); const exists = !!findProfile(profiles, nm) && norm(findProfile(profiles, nm).name) === norm(nm);
      push({ key: `profile:save:${norm(nm)}`, type: 'profileSave', name: nm, icon: 'spark', title: `${exists ? 'Actualizar' : 'Guardar'} el perfil «${nm}»`, sub: 'Perfil · colores, barra, widgets y fondo de ahora', primary: 'Guardar', done: `Perfil «${nm}» guardado` });
    } else if ((pm = raw.match(/^\s*(?:borra|borrar|elimina|eliminar|quita|quitar)\s+(?:el\s+)?perfil\s+(.+)$/i))) {
      const p = findProfile(profiles, pm[1]);
      if (p) push({ key: `profile:del:${norm(p.name)}`, type: 'profileDelete', name: p.name, icon: 'trash', title: `Borrar el perfil «${p.name}»`, sub: 'Perfil · no cambia cómo se ve SurfBar ahora', primary: 'Borrar', done: `Perfil «${p.name}» borrado` });
    } else if ((pm = raw.match(/^\s*(?:perfil|usa el perfil|usar el perfil|usar perfil|cambia al perfil|modo perfil)\s+(.+)$/i))) {
      const p = findProfile(profiles, pm[1]);
      if (p) push({ key: `profile:use:${norm(p.name)}`, type: 'profileApply', name: p.name, icon: 'spark', title: `Usar el perfil «${p.name}»`, sub: 'Perfil · cambia colores, barra, widgets y fondo', primary: 'Usar', done: `Perfil «${p.name}»` });
      else if (profileName(pm[1])) push({ key: 'profile:new', type: 'profileSave', name: profileName(pm[1]), icon: 'spark', title: `Guardar cómo se ve ahora como «${profileName(pm[1])}»`, sub: 'Perfil · ese perfil aún no existe', primary: 'Guardar', done: 'Perfil guardado' });
    }
    if (/^(mis temas|temas guardados|perfiles|mis perfiles|profiles)$/.test(q)) push({ key: 'panel:profiles', type: 'panel', panel: 'settings', opts: { tab: 'look', focus: 'profiles' }, icon: 'spark', title: 'Mis temas guardados', sub: profiles.length ? profiles.map((p) => p.name).join(' · ') : 'Aún no tienes perfiles: escribe «guarda perfil trabajo»', primary: 'Abrir' });
    else if (profiles.length && q.length >= 3) for (const p of profiles) if (norm(p.name) === q) push({ key: `profile:use:${norm(p.name)}`, type: 'profileApply', name: p.name, icon: 'spark', title: `Usar el perfil «${p.name}»`, sub: 'Perfil', primary: 'Usar', done: `Perfil «${p.name}»` });
  
  }

  function moreCommands(raw, q, push, ans, now) {
    let m;
    // Liquid: "liquid", "liquid tame impala", "escucha bad bunny", "pon after dark en liquid", "musica aleatoria"
    if (/^(liquid|liquid bullet|abre liquid|abrir liquid|mi musica|playlists|mis playlists)$/.test(q)) push({ key: 'panel:liquid', type: 'panel', panel: 'media', icon: 'music', title: 'Liquid', sub: 'Tu música: playlists, búsqueda y cola', primary: 'Abrir' });
    if (/^(conecta(r)?( mi)? (cuenta de )?liquid|cuenta de liquid|mi cuenta de liquid|iniciar sesion en liquid|inicia sesion en liquid|login liquid|entrar a liquid)$/.test(q)) push({ key: 'liquid:connect', type: 'liquidAccount', op: 'connect', icon: 'liquid', title: 'Conectar tu cuenta de Liquid', sub: 'Tus favoritas, tus playlists y lo que escuchaste, en SurfBar', primary: 'Conectar' });
    if (/^(sincroniza(r)?( mi)? liquid|sincroniza(r)? (la )?cuenta de liquid|actualiza(r)? liquid)$/.test(q)) push({ key: 'liquid:sync', type: 'liquidAccount', op: 'sync', icon: 'liquid', title: 'Sincronizar tu cuenta de Liquid', sub: 'Trae tus favoritas y playlists más recientes', primary: 'Sincronizar' });
    if (/^(me gusta( esta cancion)?|agrega(r)? a favoritas|guarda(r)? esta cancion)$/.test(q)) push({ key: 'liquid:fav', type: 'liquid', fav: true, icon: 'heart', title: 'Guardar esta canción en tus favoritas', sub: 'Se guarda en tu cuenta de Liquid', primary: 'Guardar' });
    if (/^(ya no me gusta( esta cancion)?|quita(r)? de favoritas)$/.test(q)) push({ key: 'liquid:unfav', type: 'liquid', fav: false, icon: 'heart', title: 'Quitar esta canción de tus favoritas', sub: 'Se quita de tu cuenta de Liquid', primary: 'Quitar' });
    if (/^(sigue|seguir|continua(r)?|abre(la)?) en (la pagina de )?liquid$/.test(q)) push({ key: 'liquid:here', type: 'liquid', here: true, icon: 'external', title: 'Seguir esta canción en la página de Liquid', sub: 'Se abre en el mismo segundo y aquí se pausa', primary: 'Abrir' });
    if (/^(liquid aleatorio|mezcla|mezcla de liquid|musica aleatoria|pon algo de musica|ponme musica|ponme algo|sorprendeme)$/.test(q)) push({ key: 'liquid:mix', type: 'liquid', mix: true, icon: 'music', title: 'Mezcla aleatoria de Liquid', sub: 'Liquid · 100 canciones al azar', done: 'Sonando una mezcla de Liquid', primary: 'Reproducir' });
    if ((m = q.match(/^(?:liquid|escucha(?:r)?|reproduce|reproducir|play|pon(?:er|me)?)\s+(.+?)\s+en\s+liquid$/)) || (m = q.match(/^(?:liquid|escucha(?:r)?|reproduce|reproducir)\s+(.+)$/))) {
      const what = m[1].trim();
      if (what.length >= 2 && !/^(la\s+)?(musica|cancion|algo)$/.test(what)) push({ key: 'liquid:' + what, type: 'liquid', query: what, icon: 'music', title: `Reproducir «${what}» en Liquid`, sub: 'Liquid · busca y pone la mejor coincidencia', primary: 'Reproducir' });
    }
    // gadgets: "gadget reloj", "agrega una nota al escritorio", "gadgets", "oculta los gadgets"
    if (/^(gadgets|gadgets de escritorio|mis gadgets|widgets de escritorio|desktop gadgets)$/.test(q)) push({ key: 'panel:gadgets', type: 'openSettings', section: 'gadgets', icon: 'widget', title: 'Gadgets de escritorio', sub: 'Relojes, notas, clima, monitor y más sobre tu escritorio', primary: 'Abrir' });
    if (/^(oculta|ocultar|esconde|esconder|hide)\s+(los\s+)?gadgets$/.test(q)) push({ key: 'gadgets:hide', type: 'gadgets', visible: false, icon: 'widget', title: 'Ocultar los gadgets del escritorio', sub: 'Ctrl+Alt+G los vuelve a mostrar', primary: 'Ocultar', done: 'Gadgets ocultos' });
    if (/^(muestra|mostrar|ensena|show)\s+(los\s+)?gadgets$/.test(q)) push({ key: 'gadgets:show', type: 'gadgets', visible: true, icon: 'widget', title: 'Mostrar los gadgets del escritorio', sub: 'Gadgets de escritorio', primary: 'Mostrar', done: 'Gadgets visibles' });
    if (/^(quita|quitar|borra|borrar|elimina|eliminar|remove)\s+(todos\s+)?(los\s+)?gadgets$/.test(q)) push({ key: 'gadgets:clear', type: 'gadgets', clear: true, icon: 'trash', title: 'Quitar todos los gadgets del escritorio', sub: 'Se pueden volver a agregar desde Ajustes', primary: 'Quitar', done: 'Gadgets quitados' });
    if ((m = q.match(/^(?:gadget|agrega(?:r)?(?:\s+(?:un|una|el|la))?\s+gadget(?:\s+de)?)\s+(.+?)(?:\s+(?:en|al)\s+(?:el\s+)?escritorio)?$/)) || (m = q.match(/^(?:agrega(?:r)?|pon(?:er)?|anade|anadir)\s+(?:(?:un|una|el|la)\s+)?(.+?)\s+(?:en|al)\s+(?:el\s+)?escritorio$/))) {
      const gm = matchWord(m[1].replace(/^(de|del|un|una)\s+/, ''), GADGETS);
      if (gm && gm.score >= 0.6) push({ key: 'gadget:' + gm.key, type: 'gadget', gadget: gm.key, icon: 'widget', title: `Poner ${GADGETS[gm.key].label} en el escritorio`, sub: `Gadget · ${GADGETS[gm.key].desc}`, primary: 'Poner', done: `${GADGETS[gm.key].label} en el escritorio` });
    }
    if ((m = raw.match(/^\s*(?:post[- ]?it|nota adhesiva|sticky)[:\s]+(.{1,500})$/i))) push({ key: 'gadget:note:text', type: 'gadget', gadget: 'note', opts: { text: m[1].trim() }, icon: 'note', title: `Pegar en el escritorio: «${m[1].trim().slice(0, 40)}»`, sub: 'Gadget · nota adhesiva', primary: 'Pegar', done: 'Nota en el escritorio' });
    // number bases: "255 a hex", "0xff a decimal", "binario 10", "1010 binario a decimal"
    if ((m = q.match(/^(\d+)\s+(?:a|en|to|in)\s+(hex|hexadecimal|binario|binary|bin|octal|oct)$/)) || (m = q.match(/^(hex|hexadecimal|binario|binary|bin|octal|oct)\s+(?:de\s+)?(\d+)$/))) {
      const n = /^\d+$/.test(m[1]) ? +m[1] : +m[2], base = /^\d+$/.test(m[1]) ? m[2] : m[1];
      const b = /^h/.test(base) ? 16 : /^b/.test(base) ? 2 : 8;
      if (Number.isSafeInteger(n)) { const s = n.toString(b).toUpperCase(); ans((b === 16 ? '0x' : b === 2 ? '0b' : '0o') + s, `${n} en base ${b}`, 'calc', s); }
    }
    if ((m = q.match(/^0x([0-9a-f]+)(?:\s+(?:a|en|to)\s+(?:decimal|dec))?$/)) || (m = q.match(/^([0-9a-f]+)\s+hex(?:adecimal)?\s+(?:a|en|to)\s+(?:decimal|dec)$/))) ans(parseInt(m[1], 16), `0x${m[1].toUpperCase()} en decimal`, 'calc');
    if ((m = q.match(/^0b([01]+)(?:\s+(?:a|en|to)\s+(?:decimal|dec))?$/)) || (m = q.match(/^([01]+)\s+(?:binario|binary|bin)\s+(?:a|en|to)\s+(?:decimal|dec)$/))) ans(parseInt(m[1], 2), `${m[1]} en binario = decimal`, 'calc');
    // roman numerals
    if ((m = q.match(/^(\d{1,4})\s+(?:a|en|to)\s+romano(?:s)?$/)) || (m = q.match(/^(?:romano|roman)\s+(\d{1,4})$/))) { const r = toRoman(+m[1]); if (r) ans(r, `${m[1]} en números romanos`, 'spark'); }
    if ((m = raw.match(/^\s*([MDCLXVI]{2,})\s*$/)) || (m = raw.match(/^\s*(?:romano|roman)\s+([MDCLXVImdclxvi]+)\s*$/i)) || (m = raw.match(/^\s*([MDCLXVImdclxvi]+)\s+(?:a|en|to)\s+(?:numero|number|decimal|arabigo)s?\s*$/i))) { const n = fromRoman(m[1]); if (n) ans(n, `${m[1].toUpperCase()} en números arábigos`, 'spark'); }
    // primes / factors / gcd / lcm
    if ((m = q.match(/^(?:es primo|is prime|primo)\s+(\d{1,15})$/)) || (m = q.match(/^(\d{1,15})\s+(?:es primo|is prime)$/))) { const n = +m[1]; const f = factorize(n); ans(n > 1 && f.length === 1 ? 'Sí, es primo' : 'No es primo', n > 1 ? `${n} = ${f.join(' × ')}` : `${n} no es primo`, 'calc', f.join(' × ')); }
    if ((m = q.match(/^(?:factoriza|factorizar|factores de|factores primos de|factor)\s+(\d{2,15})$/))) ans(factorize(+m[1]).join(' × '), `Factores primos de ${m[1]}`, 'calc');
    if ((m = q.match(/^(?:mcd|gcd|maximo comun divisor(?: de)?)\s+(.+)$/))) { const l = numList(m[1]).map(Math.round); if (l.length >= 2) ans(l.reduce(gcd), `Máximo común divisor de ${l.join(', ')}`, 'calc'); }
    if ((m = q.match(/^(?:mcm|lcm|minimo comun multiplo(?: de)?)\s+(.+)$/))) { const l = numList(m[1]).map(Math.round).filter((x) => x); if (l.length >= 2) ans(l.reduce((a, b) => Math.abs(a * b) / gcd(a, b)), `Mínimo común múltiplo de ${l.join(', ')}`, 'calc'); }
    // statistics: "promedio 4 8 15", "suma 3, 4, 5", "mediana ..."
    if ((m = q.match(/^(promedio|media|average|avg|suma|sum|mediana|median|maximo|max|minimo|min)\s+(?:de\s+)?(.+)$/))) {
      const l = numList(m[2]);
      if (l.length >= 2) {
        const k = m[1], sum = l.reduce((a, b) => a + b, 0), s = l.slice().sort((a, b) => a - b);
        const med = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
        const [v, label] = /^(suma|sum)$/.test(k) ? [sum, 'Suma'] : /^(mediana|median)$/.test(k) ? [med, 'Mediana'] : /^(maximo|max)$/.test(k) ? [s[s.length - 1], 'Máximo'] : /^(minimo|min)$/.test(k) ? [s[0], 'Mínimo'] : [sum / l.length, 'Promedio'];
        ans(fmtNum(v, 4), `${label} de ${l.length} números · suma ${fmtNum(sum, 4)} · promedio ${fmtNum(sum / l.length, 4)}`, 'calc', v);
      }
    }
    // health: "imc 70 1.75", "imc 70kg 175cm"
    if ((m = q.match(/^(?:imc|bmi|indice de masa corporal)\s+(\d+(?:[.,]\d+)?)\s*(?:kg)?\s+(\d+(?:[.,]\d+)?)\s*(m|cm)?$/))) {
      const kg = +m[1].replace(',', '.'); let h = +m[2].replace(',', '.'); if (m[3] === 'cm' || h > 3) h /= 100;
      if (kg > 0 && h > 0.5) { const v = kg / (h * h); const cat = v < 18.5 ? 'bajo peso' : v < 25 ? 'peso saludable' : v < 30 ? 'sobrepeso' : 'obesidad'; ans(fmtNum(v, 1), `IMC con ${fmtNum(kg)} kg y ${fmtNum(h, 2)} m · ${cat} (referencia OMS)`, 'spark'); }
    }
    // loans: "prestamo 100000 12% 24 meses" -> monthly payment
    if ((m = q.match(/^(?:prestamo|credito|loan|mensualidad|hipoteca)\s+\$?(\d+(?:[.,]\d+)?)\s+(?:al\s+)?(\d+(?:[.,]\d+)?)\s*%(?:\s+anual)?\s+(?:a\s+)?(\d+)\s*(meses|months|anos|years)?$/))) {
      const P = +m[1].replace(',', '.'), r = +m[2].replace(',', '.') / 100 / 12, n = +m[3] * (/^(anos|years)$/.test(m[4] || '') ? 12 : 1);
      if (n > 0) { const pay = r ? (P * r) / (1 - Math.pow(1 + r, -n)) : P / n; ans(`$${fmtNum(pay, 2)} al mes`, `${n} pagos · total $${fmtNum(pay * n, 2)} · intereses $${fmtNum(pay * n - P, 2)}`, 'money', pay.toFixed(2)); }
    }
    if ((m = q.match(/^(?:interes compuesto|compound interest|inversion|invertir)\s+\$?(\d+(?:[.,]\d+)?)\s+(?:al\s+)?(\d+(?:[.,]\d+)?)\s*%(?:\s+anual)?\s+(?:a|por|durante)?\s*(\d+)\s*(anos|years)?$/))) {
      const P = +m[1].replace(',', '.'), r = +m[2].replace(',', '.') / 100, n = +m[3];
      const v = P * Math.pow(1 + r, n); ans(`$${fmtNum(v, 2)}`, `$${fmtNum(P, 2)} al ${fmtNum(r * 100)}% durante ${n} años · ganas $${fmtNum(v - P, 2)}`, 'money', v.toFixed(2));
    }
    // time math: "3:45 + 1:30", "de 9:00 a 17:30", "9am a 5pm"
    if ((m = q.match(/^(\d{1,3}):(\d{2})\s*([+-])\s*(\d{1,3}):(\d{2})$/))) { const v = toMin(m[1], m[2]) + (m[3] === '+' ? 1 : -1) * toMin(m[4], m[5]); ans(fmtHM(v), `${m[1]}:${m[2]} ${m[3]} ${m[4]}:${m[5]} (horas:minutos)`, 'clock'); }
    if ((m = q.match(/^(?:de\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s+(?:a|to|hasta)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/)) && (m[2] || m[3] || m[5] || m[6])) {
      const h24 = (h, ap) => (ap === 'pm' && +h < 12 ? +h + 12 : ap === 'am' && +h === 12 ? 0 : +h);
      let a = toMin(h24(m[1], m[3]), m[2]), b = toMin(h24(m[4], m[6] || m[3]), m[5]);
      if (b < a) b += 24 * 60;
      const d = b - a; ans(`${Math.floor(d / 60)} h ${d % 60} min`, `De ${m[1]}${m[2] ? ':' + m[2] : ''}${m[3] || ''} a ${m[4]}${m[5] ? ':' + m[5] : ''}${m[6] || ''} · ${fmtNum(d / 60, 2)} horas`, 'clock', fmtNum(d / 60, 2));
    }
    // days between two dates: "dias entre 1/3 y 15/4"
    if ((m = q.match(/^(?:dias entre|days between)\s+(.+?)\s+(?:y|and|a)\s+(.+)$/))) {
      const a = parseDate(m[1], new Date(1900, 0, 1)), b = parseDate(m[2], new Date(1900, 0, 1));
      if (a && b) { const n = Math.abs(dayDiff(b, a)); ans(`${n} ${n === 1 ? 'día' : 'días'}`, `${fmtLong(a)} → ${fmtLong(b)} · ${fmtNum(n / 7, 1)} semanas`, 'calendar', n); }
    }
    // unix time
    if (/^(timestamp|unix|unix time|marca de tiempo|epoch)$/.test(q)) { const s = Math.floor(now.getTime() / 1000); ans(s, 'Segundos desde 1970 (hora Unix) · Enter para copiar', 'clock'); }
    if ((m = q.match(/^(?:timestamp|unix)?\s*(\d{10}|\d{13})$/)) && /^(timestamp|unix)/.test(q)) { const n = +m[1]; const d = new Date(m[1].length === 13 ? n : n * 1000); ans(cap(fmtLong(d)) + ' ' + d.toTimeString().slice(0, 5), `Hora Unix ${m[1]}`, 'clock'); }
    // text tools
    if ((m = q.match(/^(?:lorem|lorem ipsum|texto de relleno)(?:\s+(\d+))?$/))) { const n = Math.min(200, +(m[1] || 30)); const w = LOREM.split(' '); const t = Array.from({ length: n }, (_, i) => w[i % w.length]).join(' ').replace(/[,.]$/, '') + '.'; ans(t.length > 90 ? t.slice(0, 90) + '…' : t, `${n} palabras de texto de relleno · Enter para copiar`, 'note', t); }
    if ((m = raw.match(/^\s*(?:al reves|al revés|invierte|invertir|reverse)\s+(.+)$/i))) ans([...m[1]].reverse().join(''), 'Texto al revés', 'spark');
    if ((m = raw.match(/^\s*(?:titulo|título|title case|capitaliza|capitalizar)\s+(.+)$/i))) ans(m[1].toLowerCase().replace(/(^|\s)(\p{L})/gu, (x, s, c) => s + c.toUpperCase()), 'Cada palabra con mayúscula', 'spark');
    if ((m = raw.match(/^\s*(?:slug|url amigable)\s+(.+)$/i))) ans(norm(m[1]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), 'Texto para una URL', 'spark');
    if ((m = raw.match(/^\s*(?:elige|escoge|decide|pick|choose)(?:\s+entre)?\s*[:]?\s+(.+)$/i))) {
      const opts = m[1].split(/\s*(?:,|\bo\b|\bor\b|\by\b|\/)\s*/i).map((x) => x.trim()).filter(Boolean);
      if (opts.length >= 2) ans(opts[rnd(opts.length)], `Elegido al azar entre ${opts.length} opciones · escribe de nuevo para otra`, 'spark');
    }
    if ((m = raw.match(/^\s*(?:tiempo de lectura|reading time)\s*[:]?\s+(.+)$/i))) { const w = m[1].trim().split(/\s+/).length; const min = Math.max(1, Math.round(w / 220)); ans(`${min} min`, `${w} palabras a 220 por minuto`, 'note', min); }
    // accessibility shortcuts
    if (/^(texto mas grande|letra mas grande|agrandar texto|bigger text|zoom in)$/.test(q)) push({ key: 'a11y:text+', type: 'textScale', step: 10, icon: 'spark', title: 'Texto más grande en SurfBar', sub: 'Accesibilidad', primary: 'Aplicar', done: 'Texto más grande' });
    if (/^(texto mas pequeno|letra mas chica|letra mas pequena|smaller text|zoom out)$/.test(q)) push({ key: 'a11y:text-', type: 'textScale', step: -10, icon: 'spark', title: 'Texto más pequeño en SurfBar', sub: 'Accesibilidad', primary: 'Aplicar', done: 'Texto más pequeño' });
    if (/^(alto contraste|high contrast|contraste alto|mas contraste)$/.test(q)) push({ key: 'a11y:contrast', type: 'setting', setting: 'highContrast', value: true, icon: 'spark', title: 'Activar alto contraste', sub: 'Accesibilidad · bordes y textos más marcados', primary: 'Activar', done: 'Alto contraste activado' });
    if (/^(quitar alto contraste|contraste normal|sin alto contraste)$/.test(q)) push({ key: 'a11y:contrast:off', type: 'setting', setting: 'highContrast', value: false, icon: 'spark', title: 'Quitar alto contraste', sub: 'Accesibilidad', primary: 'Aplicar', done: 'Contraste normal' });
    if (/^(atajos|atajos de teclado|shortcuts|keyboard shortcuts|teclas)$/.test(q)) push({ key: 'panel:keys', type: 'panel', panel: 'keys', icon: 'spark', title: 'Atajos de teclado de SurfBar', sub: 'Todas las combinaciones en una tarjeta', primary: 'Ver' });
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // Suggestions for the empty state (matches the video's "Try" chips).
  const TRY = ['12*8.5', '100 usd a eur', 'hora en tokio', 'clima', 'ponlo rosa', 'volumen 30', 'días hasta navidad', 'contraseña', 'propina 15% de 480', 'youtube lofi', 'ventana privada', 'tarea pagar la luz', 'ayuda'];

  return {
    ENGINES, engineOf, engineUrl, webAddress, norm, clamp, fuzzy, fuzzyTypo, lev, evalMath, looksLikeMath, fmtNum, parseConversion, convertUnit, unitOf, fmtMoney,
    parseTimeQuery, timeIn, tzOffsetMinutes, interpret, parseWhen, matchSettingName, matchWord,
    usingNow, cleanLink, shortTitle, pickPlayer, randomPic, DESK_THEMES, deskLayout, matchDeskTheme, cliRunText, fmtTokens, PROFILE_KEYS, PROFILE_MAX, profileName, profileSnapshot, findProfile, saveProfile, SETTINGS, TOGGLES, WIDGETS, GADGETS, GADGET_SCALE, vizState, versionName, mousePoll, tickDiff, vizBands, vizSmooth, storePackage, inStorePackage, paletteFromPixels, rgbToHsl, hslToRgb, toHex, QUOTES, gadgetSize, placeGadget, freeSpot, streak, moonAge, toRoman, fromRoman, factorize, COLORS, COLOR_NAME_ES, CITIES, TRY, CURRENCIES, ymd, parseDate, isoWeek, SETTINGS_PAGES, WEB,
  };
});
