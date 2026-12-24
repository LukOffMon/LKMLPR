import { h } from './dom.js';
import { Criatura } from './criatura.js';
import { COMIDA, UI } from './iconos.js';
import { silabas } from './genes.js';
import { fx, hablar, vibrar, nota, cancion } from './sonido.js';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Marco común: diálogo a pantalla completa. `corre(j)` arma el juego y llama j.fin(puntos, texto). */
function marco(titulo, look, corre) {
  return new Promise((listo) => {
    const marca = h('span', { clase: 'marcador', 'aria-live': 'polite' }, '0'), area = h('div', { clase: 'area' }), cv = h('canvas');
    area.append(cv);
    const d = h('dialog', { clase: 'juego tela-mezclilla', 'aria-label': titulo }, h('div', { clase: 'cab' }, h('h2', {}, titulo), marca, h('button', { clase: 'ico', svg: UI.cerrar, 'aria-label': 'Salir del juego', onclick: () => cerrar(null) })), area);
    document.body.append(d); d.tabIndex = -1; d.setAttribute('autofocus', ''); d.showModal(); d.focus();
    let vivo = true, k;
    const cerrar = (p) => { if (!vivo) return; vivo = false; k.parar(); d.close(); d.remove(); listo(p); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(null); });
    k = new Criatura(cv, look.genes, { ...look, densidad: 0.6, ...(corre.op || {}) });
    corre({ d, area, cv, k, look, marca: (x) => { marca.textContent = x; }, vivo: () => vivo,
      fin(p, marca, texto) { if (!vivo) return; const rec = marca > (look.record ?? -1) && marca > 0; fx.logro(); k.saltar(); area.append(h('div', { clase: 'fin' }, h('h3', {}, texto), h('p', {}, rec ? (look.record == null ? 'Primera marca. A ver quién la rompe.' : `Nuevo récord. El anterior era ${look.record}.`) : look.record ? `Su récord es ${look.record}.` : `${look.nombre} quedó de mejor ánimo.`), h('button', { clase: 'btn', onclick: () => cerrar({ p, marca }) }, 'Listo'))); area.lastChild.querySelector('button').focus(); } });
  });
}

/** Atrapa migas y esquiva alfileres, arrastrando el dedo (o con las flechas). */
export function migas(look) {
  const f = (j) => {
    const { k, cv, area } = j, imgs = Object.values(COMIDA).map((s) => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"')); return i; });
    const av = h('p', { clase: 'aviso' }, 'Arrastra para moverla. Come lo que caiga, menos los alfileres.'); area.append(av);
    let cosas = [], t = 0, sig = 0.4, pts = 0, fin = false, tx = 0, tecla = 0; const DUR = 35;
    const lim = () => (k.W / 2) / k.R - 0.75;
    const mover = (e) => { tx = (e.clientX - cv.getBoundingClientRect().left - k.ox) / k.R; };
    cv.addEventListener('pointerdown', mover); cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') mover(e); });
    const tec = (e) => { const v = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (v) tecla = e.type === 'keydown' ? v : 0; };
    j.d.addEventListener('keydown', tec); j.d.addEventListener('keyup', tec);
    const orig = k.dibujar.bind(k);
    k.dibujar = () => {
      orig(); const c = k.cx, z = Math.min(46, k.W * 0.12);
      for (const o of cosas) {
        c.save(); c.translate(o.x, o.y); c.rotate(o.a);
        if (o.alf) { c.strokeStyle = '#e8edf6'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -z * 0.35); c.lineTo(0, z * 0.6); c.stroke(); c.fillStyle = '#d8322b'; c.beginPath(); c.arc(0, -z * 0.42, z * 0.17, 0, 7); c.fill(); }
        else { c.fillStyle = 'rgba(255,255,255,.92)'; c.beginPath(); c.arc(0, 0, z * 0.62, 0, 7); c.fill(); if (o.img.complete) c.drawImage(o.img, -z / 2, -z / 2, z, z); }
        c.restore();
      }
    };
    k.arrancar((dt) => {
      if (fin) return; t += dt; if (t > 4) av.hidden = true;
      if (tecla) tx += tecla * dt * 5; tx = Math.max(-lim(), Math.min(lim(), tx)); k.irA = tx; k.vx += (tx - k.x) * 26 * dt; k.mira = [Math.max(-1, Math.min(1, tx - k.x)), -0.7]; k.miraFija = 1;
      if ((sig -= dt) < 0) { sig = Math.max(0.36, 0.85 - t * 0.014); const alf = Math.random() < 0.16 + t * 0.005; cosas.push({ x: 30 + Math.random() * (k.W - 60), y: -30, v: 130 + t * 5 + Math.random() * 70, a: 0, w: (Math.random() - 0.5) * (alf ? 0.6 : 3), alf, img: imgs[Math.floor(Math.random() * imgs.length)] }); }
      const cx = k.ox + k.x * k.R, cy = k.oy + k.y * k.R;
      cosas = cosas.filter((o) => {
        o.y += o.v * dt; o.a += o.w * dt;
        if (Math.hypot(o.x - cx, (o.y - cy) * 1.05) < k.R * 0.95) {
          if (o.alf) { pts = Math.max(0, pts - 3); k.hacer('enojo', 0.9); fx.mal(); vibrar(90); k.vr += 3; } else { pts++; k.hacer('come', 0.5); fx.toque(); k.soltar('miga', 3); k.vap = 1; }
          j.marca(pts); return false;
        }
        return o.y < k.H + 40;
      });
      if (t > DUR) { fin = true; cosas = []; j.fin(Math.min(100, pts * 3), pts, `${pts} ${pts === 1 ? 'bocado' : 'bocados'}`); }
    });
  };
  f.op = { tam: Math.min(0.46, look.tam * 0.5), base: 0.95 };
  return marco('Lluvia de migas', look, f);
}

/** Repite lo que dice, en su idioma. */
export function eco(look) {
  const f = async (j) => {
    const { k, area } = j; k.arrancar();
    const todas = [...new Set(Object.values(look.genes.idioma).flatMap(silabas))]; const sil = [];
    while (sil.length < 4 && todas.length) sil.push(todas.splice(Math.floor(Math.random() * todas.length), 1)[0]);
    const av = h('p', { clase: 'aviso', 'aria-live': 'polite' }), tonos = [392, 494, 587, 698]; let sec = [], turno = false, i = 0, resuelve;
    const bot = sil.map((x, n) => h('button', { onclick: () => pulsa(n) }, x)); area.append(av, h('div', { clase: 'eco' }, bot));
    const suena = (n, ms = 330) => { bot[n].classList.add('on'); nota(tonos[n], 0, 0.3, 'triangle', 0.16); hablar(sil[n], look.genes, { edad: look.edad, alAbrir: (v) => { k.boca = v; } }); setTimeout(() => bot[n].classList.remove('on'), ms); };
    const pulsa = (n) => { if (!turno) return; suena(n, 200); vibrar(15); if (sec[i] !== n) { turno = false; resuelve(false); } else if (++i === sec.length) { turno = false; resuelve(true); } };
    const activa = (v) => bot.forEach((b) => { b.disabled = !v; });
    let racha = 0;
    for (;;) {
      sec.push(Math.floor(Math.random() * 4)); activa(false); av.textContent = 'Escúchala…'; await espera(750);
      for (const n of sec) { if (!j.vivo()) return; suena(n); await espera(Math.max(300, 560 - sec.length * 20)); }
      if (!j.vivo()) return; activa(true); av.textContent = 'Te toca repetir'; i = 0; turno = true;
      const bien = await new Promise((r) => { resuelve = r; }); if (!j.vivo()) return;
      if (!bien) { k.hacer('risa', 1.2); fx.mal(); await espera(900); return j.fin(Math.min(100, racha * 13), racha, racha ? `Repitieron ${racha} ${racha === 1 ? 'sonido' : 'sonidos'}` : 'Casi le entiendes'); }
      racha = sec.length; j.marca(racha); k.hacer('feliz', 0.9); k.saltar(0.6);
    }
  };
  f.op = { base: 0.56, tam: look.tam * 0.82 };
  return marco('Eco', look, f);
}

/** ¿En cuál bolsillo quedó? */
export function escondite(look) {
  const f = async (j) => {
    const { k, area } = j; const R = 5; let ac = 0; const av = h('p', { clase: 'aviso', 'aria-live': 'polite' }); area.append(av);
    const pos = [3, 36, 69], B = [0, 1, 2].map((n) => { const b = h('button', { clase: 'bols', 'aria-label': `Bolsillo ${n + 1}`, estilo: `left:${pos[n]}%`, onclick: () => elige && elige(n) }); area.append(b); return b; });
    let elige = null; k.arrancar(); const xDe = (l) => ((pos[l] + 14) / 100 * k.W - k.ox) / k.R;
    for (let r = 0; r < R; r++) {
      const lug = [0, 1, 2]; const en = Math.floor(Math.random() * 3);
      B.forEach((b, n) => { b.style.left = pos[n] + '%'; b.style.zIndex = 0; }); await espera(420); if (!j.vivo()) return;
      av.textContent = `Ronda ${r + 1} de ${R}. Fíjate dónde se mete.`; k.oculta = false; k.irA = xDe(en); await espera(1150); k.saltar(0.9); await espera(330); if (!j.vivo()) return;
      k.oculta = true; k.cx.clearRect(0, 0, k.cv.width, k.cv.height); fx.toque(); const vel = Math.max(170, 400 - r * 50); B.forEach((b) => { b.style.transitionDuration = vel + 'ms'; }); await espera(300);
      for (let q = 0; q < 4 + r * 2; q++) { const a = Math.floor(Math.random() * 3), b = (a + 1 + Math.floor(Math.random() * 2)) % 3; [lug[a], lug[b]] = [lug[b], lug[a]]; B.forEach((x, n) => { x.style.left = pos[lug[n]] + '%'; }); B[a].style.zIndex = 1; B[b].style.zIndex = 0; await espera(vel + 40); if (!j.vivo()) return; }
      av.textContent = '¿En cuál está?'; const n = await new Promise((x) => { elige = x; }); elige = null; if (!j.vivo()) return;
      const bien = n === en; if (bien) j.marca(++ac);
      k.irA = xDe(lug[en]); k.x = k.irA; k.oculta = false; k.saltar(1); k.hacer(bien ? 'feliz' : 'risa', 1.2); bien ? fx.bien() : fx.mal(); av.textContent = bien ? 'La encontraste' : 'Estaba acá. Se está riendo.'; await espera(1300); if (!j.vivo()) return;
    }
    j.fin(ac * 20, ac, `La encontraste ${ac} de ${R}`);
  };
  f.op = { base: 0.72, tam: Math.min(0.5, look.tam * 0.55) };
  return marco('Escondite', look, f);
}

/** Corre sola; toca para brincar botones. Mantener presionado brinca más alto. */
export function brincos(look) {
  const f = (j) => {
    const { k, cv, area } = j, av = h('p', { clase: 'aviso' }, 'Toca para brincar. Mantén presionado para llegar más alto.'); area.append(av); let t = 0, pts = 0, vidas = 3, obs = [], hilos = [], sig = 1.6, sh = 1.1, y = 0, vy = 0, ap = false, inv = 0, fin = false, x0 = 0;
    const col = ['#f2a32c', '#d8322b', '#8fd0f2', '#97c777', '#f283b0'], sube = () => { if (y === 0) { vy = -7.6; k.vap = 1; fx.toque(); vibrar(8); } ap = true; }, baja = () => { ap = false; };
    area.addEventListener('pointerdown', sube); addEventListener('pointerup', baja); j.d.addEventListener('keydown', (e) => { if ([' ', 'ArrowUp'].includes(e.key) && !e.repeat) { e.preventDefault(); sube(); } }); j.d.addEventListener('keyup', baja); k.miraFija = 99; k.mira = [0.9, 0];
    const orig = k.dibujar.bind(k), S = () => k.oy + k.g.cuerpo.ry * k.R;
    k.dibujar = () => {
      k.oculta = false; orig(); const c = k.cx, s = S(), z = k.R; c.save(); c.globalCompositeOperation = 'destination-over'; c.strokeStyle = '#f2a32c'; c.lineWidth = 4; c.lineCap = 'round'; c.setLineDash([14, 10]); c.lineDashOffset = x0 * z; c.beginPath(); c.moveTo(0, s + z * 0.12); c.lineTo(k.W, s + z * 0.12); c.stroke(); c.setLineDash([]); c.fillStyle = 'rgba(8,16,56,.28)'; c.fillRect(0, s + z * 0.12, k.W, k.H); for (let i = 0; i < 7; i++) { const X = ((i * 0.2 - x0 * 0.03) % 1.4 + 1.4) % 1.4 * k.W - k.W * 0.2; c.fillStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.roundRect(X, s - z * (3 + (i % 3)), z * 1.5, z * 1.9, [4, 4, 20, 20]); c.fill(); } c.restore();
      for (const o of obs) { const X = o.x * z, r = o.r * z; c.save(); c.translate(X, s + z * 0.08 - r); c.rotate(-o.x * 0.9 / o.r); c.fillStyle = o.k; c.strokeStyle = '#16224a'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(0, 0, r * 0.68, 0, 7); c.stroke(); c.fillStyle = '#16224a'; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.arc(a * r * 0.24, b * r * 0.24, r * 0.1, 0, 7); c.fill(); } c.restore(); }
      for (const o of hilos) { const X = o.x * z, Y = s - o.y * z, q = z * 0.26; c.fillStyle = '#e8c79a'; c.strokeStyle = '#16224a'; c.lineWidth = 2; c.fillRect(X - q, Y - q * 1.1, q * 2, q * 0.5); c.strokeRect(X - q, Y - q * 1.1, q * 2, q * 0.5); c.fillRect(X - q, Y + q * 0.6, q * 2, q * 0.5); c.strokeRect(X - q, Y + q * 0.6, q * 2, q * 0.5); c.fillStyle = '#f283b0'; c.fillRect(X - q * 0.7, Y - q * 0.6, q * 1.4, q * 1.2); c.strokeRect(X - q * 0.7, Y - q * 0.6, q * 1.4, q * 1.2); }
      for (let i = 0; i < 3; i++) { c.fillStyle = i < vidas ? '#f283b0' : 'rgba(255,255,255,.25)'; c.beginPath(); c.arc(24 + i * 22, 56, 8, 0, 7); c.fill(); }
    };
    k.arrancar((dt) => {
      if (fin) return; dt = Math.min(dt, 0.05); t += dt; if (t > 4) av.hidden = true; const v = 4.6 + Math.min(4.4, t * 0.075); x0 += v * dt; const px = (k.ox = Math.min(k.W * 0.26, 170)) / k.R;
      vy += (ap && vy < 0 ? 15 : 27) * dt; y = Math.min(0, y + vy * dt); if (y === 0) { if (vy > 3) k.vap = 1; vy = 0; } k.y = y; k.vy = 0; k.x = 0; k.rot = Math.max(-0.2, Math.min(0.25, vy * 0.03)); inv -= dt; k.cv.style.opacity = inv > 0 && Math.sin(t * 40) > 0 ? 0.55 : 1;
      const an = k.W / k.R + 1; if ((sig -= dt) < 0) { sig = Math.max(0.75, 1.75 - t * 0.012) * (0.75 + Math.random() * 0.7); obs.push({ x: an, r: 0.28 + Math.random() * 0.24, k: col[Math.floor(Math.random() * 5)] }); } if ((sh -= dt) < 0) { sh = 1.2 + Math.random(); hilos.push({ x: an, y: 1.1 + Math.random() * 1.9 }); }
      const cy = k.g.cuerpo.ry - y; obs = obs.filter((o) => { o.x -= v * dt; if (inv < 0 && Math.hypot((o.x - px) * 1.05, cy - o.r) < 0.78 + o.r * 0.7) { vidas--; inv = 1.3; k.hacer('susto', 0.9); fx.mal(); vibrar(90); if (!vidas) { fin = true; k.cv.style.opacity = 1; setTimeout(() => { k.dibujar = orig; k.ox = k.W / 2; k.y = 0; j.fin(Math.min(100, pts * 3), pts, `${pts} ${pts === 1 ? 'punto' : 'puntos'}`); }, 500); } } if (!o.ok && o.x < px - 0.6) { o.ok = 1; if (inv < 0) j.marca(++pts); } return o.x > -1; });
      hilos = hilos.filter((o) => { o.x -= v * dt; if (Math.hypot(o.x - px, cy - o.y) < 1.15) { pts += 2; j.marca(pts); fx.boton(); k.soltar('brillo', 4); return false; } return o.x > -1; });
    });
  };
  f.op = { base: 0.74, tam: Math.min(0.36, look.tam * 0.4) };
  return marco('Brincos', look, f);
}

/** Su canción baja por tres hilos; toca el parche cuando la nota llega. */
export function baile(look) {
  const f = (j) => {
    const { k, area } = j, g = look.genes, C = cancion(g), COL = ['#f2a32c', '#8fd0f2', '#f283b0'], av = h('p', { clase: 'aviso' }, 'Toca cada parche cuando la nota le caiga encima.'); area.append(av); let t = -2.2, ac = 0, falla = 0, fin = false; const A0 = 0.32; let q = 0; const notas = [];
    for (let v = 0; v < 2; v++) for (const n of C.notas) { notas.push({ t: q, ca: n.n % 3, f: n.f, s: n.s, d: n.d * C.tempo }); q += n.d * C.tempo * (v ? 0.88 : 1); }
    const bs = COL.map((c, i) => h('button', { 'aria-label': `Parche ${i + 1}`, estilo: `background:${c}`, onpointerdown: (e) => { e.preventDefault(); toca(i); } })); area.append(h('div', { clase: 'baile' }, bs));
    const toca = (i) => { bs[i].classList.add('on'); setTimeout(() => bs[i].classList.remove('on'), 110); const n = notas.filter((x) => !x.h && x.ca === i && Math.abs(x.t - t) < 0.24).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0]; if (!n) { falla++; return; } n.h = Math.abs(n.t - t) < 0.1 ? 2 : 1; ac += n.h === 2 ? 1 : 0.7; j.marca(Math.round(ac)); nota(n.f, 0, n.d, 'triangle', 0.25); hablar(n.s, g, { edad: look.edad, animo: 1, alAbrir: (v) => { k.boca = v; } }); k.hacer('baila', 0.6); k.soltar('nota', 1); vibrar(12); };
    j.d.addEventListener('keydown', (e) => { const i = { ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2, 1: 0, 2: 1, 3: 2 }[e.key]; if (i != null && !e.repeat) toca(i); });
    const orig = k.dibujar.bind(k); k.dibujar = () => { orig(); const c = k.cx, a = Math.min(k.W, 420), x0 = (k.W - a) / 2, Y1 = k.H - 74, Y0 = k.H * A0; for (let i = 0; i < 3; i++) { const X = x0 + a * (i + 0.5) / 3; c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 3; c.setLineDash([9, 8]); c.beginPath(); c.moveTo(X, Y0); c.lineTo(X, Y1); c.stroke(); c.setLineDash([]); } for (const n of notas) { const p = 1 - (n.t - t) / 1.9; if (n.h || p < 0 || p > 1.12) continue; const X = x0 + a * (n.ca + 0.5) / 3, Y = Y0 + (Y1 - Y0) * p, r = 20 * Math.min(1, p * 5); c.fillStyle = COL[n.ca]; c.strokeStyle = '#16224a'; c.lineWidth = 3; c.beginPath(); c.arc(X, Y, r, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#16224a'; for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.arc(X + u * r * 0.26, Y + v * r * 0.26, r * 0.11, 0, 7); c.fill(); } } };
    k.arrancar((dt) => { if (fin) return; t += dt; if (t > 2) av.hidden = true; for (const n of notas) if (!n.h && t > n.t + 0.24) n.h = -1; if (t > q + 0.8) { fin = true; const pc = Math.max(0, Math.round((ac - Math.min(ac * 0.4, falla * 0.25)) / notas.length * 100)); k.dibujar = orig; j.fin(pc, pc, pc >= 90 ? `${pc}%. Se la saben` : pc >= 60 ? `${pc}% a ritmo` : `${pc}%. Fue baile libre`); } });
  };
  f.op = { base: 0.4, tam: look.tam * 0.62 };
  return marco('Baile', look, f);
}

/** Memoria con parches. */
export function pares(look) {
  const f = async (j) => {
    const { k, area } = j; k.arrancar(); const av = h('p', { clase: 'aviso', 'aria-live': 'polite' }, 'Encuentra las ocho parejas.'), ids = Object.keys(COMIDA).sort(() => Math.random() - 0.5).slice(0, 8), M = [...ids, ...ids].sort(() => Math.random() - 0.5); let ab = [], int = 0, hechas = 0, listo; const todo = new Promise((r) => { listo = r; });
    const bs = M.map((id, i) => h('button', { 'aria-label': `Parche ${i + 1}, tapado`, onclick: () => toca(i) }, h('span', { svg: COMIDA[id] }))); area.append(av, h('div', { clase: 'pares' }, bs));
    const toca = async (i) => { if (ab.length > 1 || ab.includes(i) || bs[i].disabled) return; ab.push(i); bs[i].classList.add('ve'); bs[i].setAttribute('aria-label', M[i]); fx.toque(); if (ab.length < 2) return; j.marca(++int); const [a, b] = ab; await espera(M[a] === M[b] ? 260 : 760); if (!j.vivo()) return; if (M[a] === M[b]) { for (const x of [a, b]) { bs[x].disabled = true; bs[x].classList.add('ok'); } fx.bien(); k.hacer('feliz', 0.9); k.saltar(0.5); if (++hechas === 8) listo(); } else for (const x of [a, b]) { bs[x].classList.remove('ve'); bs[x].setAttribute('aria-label', `Parche ${x + 1}, tapado`); } ab = []; };
    await todo; if (!j.vivo()) return; const p = Math.max(20, Math.min(100, 100 - (int - 9) * 5)); await espera(500); j.fin(p, p, `En ${int} intentos`);
  };
  f.op = { base: 0.3, tam: look.tam * 0.55 };
  return marco('Pares', look, f);
}
