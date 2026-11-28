// Bend: push the object sideways where you touch it. It bends like a beam fixed
// at its base (a cantilever), so the top swings furthest. Touching near the base
// is harder, as with a real lever, and the further it is already bent the harder
// it gets.
//
// The value is the sideways move of the touch point, [x, z] in mm. The op stores
// the matching move of the free end (the tip).
//
// Only geometry and measurement live here. The Studio's frame loop passes moves in.

import { buildGeometry, extentAlong, bendShape } from '../core/geometry.js';

export const NAME = 'Bend';
export const RESISTS = true;
const MAX_ANGLE = 1.3; // radians of tip deflection, to keep the shape sane

/** The hand's move is 2D here: across the floor plane (x, z). */
export const dims = 2;

export function begin(obj, point) {
  const g = buildGeometry(obj);
  const ext = extentAlong(g, [0, 1, 0]);
  g.dispose();
  const L = Math.max(1e-3, ext.length);
  const t0 = Math.min(1, Math.max(0, (point[1] - ext.min) / L));
  const before = [0, 0];
  for (const op of obj.ops || []) if (op.type === 'bend') { before[0] += op.tip[0]; before[1] += op.tip[1]; }
  const op = { type: 'bend', y0: ext.min, L, tip: [0, 0] };
  return { kind: 'bend', op, point, L, t0, f0: Math.max(0.06, bendShape(t0)), before, v: [0, 0] };
}

function total(st) {
  return [st.before[0] + st.op.tip[0], st.before[1] + st.op.tip[1]];
}

export function strain(st) {
  const [x, z] = total(st);
  return Math.hypot(x, z) / st.L;
}

export function away(st, step) {
  const [x, z] = total(st);
  const tipStep = [step[0] / st.f0, step[1] / st.f0];
  if (Math.hypot(x, z) < 1e-6) return true;
  return x * tipStep[0] + z * tipStep[1] > 0;
}

/** Pushing near the fixed base needs more force: like a short lever. */
export function lever(st) {
  return Math.pow(1 / Math.max(0.15, st.t0), 1.2);
}

export function set(st, v) {
  let tip = [v[0] / st.f0, v[1] / st.f0];
  const len = Math.hypot(tip[0] + st.before[0], tip[1] + st.before[1]);
  const max = MAX_ANGLE * st.L;
  if (len > max) {
    const k = max / len;
    tip = [(tip[0] + st.before[0]) * k - st.before[0], (tip[1] + st.before[1]) * k - st.before[1]];
  }
  st.op.tip = tip;
  st.v = [tip[0] * st.f0, tip[1] * st.f0];
  return st.v;
}

export function value(st) { return st.v; }

export function touchPoint(st) {
  return [st.point[0] + st.op.tip[0] * st.f0, st.point[1], st.point[2] + st.op.tip[1] * st.f0];
}

export function forceDir(st, step) {
  const l = Math.hypot(step[0], step[1]) || 1;
  return [step[0] / l, 0, step[1] / l];
}

export function describe(st) {
  const [x, z] = total(st);
  const angle = (Math.atan2(Math.hypot(x, z), st.L) * 180) / Math.PI;
  return {
    op: NAME,
    part: `${Math.round(st.t0 * 100)}% up from the base`,
    value: angle.toFixed(1),
    unit: '°',
    sub: `top moved ${Math.hypot(x, z).toFixed(2)} mm · height ${st.L.toFixed(2)} mm`,
    strain: strain(st),
  };
}
