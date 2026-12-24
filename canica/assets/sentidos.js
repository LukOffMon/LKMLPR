// Movimiento, oído, clima y batería.
const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
/** Interpreta el acelerómetro. Ejes: x derecha, y arriba, z hacia ti; en reposo de pie, y ≈ 9.8. */
export class Movimiento {
  constructor(al) { this.al = al; this.g = [0, 9.8, 0]; this.e = 0; this.cae = 0; this.abajoT = 0; this.meceT = 0; this.cruce = 0; this.sig = 0; this.espera = 0; this.reposo = 0; this.bocaabajo = false; this.mecer = false; this.lento = null; this.n = 0; }
  lee(x, y, z, dt) {
    dt = Math.min(dt, 0.1); this.n++; if (this.n === 1) this.g = [x, y, z]; const k = 1 - Math.exp(-dt * 7), G = this.g, lin = Math.hypot(x - G[0], y - G[1], z - G[2]), mag = Math.hypot(x, y, z); [x, y, z].forEach((v, i) => { G[i] += (v - G[i]) * k; }); this.espera -= dt;
    this.e = Math.max(0, this.e + (lin > 9 ? lin * dt * 1.1 : -dt * 3)); if (this.e > 1.6 && this.espera <= 0) { this.e = 0.5; this.espera = 0.22; this.al('sacudida', Math.min(1.5, lin / 16)); }
    if (mag < 2.6) { this.cae += dt; if (this.cae > 0.13 && !this.cayo) { this.cayo = true; this.al('caida'); } } else { if (this.cayo && mag > 18) this.al('golpe'); if (mag > 6) { this.cae = 0; this.cayo = false; } }
    this.abajoT = G[2] < -7.8 && lin < 2.5 ? this.abajoT + dt : 0; this.bocaabajo = this.abajoT > 1.1;
    // mecer: vaivén suave y constante
    this.lento ??= [...G]; const kl = 1 - Math.exp(-dt * 0.5), h = Math.abs(G[1]) > Math.abs(G[2]) || Math.abs(G[0]) > 3 ? 0 : 1; for (let i = 0; i < 3; i++) this.lento[i] += (G[i] - this.lento[i]) * kl; const o = G[h] - this.lento[h], s = o > 0.45 ? 1 : o < -0.45 ? -1 : 0; this.cruce += dt; if (s && s !== this.sig) { this.meceT = this.cruce > 0.35 && this.cruce < 2 ? this.meceT + this.cruce : 0; this.sig = s; this.cruce = 0; } if (this.cruce > 2 || lin > 6) this.meceT = 0; this.mecer = this.meceT > 4;
    if (lin < 0.35) this.reposo += dt; else { if (this.reposo > 15 && lin > 1.6) this.al('levantado'); if (lin > 1) this.reposo = 0; }
  }
}
export const hayMov = () => typeof DeviceMotionEvent !== 'undefined';
export async function pideMov() { if (!hayMov()) return false; if (typeof DeviceMotionEvent.requestPermission === 'function') { try { return (await DeviceMotionEvent.requestPermission()) === 'granted'; } catch { return false; } } return true; }
export function mueve(al) { const m = new Movimiento(al); let u = 0; const s = IOS ? -1 : 1, f = (e) => { const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; const t = performance.now(); m.lee(a.x * s, a.y * s, a.z * s, u ? (t - u) / 1000 : 0.016); m.vivo = true; u = t; }; addEventListener('devicemotion', f); m.parar = () => removeEventListener('devicemotion', f); return m; }

/** Micrófono: volumen, aplausos y soplidos. Nada se graba ni sale del teléfono. */
export async function escucha(ctx, al, alMuestras) {
  const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }), src = ctx.createMediaStreamSource(st), an = ctx.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0.2; src.connect(an);
  const w = new Float32Array(1024), F = new Uint8Array(512), r = { nivel: 0, sordo: 0, st }; let base = 0.01, bajo = 0, esp = 0, no;
  try { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob(['registerProcessor("oido",class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.i=0}process(e){const x=e[0][0];if(x)for(const v of x){this.b[this.i++]=v;if(this.i===1024){this.port.postMessage(this.b.slice());this.i=0}}return true}})'], { type: 'text/javascript' }))); no = new AudioWorkletNode(ctx, 'oido', { numberOfOutputs: 0 }); no.port.onmessage = (e) => alMuestras(e.data); src.connect(no); r.trino = true; } catch { r.trino = false; }
  r.tick = (dt) => {
    r.sordo -= dt; esp -= dt; if (r.sordo > 0) { r.nivel *= 0.9; return; } an.getFloatTimeDomainData(w); let s = 0; for (const v of w) s += v * v; const rms = Math.sqrt(s / 1024), n = Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-6) + 46) / 34)); r.nivel += (n - r.nivel) * (n > r.nivel ? 0.25 : 0.06);
    if (rms > 0.16 && rms > base * 7 && esp <= 0) { esp = 0.7; al('aplauso'); } an.getByteFrequencyData(F); const hz = ctx.sampleRate / 1024, m = (a, b) => { let q = 0, k = 0; for (let i = Math.ceil(a / hz); i < b / hz; i++) { q += F[i]; k++; } return q / k; }; bajo = m(40, 260) > 205 && m(2000, 6000) < 120 ? bajo + dt : 0; if (bajo > 0.35) { bajo = -0.6; al('soplo'); } base += (rms - base) * 0.04;
  }; r.parar = () => { st.getTracks().forEach((t) => t.stop()); src.disconnect(); no?.disconnect(); }; return r;
}
/** Temperatura de donde estás (Open-Meteo, ubicación redondeada a unos 11 km). */
export async function clima() {
  const p = await new Promise((si, no) => navigator.geolocation.getCurrentPosition(si, no, { maximumAge: 18e5, timeout: 12e3 })), q = (x) => Math.round(x * 10) / 10, r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${q(p.coords.latitude)}&longitude=${q(p.coords.longitude)}&current=apparent_temperature`); if (!r.ok) throw new Error('clima'); return Math.round((await r.json()).current.apparent_temperature);
}
export async function bateria(al) { if (!navigator.getBattery) return null; const b = await navigator.getBattery(), r = { get nivel() { return b.level; }, get carga() { return b.charging; } }; b.addEventListener('chargingchange', () => al(b.charging)); return r; }
