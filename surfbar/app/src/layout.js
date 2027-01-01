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

function barMetrics(s) {
  const bar = Math.round(30 + 34 * s.dockSize / 100);
  return { bar, reserve: s.autoHideDock ? 0 : bar + (s.dockStyle === 'docked' ? 0 : 7 + s.dockGap) };
}

function target(id, displays, primary) {
  return (id && displays.find(d => d.id === id)) || primary;
}

function refreshNeeded(pending, changed) {
  return pending || !changed || changed.some(metric => metric !== 'workArea');
}

const edges = ['left', 'top', 'right', 'bottom'];
function reservations(s, scale, top) {
  return edges.map(side => Math.ceil(scale * ((side === s.position ? barMetrics(s).reserve : 0) + (side === 'top' ? top : 0))));
}

function inside(r, b) {
  const width = Math.max(1, Math.min(r.width, b.width)), height = Math.max(1, Math.min(r.height, b.height));
  return { x: Math.max(b.x, Math.min(r.x, b.x + b.width - width)), y: Math.max(b.y, Math.min(r.y, b.y + b.height - height)), width, height };
}

// Native rectangles are physical. Convert insets relative to this display, never scale its desktop origin.
function spaces(d, snapshot, position, top) {
  const b = d.bounds;
  if (!snapshot || snapshot.length !== 12) {
    const area = inside(d.workArea, b);
    return { outer: area, dock: area, work: area };
  }
  const rect = i => {
    const [l,t,r,bottom] = snapshot.slice(i, i+4).map((v,j) => Math.round(Math.abs(v - snapshot[j]) / d.scaleFactor));
    return inside({ x: b.x+l, y: b.y+t, width: b.width-l-r, height: b.height-t-bottom }, b);
  };
  const work = rect(4), outer = rect(8);
  const dock = inside({ ...outer, y: outer.y + top, height: outer.height - top }, outer);
  const missing = side => {
    const i = edges.indexOf(side);
    return snapshot[4+i] === snapshot[8+i];
  };
  return { outer, dock, work, floatTop: !!top && missing('top'), floatDock: missing(position) };
}

function nearEdge(p, b, side, depth) {
  const dist = [p.x-b.x, p.y-b.y, b.x+b.width-1-p.x, b.y+b.height-1-p.y];
  return dist.every(v => v >= 0) && dist[edges.indexOf(side)] < depth;
}

function filesRect(area, count) {
  const width = Math.max(Math.min(620, area.width), Math.min(1240, area.width-60));
  const height = Math.max(Math.min(420, area.height), Math.min(780, area.height-50));
  const n = count * 28;
  return inside({ x: area.x + Math.round((area.width-width)/2) + n, y: area.y + Math.round((area.height-height)/2) + n, width, height }, area);
}

module.exports = { target, refreshNeeded, barMetrics, reservations, inside, spaces, nearEdge, filesRect, SIDES, VIEW_SIZES, windowRect, workArea, cleanView };
