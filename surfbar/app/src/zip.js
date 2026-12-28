'use strict';
// Reads and writes plain ZIP files. Windows' tar.exe prints names in the ANSI code page and crashes on the ones
// it cannot write there (emoji, Japanese), so names never go through it.
const fs = require('fs'), fsp = fs.promises, path = require('path'), zlib = require('zlib');
const { pipeline } = require('stream/promises'), { Transform } = require('stream');

const BAD = () => new Error('Archivo ZIP no válido o inseguro');
const HIGH = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
function nameOf(b, utf8) {
  if (!utf8) { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return [...b].map((c) => (c < 128 ? String.fromCharCode(c) : HIGH[c - 128])).join(''); } }
  return b.toString('utf8');
}
// shortcut: no ZIP64 (over 4 GB or 65,535 entries): such files can still be extracted with tar, not browsed
async function readZip(file, maxEntries = 20000) {
  const f = await fsp.open(file, 'r');
  try {
    const { size } = await f.stat(), n = Math.min(size, 65557), tail = Buffer.alloc(n); await f.read(tail, 0, n, size - n);
    const at = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')); if (at < 0 || at + 22 > n) throw BAD();
    const count = tail.readUInt16LE(at + 10), len = tail.readUInt32LE(at + 12), from = tail.readUInt32LE(at + 16);
    if (count === 0xffff || from === 0xffffffff || count > maxEntries || len > 64 * 1048576) throw new Error('Ese ZIP es demasiado grande para verlo aquí. Usa «Extraer todo»');
    if (from + len > size) throw BAD();
    const dir = Buffer.alloc(len), out = [], seen = new Set(); await f.read(dir, 0, len, from);
    for (let i = 0, k = 0; k < count; k++) {
      if (i + 46 > len || dir.readUInt32LE(i) !== 0x02014b50) throw BAD();
      const flags = dir.readUInt16LE(i + 8), nl = dir.readUInt16LE(i + 28), t = dir.readUInt16LE(i + 12), d = dir.readUInt16LE(i + 14);
      const raw = nameOf(dir.subarray(i + 46, i + 46 + nl), flags & 0x800).replace(/\\/g, '/'), isDir = raw.endsWith('/');
      const parts = raw.replace(/^(\.\/)+/, '').replace(/\/+$/, '').split('/'), rel = parts.join(path.sep), key = rel.toLowerCase();
      const row = { rel, dir: isDir, size: dir.readUInt32LE(i + 24), packed: dir.readUInt32LE(i + 20), crc: dir.readUInt32LE(i + 16), method: dir.readUInt16LE(i + 10), locked: !!(flags & 1), offset: dir.readUInt32LE(i + 42),
        mtime: +new Date((d >> 9) + 1980, ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2) || 0 };
      i += 46 + nl + dir.readUInt16LE(i + 30) + dir.readUInt16LE(i + 32);
      if (raw === './' || raw === '/') continue;
      if (/^\/|^[a-z]:/i.test(raw) || parts.length > 100 || parts.some((x) => !x || x === '.' || x === '..' || /[<>:"|?*\x00-\x1f]/.test(x))) throw BAD();
      if (!seen.has(key)) { seen.add(key); out.push(row); }
    }
    return out;
  } finally { await f.close(); }
}
// One entry to a new file. The size it declares is also the most it may write.
async function extractEntry(file, row, to) {
  if (row.locked) throw new Error('Ese ZIP tiene contraseña'); if (row.method !== 0 && row.method !== 8) throw new Error('Ese ZIP usa una compresión que no puedo leer. Usa «Extraer todo»');
  const f = await fsp.open(file, 'r'), head = Buffer.alloc(30); let start;
  try { await f.read(head, 0, 30, row.offset); if (head.readUInt32LE(0) !== 0x04034b50) throw BAD(); start = row.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28); } finally { await f.close(); }
  if (!row.size) { await fsp.writeFile(to, '', { flag: 'wx' }); return; }
  let n = 0, crc = 0;
  const guard = new Transform({ transform(b, _e, done) { n += b.length; crc = zlib.crc32(b, crc); done(n > row.size ? BAD() : null, b); }, flush(done) { done(n !== row.size || crc !== row.crc ? new Error('Ese archivo del ZIP está dañado') : null); } });
  try { await pipeline([fs.createReadStream(file, { start, end: start + row.packed - 1 }), row.method === 8 && zlib.createInflateRaw(), guard, fs.createWriteStream(to, { flags: 'wx' })].filter(Boolean)); }
  catch (e) { if (e.code !== 'EEXIST') await fsp.rm(to, { force: true }); throw e; }
}
// `paths` live in the same folder. Links are left out. Returns false when it would need ZIP64.
async function writeZip(out, paths) {
  const w = await fsp.open(out, 'wx'), central = []; let at = 0, count = 0;
  const put = async (b) => { await w.writeFile(b); at += b.length; };
  async function add(p, rel) {
    const s = await fsp.lstat(p); if (s.isSymbolicLink() || !(s.isFile() || s.isDirectory())) return true;
    const dir = s.isDirectory(), name = Buffer.from(rel + (dir ? '/' : '')), d = s.mtime, from = at;
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    if (++count >= 0xffff || at + s.size > 0xf0000000) return false;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(dir ? 0x800 : 0x808, 6); h.writeUInt16LE(dir ? 0 : 8, 8); h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt16LE(name.length, 26);
    await put(h); await put(name); let size = 0, crc = 0; const data = at;
    if (!dir) await pipeline(fs.createReadStream(p, { highWaterMark: 1 << 20 }), new Transform({ transform(b, _e, done) { size += b.length; crc = zlib.crc32(b, crc); done(null, b); } }), zlib.createDeflateRaw(), async (src) => { for await (const b of src) await put(b); });
    const packed = at - data; if (size >= 0xffffffff || at >= 0xffffffff) return false;
    if (!dir) { const t = Buffer.alloc(16); t.writeUInt32LE(0x08074b50, 0); t.writeUInt32LE(crc, 4); t.writeUInt32LE(packed, 8); t.writeUInt32LE(size, 12); await put(t); }
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(dir ? 16 : 0, 38); c.writeUInt32LE(from, 42);
    central.push(c, name);
    if (dir) for (const n of await fsp.readdir(p)) if (!await add(path.join(p, n), rel + '/' + n)) return false;
    return true;
  }
  try {
    for (const p of paths) if (!await add(p, path.basename(p))) return false;
    const from = at; await put(Buffer.concat(central)); const e = Buffer.alloc(22), len = at - from;
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(count, 8); e.writeUInt16LE(count, 10); e.writeUInt32LE(len, 12); e.writeUInt32LE(from, 16); await put(e);
    return true;
  } finally { await w.close(); }
}
module.exports = { readZip, extractEntry, writeZip };
