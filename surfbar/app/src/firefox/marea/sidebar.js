'use strict';
(() => {
  let st, tabs = [], editing = false;
  const q = $('#q'), note = $('#note');
  const say = (t) => { note.textContent = typeof t === 'string' ? t : ''; };
  const run = async (what, args) => { try { say(await ask(what, args)); } catch (e) { say(errText(e)); } await load(); };
  let win = null;
  async function load() {
    win = win || (await browser.windows.getCurrent()).id;
    st = await ask('state'); tabs = (await ask('tabs')).filter((t) => t.windowId === win); paintAccent(st.cfg); if (!editing) spaces(); draw();
  }
  function spaces() {
    const box = $('#spaces'); box.replaceChildren();
    for (const s of st.spaces) {
      const n = tabs.filter((t) => t.space === s.id && !t.pinned).length;
      const b = h('button', { cls: 'chip space' + (s.id === st.space ? ' on' : ''), role: 'tab', 'aria-selected': String(s.id === st.space), css: { '--c': s.color }, title: s.id === st.space ? 'Doble clic para cambiar el nombre' : `Ir a ${s.name}`, onclick: () => s.id !== st.space && run('space', { id: s.id }), ondblclick: () => edit(s) }, h('span', { cls: 'dot' }), s.name, h('span', { cls: 'muted' }, String(n)));
      b.addEventListener('dragover', (e) => { e.preventDefault(); b.classList.add('over'); });
      b.addEventListener('dragleave', () => b.classList.remove('over'));
      b.addEventListener('drop', (e) => { e.preventDefault(); b.classList.remove('over'); const id = Number(e.dataTransfer.getData('text/plain')); if (tabs.some((t) => t.id === id)) run('moveTab', { id, space: s.id }); });
      box.append(b);
    }
    box.append(h('button', { cls: 'chip', title: 'Espacio nuevo', 'aria-label': 'Espacio nuevo', onclick: () => edit(null) }, '+'));
  }
  function edit(s) {
    editing = true;
    const done = () => { editing = false; load(); };
    const name = h('input', { cls: 'field', type: 'text', maxLength: 24, value: s ? s.name : '', placeholder: 'Nombre del espacio' });
    const save = async () => { const v = name.value.trim(); if (v) await ask(s ? 'renameSpace' : 'addSpace', s ? { id: s.id, name: v } : { name: v }); done(); };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') done(); });
    $('#spaces').replaceChildren(h('div', { cls: 'edit' }, name, h('button', { cls: 'btn main', onclick: save }, s ? 'Guardar' : 'Crear'), s && st.spaces.length > 1 ? h('button', { cls: 'btn', title: 'Sus pestañas pasan a otro espacio; no se cierran', onclick: async () => { await ask('removeSpace', { id: s.id }); done(); } }, 'Quitar') : null, h('button', { cls: 'btn', onclick: done }, 'Cancelar')));
    name.focus();
  }
  function draw() {
    const text = q.value.trim(), box = $('#tabs'), top = box.scrollTop;
    // while filtering, every space is searched
    const show = text ? M.rank(text, tabs) : tabs.filter((t) => t.pinned || t.space === st.space);
    box.replaceChildren(...show.map((t) => {
      const r = h('div', { cls: 'row' + (t.active ? ' active' : '') + (t.discarded ? ' asleep' : ''), tabIndex: 0, role: 'button', draggable: true, title: t.title, onclick: () => run('activate', { id: t.id }) },
        favicon(t.icon, t.title), h('span', { cls: 'tx' }, h('div', { cls: 't' }, t.title)),
        t.pinned ? h('span', { cls: 'tag' }, 'Fija') : null,
        t.audible || t.muted ? h('button', { cls: 'tag', onclick: (e) => { e.stopPropagation(); run('mute', { id: t.id }); } }, t.muted ? 'Activar sonido' : 'Silenciar') : null,
        h('button', { cls: 'x', title: 'Cerrar', 'aria-label': `Cerrar ${t.title}`, onclick: (e) => { e.stopPropagation(); run('close', { id: t.id }); } }, '✕'));
      r.addEventListener('keydown', (e) => { if (e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); run('activate', { id: t.id }); } });
      r.addEventListener('auxclick', (e) => { if (e.button === 1) run('close', { id: t.id }); });
      r.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', String(t.id)));
      return r;
    }));
    if (!show.length) box.append(h('div', { cls: 'note' }, 'Ninguna pestaña coincide'));
    box.scrollTop = top;
  }
  q.addEventListener('input', draw);
  $('#new').onclick = () => browser.tabs.create({});
  $('#dedupe').onclick = () => run('dedupe');
  $('#sleep').onclick = () => run('sleepNow');
  onTell(['tabs', 'spaces', 'cfg'], load);
  browser.tabs.onActivated.addListener(() => setTimeout(load, 60));
  load();
})();
