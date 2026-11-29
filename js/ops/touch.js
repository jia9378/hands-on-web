// Touch: stroke the surface to read it. Nothing changes; you feel the form.
//
// After Lécuyer, Burkhardt & Etienne (2004): the move is spent pixel by pixel. Going
// uphill (toward the eye) a pixel costs more than a pixel of hand travel, going downhill
// it costs less, so the finger slows up a bump and runs down it. A sharp edge costs a
// fixed amount extra: it catches, then lets go. A steady slope fades as you get used to it
// (a flat face seen at an angle should feel flat), so what you feel is change of form.

import { measure } from '../core/structure.js';

export const NAME = 'Touch';
const UP = 1.7, DOWN = 0.75, MAX_COST = 7, EDGE = 22, STEP = 1.5, SETTLE = 55, FADE = 0.75;

export function begin(hit, x, y) {
  return { x, y, hit, budget: 0, owed: 0, trace: [], cost: 1, mean: 0, edge: 0, stopped: false, info: null };
}

/**
 * Spend a hand move (dx, dy px). `pick(x, y)` returns { id, point, normal, depth } where
 * depth is mm from the eye; `mmPerPx` scales depth to px. `on` false = plain motion.
 */
export function move(st, dx, dy, pick, mmPerPx, on) {
  const len = Math.hypot(dx, dy);
  if (!len) return;
  const ux = dx / len, uy = dy / len;
  st.budget += len; st.stopped = false;
  for (let guard = 0; st.budget > 0 && guard < 90; guard++) {
    if (st.owed > 0) { const pay = Math.min(st.owed, st.budget); st.owed -= pay; st.budget -= pay; if (st.owed > 0) return; }
    if (st.budget < STEP * 0.3) return;
    const nx = st.x + ux * STEP, ny = st.y + uy * STEP;
    const h = pick(nx, ny);
    if (!h || h.id !== st.hit.id) { st.stopped = true; st.budget = 0; return; } // the form ends here
    const rise = (st.hit.depth - h.depth) / mmPerPx / STEP; // px of height per px along
    const turn = Math.acos(Math.min(1, Math.max(-1, h.normal.dot(st.hit.normal))));
    let cost = 1;
    const feel = rise - FADE * st.mean;
    if (on) {
      cost = feel > 0 ? Math.min(MAX_COST, 1 + UP * feel) : Math.max(0.3, 1 + DOWN * feel);
      // An edge is paid for once, before it is crossed.
      if (turn > 0.45 && !st.paid) { st.paid = true; st.edge = Math.min(1, turn / 1.5); st.owed = EDGE * st.edge; continue; }
    }
    st.cost += (cost - st.cost) * 0.25;
    if (st.budget < cost * STEP) { st.budget = Math.max(0, st.budget); if (st.budget < cost * STEP) return; }
    st.budget -= cost * STEP;
    st.mean += (Math.max(-2, Math.min(2, rise)) - st.mean) * STEP / SETTLE;
    st.x = nx; st.y = ny; st.hit = h; st.paid = false;
    st.trace.push(h.depth);
    if (st.trace.length > 220) st.trace.shift();
  }
  st.budget = Math.min(st.budget, 40);
}

export function read(st, g, local, normal, size) {
  st.info = measure(g, local, normal, size);
  return st.info;
}

export function describe(st, on) {
  const c = st.cost;
  const slope = !on ? 'even' : c > 1.12 ? 'uphill, slower' : c < 0.93 ? 'downhill, faster' : 'level';
  return {
    op: NAME, part: st.stopped ? 'edge of the form' : st.owed > 0 ? 'sharp edge' : `surface, ${slope}`,
    value: st.info ? st.info.thickness.toFixed(2) : null, unit: 'mm',
    sub: st.info ? `thickness under the finger. Support ${st.info.support.toFixed(1)} mm` : '',
  };
}
