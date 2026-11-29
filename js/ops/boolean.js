// Boolean difference with the drill. Turn the brace in circles: each turn feeds the bit in
// by what the work allows. The bit feels what it is in: solid, a cavity, or the last thin
// skin before it breaks through.

import * as THREE from 'three';
import { spans } from '../core/structure.js';
import { diagonal } from '../core/geometry.js';

export const NAME = 'Boolean difference';

export function begin(obj, g, point, normal, { radius }) {
  const inward = new THREE.Vector3(...normal).negate();
  const solid = spans(g, new THREE.Vector3(...point), inward);
  const end = solid.length ? solid[solid.length - 1][1] : 0;
  return { op: { type: 'drill', p: point, n: normal, r: radius, depth: 0 }, dir: inward.toArray(), point, solid, end, size: diagonal(g), x: 0, turns: 0 };
}

/** Material left in front of the tip, and how hard it is there (0 in air). */
export function ahead(st, d = st.op.depth) {
  for (const [a, b] of st.solid) {
    if (d < a) return { inMaterial: false, left: 0 };
    if (d < b) return { inMaterial: true, left: b - d };
  }
  return { inMaterial: false, left: 0, out: true };
}
export function structureAt(st) {
  const h = ahead(st);
  if (!h.inMaterial) return 0.03;
  return Math.max(0.08, Math.min(1, h.left / (st.op.r * 0.8))); // the skin goes soft just before breakthrough
}
export function set(st, x) {
  st.x = st.op.depth = Math.min(st.end + st.op.r * 0.5, Math.max(0, x));
  return st.x;
}
export const through = (st) => st.op.depth >= st.end;
export function describe(st) {
  const h = ahead(st);
  return {
    op: NAME, part: `Ø${(st.op.r * 2).toFixed(1)} hole`, value: st.op.depth.toFixed(2), unit: 'mm',
    sub: through(st) ? 'Through' : h.inMaterial ? `${h.left.toFixed(2)} mm to breakthrough` : 'In a cavity',
  };
}
