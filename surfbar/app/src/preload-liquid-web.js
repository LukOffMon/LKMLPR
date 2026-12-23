'use strict';
// Runs in the hidden window that syncs your Liquid account, before Liquid's own code. It adds or removes the
// favorites you marked in SurfBar in the list Liquid keeps in this window; Liquid then uploads the change itself.
// It touches nothing else and never looks at the session.
const { ipcRenderer } = require('electron');
const site = (process.argv.find((a) => a.startsWith('--liquid-site=')) || '').slice(14);
try {
  if (site && location.href.startsWith(site)) {
    const marks = Object.entries(ipcRenderer.sendSync('liquid:pending') || {});
    if (marks.length) {
      const KEY = 'liquidbrush:favorites', now = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (Array.isArray(now)) {
        const set = new Set(now);
        for (const [id, on] of marks) { if (on) set.add(id); else set.delete(id); }
        localStorage.setItem(KEY, JSON.stringify([...set]));
      }
    }
  }
} catch { /* the marks stay waiting for the next sync */ }
