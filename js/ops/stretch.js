// Stretch: push or pull the surface you touch along its normal. The whole shape
// stretches (or compresses) along that axis, anchored at the opposite side.
// Pulling outward lengthens it, pushing inward shortens it.
//
// The value is `delta`, the change in length along the axis, in mm.
// strain = how far the length now is from the length as made, so resistance
// keeps building the further the shape is from how it was made.
//
// Only geometry and measurement live here. The Studio's frame loop passes moves
// in and reads results out; this module never reads inputs or drives outputs.

import { buildGeometry, baseGeometry, extentAlong, partName } from '../core/geometry.js';

export const NAME = 'Stretch';
export const RESISTS = true;
const MIN_SHARE = 0.12; // a shape cannot be squashed below 12% of its length

/** Snap a normal to the nearest main axis when it is close, so faces stretch cleanly. */
function snap(n) {
  const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const a of axes) if (a[0] * n[0] + a[1] * n[1] + a[2] * n[2] > 0.96) return a;
  const l = Math.hypot(...n) || 1;
  return n.map((v) => v / l);
}

/** Start a stretch at a touch point (local mm) with the surface normal there. */
export function begin(obj, point, normal) {
  const n = snap(normal);
  const now = buildGeometry(obj);
  const made = baseGeometry(obj);
  const ext = extentAlong(now, n);
  const rest = extentAlong(made, n);
  now.dispose(); made.dispose();
  const op = { type: 'stretch', n, a: ext.min, L: ext.length, delta: 0 };
  return { kind: 'stretch', op, n, point, L0: ext.length, Lrest: rest.length, part: partName(obj, n) };
}

/** The hand's move is 1D here: along the normal. */
export const dims = 1;

export function strain(st, delta = st.op.delta) {
  return (st.L0 + delta) / st.Lrest - 1;
}

/** Is a step moving the shape further from how it was made? */
export function away(st, step) {
  const e = strain(st);
  return Math.abs(e) < 1e-6 ? true : Math.sign(step[0]) === Math.sign(e);
}

export function lever() { return 1; }

/** Set the op's value, kept to sense (it cannot pass through itself). */
export function set(st, v) {
  st.op.delta = Math.max(-(1 - MIN_SHARE) * st.L0, v[0]);
  return [st.op.delta, 0];
}

export function value(st) { return [st.op.delta, 0]; }

/** Where the touch point is now, after this op (local mm). */
export function touchPoint(st) {
  const [nx, ny, nz] = st.n;
  const s = st.point[0] * nx + st.point[1] * ny + st.point[2] * nz;
  const k = ((s - st.op.a) / st.op.L) * st.op.delta;
  return [st.point[0] + nx * k, st.point[1] + ny * k, st.point[2] + nz * k];
}

/** The direction the hand is pushing the surface, for the dent and the force arrow. */
export function forceDir(st, step) {
  const s = Math.sign(step[0]) || 1;
  return st.n.map((v) => v * s);
}

export function describe(st) {
  const e = strain(st);
  return {
    op: NAME,
    part: st.part,
    value: `${e >= 0 ? '+' : '−'}${Math.abs(e * 100).toFixed(0)}`,
    unit: '%',
    sub: `length ${(st.L0 + st.op.delta).toFixed(2)} mm · made ${st.Lrest.toFixed(2)} mm`,
    strain: e,
  };
}
