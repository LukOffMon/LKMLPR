'use strict';
// Says when something new is ready in Descargas. Windows reports the changes: between downloads nothing runs.
const fs = require('fs'), path = require('path');

const PARTIAL = /\.(crdownload|part|partial|tmp|download|opdownload|aria2)$/i;
const HIDDEN = /^(\.|~\$|desktop\.ini$|thumbs\.db$)/i;

// onDone gets the files that finished together. settle: how long a file has to stop growing to count as finished.
function watchDownloads(dir, onDone, { settle = 1200 } = {}) {
  let known, watcher, timer = null, renamed = 0, stopped = false;
  const sizes = new Map(), ready = [];
  try { known = new Set(fs.readdirSync(dir)); watcher = fs.watch(dir, seen); } catch { return () => {}; }
  watcher.on('error', stop); // the folder was removed or its drive unplugged

  function seen(_ev, name) {
    if (!name || PARTIAL.test(name) || HIDDEN.test(name)) return;
    if (known.has(name)) { if (!fs.existsSync(path.join(dir, name))) { known.delete(name); renamed = Date.now(); } return; }
    if (Date.now() - renamed < 100) { known.add(name); renamed = 0; return; } // a file you already had, with a new name
    if (!sizes.has(name)) sizes.set(name, -1);
    if (!timer) timer = setTimeout(check, settle);
  }
  async function check() {
    timer = null;
    for (const [name, before] of [...sizes]) {
      const s = await fs.promises.stat(path.join(dir, name)).catch(() => null);
      if (!s || !s.isFile()) { sizes.delete(name); if (s) known.add(name); continue; }
      // Firefox reserves the name with an empty file while the rest goes to name.part
      const waiting = !s.size && fs.existsSync(path.join(dir, name + '.part'));
      if (s.size !== before || waiting) { sizes.set(name, s.size); continue; }
      sizes.delete(name); known.add(name); if (s.size) ready.push(path.join(dir, name));
    }
    if (stopped) return;
    if (sizes.size) { if (!timer) timer = setTimeout(check, settle); } else if (ready.length) onDone(ready.splice(0));
  }
  function stop() { stopped = true; clearTimeout(timer); watcher.close(); }
  return stop;
}
module.exports = { watchDownloads, PARTIAL, HIDDEN };
