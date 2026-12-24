import { h } from './dom.js';
import { Criatura } from './criatura.js';
import { COMIDA, UI } from './iconos.js';
import { silabas } from './genes.js';
import { fx, hablar, vibrar, nota } from './sonido.js';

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
      fin(p, texto) { if (!vivo) return; fx.logro(); k.saltar(); area.append(h('div', { clase: 'fin' }, h('h3', {}, texto), h('p', {}, `${look.nombre} quedó de mejor ánimo.`), h('button', { clase: 'btn', onclick: () => cerrar(p) }, 'Volver al bolsillo'))); area.lastChild.querySelector('button').focus(); } });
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
      if (t > DUR) { fin = true; cosas = []; j.fin(Math.min(100, pts * 3), `${pts} ${pts === 1 ? 'bocado' : 'bocados'}`); }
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
      if (!bien) { k.hacer('risa', 1.2); fx.mal(); await espera(900); return j.fin(Math.min(100, racha * 13), racha ? `Repitieron ${racha} ${racha === 1 ? 'sonido' : 'sonidos'}` : 'Casi le entiendes'); }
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
    j.fin(ac * 20, `La encontraste ${ac} de ${R}`);
  };
  f.op = { base: 0.72, tam: Math.min(0.5, look.tam * 0.55) };
  return marco('Escondite', look, f);
}
