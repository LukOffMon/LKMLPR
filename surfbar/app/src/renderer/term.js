/* PowershellSurf: the console panel at the bottom of Archivos. PowerShell itself runs in terminal.js. */
(() => {
  'use strict';
  // d: { call, on, api, icon, zoom(), dir(), chosen(), fail, focusFiles, resized }
  window.createSurfTerm = (d) => {
    const { call, icon } = d, box = document.getElementById('term'), $ = (s) => box.querySelector(s), KEY = 'surf.term.height';
    let term = null, fit = null, running = false, shown = false, height = Math.max(150, +localStorage.getItem(KEY) || 330);
    const btn = (id, ic, text, tip, cls = '') => `<button data-t="${id}" class="${cls}" title="${tip}">${icon(ic)}<span>${text}</span></button>`;
    box.innerHTML = `<div class="grip" role="separator" aria-label="Cambiar la altura"></div><header>${btn('clean', 'brush', 'Limpiar consola', 'Quita la portada y todo lo escrito: queda un PowerShell normal', 'main')}<b>PowershellSurf</b><i></i>${btn('cd', 'folder', 'Ir a esta carpeta', 'Lleva la consola a la carpeta que ves arriba')}${btn('put', 'paste', 'Poner lo elegido', 'Escribe la ruta de los archivos elegidos')}${btn('help', 'list', 'Utilidades', 'Explica cada utilidad (surf)')}${btn('again', 'repeat', '', 'Empezar de nuevo', 'k')}${btn('hide', 'x', '', 'Ocultar (Ctrl+J)', 'k')}</header><div class="xt"></div>`;
    for (const b of box.querySelectorAll('button')) b.setAttribute('aria-label', b.textContent.trim() || b.title);
    const quote = (p) => `'${p.replace(/['\u2018-\u201b]/g, '$&$&')}'`; // PowerShell also ends a text at a curly quote
    const write = (s) => call('x:termWrite', s).catch(d.fail), pause = (ms) => new Promise((r) => setTimeout(r, ms));
    // Escape empties the line first. It goes alone: together with a letter, Windows reads Alt+letter
    async function run(cmd) { await show(); await write('\x1b'); await pause(40); await write(cmd + '\r'); term.focus(); }
    async function clean() { await write('\x0c'); await pause(180); term.write('\x1b[3J'); term.clearSelection(); term.focus(); } // Ctrl+L keeps what you were typing
    function size() {
      if (!shown) return; const z = d.zoom(), max = Math.max(150, innerHeight / z - 230), h = Math.min(height, max);
      box.style.height = h + 'px'; document.documentElement.style.setProperty('--th', h + 'px');
      // the console draws at its real size: under a CSS zoom the mouse would pick the wrong letters
      const x = $('.xt'); x.style.zoom = 1 / z; if (term) { term.options.fontSize = Math.round(13.5 * z); fit.fit(); }
    }
    function build() {
      term = new window.Terminal({ fontFamily: '"Cascadia Mono", Consolas, monospace', fontSize: 13.5, fontWeight: 350, fontWeightBold: 600, cursorBlink: true, scrollback: 6000, allowProposedApi: false, minimumContrastRatio: 3, theme: { background: '#0a0d13', foreground: '#dfe5ef', cursor: '#7fd3ff', selectionBackground: '#2f6fd088', black: '#1b2130', brightBlack: '#6f7a91', blue: '#4d9dff', brightBlue: '#7cb8ff', cyan: '#35b5c9', brightCyan: '#6be3f2', green: '#4fcf8b', brightGreen: '#7be8ab', yellow: '#f5c945', brightYellow: '#ffe07a', red: '#ff6b5e', brightRed: '#ff8f85', magenta: '#a78bfa', brightMagenta: '#c4b0ff', white: '#c9d1df', brightWhite: '#ffffff' } });
      fit = new window.FitAddon.FitAddon(); term.loadAddon(fit); term.open($('.xt'));
      const copy = () => { call('x:copyText', term.getSelection()); term.clearSelection(); };
      term.attachCustomKeyEventHandler((e) => {
        const c = e.ctrlKey && !e.altKey, k = e.key.toLowerCase();
        if (c && k === 'j') { if (e.type === 'keydown') { e.preventDefault(); hide(); } return false; }
        if (c && k === 'c' && term.hasSelection()) { if (e.type === 'keydown') { e.preventDefault(); copy(); } return false; }
        return !(c && k === 'v'); // the browser pastes
      });
      term.onData((s) => { if (running) write(s); else if (s === '\r') start(); });
      term.onResize(({ cols, rows }) => call('x:termSize', cols, rows));
      $('.xt').addEventListener('contextmenu', async (e) => { e.preventDefault(); if (term.hasSelection()) copy(); else { term.paste(await call('x:clipText')); term.focus(); } });
      new ResizeObserver(() => { if (shown) fit.fit(); }).observe($('.xt'));
    }
    async function start() {
      if (running) return; running = true; term.reset();
      try { await call('x:termOpen', d.dir(), term.cols, term.rows); } catch (e) { running = false; term.write(String(e.message).replace(/^Error invoking.*?Error: /, '') + '\r\n'); }
    }
    async function show() { if (!shown) { shown = true; box.hidden = false; if (!term) build(); size(); d.resized(true); } if (!running) await start(); term.focus(); }
    function hide() { if (!shown) return; shown = false; box.hidden = true; document.documentElement.style.setProperty('--th', '0px'); d.resized(false); d.focusFiles(); }
    d.on('x:termData', (s) => term && term.write(s, () => call('x:termSeen', s.length)));
    d.on('x:termExit', () => { running = false; if (term) term.write('\r\n\x1b[90mPowerShell terminó. Enter abre otro.\x1b[0m\r\n'); });
    const act = { clean, cd: () => run(`Set-Location -LiteralPath ${quote(d.dir())}`), help: () => run('surf'), put: () => put(d.chosen()), again: async () => { await call('x:termClose'); running = false; await start(); term.focus(); }, hide };
    function put(l) { if (!l.length) return d.fail(new Error('Elige antes uno o varios archivos')); term.paste(l.map(quote).join(', ') + ' '); term.focus(); }
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) Promise.resolve(act[b.dataset.t]()).catch(d.fail); });
    box.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; });
    box.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); const l = [...e.dataTransfer.files].map((f) => d.api.pathOf(f)).filter(Boolean); if (l.length) put(l); });
    $('.grip').addEventListener('pointerdown', (e) => { const g = e.currentTarget, y = e.clientY, h = box.offsetHeight; g.setPointerCapture(e.pointerId); g.onpointermove = (m) => { height = Math.max(150, h + (y - m.clientY) / d.zoom()); size(); }; g.onlostpointercapture = () => { g.onpointermove = null; height = box.offsetHeight; localStorage.setItem(KEY, height); }; });
    addEventListener('resize', size);
    return { show, hide, toggle: () => (shown ? hide() : show().catch(d.fail)), here: (p) => (running ? run(`Set-Location -LiteralPath ${quote(p)}`) : show()), size, run, clean, get shown() { return shown; }, text: () => { const b = term.buffer.active, o = []; for (let i = 0; i < b.length; i++) o.push(b.getLine(i).translateToString(true)); return o.join('\n').trim(); } };
  };
})();
