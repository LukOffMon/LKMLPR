// Lo que siente y cómo se le nota. Sin pantalla ni sensores: se puede probar solo.
export const TEMPLES = { nervioso: 'Se asusta fácil', flojo: 'Se duerme en donde sea', enojon: 'Le duran los corajes', carinoso: 'Perdona rápido', curioso: 'Todo lo quiere ver', tranquilo: 'Casi nada lo altera' };
const AJ = { nervioso: { ansia: 1.6, susto: 1.4 }, flojo: { sueno: 2.2 }, enojon: { enojo: 1.6, perdon: 0.5 }, carinoso: { enojo: 0.6, perdon: 2, amor: 1.5 }, curioso: { sueno: 0.6, mira: 1.7 }, tranquilo: { ansia: 0.6, susto: 0.6, enojo: 0.7 } };
/** Mañas: pequeños hábitos que se contagian. f(t de 0 a 1) → cambios sobre la pose. */
const onda = (t, n = 1) => Math.sin(t * Math.PI * n);
export const MANAS = [
  ['guino', 'Guiñar', 0.7, (t) => ({ cierra: [0, onda(t) > 0.3 ? 1 : 0] })], ['bizco', 'Hacer bizco', 1.8, (t) => ({ junta: Math.min(1, onda(t) * 2) })], ['hipo', 'Tener hipo', 1.5, (t) => ({ dy: -0.16 * Math.max(0, onda(t * 3 % 1)) ** 4, p: 1 })], ['rodar', 'Voltear los ojos', 1.3, (t) => ({ gx: Math.cos(-Math.PI + t * 6.28) * 0.9, gy: -Math.abs(Math.sin(t * 6.28)) * 0.95 })],
  ['lento', 'Parpadear lentísimo', 2.4, (t) => ({ cierra: [onda(t) ** 0.6, onda(t) ** 0.6] })], ['estornudo', 'Estornudar', 1.7, (t) => (t < 0.62 ? { gy: -t, cierra: [t * 0.9, t * 0.9], dy: -t * 0.08 } : { cierra: [1, 1], dy: 0.14 * onda((t - 0.62) / 0.38) })], ['recelo', 'Desconfiar', 2.6, (t) => ({ cierra: [0.42, 0.42], gx: Math.sin(t * 7) * 0.9 })], ['tic', 'Un tic en el ojo', 1, (t) => ({ cierra: [Math.max(0, Math.sin(t * 38)) * 0.45, 0] })],
  ['baile', 'Bailar', 2.8, (t) => ({ dx: Math.sin(t * 19) * 0.13, giro: Math.sin(t * 19) * 0.12, dy: -Math.abs(Math.sin(t * 19)) * 0.06 })], ['camaleon', 'Un ojo para cada lado', 2.2, (t) => ({ sep: onda(t) })], ['brinco', 'Brincar', 1.1, (t) => ({ dy: -0.24 * Math.abs(onda(t, 2)), sy: 1 + 0.12 * Math.sin(t * 12.6) })], ['crece', 'Abrir un ojo de más', 1.6, (t) => ({ uno: 0.3 * onda(t) })],
  ['no', 'Decir que no', 1.2, (t) => ({ gx: Math.sin(t * 19) * 0.9, dx: Math.sin(t * 19) * 0.05 })], ['si', 'Decir que sí', 1.1, (t) => ({ gy: Math.sin(t * 19) * 0.8, dy: Math.sin(t * 19) * 0.05 })], ['fijo', 'Quedarse viendo fijo', 3, () => ({ gx: 0, gy: 0, p: 0.72, quieto: 1 })], ['ola', 'Hacer la ola', 1.4, (t) => ({ ola: Math.sin(t * 12.6) })],
].map(([id, nombre, dura, f]) => ({ id, nombre, dura, f }));

//             párpado, ángulo, abajo, curva, pupila, sx, sy
const P = (a = 0, ang = 0, b = 0, curva = 0, p = 1, sx = 1, sy = 1, mas = {}) => ({ a, ang, b, curva, p, sx, sy, mareo: 0, amor: 0, ...mas });
export const POSES = {
  normal: P(), feliz: P(0, 0, 0.36, 0.34, 1.12, 1.03, 0.98), risa: P(0.5, 0, 0.5, 0.5, 1, 1.06, 0.92), triste: P(0.24, -0.34, 0, 0, 1.22, 0.96, 0.96), enojo: P(0.27, 0.42, 0.1, 0, 0.72, 1.04, 0.96), ansia: P(0, -0.1, 0, 0, 0.46, 0.94, 1.08), susto: P(0, 0, 0, 0, 0.36, 1.1, 1.16), frio: P(0.2, -0.12, 0.2, 0.1, 0.78, 0.88, 0.9), calor: P(0.4, -0.12, 0.08, 0, 1.05, 1.08, 0.84),
  mareo: P(0.05, 0, 0.05, 0, 1, 1, 1, { mareo: 1 }), dolor: P(0.5, 0.2, 0.5, 0.5, 1, 1, 0.85), amor: P(0, 0, 0.16, 0.2, 1.15, 1.06, 1.06, { amor: 1 }), sueno: P(0.52, -0.06, 0, 0, 1, 1, 0.95), dormido: P(0.5, 0, 0.5, 0, 1), gusto: P(0.42, 0, 0.42, 0.45, 1, 1.05, 0.95), curioso: P(0, 0, 0, 0, 1.25, 1.05, 1.07), recelo: P(0.36, 0.1, 0.26, 0, 0.8), bateria: P(), caida: P(0, 0, 0, 0, 0.28, 0.92, 1.26),
};
const cl = (x) => Math.max(0, Math.min(1, x));
export class Cerebro {
  constructor({ temple = 'tranquilo', manas = [0], confianza = 0.5, azar = Math.random } = {}) {
    Object.assign(this, { temple, manas, confianza, azar, dormido: true, t: 0, quieto: 0, mareo: 0, enojo: 0, triste: 0, ansia: 0, amor: 0, feliz: 0, risa: 0, susto: 0, dolor: 0, gusto: 0, recelo: 0, sueno: 0, bat: 0, golpeOjo: -1, groserias: 0, mana: null, proxMana: 9, gx: 0, gy: 0, proxMira: 1, fuera: 0, ruidoT: 0, coraje: false, dice: [] }); this.k = { ansia: 1, susto: 1, enojo: 1, perdon: 1, amor: 1, sueno: 1, mira: 1, ...AJ[temple] };
  }
  avisa(x) { this.dice.push(x); }
  despierta(brusco) { if (!this.dormido) return; this.dormido = false; this.sueno = 0; this.quieto = 0; if (brusco) { this.susto = 1; this.enojo = Math.max(this.enojo, 0.45 * this.k.enojo); } else this.recelo = 0.5; this.avisa('despierta'); }
  duerme() { if (this.dormido) return; this.dormido = true; this.mana = null; this.avisa('duerme'); }
  /** Algo le pasó. */
  siente(q, d = 1) {
    const k = this.k; if (this.dormido) { if (['toque', 'caricia', 'cara', 'hola', 'juntos'].includes(q)) this.despierta(false); else if (['sacudida', 'golpe', 'caida', 'aplauso', 'ojo'].includes(q)) this.despierta(true); else return; } this.quieto = 0; this.sueno = Math.max(0, this.sueno - 0.5);
    const conf = (x) => { this.confianza = cl(this.confianza + x); };
    if (q === 'sacudida') { this.mareo = Math.min(1.6, this.mareo + 0.34 * d); if (this.mareo > 0.5) this.coraje = true; this.gusto = this.amor = this.feliz = 0; conf(-0.004); }
    else if (q === 'caida') { this.susto = 1.4; this.caida = 0.6; } else if (q === 'golpe') { this.dolor = 1; this.susto = 0.6; }
    else if (q === 'aplauso') { this.susto = Math.min(1.3, 0.9 * k.susto); } else if (q === 'ojo') { this.golpeOjo = d; this.dolor = 1; this.picos = (this.picos || 0) + 1; if (this.picos >= 3) { this.enojo = Math.max(this.enojo, 0.8 * k.enojo); this.avisa('enojo'); } conf(-0.01); }
    else if (q === 'toque') this.recelo = Math.max(0, this.recelo - 0.3); else if (q === 'caricia') { this.gusto = Math.min(1, this.gusto + 0.1 * d); this.enojo = Math.max(0, this.enojo - 0.05 * d * k.perdon); this.triste = Math.max(0, this.triste - 0.06 * d); this.ansia = Math.max(0, this.ansia - 0.04 * d); this.picos = 0; conf(0.002 * d); if (this.gusto >= 1 && this.confianza > 0.55 && this.amor <= 0) { this.amor = 1 * k.amor; this.avisa('amor'); } }
    else if (q === 'pulgar') { this.bat = 3.4; this.avisa('bateria'); } else if (q === 'groseria') { this.groserias++; if (this.groserias >= 3) { this.enojo = 1 * k.enojo; this.groserias = 0; this.avisa('enojo'); } else { this.triste = 1; this.avisa('triste'); } this.feliz = this.amor = 0; conf(-0.03); }
    else if (q === 'pulgarabajo') { this.triste = Math.max(this.triste, 0.75); this.avisa('triste'); } else if (q === 'hola') { this.feliz = 1; this.haz('ola'); this.avisa('hola'); } else if (q === 'paz') { this.feliz = 0.7; this.haz('guino'); } else if (q === 'guino') this.haz('guino'); else if (q === 'puno') { this.susto = 0.7; this.recelo = 1; }
    else if (q === 'sonrisa') { this.feliz = Math.max(this.feliz, 0.8); conf(0.0015); this.enojo = Math.max(0, this.enojo - 0.03 * k.perdon); } else if (q === 'boca') this.susto = Math.max(this.susto, 0.55); else if (q === 'asomo') { this.risa = 1.2; this.avisa('risa'); conf(0.01); } else if (q === 'cosquilla') { this.risa = 1.2; this.avisa('risa'); }
    else if (q === 'soplo') { this.dolor = 0.5; } else if (q === 'carga') { this.feliz = 1; this.bat = 2.6; this.avisa('hola'); } else if (q === 'juntos') { this.feliz = 1; this.risa = 0.8; } else if (q === 'levantado') this.recelo = 0.35;
  }
  haz(id) { const m = MANAS.find((x) => x.id === id); if (m) this.mana = { m, t: 0 }; }
  /** s: {ruido 0-1, temp, cara:{x,y,cerca}, dedo:{x,y}, oscuro, bocaabajo, mecer, grav:{x,y}, mira} */
  tick(dt, s = {}) {
    const k = this.k, baja = (q, v) => { this[q] = Math.max(0, this[q] - v * dt); }; this.t += dt; this.quieto += dt; dt = Math.min(dt, 0.25);
    const m0 = this.mareo; baja('mareo', 0.22); if (this.coraje && m0 > 0.3 && this.mareo <= 0.3) { this.coraje = false; this.mareo = 0; this.enojo = Math.max(this.enojo, 0.95 * k.enojo); this.avisa('enojo'); } // primero se marea, luego se enoja contigo
    baja('enojo', 0.075 * k.perdon); baja('triste', 0.09); baja('amor', 0.2); baja('feliz', 0.28); baja('risa', 0.6); baja('susto', 0.75); baja('dolor', 1.3); baja('gusto', 0.22); baja('recelo', 0.25); baja('bat', 1); this.caida = Math.max(0, (this.caida || 0) - dt); if (this.quieto > 12) this.picos = 0; if (this.quieto > 90) this.groserias = 0;
    // ruido fuerte: ansiedad que sube mientras dura
    const ru = s.ruido || 0; if (ru > 0.55 && !this.dormido) { if (this.ansia < 0.45 && this.ansia + dt * 0.45 * k.ansia >= 0.45) this.avisa('ansia'); this.ansia = Math.min(1, this.ansia + dt * 0.45 * k.ansia); this.quieto = 0; } else baja('ansia', 0.12); if (this.dormido && ru > 0.75) { this.ruidoT += dt; if (this.ruidoT > 1) { this.ruidoT = 0; this.despierta(true); } } else this.ruidoT = 0;
    if (s.cara) { if (this.dormido && !s.bocaabajo && this.fuera > 10) this.siente('cara'); if (this.fuera > 20 && !this.dormido) { this.feliz = 1; this.avisa('hola'); } this.fuera = 0; if (!this.dormido) this.quieto = Math.min(this.quieto, 6); } else this.fuera += dt;
    // sueño
    const v = (s.oscuro ? 5 : 1) * (s.mecer ? 9 : 1) * k.sueno; if (!this.dormido) { if (this.quieto > 8 || s.mecer) this.sueno = Math.min(1.2, this.sueno + dt * v / 110); if (s.bocaabajo) this.sueno = 1.2; if (this.sueno >= 1.2 && this.mareo + this.enojo + this.susto < 0.5) this.duerme(); } if (this.dormido && !s.bocaabajo && this.abajo) this.despierta(false); this.abajo = !!s.bocaabajo && this.dormido;
    // mañas en ratos libres
    const animo = this.animo(s); if (this.mana) { this.mana.t += dt; if (this.mana.t >= this.mana.m.dura || this.dormido) this.mana = null; } else if (animo === 'normal' && !s.dedo) { this.proxMana -= dt; if (this.proxMana <= 0) { this.proxMana = 7 + this.azar() * 14; this.mana = { m: MANAS[this.manas[Math.floor(this.azar() * this.manas.length)]] || MANAS[0], t: 0 }; } }
    // mirada: dedo > lo que se le indique > cara > por ahí
    this.proxMira -= dt * k.mira * (this.ansia > 0.45 ? 5 : 1); const f = s.mira || s.dedo || (this.enojo > 0.4 ? null : s.cara); if (f) { this.gx = f.x; this.gy = f.y; this.proxMira = Math.min(this.proxMira, 0.6); } else if (this.proxMira <= 0) { this.proxMira = 0.6 + this.azar() * 2.8; const c = this.azar() < 0.4; this.gx = c ? 0 : this.azar() * 1.8 - 0.9; this.gy = c ? 0 : this.azar() * 1.3 - 0.6; if (this.enojo > 0.4) this.gx = this.gx < 0 ? -0.95 : 0.95; }
    if (this.triste > 0.4 && !f) this.gy = 0.75; return this.salida(animo, s);
  }
  animo(s = {}) {
    if (this.dormido) return 'dormido'; if (this.caida > 0) return 'caida'; if (this.mareo > 0.3) return 'mareo'; if (this.dolor > 0.35) return 'dolor'; if (this.susto > 0.35) return 'susto'; if (this.bat > 0) return 'bateria'; if (this.risa > 0.2) return 'risa'; if (this.gusto > 0.45 && this.amor <= 0.1) return 'gusto'; if (this.amor > 0.1) return 'amor'; if (this.enojo > 0.35) return 'enojo'; if (this.triste > 0.3) return 'triste'; if (this.ansia > 0.45) return 'ansia';
    if (s.temp != null && s.temp <= 10) return 'frio'; if (this.feliz > 0.3) return 'feliz'; if (s.temp != null && s.temp >= 34) return 'calor'; if (this.sueno > 0.7) return 'sueno'; if (this.recelo > 0.25) return 'recelo'; if (s.cara?.cerca > 0.5) return 'curioso'; return 'normal';
  }
  salida(animo, s) {
    const p = POSES[animo], o = { animo, gx: this.gx, gy: this.gy, dx: 0, dy: 0, giro: 0, tiembla: 0, ojos: [{ ...p }, { ...p }] }; const [i, d] = o.ojos;
    if (animo === 'frio') o.tiembla = 0.6 + 0.4 * cl((10 - s.temp) / 15); if (animo === 'ansia') o.tiembla = 0.35 * this.ansia; if (animo === 'enojo') o.tiembla = 0.18 * this.enojo; if (animo === 'curioso') d.sy *= 1.06;
    if (animo === 'dolor' && this.golpeOjo >= 0) { const sano = o.ojos[1 - this.golpeOjo]; Object.assign(sano, POSES.susto, { p: 0.7 }); } else if (this.dolor <= 0.35) this.golpeOjo = -1;
    if (s.oscuro && !['ansia', 'susto', 'caida'].includes(animo)) { i.p *= 1.25; d.p *= 1.25; } if (animo === 'curioso' && s.cara) o.junta = cl(s.cara.cerca - 0.5) * 0.8;
    if (this.mana) { const x = this.mana.m.f(Math.min(1, this.mana.t / this.mana.m.dura)); for (const q of ['dx', 'dy', 'giro']) if (x[q]) o[q] += x[q]; if (x.gx != null) o.gx = x.gx; if (x.gy != null) o.gy = x.gy; if (x.cierra) x.cierra.forEach((v, n) => { o.ojos[n].a = Math.max(o.ojos[n].a, v); }); if (x.junta) o.junta = x.junta; if (x.sep) o.sep = x.sep; if (x.p) { i.p *= x.p; d.p *= x.p; } if (x.sy) { i.sy *= x.sy; d.sy *= x.sy; } if (x.uno) { d.sx += x.uno * 0.5; d.sy += x.uno * 0.5; i.a = Math.max(i.a, x.uno); } if (x.ola) { i.dy = x.ola * 0.1; d.dy = -x.ola * 0.1; } o.quieto = x.quieto; }
    return o;
  }
}
