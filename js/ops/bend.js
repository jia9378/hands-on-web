// Bend: push the side of an object fixed at its base. A real cantilever: the moment grows
// toward the base, each slice turns by moment / stiffness, and stiffness follows the
// slice's area squared. So a thin neck is where it bends, the part above the touch stays
// straight, and pushing low down is hard.

import { extentAlong, areaProfile, diagonal, sample } from '../core/geometry.js';

export const NAME = 'Bend';

/** Deflection profile (1 at the touch height) and the give there. */
export function cantilever(area, t0, L) {
  const n = area.length, dz = L / n;
  let slope = 0, y = 0;
  const out = [0];
  let at = null;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const M = Math.max(0, t0 - t) * L;
    slope += (M / (area[i] * area[i])) * dz;
    y += slope * dz;
    out.push(y);
  }
  at = Math.max(1e-12, sample(out, t0));
  return { profile: out.map((v) => v / at), give: at };
}

export function begin(obj, g, point) {
  const ext = extentAlong(g, [0, 1, 0]);
  const L = Math.max(1e-3, ext.length);
  const t0 = Math.min(1, Math.max(0.06, (point[1] - ext.min) / L));
  const area = areaProfile(g, [0, 1, 0], ext);
  const { profile, give } = cantilever(area, t0, L);
  const d = diagonal(g);
  // 1 = the top of a solid cube of this size
  const A = d * d / 3, side = d / Math.sqrt(3);
  const ref = cantilever(new Array(area.length).fill(A), 1, side).give;
  const before = [0, 0];
  for (const o of obj.ops || []) if (o.type === 'bend') { before[0] += o.tip[0]; before[1] += o.tip[1]; }
  return {
    op: { type: 'bend', y0: ext.min, L, profile, tip: [0, 0] },
    dir: null, point, L, t0, before, structure: Math.min(6, Math.pow(ref / give, 0.6)), x: 0,
  };
}

export const aim = (st, dir) => { st.dir = dir; };
const tot = (st) => [st.before[0] + st.op.tip[0], st.before[1] + st.op.tip[1]];
export const strain = (st) => Math.hypot(...tot(st)) / st.L;
export function away(st) {
  const t = tot(st);
  return Math.hypot(...t) < 1e-6 || t[0] * st.dir[0] + t[1] * st.dir[2] > 0;
}

export function set(st, x) {
  st.x = Math.max(0, Math.min(1.3 * st.L, x));
  st.op.tip = [st.dir[0] * st.x, st.dir[2] * st.x];
  return st.x;
}

export function describe(st) {
  const m = Math.hypot(...tot(st));
  return {
    op: NAME, part: `side, ${Math.round(st.t0 * 100)}% up`, value: ((Math.atan2(m, st.L * st.t0) * 180) / Math.PI).toFixed(1), unit: '°',
    sub: `touch point moved ${st.x.toFixed(2)} mm, fixed at the base`,
  };
}
