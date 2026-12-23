'use strict';
(async () => {
  let st = await ask('state'), tabs = await ask('tabs'), rows = [], sel = 0, seq = 0;
  const q = $('#q'), list = $('#list'), note = $('#note');
  paintAccent(st.cfg);
  const say = (t) => { note.textContent = typeof t === 'string' ? t : ''; };
  const hint = () => say('↵ abrir · ↑↓ elegir · Esc cerrar');
  // stay: keep the popup open and say what happened
  async function run(what, args, stay) {
    try {
      const r = await ask(what, args);
      if (!stay) { window.close(); return; }
      st = await ask('state'); tabs = await ask('tabs'); paintAccent(st.cfg); tools(); await draw(); say(typeof r === 'string' ? r : 'Listo');
    } catch (e) { say(errText(e)); }
  }
  const act = (title, what, args, stay = true, words = '') => ({ title, url: words, kind: 'act', go: () => run(what, args, stay) });
  const ACTIONS = () => [
    act('Cerrar pestañas repetidas', 'dedupe', {}, true, 'duplicadas'),
    act('Dormir las pestañas que no uso', 'sleepNow', {}, true, 'memoria suspender'),
    act('Silenciar todo', 'muteAll', {}, true, 'mute sonido'),
    act('Reabrir la última pestaña cerrada', 'undo', {}, false, 'deshacer'),
    act('Capturar la página completa', 'capture', {}, true, 'screenshot'),
    act('Vista de lectura', 'reader', {}, false, 'leer reader'),
    act('Copiar enlace limpio', 'copyClean', {}, true, 'url link'),
    M.focusOn(st.cfg, Date.now()) ? act('Terminar el enfoque', 'focus', { minutes: 0 }, true, 'concentrarme') : act('Enfoque de 25 minutos', 'focus', { minutes: 25 }, true, 'concentrarme bloquear'),
    ...st.spaces.filter((s) => s.id !== st.space).map((s) => act(`Ir al espacio ${s.name}`, 'space', { id: s.id }, false, 'espacio')),
    ...(st.surf.connected && st.tab ? [act('Guardar esta página en las tareas de SurfBar', 'task', { text: st.tab.title, url: st.tab.url }, true, 'pendiente')] : []),
    { title: 'Ajustes de Marea', url: 'opciones configuracion', kind: 'act', go: () => { browser.runtime.openOptionsPage(); window.close(); } },
  ];
  const tabRow = (t) => ({ ...t, kind: 'tab', go: () => run('activate', { id: t.id }, false) });
  const spaceName = (id) => (st.spaces.length > 1 ? (st.spaces.find((s) => s.id === id) || {}).name : '');
  async function draw() {
    const text = q.value.trim(), mine = ++seq;
    let groups;
    if (!text) groups = [['Pestañas recientes', tabs.filter((t) => !t.active).sort((a, b) => b.last - a.last).slice(0, 6).map(tabRow)], ['Acciones', ACTIONS().slice(0, 3)]];
    else {
      const [marks, past] = await Promise.all([browser.bookmarks.search(text).catch(() => []), browser.history.search({ text, maxResults: 30, startTime: 0 }).catch(() => [])]);
      if (mine !== seq) return;
      const open = new Set(tabs.map((t) => t.url));
      const link = (tag) => (x) => ({ title: x.title || x.url, url: x.url, tag, kind: 'link', go: () => run('open', { url: x.url }, false) });
      const links = [...marks.filter((b) => M.isWeb(b.url)).map(link('Favorito')), ...past.filter((x) => M.isWeb(x.url)).map(link('Historial'))].filter((x) => !open.has(x.url) && open.add(x.url));
      const go = M.asUrl(text);
      const web = { title: go ? `Abrir ${go}` : `Buscar «${text}» en la web`, kind: 'web', go: () => run('search', { text }, false) };
      const acts = M.rank(text, ACTIONS()).slice(0, 4), found = M.rank(text, tabs).slice(0, 7).map(tabRow);
      groups = go ? [['', [web]], ['Pestañas', found], ['Páginas', M.rank(text, links).slice(0, 5)], ['Acciones', acts]] : [['Pestañas', found], ['Acciones', acts], ['Páginas', M.rank(text, links).slice(0, 5)], ['', [web]]];
    }
    rows = []; list.replaceChildren();
    for (const [name, items] of groups) {
      if (!items.length) continue;
      if (name) list.append(h('h4', {}, name));
      for (const r of items) {
        const i = rows.length;
        const sub = r.kind === 'tab' ? M.hostOf(r.url) : r.kind === 'link' ? r.url : '';
        r.node = h('button', { cls: 'row', role: 'option', tabIndex: -1, onclick: () => r.go(), onmousemove: () => pick(i) },
          r.kind === 'tab' ? favicon(r.icon, r.title) : h('span', { cls: 'ic' }, r.kind === 'act' ? '›' : r.kind === 'web' ? '⌕' : '•'),
          h('span', { cls: 'tx' }, h('div', { cls: 't' }, r.title), sub ? h('div', { cls: 's' }, sub) : null),
          r.audible ? h('span', { cls: 'tag' }, r.muted ? 'En silencio' : 'Suena') : null, r.discarded ? h('span', { cls: 'tag' }, 'Dormida') : null,
          r.kind === 'tab' && spaceName(r.space) ? h('span', { cls: 'tag' }, spaceName(r.space)) : null, r.tag ? h('span', { cls: 'tag' }, r.tag) : null);
        rows.push(r); list.append(r.node);
      }
    }
    pick(0, true);
  }
  function pick(i, scroll) {
    sel = Math.max(0, Math.min(rows.length - 1, i));
    rows.forEach((r, n) => { r.node.classList.toggle('sel', n === sel); r.node.setAttribute('aria-selected', n === sel); });
    if (scroll && rows[sel]) { if (sel === 0) list.scrollTop = 0; else rows[sel].node.scrollIntoView({ block: 'nearest' }); }
  }
  function tools() {
    const box = $('#tools'); box.replaceChildren(); box.hidden = !st.host; if (!st.host) return;
    const chip = (label, on, go) => h('button', { cls: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(!!on), onclick: go }, label);
    const off = st.cfg.allow.includes(st.host), v = st.cfg.speed[st.host] || 1;
    box.append(
      h('div', { cls: 'site' }, h('span', {}, st.host), h('span', { cls: 'muted' }, off ? 'Marea no toca este sitio' : st.blocked === 1 ? '1 rastreador detenido' : `${st.blocked} rastreadores detenidos`)),
      h('div', { cls: 'chips' }, chip('Oscuro', st.cfg.dark.includes(st.host), () => run('dark', {}, true)), chip('Lectura', false, () => run('reader', {}, false)), chip('Capturar', false, () => run('capture', {}, true)), chip('Copiar limpio', false, () => run('copyClean', {}, true)), chip('No tocar este sitio', off, () => run('trust', {}, true))),
      h('div', { cls: 'chips' }, h('span', { cls: 'muted', css: { 'align-self': 'center' } }, 'Videos'), [0.75, 1, 1.25, 1.5, 2].map((x) => chip(`${x}×`, v === x, () => run('speed', { value: x }, true)))));
  }
  q.addEventListener('input', () => { hint(); draw(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); pick(sel + 1, true); } else if (e.key === 'ArrowUp') { e.preventDefault(); pick(sel - 1, true); } else if (e.key === 'Enter' && document.activeElement === q && rows[sel]) { e.preventDefault(); rows[sel].go(); }
  });
  const music = () => { const c = musicCard(st), box = $('#music'); box.hidden = !c; box.replaceChildren(...(c ? [c] : [])); };
  onTell(['surf'], async () => { st = await ask('state'); music(); });
  music(); tools(); await draw(); hint(); q.focus();
})();
