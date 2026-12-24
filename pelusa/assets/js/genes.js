// Genética de una pelusa: todo sale de su código de etiqueta. El mismo código da siempre la misma pelusa.

const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // sin 0/O ni 1/I

export function azar(texto) {
  let h = 1779033703 ^ texto.length;
  for (let i = 0; i < texto.length; i++) {
    h = Math.imul(h ^ texto.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function nuevoCodigo() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const s = [...b].map((x) => ALFABETO[x % 32]).join('');
  return s.slice(0, 4) + '-' + s.slice(4);
}

export function normalizarCodigo(txt) {
  const s = String(txt || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (s.length !== 8 || [...s].some((c) => !ALFABETO.includes(c))) return null;
  return s.slice(0, 4) + '-' + s.slice(4);
}

// peso: qué tan seguido sale. Cuanto menor, más rara.
export const FIBRAS = [
  { id: 'algodon', nombre: 'algodón', tonos: ['#a9b3c6', '#e3e8f0', '#ffffff'], peso: 10 },
  { id: 'arena', nombre: 'lana arena', tonos: ['#94683f', '#d3a673', '#f3d6ab'], peso: 10 },
  { id: 'cacao', nombre: 'lana cacao', tonos: ['#3d231b', '#74483a', '#a87862'], peso: 10 },
  { id: 'humo', nombre: 'fieltro humo', tonos: ['#3b4358', '#6f7a92', '#a9b4c8'], peso: 10 },
  { id: 'mandarina', nombre: 'estambre mandarina', tonos: ['#b2431a', '#f07d33', '#ffb878'], peso: 8 },
  { id: 'chicle', nombre: 'peluche chicle', tonos: ['#b63d76', '#f283b0', '#ffc3da'], peso: 8 },
  { id: 'cielo', nombre: 'toalla cielo', tonos: ['#2f77b3', '#74b8ea', '#c0e3fb'], peso: 8 },
  { id: 'pistache', nombre: 'mohair pistache', tonos: ['#4e7d3c', '#97c777', '#d3eeb4'], peso: 8 },
  { id: 'lila', nombre: 'angora lila', tonos: ['#6b4fae', '#a88be2', '#dac9fb'], peso: 6 },
  { id: 'mostaza', nombre: 'pana mostaza', tonos: ['#98660d', '#e2a921', '#fbdc74'], peso: 6 },
  { id: 'menta', nombre: 'microfibra menta', tonos: ['#1c8577', '#57c9b4', '#b0f0e0'], peso: 5 },
  { id: 'tinto', nombre: 'terciopelo tinto', tonos: ['#4f0d24', '#97213f', '#d4566f'], peso: 4 },
  { id: 'noche', nombre: 'cachemira noche', tonos: ['#11173a', '#2f3d80', '#6377cb'], peso: 3 },
  { id: 'oro', nombre: 'hilo de oro', tonos: ['#8d5c0a', '#ecbd3c', '#fff3ae'], peso: 1 },
];

export const PATRONES = [
  { id: 'liso', nombre: 'lisa', peso: 10 }, { id: 'puntas', nombre: 'de puntas teñidas', peso: 8 },
  { id: 'panza', nombre: 'de panza clara', peso: 8 }, { id: 'antifaz', nombre: 'con antifaz', peso: 5 },
  { id: 'rayas', nombre: 'rayada', peso: 5 }, { id: 'manchas', nombre: 'manchada', peso: 5 },
  { id: 'calcetin', nombre: 'con calcetines', peso: 4 }, { id: 'mitad', nombre: 'mitad y mitad', peso: 1 },
];

export const CUERPOS = [
  { id: 'bola', nombre: 'bolita', rx: 1, ry: 0.94, taper: 0, peso: 10 },
  { id: 'pera', nombre: 'pera', rx: 0.94, ry: 1.02, taper: 0.2, peso: 8 },
  { id: 'huevo', nombre: 'huevito', rx: 0.84, ry: 1.08, taper: 0.1, peso: 7 },
  { id: 'gordita', nombre: 'gordita', rx: 1.14, ry: 0.84, taper: 0.06, peso: 6 },
  { id: 'copo', nombre: 'copo', rx: 1.02, ry: 0.96, taper: -0.16, peso: 3 },
];

export const OREJAS = [
  { id: 'ninguna', nombre: 'sin orejas', peso: 7 }, { id: 'oso', nombre: 'orejas de oso', peso: 9 },
  { id: 'gato', nombre: 'orejas de gato', peso: 8 }, { id: 'caidas', nombre: 'orejas caídas', peso: 7 },
  { id: 'conejo', nombre: 'orejas de conejo', peso: 5 }, { id: 'antenas', nombre: 'antenas de borla', peso: 3 },
  { id: 'cuernitos', nombre: 'cuernitos', peso: 2 },
];

export const PELOS = [
  { id: 'esponjado', nombre: 'esponjado', largo: 0.36, rizo: 0.15, caida: 0.15, caos: 0.5, peso: 10 },
  { id: 'lacio', nombre: 'lacio', largo: 0.46, rizo: 0.02, caida: 0.75, caos: 0.22, peso: 8 },
  { id: 'rizado', nombre: 'rizado', largo: 0.36, rizo: 0.95, caida: 0.2, caos: 0.6, peso: 7 },
  { id: 'corto', nombre: 'cortito', largo: 0.2, rizo: 0.05, caida: 0.2, caos: 0.35, peso: 7 },
  { id: 'grenudo', nombre: 'greñudo', largo: 0.58, rizo: 0.3, caida: 0.45, caos: 1, peso: 3 },
];

export const OJOS = [
  { id: 'redondos', nombre: 'ojos redondos', r: 0.17, sep: 0.33, iris: 0.76, peso: 10 },
  { id: 'canica', nombre: 'ojos de canica', r: 0.15, sep: 0.35, iris: 1, peso: 9 },
  { id: 'enormes', nombre: 'ojos enormes', r: 0.24, sep: 0.33, iris: 0.74, peso: 6 },
  { id: 'gatunos', nombre: 'ojos gatunos', r: 0.18, sep: 0.34, iris: 0.96, rendija: true, peso: 6 },
  { id: 'sonolientos', nombre: 'ojos soñolientos', r: 0.18, sep: 0.35, iris: 0.76, parpado: 0.38, peso: 5 },
  { id: 'juntitos', nombre: 'ojos juntitos', r: 0.18, sep: 0.19, iris: 0.6, peso: 4 },
  { id: 'botones', nombre: 'ojos de botón', r: 0.16, sep: 0.35, iris: 1, boton: true, peso: 3 },
  { id: 'disparejos', nombre: 'ojos disparejos', r: 0.18, sep: 0.34, iris: 0.74, dispar: true, peso: 3 },
  { id: 'tres', nombre: 'tres ojos', r: 0.14, sep: 0.4, iris: 0.76, n: 3, peso: 1 },
  { id: 'uno', nombre: 'un solo ojo', r: 0.29, sep: 0, iris: 0.68, n: 1, peso: 1 },
];

export const IRIS = [
  { id: 'cafe', nombre: 'café', c: '#6b3d1e', peso: 10 }, { id: 'negro', nombre: 'negro', c: '#1c2033', peso: 10 },
  { id: 'miel', nombre: 'miel', c: '#c07a12', peso: 7 }, { id: 'azul', nombre: 'azul', c: '#2b74c9', peso: 6 },
  { id: 'verde', nombre: 'verde', c: '#2f8a4d', peso: 6 }, { id: 'violeta', nombre: 'violeta', c: '#7c4ad0', peso: 3 },
  { id: 'rojo', nombre: 'rojo', c: '#c22f3b', peso: 2 }, { id: 'turquesa', nombre: 'turquesa', c: '#0f9fa5', peso: 2 },
];

export const BOCAS = [
  { id: 'sonrisa', nombre: 'sonrisa', peso: 9 }, { id: 'gatito', nombre: 'boquita de gato', peso: 8 },
  { id: 'colmillo', nombre: 'un colmillo', peso: 5 }, { id: 'dientitos', nombre: 'dos dientitos', peso: 5 },
  { id: 'piquito', nombre: 'piquito', peso: 3 },
];

export const COLAS = [
  { id: 'ninguna', nombre: 'sin cola', peso: 9 }, { id: 'pompon', nombre: 'cola de pompón', peso: 7 },
  { id: 'larga', nombre: 'cola larga', peso: 4 },
];

export const COMIDAS = [
  { id: 'galleta', nombre: 'Miga de galleta', sac: 22, dulce: true }, { id: 'tortilla', nombre: 'Tortilla', sac: 32 },
  { id: 'queso', nombre: 'Queso', sac: 26 }, { id: 'uva', nombre: 'Uva', sac: 16 },
  { id: 'fideo', nombre: 'Fideo', sac: 30 }, { id: 'palomita', nombre: 'Palomita', sac: 14 },
  { id: 'zanahoria', nombre: 'Zanahoria', sac: 22 }, { id: 'cacahuate', nombre: 'Cacahuate', sac: 20 },
  { id: 'chocolate', nombre: 'Chocolate', sac: 20, dulce: true }, { id: 'paleta', nombre: 'Paleta', sac: 14, dulce: true },
];

export const COSQUILLAS = [
  { id: 'coronilla', nombre: 'la coronilla' }, { id: 'panza', nombre: 'la panza' },
  { id: 'izquierda', nombre: 'el costado izquierdo' }, { id: 'derecha', nombre: 'el costado derecho' },
];

export const CONCEPTOS = [
  ['hola', 'hola'], ['hambre', 'tengo hambre'], ['rico', 'qué rico'], ['guacala', 'guácala'],
  ['sueno', 'tengo sueño'], ['jugar', 'quiero jugar'], ['peine', 'péiname'], ['feliz', 'estoy feliz'],
  ['triste', 'te extrañé'], ['miedo', 'me asusté'], ['enojo', 'no me gustó'], ['cosquillas', 'me da risa'],
  ['malita', 'me siento mal'], ['gracias', 'gracias'], ['quiero', 'te quiero'], ['adios', 'hasta luego'],
];

function elegir(r, lista) {
  const total = lista.reduce((a, x) => a + x.peso, 0);
  let n = r() * total;
  for (const x of lista) if ((n -= x.peso) < 0) return x;
  return lista[lista.length - 1];
}
const prob = (lista, x) => x.peso / lista.reduce((a, y) => a + y.peso, 0);

export function genes(codigo) {
  const r = azar('pelusa:' + codigo);
  const color = elegir(r, FIBRAS);
  let color2 = elegir(r, FIBRAS);
  while (color2.id === color.id) color2 = elegir(r, FIBRAS);
  const g = {
    codigo, color, color2,
    patron: elegir(r, PATRONES), cuerpo: elegir(r, CUERPOS), orejas: elegir(r, OREJAS), pelo: elegir(r, PELOS),
    ojos: elegir(r, OJOS), iris: elegir(r, IRIS), boca: elegir(r, BOCAS), cola: elegir(r, COLAS),
    nariz: r() < 0.55, chapitas: r() < 0.6, pestanas: r() < 0.3, patas: r() < 0.72,
    tono: 300 + r() * 420, timbre: r(), ritmo: 0.85 + r() * 0.4,
    temple: { mimosa: r() * 1.2 - 0.6, traviesa: r() * 1.2 - 0.6, valiente: r() * 1.2 - 0.6, platicadora: r() * 1.2 - 0.6 },
  };
  g.favorita = COMIDAS[Math.floor(r() * COMIDAS.length)].id;
  do g.odiada = COMIDAS[Math.floor(r() * COMIDAS.length)].id; while (g.odiada === g.favorita);
  g.cosquillas = COSQUILLAS[Math.floor(r() * COSQUILLAS.length)].id;
  // Qué tan rara es, según la probabilidad real de sus rasgos visibles frente a la más común posible.
  const sorpresa = [[FIBRAS, color], [PATRONES, g.patron], [CUERPOS, g.cuerpo], [OREJAS, g.orejas], [PELOS, g.pelo],
    [OJOS, g.ojos], [IRIS, g.iris], [COLAS, g.cola]].reduce((a, [l, x]) => a - Math.log2(prob(l, x)) + Math.log2(prob(l, l.reduce((m, y) => (y.peso > m.peso ? y : m)))), 0);
  g.sorpresa = sorpresa;
  g.rareza = sorpresa > 9.5 ? 'Rarísima' : sorpresa > 7 ? 'Rara' : sorpresa > 4 ? 'Poco común' : 'Común';
  g.idioma = idioma(codigo);
  return g;
}

export function idioma(codigo) {
  const r = azar('idioma:' + codigo);
  const mezcla = (l) => l.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const cons = mezcla(['p', 'm', 'b', 't', 'n', 'l', 'k', 'ch', 'ñ', 'f', 'g', 'y', 'pl', 'r']).slice(0, 7);
  const voc = mezcla(['a', 'e', 'i', 'o', 'u']).slice(0, 4);
  const usadas = new Set(['puta', 'puto', 'caca', 'culo', 'pito', 'nepe', 'pene', 'teta', 'mata', 'puñe', 'puñeta', 'chichi', 'mamar', 'pipi', 'popo', 'kaka', 'kulo', 'chocho', 'mame', 'mamo', 'mama', 'cholo', 'negra', 'putin']);
  const sil = () => cons[Math.floor(r() * cons.length)] + voc[Math.floor(r() * voc.length)];
  const fuera = (w) => usadas.has(w) || /put|kul|cul|pit[oa]|chich|pen[ei]|tet[aei]|pip|kak|chup|mam/.test(w);
  const dic = {};
  for (const [c] of CONCEPTOS) {
    let w, n = 0;
    do {
      const a = sil(), t = r();
      w = t < 0.25 ? a + a : t < 0.8 ? a + sil() : a + sil() + sil();
    } while (fuera(w) && ++n < 300);
    usadas.add(w);
    dic[c] = w;
  }
  return dic;
}

export function silabas(palabra) {
  return String(palabra).toLowerCase().normalize('NFC').match(/[^aeiouáéíóúü]*[aeiouáéíóúü]+(?:[nlrs](?![aeiouáéíóúü]))?/g) || [palabra];
}

// Combinaciones de aspecto posibles, sin contar carácter, voz ni idioma.
export const COMBINACIONES = FIBRAS.length * (1 + (PATRONES.length - 1) * (FIBRAS.length - 1)) * CUERPOS.length * OREJAS.length *
  PELOS.length * OJOS.length * IRIS.length * BOCAS.length * COLAS.length * 2 ** 4;

export function descripcion(g) {
  const c = g.patron.id === 'liso' ? `${g.color.nombre}, lisa` : `${g.color.nombre} con ${g.color2.nombre}, ${g.patron.nombre}`;
  return c[0].toUpperCase() + c.slice(1);
}

const EXTREMOS = {
  mimosa: ['independiente', 'mimosa'], traviesa: ['tranquila', 'traviesa'],
  valiente: ['tímida', 'valiente'], platicadora: ['callada', 'platicadora'],
};
export function caracter(temple) {
  return Object.entries(temple).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2).map(([k, v]) => EXTREMOS[k][v > 0 ? 1 : 0]);
}
