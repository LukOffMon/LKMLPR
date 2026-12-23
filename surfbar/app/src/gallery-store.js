'use strict';
/* Files behind the wallpaper gallery (userData/gallery): the drawn wallpapers already rendered at the size of
   your screen (art-<id>-<w>x<h>.jpg) and SurfBar's own copy of the pictures you add (mine-<hash>.jpg). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { find } = require('./renderer/gallery.js');

const PIC = /^(?:art:[a-z-]{1,32}|mine:[a-f0-9]{16})$/;
const MAX_BYTES = 40 * 1024 * 1024, MAX_MINE = 200, KEEP_ART = 6;

function createGallery(dir) {
  const mineFile = (hash) => path.join(dir, `mine-${hash}.jpg`);
  const artFile = (id, w, h) => path.join(dir, `art-${id}-${w}x${h}.jpg`);
  const names = () => { try { return fs.readdirSync(dir); } catch { return []; } };
  const mtime = (f) => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } };
  const exists = (f) => (fs.existsSync(f) ? f : null);
  function write(file, bytes) {
    const b = Buffer.from(bytes || []);
    if (b.length < 4 || b.length > MAX_BYTES || b[0] !== 0xff || b[1] !== 0xd8) throw new Error('La imagen no es válida');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + '.tmp', b); fs.renameSync(file + '.tmp', file);
  }
  return {
    fileOf(pic, w, h) {
      if (!PIC.test(pic || '')) return null;
      const [kind, id] = pic.split(':');
      return exists(kind === 'mine' ? mineFile(id) : artFile(id, w, h));
    },
    saveArt(id, w, h, bytes) {
      if (!find(id) || !(w > 0 && h > 0)) throw new Error('Ese fondo no existe');
      write(artFile(id, w | 0, h | 0), bytes);
      names().filter((f) => /^art-.*\.jpg$/.test(f)).sort((a, b) => mtime(b) - mtime(a)).slice(KEEP_ART)
        .forEach((f) => { try { fs.unlinkSync(path.join(dir, f)); } catch { /* in use */ } });
    },
    addMine(bytes) {
      const hash = crypto.createHash('sha256').update(Buffer.from(bytes || [])).digest('hex').slice(0, 16);
      if (!exists(mineFile(hash))) {
        if (this.mine().length >= MAX_MINE) throw new Error(`Tu galería ya tiene ${MAX_MINE} imágenes`);
        write(mineFile(hash), bytes);
      }
      return 'mine:' + hash;
    },
    mine() {
      return names().map((f) => f.match(/^mine-([a-f0-9]{16})\.jpg$/)).filter(Boolean)
        .map((m) => ({ id: 'mine:' + m[1], file: path.join(dir, m[0]), at: mtime(m[0]) })).sort((a, b) => b.at - a.at);
    },
    removeMine(pic) {
      if (!/^mine:/.test(pic || '')) return false;
      const f = this.fileOf(pic); if (!f) return false;
      fs.unlinkSync(f); return true;
    },
  };
}
module.exports = { createGallery, PIC };
