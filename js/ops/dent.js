// Dent: hammer the surface in, where you strike. Thin walls and edges give more per blow.

import { diagonal, partName } from '../core/geometry.js';

export const NAME = 'Dent';

export function begin(obj, g, point, normal, { support }) {
  const size = diagonal(g);
  const dir = normal.map((v) => -v);
  return { op: { type: 'dent', p: point, dir, r: size * 0.075, depth: 0 }, dir, point, size, structure: support.structure, part: partName(obj, normal), x: 0, support };
}
export const strain = (st) => st.op.depth / (st.size * 0.12);
export const away = () => true;
export function set(st, x) {
  st.x = st.op.depth = Math.min(st.size * 0.2, Math.max(0, x));
  return st.x;
}
export const describe = (st) => ({
  op: NAME, part: st.part, value: st.op.depth.toFixed(2), unit: 'mm',
  sub: `${st.support.thickness.toFixed(2)} mm of material straight behind`,
});
