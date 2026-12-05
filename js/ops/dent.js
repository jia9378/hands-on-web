// Dent: hammer the surface in, where you strike. Thin walls and edges give more per blow.
// The face size is the user's choice. The same blow spread over a bigger face presses
// less per mm², so a big face makes a broad shallow dent and a small face a deep one.

import { diagonal, partName } from '../core/geometry.js';

export const NAME = 'Dent';

const REF_FACE = 5; // mm: the face the material settings were tuned with

export function begin(obj, g, point, normal, { support, face = REF_FACE }) {
  const size = diagonal(g);
  const dir = normal.map((v) => -v);
  return { op: { type: 'dent', p: point, dir, r: face / 2, depth: 0 }, dir, point, size, face, structure: support.structure * Math.min(8, Math.max(0.15, (face / REF_FACE) ** 2)), part: partName(obj, normal), x: 0, support };
}
export const strain = (st) => st.op.depth / Math.max(st.face, st.size * 0.05);
export const away = () => true;
export function set(st, x) {
  st.x = st.op.depth = Math.min(st.size * 0.2, st.face * 1.5, Math.max(0, x));
  return st.x;
}
export const describe = (st) => ({
  op: NAME, part: st.part, value: st.op.depth.toFixed(2), unit: 'mm',
  sub: `Ø${st.face.toFixed(1)} mm face. ${st.support.thickness.toFixed(2)} mm of material straight behind`,
});
