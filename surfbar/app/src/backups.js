// Copies of SurfBar's settings and data in its own folder. The last 7 days, and the last 3 taken right before something replaced everything.
'use strict';
const fs = require('fs');
const path = require('path');

const NAME = /^SurfBar (\d{4}-\d{2}-\d{2})(?: antes de (?:restaurar|restablecer) \d+)?\.json$/;

function createBackups(dir) {
  const files = () => { try { return fs.readdirSync(dir).filter((f) => NAME.test(f)); } catch { return []; } };
  const file = (name) => { if (!NAME.test(name)) throw new Error('Copia no válida'); return path.join(dir, name); };
  const age = (f) => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } };
  return {
    has: (day) => fs.existsSync(file(`SurfBar ${day}.json`)),
    list: () => files().map((name) => ({ name, at: age(name) })).sort((a, b) => b.at - a.at),
    read: (name) => fs.readFileSync(file(name), 'utf8'),
    save(label, text) {
      const to = file(`SurfBar ${label}.json`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(to + '.tmp', text); fs.renameSync(to + '.tmp', to); // never half a copy
      const all = files(), before = all.filter((f) => f.includes('antes')), daily = all.filter((f) => !f.includes('antes'));
      for (const f of [...daily.sort().reverse().slice(7), ...before.sort((a, b) => age(b) - age(a)).slice(3)]) fs.rmSync(path.join(dir, f), { force: true });
      return path.basename(to);
    },
  };
}
module.exports = { createBackups };
