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

// 8 letras: primera generación (sin raza). 10 letras: segunda. El largo decide con qué tablas se lee.
const formato = (s) => s.slice(0, s.length / 2) + '-' + s.slice(s.length / 2);
export function nuevoCodigo(r) {
  const b = r ? Array.from({ length: 10 }, () => Math.floor(r() * 32)) : [...crypto.getRandomValues(new Uint8Array(10))];
  return formato(b.map((x) => ALFABETO[x % 32]).join(''));
}
export const esV1 = (codigo) => codigo.length === 9;

export function normalizarCodigo(txt) {
  const s = String(txt || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if ((s.length !== 8 && s.length !== 10) || [...s].some((c) => !ALFABETO.includes(c))) return null;
  return formato(s);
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
  { id: 'coral', nombre: 'chenilla coral', tonos: ['#b8343f', '#f7746f', '#ffc0b3'], peso: 7, g2: true },
  { id: 'petroleo', nombre: 'pana petróleo', tonos: ['#0c3b48', '#1f7389', '#6cc3d2'], peso: 6, g2: true },
  { id: 'canela', nombre: 'borrego canela', tonos: ['#7c3a16', '#bf6a33', '#eeae7c'], peso: 8, g2: true },
  { id: 'vainilla', nombre: 'felpa vainilla', tonos: ['#c49a4e', '#f3dba0', '#fff8df'], peso: 7, g2: true },
  { id: 'uva', nombre: 'terciopelo uva', tonos: ['#3a1454', '#7a35a5', '#bd86e2'], peso: 5, g2: true },
  { id: 'limon', nombre: 'fibra neón', tonos: ['#5a8a00', '#b4e21c', '#efff8f'], peso: 2, g2: true },
  { id: 'carbon', nombre: 'lana carbón', tonos: ['#0f1118', '#30343f', '#6a7180'], peso: 6, g2: true },
];

export const PATRONES = [
  { id: 'liso', nombre: 'lisa', peso: 10 }, { id: 'puntas', nombre: 'de puntas teñidas', peso: 8 },
  { id: 'panza', nombre: 'de panza clara', peso: 8 }, { id: 'antifaz', nombre: 'con antifaz', peso: 5 },
  { id: 'rayas', nombre: 'rayada', peso: 5 }, { id: 'manchas', nombre: 'manchada', peso: 5 },
  { id: 'calcetin', nombre: 'con calcetines', peso: 4 }, { id: 'mitad', nombre: 'mitad y mitad', peso: 1 },
  { id: 'ojeras', nombre: 'con ojeras', peso: 3, g2: true }, { id: 'cara', nombre: 'de cara contrastada', peso: 4, g2: true },
  { id: 'corazon', nombre: 'con un corazón en la panza', peso: 3, g2: true }, { id: 'motas', nombre: 'moteada', peso: 5, g2: true },
  { id: 'degradado', nombre: 'degradada', peso: 5, g2: true }, { id: 'arcoiris', nombre: 'arcoíris', peso: 0.4, g2: true },
  { id: 'calavera', nombre: 'de calaverita', peso: 0, g2: true },
];

export const CUERPOS = [
  { id: 'bola', nombre: 'bolita', rx: 1, ry: 0.94, taper: 0, peso: 10 },
  { id: 'pera', nombre: 'pera', rx: 0.94, ry: 1.02, taper: 0.2, peso: 8 },
  { id: 'huevo', nombre: 'huevito', rx: 0.84, ry: 1.08, taper: 0.1, peso: 7 },
  { id: 'gordita', nombre: 'gordita', rx: 1.14, ry: 0.84, taper: 0.06, peso: 6 },
  { id: 'copo', nombre: 'copo', rx: 1.02, ry: 0.96, taper: -0.16, peso: 3 },
  { id: 'gota', nombre: 'gota', rx: 0.9, ry: 1.12, taper: 0.32, peso: 5, g2: true }, { id: 'frijol', nombre: 'alargada', rx: 0.76, ry: 1.2, taper: 0, peso: 4, g2: true },
  { id: 'nube', nombre: 'nube', rx: 1.08, ry: 0.8, taper: 0, peso: 2, g2: true },
];

export const OREJAS = [
  { id: 'ninguna', nombre: 'sin orejas', peso: 7 }, { id: 'oso', nombre: 'orejas de oso', peso: 9 },
  { id: 'gato', nombre: 'orejas de gato', peso: 8 }, { id: 'caidas', nombre: 'orejas caídas', peso: 7 },
  { id: 'conejo', nombre: 'orejas de conejo', peso: 5 }, { id: 'antenas', nombre: 'antenas de borla', peso: 3 },
  { id: 'cuernitos', nombre: 'cuernitos', peso: 2 },
  { id: 'rana', nombre: 'ojos de rana', peso: 0, g2: true }, { id: 'branquias', nombre: 'branquias', peso: 0, g2: true }, { id: 'penachos', nombre: 'penachos', peso: 3, g2: true },
];

export const PELOS = [
  { id: 'esponjado', nombre: 'esponjado', largo: 0.36, rizo: 0.15, caida: 0.15, caos: 0.5, peso: 10 },
  { id: 'lacio', nombre: 'lacio', largo: 0.46, rizo: 0.02, caida: 0.75, caos: 0.22, peso: 8 },
  { id: 'rizado', nombre: 'rizado', largo: 0.36, rizo: 0.95, caida: 0.2, caos: 0.6, peso: 7 },
  { id: 'corto', nombre: 'cortito', largo: 0.2, rizo: 0.05, caida: 0.2, caos: 0.35, peso: 7 },
  { id: 'grenudo', nombre: 'greñudo', largo: 0.58, rizo: 0.3, caida: 0.45, caos: 1, peso: 3 },
  { id: 'aborregado', nombre: 'aborregado', largo: 0.27, rizo: 1.5, caida: 0.05, caos: 0.8, peso: 3, g2: true },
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
  { id: 'bicolor', nombre: 'un ojo de cada color', r: 0.18, sep: 0.34, iris: 0.8, bicolor: true, peso: 3, g2: true },
  { id: 'luceros', nombre: 'ojos con lucero', r: 0.2, sep: 0.34, iris: 0.86, lucero: true, peso: 3, g2: true },
  { id: 'chiquitos', nombre: 'ojos chiquitos', r: 0.1, sep: 0.3, iris: 1, peso: 6, g2: true },
];

export const IRIS = [
  { id: 'cafe', nombre: 'café', c: '#6b3d1e', peso: 10 }, { id: 'negro', nombre: 'negro', c: '#1c2033', peso: 10 },
  { id: 'miel', nombre: 'miel', c: '#c07a12', peso: 7 }, { id: 'azul', nombre: 'azul', c: '#2b74c9', peso: 6 },
  { id: 'verde', nombre: 'verde', c: '#2f8a4d', peso: 6 }, { id: 'violeta', nombre: 'violeta', c: '#7c4ad0', peso: 3 },
  { id: 'rojo', nombre: 'rojo', c: '#c22f3b', peso: 2 }, { id: 'turquesa', nombre: 'turquesa', c: '#0f9fa5', peso: 2 },
  { id: 'rosa', nombre: 'rosa', c: '#e0559a', peso: 3, g2: true }, { id: 'dorado', nombre: 'dorado', c: '#dba514', peso: 2, g2: true },
];

export const BOCAS = [
  { id: 'sonrisa', nombre: 'sonrisa', peso: 9 }, { id: 'gatito', nombre: 'boquita de gato', peso: 8 },
  { id: 'colmillo', nombre: 'un colmillo', peso: 5 }, { id: 'dientitos', nombre: 'dos dientitos', peso: 5 },
  { id: 'piquito', nombre: 'piquito', peso: 3 },
  { id: 'lengua', nombre: 'lengüita de fuera', peso: 5, g2: true }, { id: 'pico', nombre: 'pico', peso: 0, g2: true }, { id: 'ancha', nombre: 'sonrisa ancha', peso: 4, g2: true },
];

export const COLAS = [
  { id: 'ninguna', nombre: 'sin cola', peso: 9 }, { id: 'pompon', nombre: 'cola de pompón', peso: 7 },
  { id: 'larga', nombre: 'cola larga', peso: 4 },
  { id: 'zorra', nombre: 'cola esponjada', peso: 3, g2: true }, { id: 'diabla', nombre: 'cola de flecha', peso: 0, g2: true },
];

export const COMIDAS = [
  { id: 'galleta', nombre: 'Miga de galleta', sac: 22, dulce: true }, { id: 'tortilla', nombre: 'Tortilla', sac: 32 },
  { id: 'queso', nombre: 'Queso', sac: 26 }, { id: 'uva', nombre: 'Uva', sac: 16 },
  { id: 'fideo', nombre: 'Fideo', sac: 30 }, { id: 'palomita', nombre: 'Palomita', sac: 14 },
  { id: 'zanahoria', nombre: 'Zanahoria', sac: 22 }, { id: 'cacahuate', nombre: 'Cacahuate', sac: 20 },
  { id: 'chocolate', nombre: 'Chocolate', sac: 20, dulce: true }, { id: 'paleta', nombre: 'Paleta', sac: 14, dulce: true },
  { id: 'taco', nombre: 'Taquito', sac: 34, g2: true }, { id: 'elote', nombre: 'Elote', sac: 28, g2: true }, { id: 'sandia', nombre: 'Sandía', sac: 18, g2: true },
  { id: 'huevo', nombre: 'Huevito', sac: 30, g2: true }, { id: 'aguacate', nombre: 'Aguacate', sac: 30, g2: true }, { id: 'sopa', nombre: 'Sopita', sac: 32, g2: true },
  { id: 'concha', nombre: 'Concha', sac: 26, dulce: true, g2: true }, { id: 'mango', nombre: 'Mango', sac: 20, g2: true },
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

// ---------- Razas (segunda generación) ----------
// Cada raza fija algunos rasgos; lo que no dice, lo decide el código. `peso` es qué tan seguido llega.
export const RAZAS = [
  { id: 'callejera', nombre: 'Callejera', peso: 20, dicho: 'De todo un poco. Nadie sabe de quién es y a todos les cae bien.', costumbre: 'Se sabe todos los atajos del pantalón.', lugar: 'azotea', clima: 'nublado' },
  { id: 'michi', nombre: 'Michi', peso: 9, patron: ['rayas', 'manchas', 'panza', 'calcetin'], orejas: 'gato', cola: 'larga', extra: ['bigotes'], pelo: ['corto', 'esponjado', 'lacio'], ojos: ['gatunos', 'redondos', 'bicolor', 'enormes'], boca: ['gatito', 'colmillo'], dicho: 'Te ignora hasta que dejas de verla.', costumbre: 'Tiró algo de la orilla. Te miró mientras lo hacía.', lugar: 'ventana', clima: 'despejado' },
  { id: 'osita', nombre: 'Osita', peso: 9, color: ['cacao', 'canela', 'arena', 'vainilla'], color2: ['vainilla', 'arena', 'algodon'], patron: ['panza', 'liso', 'corazon'], orejas: 'oso', cola: 'pompon', cuerpo: ['pera', 'gordita', 'bola'], pelo: ['esponjado', 'corto'], dicho: 'Abraza primero y pregunta después.', costumbre: 'Guardó comida para el invierno. Era tu comida.', lugar: 'cuarto', clima: 'nieve' },
  { id: 'conejina', nombre: 'Conejina', peso: 8, color: ['algodon', 'chicle', 'vainilla', 'humo', 'cielo'], patron: ['panza', 'liso', 'manchas', 'puntas'], orejas: 'conejo', cola: 'pompon', boca: ['dientitos'], pelo: ['corto', 'esponjado'], dicho: 'Brinca antes de pensarlo.', costumbre: 'Dio tres vueltas corriendo sin ningún motivo.', lugar: 'jardin', clima: 'despejado' },
  { id: 'zorruna', nombre: 'Zorruna', peso: 7, color: ['mandarina', 'canela', 'humo'], color2: ['algodon', 'vainilla'], patron: ['panza', 'cara'], orejas: 'gato', cola: 'zorra', pelo: ['lacio', 'esponjado'], ojos: ['gatunos', 'redondos', 'sonolientos'], dicho: 'Sabe dónde dejaste las llaves. No te va a decir.', costumbre: 'Escondió un botón y se olvidó dónde.', lugar: 'jardin', clima: 'nublado' },
  { id: 'borrega', nombre: 'Borrega', peso: 7, color: ['algodon', 'vainilla', 'lila', 'chicle'], color2: ['carbon', 'cacao', 'humo'], patron: ['cara'], orejas: 'caidas', cola: 'pompon', pelo: ['aborregado'], cuerpo: ['copo', 'gordita', 'nube'], dicho: 'Cuenta humanos para dormirse.', costumbre: 'Se quedó dormida contándote.', lugar: 'jardin', clima: 'nublado' },
  { id: 'ranita', nombre: 'Ranita', peso: 6, color: ['pistache', 'menta', 'limon'], color2: ['vainilla', 'algodon'], patron: ['panza'], orejas: 'rana', cola: 'ninguna', pelo: ['corto'], cuerpo: ['gordita', 'copo'], ojos: ['chiquitos'], ojosArriba: true, boca: ['ancha', 'lengua'], dicho: 'Le brillan los ojos cuando oye llover.', costumbre: 'Atrapó una mosca imaginaria. Estuvo buena.', lugar: 'jardin', clima: 'lluvia' },
  { id: 'pinguina', nombre: 'Pingüina', peso: 6, color: ['noche', 'carbon', 'petroleo'], color2: ['algodon'], patron: ['cara'], cara2: true, orejas: 'ninguna', cola: 'ninguna', pelo: ['corto'], cuerpo: ['huevo', 'gota'], boca: ['pico'], dicho: 'Va de etiqueta a todos lados.', costumbre: 'Se resbaló a propósito. Dos veces.', lugar: 'playa', clima: 'nieve' },
  { id: 'abejorra', nombre: 'Abejorra', peso: 5, color: ['mostaza'], color2: ['carbon', 'cacao'], patron: ['rayas'], orejas: 'antenas', cola: 'ninguna', extra: ['alas'], pelo: ['esponjado', 'corto'], cuerpo: ['bola', 'gordita', 'huevo'], dicho: 'Zumba bajito cuando está contenta.', costumbre: 'Saludó de lejos a todas las flores.', lugar: 'jardin', clima: 'despejado' },
  { id: 'pandosa', nombre: 'Pandosa', peso: 5, color: ['algodon'], color2: ['carbon', 'noche'], patron: ['ojeras'], orejas: 'oso', orejas2: true, cola: 'pompon', cuerpo: ['gordita', 'pera', 'bola'], pelo: ['esponjado', 'corto'], dicho: 'Tiene ojeras de nacimiento. Duerme perfecto.', costumbre: 'Comió sentada, luego acostada, luego siguió comiendo.', lugar: 'cuarto', clima: 'niebla' },
  { id: 'buha', nombre: 'Búha', peso: 5, color: ['cacao', 'humo', 'algodon', 'canela'], color2: ['vainilla', 'arena'], patron: ['panza', 'motas'], orejas: 'penachos', cola: 'ninguna', extra: ['alas'], ojos: ['enormes'], iris: ['miel', 'dorado', 'verde'], boca: ['pico'], cuerpo: ['huevo', 'bola'], dicho: 'Juzga en silencio, casi siempre a favor.', costumbre: 'Giró la cabeza demasiado. Todo bien.', lugar: 'azotea', clima: 'niebla' },
  { id: 'nopala', nombre: 'Nopala', peso: 4, color: ['pistache', 'menta', 'petroleo'], patron: ['liso', 'degradado'], orejas: 'ninguna', cola: 'ninguna', extra: ['espinas', 'flor'], pelo: ['corto'], cuerpo: ['frijol', 'huevo'], dicho: 'Pica poquito. Es su manera de querer.', costumbre: 'Tomó el sol con mucha dedicación.', lugar: 'azotea', clima: 'despejado' },
  { id: 'ajolota', nombre: 'Ajolota', peso: 4, color: ['chicle', 'coral', 'lila', 'algodon'], color2: ['coral', 'tinto', 'uva'], patron: ['liso', 'motas'], orejas: 'branquias', cola: 'larga', pelo: ['corto'], cuerpo: ['gordita', 'copo'], ojos: ['chiquitos', 'canica'], boca: ['ancha'], dicho: 'Sonríe hasta dormida.', costumbre: 'Hizo burbujas sin agua. No preguntes cómo.', lugar: 'playa', clima: 'lluvia' },
  { id: 'leonina', nombre: 'Leonina', peso: 4, color: ['mostaza', 'arena', 'vainilla'], color2: ['canela', 'cacao', 'mandarina'], patron: ['liso'], orejas: 'oso', cola: 'larga', extra: ['melena', 'bigotes'], pelo: ['corto'], dicho: 'Se peina más que tú.', costumbre: 'Rugió. Sonó a estornudo.', lugar: 'azotea', clima: 'despejado' },
  { id: 'hongosa', nombre: 'Hongosa', peso: 3.5, color: ['vainilla', 'algodon', 'arena'], color2: ['coral', 'tinto', 'uva', 'petroleo'], patron: ['liso'], orejas: 'ninguna', cola: 'ninguna', extra: ['hongo'], cuerpo: ['pera', 'huevo'], pelo: ['corto', 'esponjado'], dicho: 'Creció de un día para otro y no ha pedido disculpas.', costumbre: 'Le dio sombra a una hormiga.', lugar: 'jardin', clima: 'lluvia' },
  { id: 'nubosa', nombre: 'Nubosa', peso: 3.5, color: ['algodon', 'cielo'], color2: ['cielo', 'lila', 'chicle'], patron: ['degradado', 'puntas'], orejas: 'ninguna', cola: 'ninguna', extra: ['flota'], cuerpo: ['nube'], pelo: ['aborregado', 'esponjado'], patas: false, dicho: 'No toca el piso si puede evitarlo.', costumbre: 'Lloviznó un poco. Ya se le pasó.', lugar: 'ventana', clima: 'nublado' },
  { id: 'fantasmita', nombre: 'Fantasmita', peso: 2.6, color: ['algodon', 'cielo', 'lila'], color2: ['cielo', 'lila'], patron: ['liso', 'degradado'], orejas: 'ninguna', cola: 'ninguna', extra: ['flota', 'traslucida'], cuerpo: ['gota'], pelo: ['lacio'], patas: false, dicho: 'Espanta muy mal. Le da pena ajena.', costumbre: 'Atravesó la pared y olvidó a qué iba.', lugar: 'cuarto', clima: 'niebla' },
  { id: 'dragonina', nombre: 'Dragonina', peso: 2.4, color: ['menta', 'tinto', 'petroleo', 'uva'], color2: ['mostaza', 'mandarina', 'coral'], patron: ['panza'], orejas: 'cuernitos', cola: 'diabla', extra: ['alas', 'puas'], pelo: ['corto', 'esponjado'], ojos: ['gatunos', 'redondos', 'enormes'], boca: ['colmillo'], dicho: 'Echa humo. Fuego, todavía no.', costumbre: 'Trató de calentar tu café.', lugar: 'luna', clima: 'tormenta' },
  { id: 'diablilla', nombre: 'Diablilla', peso: 2.2, color: ['tinto', 'coral', 'carbon'], patron: ['puntas', 'degradado', 'liso'], orejas: 'cuernitos', cola: 'diabla', boca: ['colmillo'], pelo: ['grenudo', 'esponjado'], dicho: 'Se porta mal con muy buena intención.', costumbre: 'Hizo un nudo en tus audífonos.', lugar: 'azotea', clima: 'tormenta' },
  { id: 'marciana', nombre: 'Marciana', peso: 1.8, color: ['limon', 'menta', 'uva'], patron: ['liso', 'motas', 'puntas'], orejas: 'antenas', cola: 'ninguna', ojos: ['uno', 'tres'], pelo: ['corto', 'esponjado'], dicho: 'Vino a observarnos y se encariñó.', costumbre: 'Mandó su reporte. Decía: «todo bien, hay snacks».', lugar: 'luna', clima: 'despejado' },
  { id: 'unicornia', nombre: 'Unicornia', peso: 1.3, color: ['algodon', 'lila', 'chicle'], patron: ['liso', 'puntas'], orejas: 'gato', cola: 'zorra', extra: ['cuerno', 'crin'], ojos: ['luceros', 'enormes'], pelo: ['lacio', 'esponjado'], dicho: 'Sabe que no existe y no le importa.', costumbre: 'Dejó brillitos en todo.', lugar: 'luna', clima: 'lluvia' },
  { id: 'galactica', nombre: 'Galáctica', peso: 1, color: ['noche', 'uva', 'carbon'], color2: ['uva', 'petroleo', 'chicle'], patron: ['degradado'], extra: ['brillos'], ojos: ['luceros'], iris: ['violeta', 'turquesa', 'dorado'], dicho: 'Trae un pedacito de noche en el pelo.', costumbre: 'Una estrella fugaz le cruzó la espalda.', lugar: 'luna', clima: 'despejado' },
  { id: 'calaverita', nombre: 'Calaverita', peso: 0.8, color: ['algodon'], color2: ['carbon'], patron: ['calavera'], orejas: 'ninguna', extra: ['flores'], pelo: ['corto'], cuerpo: ['pera', 'bola'], ojos: ['redondos', 'enormes'], iris: ['rojo', 'dorado', 'turquesa'], dicho: 'Conoce a las que ya no están y les manda saludos.', costumbre: 'Puso un lugar de más en la mesa.', lugar: 'azotea', clima: 'nublado' },
  { id: 'arcoiris', nombre: 'Arcoíris', peso: 0.6, color: ['algodon'], patron: ['arcoiris'], extra: ['brillos'], pelo: ['lacio', 'esponjado', 'grenudo'], dicho: 'Sale después de los días difíciles.', costumbre: 'Combinó con absolutamente todo.', lugar: 'ventana', clima: 'lluvia' },
  { id: 'dorada', nombre: 'Dorada', peso: 0.4, color: ['oro'], color2: ['vainilla', 'algodon'], patron: ['puntas', 'degradado'], extra: ['brillos', 'aureola'], ojos: ['luceros', 'enormes'], iris: ['dorado', 'miel'], dicho: 'Una de cada trescientas. Ella no lo menciona, pero lo sabe.', costumbre: 'Posó para una foto que nadie le estaba tomando.', lugar: 'luna', clima: 'despejado' },
];
const TOTAL_RAZAS = RAZAS.reduce((a, x) => a + x.peso, 0);
export const rarezaRaza = (z) => { const p = z.peso / TOTAL_RAZAS; return p < 0.01 ? 'Legendaria' : p < 0.025 ? 'Rarísima' : p < 0.045 ? 'Rara' : p < 0.065 ? 'Poco común' : 'Común'; };
export const probRaza = (z) => z.peso / TOTAL_RAZAS;
export const razaDe = (id) => RAZAS.find((z) => z.id === id) || RAZAS[0];

function elegir(r, lista) {
  const total = lista.reduce((a, x) => a + x.peso, 0);
  let n = r() * total;
  for (const x of lista) if ((n -= x.peso) < 0) return x;
  return lista[lista.length - 1];
}
const prob = (lista, x) => x.peso / lista.reduce((a, y) => a + y.peso, 0);
const memoria = new Map();

/** Todo lo innato de una pelusa. Se guarda en memoria porque se consulta en cada gesto. */
export function genes(codigo) {
  let g = memoria.get(codigo);
  if (!g) { g = esV1(codigo) ? genesV1(codigo) : genesV2(codigo); if (memoria.size > 300) memoria.clear(); memoria.set(codigo, g); }
  return g;
}
function innato(r, g, comidas) {
  g.nariz = r() < 0.55; g.chapitas = r() < 0.6; g.pestanas = r() < 0.3; g.patas = r() < 0.72;
  g.tono = 300 + r() * 420; g.timbre = r(); g.ritmo = 0.85 + r() * 0.4;
  g.temple = { mimosa: r() * 1.2 - 0.6, traviesa: r() * 1.2 - 0.6, valiente: r() * 1.2 - 0.6, platicadora: r() * 1.2 - 0.6 };
  g.favorita = comidas[Math.floor(r() * comidas.length)].id;
  do g.odiada = comidas[Math.floor(r() * comidas.length)].id; while (g.odiada === g.favorita);
  g.cosquillas = COSQUILLAS[Math.floor(r() * COSQUILLAS.length)].id;
}
function genesV1(codigo) {
  const r = azar('pelusa:' + codigo), v = (l) => l.filter((x) => !x.g2), F = v(FIBRAS);
  const color = elegir(r, F); let color2 = elegir(r, F);
  while (color2.id === color.id) color2 = elegir(r, F);
  const L = { patron: v(PATRONES), cuerpo: v(CUERPOS), orejas: v(OREJAS), pelo: v(PELOS), ojos: v(OJOS), iris: v(IRIS), boca: v(BOCAS), cola: v(COLAS) };
  const g = { codigo, color, color2 };
  for (const k of ['patron', 'cuerpo', 'orejas', 'pelo', 'ojos', 'iris', 'boca', 'cola']) g[k] = elegir(r, L[k]);
  innato(r, g, v(COMIDAS));
  // Qué tan rara es, según la probabilidad real de sus rasgos frente a la más común posible.
  const s = [[F, color], ...['patron', 'cuerpo', 'orejas', 'pelo', 'ojos', 'iris', 'cola'].map((k) => [L[k], g[k]])].reduce((a, [l, x]) => a - Math.log2(prob(l, x)) + Math.log2(prob(l, l.reduce((m, y) => (y.peso > m.peso ? y : m)))), 0);
  g.rareza = s > 9.5 ? 'Rarísima' : s > 7 ? 'Rara' : s > 4 ? 'Poco común' : 'Común';
  g.raza = { ...RAZAS[0], id: 'fundadora', nombre: 'Fundadora', dicho: 'De la primera camada. Ya no nacen así.' }; g.extra = [];
  g.idioma = idioma(codigo);
  return g;
}
function genesV2(codigo) {
  const r = azar('pelusa2:' + codigo), z = elegir(r, RAZAS), g = { codigo, raza: z, extra: z.extra || [] };
  const de = (lista, dato) => { const q = r(); if (!dato) return elegir(() => q, lista); const op = lista.filter((x) => [].concat(dato).includes(x.id)); return op[Math.floor(q * op.length)]; };
  g.color = de(FIBRAS, z.color); const otras = FIBRAS.filter((f) => f.id !== g.color.id), c2 = z.color2 && [].concat(z.color2).filter((x) => x !== g.color.id);
  g.color2 = de(otras, c2 && c2.length ? c2 : null);
  g.patron = de(PATRONES, z.patron); g.cuerpo = de(CUERPOS, z.cuerpo); g.orejas = de(OREJAS, z.orejas); g.pelo = de(PELOS, z.pelo);
  g.ojos = de(OJOS, z.ojos); g.iris = de(IRIS, z.iris); g.boca = de(BOCAS, z.boca); g.cola = de(COLAS, z.cola);
  g.iris2 = de(IRIS.filter((i) => i.id !== g.iris.id)); innato(r, g, COMIDAS);
  if (z.patas === false) g.patas = false; else if (z.id !== 'callejera') g.patas = true;
  if (g.boca.id === 'pico') g.nariz = false;
  g.rareza = rarezaRaza(z); g.idioma = idioma(codigo);
  return g;
}
/** Una pelusa de cierta raza, siempre la misma: para el Pelusario. */
const ejemplos = {};
export function ejemplar(raza, n = 0) {
  const k = raza + n; if (ejemplos[k]) return ejemplos[k];
  const r = azar('ejemplar:' + k); for (let i = 0; i < 20000; i++) { const c = nuevoCodigo(r); if (elegir(azar('pelusa2:' + c), RAZAS).id === raza) return (ejemplos[k] = c); }
  return nuevoCodigo(r);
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

// Combinaciones de aspecto posibles en la segunda generación, sumando raza por raza (sin carácter, voz ni idioma).
export const COMBINACIONES = RAZAS.reduce((tot, z) => {
  const n = (l, d) => (d ? [].concat(d).length : l.filter((x) => x.peso).length);
  const pat = z.patron ? [].concat(z.patron) : PATRONES.filter((x) => x.peso).map((x) => x.id), cols = z.color2 ? [].concat(z.color2).length : FIBRAS.length - 1;
  const pintas = pat.reduce((a, p) => a + (p === 'arcoiris' ? 1 : p === 'liso' && !z.color2 && !z.orejas ? 1 : cols), 0);
  return tot + n(FIBRAS, z.color) * pintas * n(CUERPOS, z.cuerpo) * n(OREJAS, z.orejas) * n(PELOS, z.pelo) * n(OJOS, z.ojos) * n(IRIS, z.iris) * n(BOCAS, z.boca) * n(COLAS, z.cola) * 8;
}, 0);

export function descripcion(g) {
  if (g.patron.id === 'arcoiris') return 'De todos los colores a la vez';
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
