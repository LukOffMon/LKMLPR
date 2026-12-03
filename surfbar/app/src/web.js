// Network data: weather (Open-Meteo, no key), exchange rates (open.er-api.com, no key), update check.
'use strict';

const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  try {
    const v = await fn();
    cache.set(key, { t: Date.now(), v });
    return v;
  } catch (e) {
    if (hit) return hit.v; // stale is better than nothing offline
    throw e;
  }
}

async function getJson(fetchImpl, url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetchImpl(url, { signal: ctl.signal, headers: { 'User-Agent': 'SurfBar' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

// WMO weather codes -> Spanish label + icon key
const WMO = {
  0: ['Despejado', 'sun'], 1: ['Mayormente despejado', 'sun'], 2: ['Parcialmente nublado', 'partly'], 3: ['Nublado', 'cloud'],
  45: ['Niebla', 'fog'], 48: ['Niebla helada', 'fog'], 51: ['Llovizna ligera', 'drizzle'], 53: ['Llovizna', 'drizzle'], 55: ['Llovizna intensa', 'drizzle'],
  56: ['Llovizna helada', 'drizzle'], 57: ['Llovizna helada', 'drizzle'], 61: ['Lluvia ligera', 'rain'], 63: ['Lluvia', 'rain'], 65: ['Lluvia fuerte', 'rain'],
  66: ['Lluvia helada', 'rain'], 67: ['Lluvia helada', 'rain'], 71: ['Nevada ligera', 'snow'], 73: ['Nieve', 'snow'], 75: ['Nevada fuerte', 'snow'], 77: ['Granizo fino', 'snow'],
  80: ['Chubascos', 'rain'], 81: ['Chubascos', 'rain'], 82: ['Chubascos fuertes', 'rain'], 85: ['Chubascos de nieve', 'snow'], 86: ['Chubascos de nieve', 'snow'],
  95: ['Tormenta', 'storm'], 96: ['Tormenta con granizo', 'storm'], 99: ['Tormenta con granizo', 'storm'],
};
const wmo = (c) => WMO[c] || ['—', 'cloud'];

function createWeb(fetchImpl) {
  return {
    async weather(city, units) {
      const key = `w:${city.lat},${city.lon},${units}`;
      return cached(key, 15 * 60 * 1000, async () => {
        const u = units === 'f' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '';
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation,is_day&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=auto&forecast_days=6${u}`;
        const j = await getJson(fetchImpl, url);
        const cur = j.current;
        const nowIdx = Math.max(0, j.hourly.time.findIndex((t) => t >= cur.time.slice(0, 13)));
        return {
          city: city.name,
          temp: Math.round(cur.temperature_2m), feels: Math.round(cur.apparent_temperature), humidity: cur.relative_humidity_2m,
          wind: Math.round(cur.wind_speed_10m), precip: cur.precipitation, isDay: !!cur.is_day,
          label: wmo(cur.weather_code)[0], icon: wmo(cur.weather_code)[1], code: cur.weather_code,
          hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]),
          sunrise: j.daily.sunrise[0], sunset: j.daily.sunset[0],
          hourly: j.hourly.time.slice(nowIdx, nowIdx + 12).map((t, i) => ({ t, temp: Math.round(j.hourly.temperature_2m[nowIdx + i]), icon: wmo(j.hourly.weather_code[nowIdx + i])[1], pop: j.hourly.precipitation_probability[nowIdx + i] })),
          daily: j.daily.time.map((t, i) => ({ t, hi: Math.round(j.daily.temperature_2m_max[i]), lo: Math.round(j.daily.temperature_2m_min[i]), icon: wmo(j.daily.weather_code[i])[1], label: wmo(j.daily.weather_code[i])[0], pop: j.daily.precipitation_probability_max[i] })),
          units, at: Date.now(),
        };
      });
    },
    async geocode(name) {
      const j = await getJson(fetchImpl, `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=6&language=es&format=json`);
      return (j.results || []).map((r) => ({ name: r.name, region: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));
    },
    async rates(base) {
      const b = String(base || 'USD').toUpperCase();
      return cached(`r:${b}`, 60 * 60 * 1000, async () => {
        if (b === 'BTC') {
          const j = await getJson(fetchImpl, 'https://api.coinbase.com/v2/exchange-rates?currency=BTC');
          const rates = {}; for (const [k, v] of Object.entries(j.data.rates)) rates[k] = parseFloat(v);
          return { base: 'BTC', rates, date: new Date().toISOString().slice(0, 10) };
        }
        const j = await getJson(fetchImpl, `https://open.er-api.com/v6/latest/${b}`);
        if (j.result !== 'success') throw new Error('rates unavailable');
        return { base: b, rates: j.rates, date: (j.time_last_update_utc || '').slice(5, 16) };
      });
    },
    async air(city) {
      return cached(`a:${city.lat},${city.lon}`, 30 * 60 * 1000, async () => {
        const j = await getJson(fetchImpl, `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${city.lat}&longitude=${city.lon}&current=us_aqi,pm2_5,uv_index`);
        const aqi = Math.round(j.current.us_aqi);
        const label = aqi <= 50 ? 'Buena' : aqi <= 100 ? 'Moderada' : aqi <= 150 ? 'Mala para sensibles' : aqi <= 200 ? 'Mala' : 'Muy mala';
        return { aqi, label, pm25: j.current.pm2_5, uv: j.current.uv_index };
      });
    },
    async ping() {
      const t0 = Date.now();
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 5000);
      try { await fetchImpl('https://www.gstatic.com/generate_204', { method: 'HEAD', signal: ctl.signal, cache: 'no-store' }); return Date.now() - t0; }
      catch { return null; } finally { clearTimeout(t); }
    },
    async latestRelease(repo) {
      return cached('rel', 30 * 60 * 1000, async () => {
        const list = await getJson(fetchImpl, `https://api.github.com/repos/${repo}/releases?per_page=20`);
        const r = list.find((x) => /^surfbar-v/.test(x.tag_name) && !x.draft);
        return r ? { version: r.tag_name.replace('surfbar-v', ''), url: r.html_url } : null;
      });
    },
  };
}

module.exports = { createWeb, wmo };
