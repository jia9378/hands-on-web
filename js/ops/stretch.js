// Stretch: push or pull the surface you touch along its normal, anchored at the far side.
// Every slice carries the same pull, so a thin slice stretches more than a thick one:
// the displacement follows 1 / cross-section area, measured on the object.

import { shape, baseGeometry, extentAlong, areaProfile, partName, diagonal, sample } from '../core/geometry.js';

export const NAME = 'Stretch';
const MIN_SHARE = 0.12;

function snap(n) {
  for (const a of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
    if (a[0] * n[0] + a[1] * n[1] + a[2] * n[2] > 0.96) return a;
  return n;
}

export function begin(obj, g, point, normal) {
  const n = snap(normal);
  const ext = extentAlong(g, n);
  const area = areaProfile(g, n, ext);
  const give = area.map((A) => 1 / A);
  const total = give.reduce((a, b) => a + b, 0);
  const profile = [0];
  for (const x of give) profile.push(profile[profile.length - 1] + x / total);
  const eff = area.length / total; // the area a uniform bar of the same give would have
  const d = diagonal(g);
  const s = (point[0] * n[0] + point[1] * n[1] + point[2] * n[2] - ext.min) / ext.length;
  const made = extentAlong(baseGeometry(obj), n).length;
  return {
    op: { type: 'stretch', n, a: ext.min, L: ext.length, profile, delta: 0 },
    dir: n, point, L0: ext.length, made, f0: Math.max(0.1, sample(profile, s)),
    structure: eff / (d * d / 3), section: eff, part: partName(obj, n),
    signed: true, x: 0,
  };
}

export const strain = (st) => (st.L0 + st.op.delta) / st.made - 1;
export const away = (st, s) => Math.abs(strain(st)) < 1e-6 || Math.sign(s) === Math.sign(strain(st));

/** x: signed move of the touch point along the normal, mm. */
export function set(st, x) {
  st.op.delta = Math.max(-(1 - MIN_SHARE) * st.L0, x / st.f0);
  st.x = st.op.delta * st.f0;
  return st.x;
}

export function describe(st) {
  const e = strain(st) * 100;
  return {
    op: NAME, part: st.part, value: `${e >= 0 ? '+' : '−'}${Math.abs(e).toFixed(1)}`, unit: '%',
    sub: `${(st.L0 + st.op.delta).toFixed(2)} mm long, made ${st.made.toFixed(2)}. Carrying section ${st.section.toFixed(0)} mm²`,
  };
}
