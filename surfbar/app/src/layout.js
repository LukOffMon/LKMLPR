'use strict';
// Pure screen math, kept apart so it can be tested for every side, size and scale.

const SIDES = ['bottom', 'top', 'left', 'right'];
const VIEW_SIZES = ['s', 'm', 'l', 'xl'];

// SurfBar's window, in DIP, inside the display area it lives on. Always fully inside: never cut at an edge.
function windowRect(position, area) {
  if (position === 'left' || position === 'right') {
    // a full-height strip on that side, wide enough for the panels that open next to the bar
    const w = Math.max(1, Math.min(860, area.width - 10));
    return { x: position === 'left' ? area.x : area.x + area.width - w, y: area.y, width: w, height: area.height };
  }
  const h = Math.max(1, Math.min(780, area.height - 10));
  return { x: area.x, y: position === 'top' ? area.y : area.y + area.height - h, width: area.width, height: h };
}

// The Windows work area (physical pixels) that leaves room for a docked bar of `reserve` px on its side
// and, above, for SurfBar's top bar.
function workArea(position, phys, reserve, topBar) {
  const L = phys.x, T = phys.y + Math.max(0, Math.round(topBar || 0)), R = phys.x + phys.width, B = phys.y + phys.height;
  const r = Math.max(0, Math.round(reserve || 0));
  if (position === 'top') return [L, T + r, R, B];
  if (position === 'left') return [L + r, T, R, B];
  if (position === 'right') return [L, T, R - r, B];
  return [L, T, R, B - r];
}

// Desktop icon view as SurfBar accepts it from the renderer: anything else is dropped.
function cleanView(v) {
  const o = {};
  if (v && VIEW_SIZES.includes(v.size)) o.size = v.size;
  if (v && typeof v.autoArrange === 'boolean') o.autoArrange = v.autoArrange;
  if (v && typeof v.grid === 'boolean') o.grid = v.grid;
  return o;
}

module.exports = { SIDES, VIEW_SIZES, windowRect, workArea, cleanView };
