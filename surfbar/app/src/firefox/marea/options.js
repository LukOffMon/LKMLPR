'use strict';
(async () => {
  let st = await ask('state'); const body = $('#body'), note = $('#note');
  const say = (t) => { note.textContent = t; };
  const set = async (patch) => { const cfg = await ask('set', { patch }); st.cfg = cfg; paintAccent(cfg); say('Guardado'); return cfg; };
  const strict = browser.privacy.websites.trackingProtectionMode;
  async function draw() {
    const c = st.cfg, mode = await strict.get({});
    const opt = (title, sub, ctl, tall) => h('label', { cls: 'opt' + (tall ? ' tall' : '') }, h('div', {}, h('b', {}, title), sub ? h('span', { cls: 'muted' }, sub) : null), ctl);
    const sw = (k) => h('input', { type: 'checkbox', checked: c[k], onchange: (e) => set({ [k]: e.target.checked }) });
    const sites = (k) => h('textarea', { cls: 'field', value: c[k].join('\n'), spellcheck: false, placeholder: 'ejemplo.com', onchange: async (e) => { const n = await set({ [k]: e.target.value.split(/[\s,]+/).filter(Boolean) }); e.target.value = n[k].join('\n'); } });
    const box = (title, ...rows) => [h('h2', {}, title), h('div', { cls: 'box' }, rows)];
    body.replaceChildren(
      ...box('SurfBar', opt(st.surf.connected ? 'Conectado con SurfBar' : c.bridge ? 'Buscando SurfBar' : 'Conectar con SurfBar', st.surf.connected ? 'SurfBar ve los títulos y direcciones de tus pestañas normales. Nada sale de esta PC.' : c.bridge ? 'Abre SurfBar y pulsa «Preparar la conexión» en Ajustes › Navegador.' : 'SurfBar podrá buscar en tus pestañas y Marea mostrará tu agenda y tareas. Le comparte los títulos y direcciones de tus pestañas, solo dentro de esta PC.',
        h('button', { cls: 'btn' + (c.bridge ? '' : ' main'), type: 'button', onclick: async () => {
          if (!c.bridge && !(await browser.permissions.request({ data_collection: ['browsingActivity'] }).catch(() => true))) { say('Sin ese permiso, Marea no se conecta con SurfBar'); return; }
          await set({ bridge: !c.bridge }); st = await ask('state'); draw();
        } }, c.bridge ? 'Desconectar' : 'Conectar'))),
      ...box('Privacidad',
        opt('Detener rastreadores', 'Una lista corta de servicios que solo miden o perfilan. No es un bloqueador de anuncios: para eso, uBlock Origin funciona bien junto a Marea.', sw('trackers')),
        opt('Limpiar enlaces', 'Quita utm, fbclid, gclid y parecidos de las direcciones', sw('clean')),
        opt('Rechazar avisos de cookies', 'Pulsa el botón de rechazar del propio aviso. Si no tiene, no lo toca.', sw('consent')),
        opt('Protección estricta de Firefox', /controllable_by|controlled_by_this/.test(mode.levelOfControl) ? 'Usa la protección contra rastreo en todas las ventanas, no solo en las privadas' : 'Otra extensión o tu organización controla este ajuste', h('input', { type: 'checkbox', checked: mode.value === 'always', disabled: !/controllable_by|controlled_by_this/.test(mode.levelOfControl), onchange: async (e) => { if (e.target.checked) await strict.set({ value: 'always' }); else await strict.clear({}); say('Guardado'); } })),
        opt('Sitios que Marea no toca', 'Uno por línea', sites('allow'), true)),
      ...box('Pestañas',
        opt('Dormir pestañas sin usar', 'Liberan memoria y vuelven al abrirlas. Nunca duermen las fijas, las que suenan ni las que tienen texto sin enviar.', sw('sleep')),
        opt('Tiempo sin usar', '', h('select', { cls: 'field', onchange: (e) => set({ sleepMin: +e.target.value }) }, [...new Set([15, 30, 45, 60, 120, 240, c.sleepMin])].sort((a, b) => a - b).map((m) => h('option', { value: m, selected: m === c.sleepMin }, m < 60 ? `${m} minutos` : m === 60 ? '1 hora' : `${+(m / 60).toFixed(1)} horas`))))),
      ...box('Enfoque', opt('Sitios en pausa durante el enfoque', 'Uno por línea. Actívalo desde el buscador de Marea.', sites('focusSites'), true)),
      ...box('Pestaña nueva',
        opt('Tu nombre', 'Para el saludo', h('input', { cls: 'field', type: 'text', maxLength: 30, value: c.name, onchange: (e) => set({ name: e.target.value }) })),
        opt('Mar en movimiento', 'Se detiene solo si la pestaña no se ve', sw('scene')),
        opt('Color', st.surf.connected ? 'Lo manda SurfBar' : '', h('input', { type: 'color', value: c.accent, disabled: st.surf.connected, onchange: (e) => set({ accent: e.target.value }) }))),
      ...box('Atajos', opt('Alt+K abre el buscador', 'Alt+Mayús+M muestra los espacios. Alt+Mayús+← y → cambia de espacio.', h('button', { cls: 'btn', type: 'button', onclick: () => browser.commands.openShortcutSettings() }, 'Cambiar'))));
  }
  paintAccent(st.cfg); await draw();
  onTell(['surf'], async () => { st = await ask('state'); draw(); });
})();
