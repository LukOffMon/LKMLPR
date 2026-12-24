// Sentidos: lo que la pelusa percibe de tu entorno. Todo es opcional y se queda en el celular,
// salvo la consulta del clima, que manda a open-meteo.com una zona aproximada (un decimal, unos 11 km).

export function distanciaKm(a, b) {
  const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function parteDelDia(h) { return h < 5 ? 'madrugada' : h < 12 ? 'manana' : h < 19 ? 'tarde' : 'noche'; }

export function estacion(d, lat = 20) {
  const n = (d.getMonth() + 1) * 100 + d.getDate();
  const e = n >= 1221 || n < 320 ? 0 : n < 621 ? 1 : n < 922 ? 2 : 3;
  return ['invierno', 'primavera', 'verano', 'otono'][lat < 0 ? (e + 2) % 4 : e];
}

export function fechaEspecial(d, cumple) {
  const k = String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  if (cumple && cumple.slice(-5) === k) return 'cumple';
  return { '01-01': 'anonuevo', '01-06': 'reyes', '02-14': 'amor', '04-30': 'nino', '10-31': 'sustos', '11-01': 'muertos', '11-02': 'muertos', '12-24': 'navidad', '12-25': 'navidad', '12-31': 'finano' }[k] || null;
}

// Códigos WMO que devuelve Open-Meteo
export function tipoClima(c) {
  if (c >= 95) return 'tormenta';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'nieve';
  if (c >= 51) return 'lluvia';
  if (c === 45 || c === 48) return 'niebla';
  return c <= 1 ? 'despejado' : 'nublado';
}

/** Clasifica dónde estás respecto a tus lugares guardados. Muta `lugares` si es nuevo. */
export function ubicar(lugares, pos, ahora) {
  const p = { lat: +pos.lat.toFixed(2), lon: +pos.lon.toFixed(2) };
  if (!lugares.length) { lugares.push({ ...p, casa: true, veces: 1, t: ahora }); return { tipo: 'casa', km: 0, nuevo: false }; }
  const casa = lugares.find((l) => l.casa) || lugares[0], km = Math.round(distanciaKm(casa, p));
  const aqui = lugares.map((l) => [distanciaKm(l, p), l]).sort((a, b) => a[0] - b[0])[0];
  if (aqui[0] < 1.6) {
    const l = aqui[1]; if (ahora - l.t > 3 * 3600e3) l.veces++; l.t = ahora;
    return { tipo: l.casa ? 'casa' : km > 80 ? 'viaje' : 'conocido', km, nuevo: false, veces: l.veces };
  }
  lugares.push({ ...p, veces: 1, t: ahora });
  if (lugares.length > 40) lugares.splice(lugares.findIndex((l) => !l.casa), 1);
  return { tipo: km > 80 ? 'viaje' : 'nuevo', km, nuevo: true, veces: 1 };
}

export function posicion() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('sin geolocalización'));
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), no, { maximumAge: 10 * 60e3, timeout: 12000 });
  });
}
export async function clima({ lat, lon }) {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&current=temperature_2m,weather_code,wind_speed_10m`, { referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!r.ok) throw new Error('clima ' + r.status);
  const c = (await r.json()).current;
  return { t: Date.now(), temp: Math.round(c.temperature_2m), viento: c.wind_speed_10m, tipo: tipoClima(c.weather_code) };
}

export async function bateria(alCambiar) {
  if (!navigator.getBattery) return null; // iPhone y Firefox no la comparten
  const b = await navigator.getBattery(), leer = () => ({ nivel: b.level, cargando: b.charging });
  for (const e of ['levelchange', 'chargingchange']) b.addEventListener(e, () => alCambiar(leer(), e));
  return leer();
}

/**
 * Traduce el contexto a reacciones, de la más urgente a la más ligera.
 * Cada una: clave (para no repetirla), cada (horas), voz (concepto), gesto, nota (lo que ves que hace) y efecto.
 */
export function reacciones(x) {
  const R = [], di = (clave, cada, voz, gesto, nota, mas = {}) => R.push({ clave, cada, voz, gesto, nota, ...mas });
  const { bat, cl, lugar, hora, fecha, nombre, linea, zona, est } = x;
  if (bat && !bat.cargando && bat.nivel <= 0.15) di('bat-baja', 3, 'sueno', null, `Se apaga contigo: te queda ${Math.round(bat.nivel * 100)}% de batería.`);
  if (bat && bat.cargando) di('bat-carga', 6, 'feliz', 'feliz', 'Se pega al cargador. Está calientito.');
  if (bat && bat.cargando && bat.nivel >= 0.99) di('bat-llena', 24, 'feliz', 'feliz', 'Batería llena. Anda con pila de más.', { salto: true });
  if (cl) {
    const g = `${cl.temp}°`;
    if (cl.tipo === 'tormenta') di('tormenta', 4, 'miedo', 'susto', 'Oyó un trueno. Un abrazo le caería bien.');
    if (cl.tipo === 'nieve') di('nieve', 12, 'feliz', 'sorpresa', 'Está nevando. Quiere asomarse.');
    if (cl.tipo === 'lluvia') di('lluvia', 5, 'hola', 'sorpresa', 'Llueve afuera. Mejor aquí en el bolsillo.');
    if (cl.temp <= 10) di('frio', 5, 'miedo', null, `Hace ${g} afuera. Tiembla y se esponja.`, { tiembla: true });
    if (cl.temp >= 32) di('calor', 5, 'sueno', null, `Hace ${g}. Se desparramó del calor.`);
    if (cl.viento >= 35) di('viento', 6, 'cosquillas', 'feliz', 'Se siente el viento hasta acá. La despeina.', { viento: 1 });
    if (cl.tipo === 'niebla') di('niebla', 12, 'miedo', 'sorpresa', 'Hay niebla. No ve ni el botón del pantalón.');
    if (cl.tipo === 'despejado' && cl.temp > 17 && cl.temp < 29 && hora >= 8 && hora < 18) di('sol', 10, 'feliz', 'feliz', `Bonito día: ${g} y despejado. ¿La sacas a pasear?`);
  }
  if (lugar) {
    if (lugar.tipo === 'viaje') di('viaje-' + lugar.km, 24, 'feliz', 'sorpresa', `Están a ${lugar.km} km de casa. Mira todo.`, { salto: true });
    else if (lugar.nuevo) di('nuevo-' + x.lugares, 1, 'hola', 'sorpresa', `Huele distinto. Aquí nunca habían venido.`);
    else if (lugar.tipo === 'conocido' && lugar.veces >= 5) di('conocido', 48, 'feliz', 'feliz', 'Ya reconoce este lugar.');
  }
  if (x.volvioACasa) di('casa', 6, 'feliz', 'feliz', 'Llegaron a casa. Se afloja todita.');
  if (zona) di('zona', 24, 'sueno', 'mareada', 'Cambiaron de huso horario. Trae el sueño volteado.');
  if (fecha) {
    const F = { cumple: ['quiero', 'Hoy cumples años. Se peinó sola para ti.'], anonuevo: ['feliz', 'Año nuevo. Pide lo mismo que tú.'], reyes: ['feliz', 'Buscó un zapato para dejarlo afuera.'],
      amor: ['quiero', 'Hoy anda especialmente pegajosa.'], nino: ['jugar', 'Día de la niñez: dice que le toca jugar doble.'], sustos: ['miedo', 'Se cree fantasma. No asusta a nadie.'],
      muertos: ['hola', 'Dejó un lugar para las que ya no están.'], navidad: ['feliz', 'Huele a pino y a ponche.'], finano: ['quiero', 'Se está haciendo bolita con todo lo del año.'] }[fecha];
    di('fecha-' + fecha, 20, F[0], 'amor', F[1], { corazones: true });
  }
  if (hora < 5) di('madrugada', 6, 'sueno', null, 'Es de madrugada. ¿Todavía no te duermes?');
  else if (hora < 9) di('manana', 20, 'hola', 'feliz', x.humano ? `Buenos días, ${x.humano}.` : 'Buenos días.');
  if (!linea) di('sinred', 12, 'feliz', 'feliz', 'Te quedaste sin internet. A ella le da igual: vive aquí.');
  if (est) di('est-' + est, 24 * 30, 'hola', 'sorpresa', { invierno: 'Llegó el invierno. Está echando pelo más grueso.', primavera: 'Es primavera. Le pica la nariz.', verano: 'Es verano. Se queda en la parte fresca del bolsillo.', otono: 'Es otoño. Encontró una hojita seca.' }[est]);
  return R;
}

// ---------- Movimiento y ruido ----------
export async function escucharMovimiento(cb) {
  const E = globalThis.DeviceMotionEvent; if (!E) return false;
  if (E.requestPermission && (await E.requestPermission()) !== 'granted') return false;
  let ult = null, fuerza = 0;
  addEventListener('devicemotion', (e) => {
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) ? -1 : 1;
    if (ult) { const d = Math.abs(a.x - ult.x) + Math.abs(a.y - ult.y) + Math.abs(a.z - ult.z); fuerza = fuerza * 0.86 + d * 0.14; }
    ult = { x: a.x, y: a.y, z: a.z };
    cb({ x: (-a.x * ios) / 9.8, y: (a.y * ios) / 9.8, fuerza });
  });
  return true;
}
export async function escucharRuido(cb) {
  if (!navigator.mediaDevices) return null;
  const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
  const A = globalThis.AudioContext || globalThis.webkitAudioContext, c = new A(), an = c.createAnalyser(); an.fftSize = 512; c.createMediaStreamSource(st).connect(an);
  const b = new Uint8Array(an.fftSize), f = new Uint8Array(an.frequencyBinCount);
  const id = setInterval(() => {
    if (document.hidden) return;
    an.getByteTimeDomainData(b); an.getByteFrequencyData(f);
    let s = 0; for (const v of b) s += ((v - 128) / 128) ** 2;
    let bajo = 0, alto = 0; for (let i = 1; i < 6; i++) bajo += f[i]; for (let i = 20; i < 80; i++) alto += f[i];
    cb({ nivel: Math.sqrt(s / b.length), soplo: bajo / 5 > 190 && alto / 60 > 60 });
  }, 90);
  return () => { clearInterval(id); st.getTracks().forEach((t) => t.stop()); c.close(); };
}
