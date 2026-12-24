import { par, sorteo, ojo, retrato, NEUTRA, TOTAL, RAREZAS } from './ojos.js';
import { Cerebro, MANAS, TEMPLES } from './cerebro.js';
import * as S from './sentidos.js';
import { Oido, onda, DURA } from './trino.js';
import { ctx, activa, suena, toca, ajuste } from './voz.js';

const $ = (q) => document.querySelector(q), h = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) if (n.startsWith('on')) e.addEventListener(n.slice(2), v); else if (v != null && v !== false) e.setAttribute(n, v === true ? '' : v); e.append(...k.flat().filter((x) => x != null)); return e; };
const LOCAL = /^(localhost|127\.)/.test(location.hostname), quieto = matchMedia('(prefers-reduced-motion: reduce)').matches, cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ent = (x, m) => Number.isInteger(x) && x >= 0 && x < m;

// ---------- Lo que recuerda ----------
const CLAVE = 'canica.v1', hoy = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function nace() { const n = sorteo(), T = Object.keys(TEMPLES), a = Math.floor(Math.random() * 16); return { v: 1, ojos: n, suyo: n, album: { [n]: Date.now() }, manas: [a, (a + 1 + Math.floor(Math.random() * 15)) % 16], temple: T[Math.floor(Math.random() * T.length)], confianza: 0.5, sent: { mov: true }, voz: true, dia: hoy(), nacio: Date.now(), encuentros: 0, visto: 0 }; }
function carga() {
  try { const d = JSON.parse(localStorage.getItem(CLAVE)); if (!d || !ent(d.ojos, TOTAL)) return nace(); const b = nace(), al = Object.fromEntries(Object.entries(d.album || {}).filter(([k, v]) => ent(+k, TOTAL) && Number.isFinite(v))); al[d.ojos] ||= Date.now(); const m = [...new Set((d.manas || []).filter((x) => ent(x, 16)))]; return { ...b, ...d, suyo: ent(d.suyo, TOTAL) ? d.suyo : d.ojos, album: al, manas: m.length ? m : b.manas, temple: TEMPLES[d.temple] ? d.temple : b.temple, confianza: Number.isFinite(d.confianza) ? cl(d.confianza) : 0.5, sent: { mov: true, ...(d.sent || {}) }, encuentros: d.encuentros | 0 }; } catch { return nace(); }
}
const D = carga(); let L = par(D.ojos); const guarda = () => { D.confianza = C.confianza; try { localStorage.setItem(CLAVE, JSON.stringify(D)); } catch { /* sin espacio o modo privado */ } };
const C = new Cerebro({ temple: D.temple, manas: D.manas, confianza: D.confianza }); ajuste.si = D.voz;
const vibra = (p) => { try { navigator.vibrate?.(p); } catch { /* sin vibración */ } };

// ---------- Pantalla ----------
const cv = $('#ojos'), c = cv.getContext('2d'); let W = 1, H = 1, R = 1, d = 1; const E = [{ ...NEUTRA, a: 0.5, b: 0.5, dy: 0 }, { ...NEUTRA, a: 0.5, b: 0.5, dy: 0 }], G = { dx: 0, dy: 0, giro: 0, gx: 0, gy: 0, vx: 0, vy: 0, girar: 0, rot: 0 }, part = []; let parp = 0, proxP = 2, cambio = null, bola = null;
function mide() { d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; }
/** Alto y ancho de cada ojo para llenar la pantalla, esté parada o acostada. `lad`: el teléfono está de lado con el giro bloqueado. */
function medidas(lad) { const w = lad ? H : W, a = lad ? W : H, al = L.alto * (a > w ? 1.22 : 1), rx = Math.min(w * 0.215, a * 0.4 / al); return [rx, rx * al]; }
const suave = (o, k, v, f) => { o[k] += (v - o[k]) * f; };
let rolT = 0, lad = 0;
function pinta(o, dt, t) {
  const f = 1 - Math.exp(-dt * 13), fr = 1 - Math.exp(-dt * 24);
  // de lado, los ojos se enderezan solos
  if (mov?.vivo && !(screen.orientation?.angle % 180) && H > W) { const [x, y, z] = mov.g; if (Math.abs(z) < 8) { const n = Math.abs(x) > Math.abs(y) * 1.4 ? Math.sign(x) : y > Math.abs(x) * 1.4 ? 0 : y < -Math.abs(x) * 1.4 ? 2 : lad; rolT = n === lad ? 0 : rolT + dt; if (rolT > 0.35) { lad = n; rolT = 0; } } } else lad = 0;
  suave(G, 'rot', lad === 2 ? Math.PI : lad * Math.PI / 2, 1 - Math.exp(-dt * 7)); const [rx, ry] = medidas(Math.abs(lad) === 1); R = rx;
  parp -= dt; proxP -= dt; if (proxP <= 0 && o.animo !== 'dormido' && !o.quieto) { parp = 0.15; proxP = o.animo === 'ansia' ? 0.3 + Math.random() : 1.6 + Math.random() * 4.5; if (Math.random() < 0.18) proxP = 0.25; } const pk = parp > 0 ? Math.sin((parp / 0.15) * Math.PI) : 0;
  // la pupila pesa: se va un poquito hacia abajo cuando lo inclinas
  let gx = o.gx, gy = o.gy; if (mov?.vivo && !toques.size) { gx += cl(-(lad ? 0 : mov.g[0]) / 9.8, -1, 1) * 0.4; } gx = cl(gx, -1, 1); gy = cl(gy, -1, 1);
  const fz = 210; G.vx += ((gx - G.gx) * fz - G.vx * 25) * dt; G.vy += ((gy - G.gy) * fz - G.vy * 25) * dt; G.gx += G.vx * dt; G.gy += G.vy * dt; suave(G, 'dx', o.dx, fr); suave(G, 'dy', o.dy, fr); suave(G, 'giro', o.giro + (camara?.cara && o.animo !== 'mareo' ? cl(-camara.cara.giro, -0.35, 0.35) * 0.6 : 0), f);
  const tb = quieto ? 0.25 : 1, tm = o.tiembla * tb, jx = Math.sin(t * 71) * tm * rx * 0.05, jy = Math.sin(t * 57 + 1) * tm * rx * 0.028, bam = o.animo === 'mareo' ? Math.sin(t * 5) * 0.16 * tb : 0, res = o.animo === 'dormido' ? Math.sin(t * 1.5) * 0.03 : Math.sin(t * 2.1) * 0.008;
  c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.translate(W / 2 + jx, H * (W > H ? 0.5 : 0.47) + jy); c.rotate(G.rot + G.giro + bam); c.translate(G.dx * rx * 2, G.dy * ry * 1.5); pos.length = 0; if (o.animo === 'dormido') c.globalAlpha = 0.62;
  [-1, 1].forEach((l, i) => {
    const q = E[i], z = o.ojos[i]; for (const k of ['a', 'b']) suave(q, k, tapado[i] ? 0.5 : z[k], z[k] > q[k] ? fr : f); for (const k of ['ang', 'curva', 'p', 'sx', 'sy', 'mareo', 'amor']) suave(q, k, z[k] ?? 0, f); suave(q, 'dy', z.dy || 0, fr); q.gx = cl(G.gx + (o.junta || 0) * -l * 0.95 + (o.sep || 0) * l * 0.9, -1, 1); q.gy = cl(G.gy + (o.sep || 0) * l * 0.5, -1, 1);
    const ab = 1 - q.a - q.b, cc = cambio ? Math.sin(cl(cambio.t / cambio.d) * Math.PI) : 0, ci = Math.max(pk, cc), y = { ...q, a: q.a + Math.max(0, ab) * ci, sy: q.sy * (1 + res) * (1 - ci * 0.06) }; y.nivel = o.animo === 'bateria' && bat ? bat.nivel : null; if (y.nivel != null) { y.a = y.b = 0; }
    const x = l * rx * 1.09; c.save(); c.translate(x, q.dy * ry); const m = c.getTransform(); pos.push({ x: m.e / d, y: m.f / d }); ojo(c, L, l, rx, ry, y, t); c.restore();
  });
  // lágrimas, sudor, corazones
  if (part.length < 14 && Math.random() < dt * ({ triste: 1.1, calor: 0.9, amor: 2, ansia: 0.8 }[o.animo] || 0)) { const l = Math.random() < 0.5 ? -1 : 1, tp = o.animo === 'amor' ? 'c' : 'g'; part.push({ tp, x: l * rx * (o.animo === 'triste' ? 1.09 + (Math.random() - 0.5) * 0.5 : 1.75 + Math.random() * 0.25), y: o.animo === 'triste' ? ry * 0.82 : -ry * 0.7, vy: tp === 'c' ? -ry * 0.6 : 0, v: 1.7 }); }
  for (let i = part.length - 1; i >= 0; i--) { const p = part[i]; p.v -= dt; if (p.v <= 0) { part.splice(i, 1); continue; } if (p.tp === 'g') p.vy += ry * 1.5 * dt; p.y += p.vy * dt; const s = rx * 0.13; c.globalAlpha = cl(p.v * 2); c.fillStyle = p.tp === 'c' ? '#ff1f4f' : '#7cc8ff'; c.beginPath(); if (p.tp === 'c') { c.moveTo(p.x, p.y + s); c.bezierCurveTo(p.x - s * 2, p.y - s * 0.3, p.x - s, p.y - s * 1.6, p.x, p.y - s * 0.5); c.bezierCurveTo(p.x + s, p.y - s * 1.6, p.x + s * 2, p.y - s * 0.3, p.x, p.y + s); } else { c.moveTo(p.x, p.y - s * 1.5); c.quadraticCurveTo(p.x + s * 1.5, p.y + s * 0.6, p.x, p.y + s); c.quadraticCurveTo(p.x - s * 1.5, p.y + s * 0.6, p.x, p.y - s * 1.5); } c.fill(); }
  c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1;
  if (bola) { const r = Math.min(W, H) * 0.11, g = bola; c.save(); c.translate(g.x * W, H * 0.84 - Math.abs(Math.sin(g.x * 7)) * r * 0.6); c.rotate(g.x * W / r); c.beginPath(); c.arc(0, 0, r, 0, 7); c.clip(); c.fillStyle = g.L.c[0][0]; c.fillRect(-r, -r, r * 2, r * 2); c.fillStyle = g.L.c[0][1]; c.beginPath(); c.ellipse(0, 0, r * 0.3, r * 1.2, 0.5, 0, 7); c.fill(); c.fillStyle = g.L.acento; c.beginPath(); c.ellipse(r * 0.45, 0, r * 0.16, r * 1.1, 0.5, 0, 7); c.fill(); c.restore(); c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(g.x * W - r * 0.35, H * 0.84 - Math.abs(Math.sin(g.x * 7)) * r * 0.6 - r * 0.4, r * 0.14, 0, 7); c.fill(); }
}
const pos = [];
function ponte(n, luego) { cambio = { t: 0, d: 0.7, n, luego }; suena('canica'); }

// ---------- Dedos ----------
const toques = new Map(), tapado = [false, false]; let raton = null, carT = 0;
const enOjo = (x, y) => pos.findIndex((p) => ((x - p.x) / (R * 1.05)) ** 2 + ((y - p.y) / (R * L.alto * 1.2)) ** 2 < 1), aMira = (x, y) => ({ x: cl((x - W / 2) / (W * 0.42), -1, 1), y: cl((y - H * 0.47) / (H * 0.38), -1, 1) });
cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture?.(e.pointerId); asa(); const era = C.dormido; toques.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), d: 0, o: enOjo(e.clientX, e.clientY), era }); dormia = era; if (e.clientY > H - 46) return; tapa(); });
// Al soltar, no al tocar: en el celular solo entonces hay permiso para sonido, movimiento y pantalla completa
let dormia = false; cv.addEventListener('click', () => { if (dormia) { dormia = false; inicia(); } });
const tapa = () => { const l = [...toques.values()], dos = [0, 1].every((i) => l.some((q) => q.o === i)); tapado[0] = tapado[1] = dos; };
cv.addEventListener('pointermove', (e) => { const q = toques.get(e.pointerId); if (!q) { if (e.pointerType === 'mouse') raton = { ...aMira(e.clientX, e.clientY), t: performance.now() }; return; } const m = Math.hypot(e.clientX - q.x, e.clientY - q.y); q.d += m; q.x = e.clientX; q.y = e.clientY; if (q.d > 24 && !q.era && !tapado[0]) { C.siente('caricia', m / (R * 1.6)); carT += m; if (carT > 60) { carT = 0; vibra(6); } } });
const suelta = (e) => {
  const q = toques.get(e.pointerId); if (!q) return; const dos = tapado[0]; toques.delete(e.pointerId); tapa(); if (dos && !tapado[0]) { C.siente('asomo'); return; }
  if (q.y0 > H - 70 && q.y0 - q.y > 40) return abre('ojos'); if (q.era || q.d > 24 || performance.now() - q.t > 450 || e.type === 'pointercancel') return; if (q.o >= 0) { C.siente('ojo', lad === 2 ? 1 - q.o : q.o); suena('ay'); vibra(25); } else { C.siente('toque'); suena('canica'); }
}; cv.addEventListener('pointerup', suelta); cv.addEventListener('pointercancel', suelta); cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); if (C.dormido) inicia(); else C.siente('caricia', 3); });

// ---------- Sentidos ----------
let mov = null, mic = null, camara = null, bat = null, temp = null, oido = null, vigilia = null, empezado = false; const falla = {};
const alMov = (q, n) => { C.siente(q, n); if (q === 'sacudida') { vibra(30); if (C.mareo > 0.4 && C.mareo < 0.8) suena('mareo'); } else if (q === 'caida') suena('susto'); else if (q === 'golpe') { suena('ay'); vibra([40, 30, 40]); } };
const PRENDE = {
  mov: async () => { if (mov) return; if (!(await S.pideMov())) throw new Error('El navegador no dio permiso para el movimiento.'); mov = S.mueve(alMov); },
  oido: async () => { if (mic) return; mic = await S.escucha(activa(), (q) => { C.siente(q); if (q === 'aplauso') suena('susto'); }, (m) => oido?.empuja(m)); },
  vista: async () => { if (camara) return; const { mira } = await import('./camara.js'); camara = await mira({ alGesto: (g) => C.siente(g), alCara: (q) => C.siente(q) }); },
  clima: async () => { const f = async () => { temp = await S.clima(); }; await f(); setInterval(() => f().catch(() => {}), 18e5); },
}, APAGA = { mov: () => { mov?.parar(); mov = null; }, oido: () => { mic?.parar(); mic = null; }, vista: () => { camara?.parar(); camara = null; }, clima: () => { temp = null; } };
const razon = (e) => (e?.name === 'NotAllowedError' || e?.code === 1 ? 'No hay permiso. Actívalo en los ajustes del navegador para este sitio.' : e?.name === 'NotFoundError' ? 'Este aparato no tiene ese sensor.' : e?.code ? 'No se pudo saber dónde estás.' : navigator.onLine === false ? 'Hace falta internet la primera vez.' : e?.message?.startsWith('El nav') ? e.message : 'No se pudo encender. Inténtalo otra vez.');
async function sentido(q, si) { falla[q] = null; if (!si) { APAGA[q](); D.sent[q] = false; guarda(); return; } try { await PRENDE[q](); D.sent[q] = true; } catch (e) { falla[q] = razon(e); D.sent[q] = false; } guarda(); }
async function noDuermas() { try { vigilia = await navigator.wakeLock?.request('screen'); } catch { /* no disponible */ } }
function inicia() {
  activa(); C.siente('toque'); if (empezado) return; empezado = true; $('#ini').hidden = true; noDuermas(); if (matchMedia('(pointer: coarse)').matches && !matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  const ps = Object.keys(PRENDE).filter((q) => D.sent[q]).map((q) => sentido(q, true)); S.bateria((si) => si && C.siente('carga')).then((b) => { bat = b; }).catch(() => {});
  Promise.allSettled(ps).then(() => { if (!D.visto) setTimeout(() => { D.visto = 1; guarda(); if (!$('#hoja').open) abre('sentidos'); }, 2600); else regalo(); });
}
function regalo() { if (D.dia === hoy() || Object.keys(D.album).length >= TOTAL) return; D.dia = hoy(); const n = sorteo(Math.random, Object.keys(D.album).map(Number)); D.album[n] = Date.now(); guarda(); setTimeout(() => { suena('premio'); aviso(`Encontró otro par: ${par(n).nombre}`, 'Verlo', () => ver(n)); }, 2500); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { guarda(); if (junta) fin(); ctx?.suspend(); } else if (empezado) { ctx?.resume(); noDuermas(); regalo(); } }); addEventListener('pagehide', guarda);

// ---------- Ciclo ----------
let u = 0, antes = null, ultV = 0; const ESC = { ansia: 'ansia', triste: 'triste', enojo: 'enojo', amor: 'amor', bateria: 'bateria', hola: 'hola', risa: 'risa', duerme: 'duerme', despierta: 'despierta' };
const DICE = { bateria: () => (bat ? `Batería al ${Math.round(bat.nivel * 100)}%` : 'Este teléfono no le dice cuánta batería tiene') };
function ciclo(ms) {
  requestAnimationFrame(ciclo); const dt = Math.min(0.1, (ms - u) / 1000); if (dt < (C.dormido && !cambio && toques.size === 0 && !junta ? 0.06 : 0.008)) return; u = ms; const t = ms / 1000;
  mic?.tick(dt); if (camara) camara.lento = C.dormido; const p = [...toques.values()].at(-1), dedo = p && !p.era ? aMira(p.x, p.y) : camara?.dedo || (raton && ms - raton.t < 2500 ? raton : null);
  if (cambio) { cambio.t += dt; if (cambio.t > cambio.d / 2 && cambio.n != null) { L = par(cambio.n); D.ojos = cambio.n; cambio.n = null; tiñe(); guarda(); } if (cambio.t >= cambio.d) { const f = cambio.luego; cambio = null; f?.(); } }
  const o = C.tick(dt, { ruido: junta ? 0 : mic?.nivel, temp, cara: camara?.cara, dedo, oscuro: camara?.oscuro, bocaabajo: mov?.bocaabajo, mecer: mov?.mecer, mira: bola ? { x: bola.x * 2 - 1, y: 0.8 } : junta ? { x: Math.sin(t * 1.3) * 0.9, y: 0.1 } : null });
  for (const x of C.dice.splice(0)) { suena(ESC[x]); if (x === 'enojo') vibra([60, 40, 90]); if (x === 'amor') vibra([18, 90, 18, 400, 18, 90, 18]); const f = DICE[x]; if (f) nota(f()); } if (o.animo === 'frio' && ms - ultV > 1600) { ultV = ms; vibra([12, 25, 12, 25, 12, 25, 12]); }
  if (o.animo !== antes) { antes = o.animo; cv.setAttribute('aria-label', `Canica: ${NOM[o.animo]}`); if (o.animo === 'dormido') guarda(); } pinta(o, dt, t);
}
const NOM = { dormido: 'dormido', caida: 'asustado', mareo: 'mareado', dolor: 'le dolió', susto: 'asustado', bateria: 'mostrando la batería', risa: 'riéndose', gusto: 'a gusto', amor: 'enamorado', enojo: 'enojado contigo', triste: 'triste', ansia: 'angustiado por el ruido', frio: 'temblando de frío', feliz: 'contento', calor: 'acalorado', sueno: 'con sueño', recelo: 'desconfiado', curioso: 'curioso', normal: 'tranquilo' };
let nT; function nota(x) { const e = $('#nota'); e.textContent = x; e.classList.add('ve'); clearTimeout(nT); nT = setTimeout(() => e.classList.remove('ve'), 3200); }
let aT; function aviso(x, b, f) { const e = $('#aviso'); e.replaceChildren(h('span', {}, x), b ? h('button', { onclick: () => { e.classList.remove('ve'); f(); } }, b) : ''); e.classList.add('ve'); clearTimeout(aT); aT = setTimeout(() => e.classList.remove('ve'), 7000); }
let sT; function asa() { $('#asa').classList.add('ve'); clearTimeout(sT); sT = setTimeout(() => $('#asa').classList.remove('ve'), 4000); }

// ---------- Juntarlos ----------
let junta = null;
async function juntar() {
  $('#hoja').close(); activa(); await sentido('oido', true); if (!mic?.trino) { abre('juntar'); return; }
  junta = { id: Math.floor(Math.random() * 16777215), t: performance.now(), hecho: false }; C.despierta(); $('#junta').hidden = false; $('#junta-t').textContent = 'Acércalo a otro Canica que también esté buscando'; oido = new Oido(ctx.sampleRate, oye); mic.sordo = 0; manda();
}
const mudo = () => junta && performance.now() < junta.mudo;
function emite(ack) { const m = { ojos: D.ojos, mana: D.manas[Math.floor(Math.random() * D.manas.length)], ack, id: junta.id }; junta.di ||= m; m.ojos = junta.di.ojos; m.mana = junta.di.mana; junta.mudo = performance.now() + DURA * 1000 + 180; toca(onda(m, ctx.sampleRate)); C.haz(ack ? 'si' : 'ola'); setTimeout(() => oido?.limpia(), DURA * 1000 + 150); }
function manda() { if (!junta) return; clearTimeout(junta.tm); junta.tm = setTimeout(() => { if (!junta || junta.hecho) return; if (performance.now() - junta.t > 60e3) { fin(); aviso('No encontró a nadie. Sube el volumen de los dos y júntalos más.', 'Otra vez', juntar); return; } emite(false); manda(); }, (junta.di ? DURA * 1000 : 300) + 500 + Math.random() * 1900); }
function oye(m) { if (!junta || mudo() || m.id === junta.id || !ent(m.ojos, TOTAL)) return; if (junta.otro && junta.otro.id !== m.id) return; const era = junta.hecho; junta.hecho = true; junta.otro = m; clearTimeout(junta.tm); clearTimeout(junta.pl); if (!m.ack) { emite(true); junta.pl = setTimeout(jueguen, DURA * 1000 + 1500); } else if (!era || !junta.jugando) junta.pl = setTimeout(jueguen, 1500); }
function jueguen() { // la canica pasa de un teléfono al otro; empieza quien tenga el número menor
  if (!junta || junta.jugando) return; junta.jugando = true; const m = junta.otro, yo = junta.id < m.id ? 0 : 1, T0 = performance.now(), F = 1000, N = quieto ? 2 : 6; $('#junta-t').textContent = 'Están jugando'; C.siente('juntos'); suena('hola');
  const f = () => { if (!junta) { bola = null; return; } const q = (performance.now() - T0) / F, k = Math.floor(q), z = q - k; if (k >= N) { bola = null; const n = m.ojos; fin(); return conoce(n, m.mana, true); } if (k !== junta.k) { junta.k = k; if (k % 2 === yo) { suena('canica'); vibra(15); } } bola = k % 2 === yo ? { x: yo ? 1.25 - z * 1.5 : -0.25 + z * 1.5, L: par(k % 4 < 2 ? junta.di.ojos : m.ojos) } : { x: yo ? -0.3 : 1.3, L }; requestAnimationFrame(f); }; f();
}
function fin() { if (!junta) return; clearTimeout(junta.tm); clearTimeout(junta.pl); junta = null; oido = null; bola = null; $('#junta').hidden = true; }
function conoce(n, mana, cuenta) {
  const nuevo = !D.album[n]; D.album[n] ||= Date.now(); let ap = null; if (ent(mana, 16) && !D.manas.includes(mana)) { D.manas.push(mana); ap = MANAS[mana]; } if (cuenta) D.encuentros++; guarda();
  ponte(n, () => { C.siente('juntos'); suena('premio'); aviso(`${nuevo ? 'Ojos nuevos' : 'Cambiaron de ojos'}: ${par(n).nombre}.${ap ? ` Se le pegó una maña: ${ap.nombre.toLowerCase()}.` : ''}`); });
}

// ---------- Hoja ----------
const hoja = $('#hoja'); let ojoAl = null;
function tiñe() { const k = L.c[0][0], [r, g, b] = [1, 3, 5].map((i) => parseInt(k.slice(i, i + 2), 16)); document.documentElement.style.setProperty('--ojo', k); document.documentElement.style.setProperty('--tinta', (r * 299 + g * 587 + b * 114) / 1000 > 128 ? '#0b0b0b' : '#fff'); }
const PES = { ojos: 'Ojos', sentidos: 'Sentidos', juntar: 'Juntar', sobre: 'Él' };
function abre(p) {
  activa(); asa(); hoja.replaceChildren(h('div', { class: 'cab' }, h('div', { role: 'tablist', 'aria-label': 'Canica' }, Object.entries(PES).map(([k, n]) => h('button', { role: 'tab', 'aria-selected': String(k === p), onclick: () => abre(k) }, n))), h('button', { class: 'x', 'aria-label': 'Cerrar', onclick: () => hoja.close() }, '×')), h('div', { class: 'cu', role: 'tabpanel' }, VISTA[p]())); if (!hoja.open) hoja.showModal(); hoja.querySelector('.cu').scrollTop = 0;
  if (p === 'ojos') { ojoAl?.disconnect(); ojoAl = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { ojoAl.unobserve(e.target); retrato(e.target, +e.target.dataset.n, e.target.dataset.t === '1'); } }), { root: hoja.querySelector('.cu'), rootMargin: '200px' }); hoja.querySelectorAll('canvas').forEach((x) => ojoAl.observe(x)); }
}
hoja.addEventListener('click', (e) => { if (e.target === hoja) hoja.close(); }); hoja.addEventListener('close', () => { ojoAl?.disconnect(); });
const lz = (n, t) => h('canvas', { 'data-n': n, 'data-t': t ? 1 : 0, 'aria-hidden': 'true' });
function ver(n) { hoja.close(); if (n !== D.ojos) ponte(n); }
const VISTA = {
  ojos: () => { const m = Object.keys(D.album).map(Number).sort((a, b) => D.album[b] - D.album[a]), f = Array.from({ length: TOTAL }, (_, i) => i).filter((i) => !D.album[i]); return [h('h2', {}, `${m.length} de ${TOTAL} pares`), h('p', {}, 'Cada día encuentra uno. Los demás se consiguen juntándolo con otro Canica.'), h('ul', { class: 'album' }, m.map((n) => { const q = par(n); return h('li', {}, h('button', { 'aria-pressed': String(n === D.ojos), onclick: () => ver(n) }, lz(n), h('b', {}, q.nombre), h('span', {}, n === D.suyo ? 'Con el que nació' : RAREZAS[q.rareza]))); })), h('h3', {}, 'Le faltan'), h('ul', { class: 'album falta' }, f.map((n) => h('li', {}, lz(n, true), h('span', {}, RAREZAS[par(n).rareza]))))]; },
  sentidos: () => { const T = [['mov', 'Movimiento', 'Se marea si lo sacudes, se asusta si se cae y se duerme si lo meces.'], ['vista', 'Vista', 'Te sigue con la mirada y entiende tus manos y tu cara. La primera vez baja unos 20 MB.'], ['oido', 'Oído', 'El ruido lo angustia. También sirve para encontrar a otro Canica.'], ['clima', 'Temperatura', 'Usa la de donde estás. Con frío tiembla y con calor se derrite.']]; return [h('h2', {}, 'Dale sentidos'), h('p', {}, 'La cámara y el micrófono se usan aquí mismo. Nada se graba ni se manda.'), h('ul', { class: 'sent' }, T.map(([k, n, x]) => { const on = !!{ mov, vista: camara, oido: mic, clima: temp != null }[k], es = h('small', { role: 'status' }, falla[k] || (k === 'clima' && temp != null ? `Ahora siente ${temp}°.` : '')), b = h('button', { role: 'switch', 'aria-checked': String(on), 'aria-label': n, onclick: async () => { b.disabled = true; es.textContent = on ? '' : k === 'vista' ? 'Abriendo los ojos…' : 'Un momento…'; await sentido(k, !on); if (hoja.open && b.isConnected) abre('sentidos'); } }); return h('li', {}, h('div', {}, h('b', {}, n), h('span', {}, x), es), b); }), h('li', {}, h('div', {}, h('b', {}, 'Ruiditos'), h('span', {}, 'Suena bajito cuando algo le pasa.')), h('button', { role: 'switch', 'aria-checked': String(D.voz), 'aria-label': 'Ruiditos', onclick: () => { D.voz = ajuste.si = !D.voz; guarda(); abre('sentidos'); suena('hola'); } }))), h('button', { class: 'btn', onclick: () => hoja.close() }, 'Listo')]; },
  juntar: () => { const u = `${location.origin}${location.pathname}#o=${D.ojos}-${D.manas[0]}`, q = globalThis.qrcode?.(0, 'M'); if (q) { q.addData(u); q.make(); } const z = h('div', { class: 'qr' }); if (q) z.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); return [h('h2', {}, 'Junta dos teléfonos'), h('p', {}, 'Se reconocen por sonido: se cambian los ojos, se pegan una maña y juegan un rato. Pónganlos a menos de un palmo, con volumen, y toquen el botón en los dos.'), falla.oido ? h('p', { class: 'mal', role: 'alert' }, falla.oido) : null, h('button', { class: 'btn', onclick: juntar }, 'Buscar a otro'), h('h3', {}, 'O sin sonido'), h('p', {}, 'Escanea este código con el otro teléfono y su Canica recibe estos ojos.'), z, h('button', { class: 'btn dos', onclick: async (e) => { try { if (navigator.share) await navigator.share({ title: 'Canica', text: `Te paso los ojos de mi Canica: ${L.nombre}`, url: u }); else { await navigator.clipboard.writeText(u); e.target.textContent = 'Enlace copiado'; } } catch { /* cancelado */ } } }, 'Mandar los ojos')]; },
  sobre: () => { const li = (x) => h('ul', { class: 'cosas' }, x.map(([a, b]) => h('li', {}, h('b', {}, a), h('span', {}, b)))); return [h('h2', {}, TEMPLES[D.temple]), h('p', {}, C.confianza > 0.75 ? 'Confía muchísimo en ti.' : C.confianza > 0.45 ? 'Te tiene confianza.' : C.confianza > 0.2 ? 'Anda con recelo contigo.' : 'No confía en ti. Acarícialo con calma.'), h('h3', {}, 'Sus mañas'), h('p', {}, `${D.manas.map((m) => MANAS[m].nombre).join(', ')}.${D.encuentros ? ` Se ha encontrado con otros ${D.encuentros} ${D.encuentros === 1 ? 'vez' : 'veces'}.` : ''}`), h('h3', {}, 'Con tus manos, frente a la cámara'), li([['Pulgar arriba', 'Te enseña la batería.'], ['Pulgar abajo', 'Se pone triste.'], ['Seña grosera', 'Se pone triste. A la tercera, se enoja.'], ['Palma abierta', 'Te saluda.'], ['Amor y paz', 'Te guiña.'], ['Puño', 'Se encoge.'], ['Apuntar', 'Sigue tu dedo.']]), h('h3', {}, 'Con tu cara'), li([['Moverte', 'Te sigue; de cerca, se le juntan los ojos.'], ['Sonreír', 'Se contenta.'], ['Guiñar', 'Te guiña.'], ['Taparte y asomarte', 'Se muere de risa.']]), h('h3', {}, 'Con el teléfono'), li([['Sacudirlo', 'Se marea y luego se enoja contigo.'], ['Dejarlo caer en blando', 'Abre los ojotes.'], ['Boca abajo', 'Se duerme.'], ['Mecerlo', 'Se arrulla.'], ['Ponerlo de lado', 'Se endereza.'], ['Conectarlo', 'Se contenta (en Android).']]), h('h3', {}, 'Con el dedo'), li([['Acariciarlo', 'Cierra los ojos de gusto. Mucho, y se enamora.'], ['Picarle un ojo', 'Le duele. A la tercera, se enoja.'], ['Taparle los dos', 'No ve nada; destápalo.']]), h('h3', {}, 'Con ruido'), li([['Música fuerte', 'Se angustia hasta que baja.'], ['Un aplauso', 'Brinca del susto.'], ['Soplarle', 'Aprieta los ojos.']])]; },
};
$('#asa').onclick = () => abre('ojos'); $('#no-junta').onclick = fin;

function porEnlace() { const m = /^#o=(\d{1,3})-(\d{1,2})$/.exec(location.hash); if (!m) return; history.replaceState(null, '', location.pathname + location.search); const n = +m[1], a = +m[2]; if (!ent(n, TOTAL)) return; const f = () => (empezado && !C.dormido && !cambio ? conoce(n, a, true) : setTimeout(f, 1200)); f(); }
mide(); tiñe(); addEventListener('resize', mide); porEnlace(); addEventListener('hashchange', porEnlace); requestAnimationFrame(ciclo); guarda();
if ('serviceWorker' in navigator && !LOCAL) navigator.serviceWorker.register('sw.js').catch(() => {});
if (LOCAL) window.__canica = { C, D, G, E, ponte, conoce, juntar, get junta() { return junta; }, set temp(x) { temp = x; }, get temp() { return temp; }, set bat(x) { bat = x; }, set mov(x) { mov = x; }, get camara() { return camara; }, get mic() { return mic; }, sentido, falla };
