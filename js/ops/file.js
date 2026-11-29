// File: stroke back and forth to take material off. On an edge it cuts a flat between the
// two faces (a chamfer); on a face it lowers the face. Cut with a real boolean.

import * as THREE from 'three';
import { diagonal } from '../core/geometry.js';
import { averageNormal } from '../core/structure.js';

export const NAME = 'File';

export function begin(obj, g, point, normal, { support }) {
  const size = diagonal(g);
  const n = averageNormal(g, new THREE.Vector3(...point), size * 0.045) || new THREE.Vector3(...normal);
  const onEdge = n.dot(new THREE.Vector3(...normal)) < 0.97;
  // The highest point near the touch along n: where a flat file would first land.
  let p = new THREE.Vector3(...point);
  const a = g.attributes.position.array, v = new THREE.Vector3();
  let best = 0;
  for (let i = 0; i < a.length; i += 3) {
    v.fromArray(a, i);
    if (v.distanceTo(p) < size * 0.09) best = Math.max(best, v.clone().sub(p).dot(n));
  }
  p.addScaledVector(n, best);
  return { op: { type: 'file', p: p.toArray(), n: n.toArray(), size, depth: 0 }, dir: n.toArray(), point, size, onEdge, structure: support.structure, x: 0 };
}
export const strain = () => 0;
export const away = () => true;
export function set(st, x) { st.x = st.op.depth = Math.min(st.size * 0.25, Math.max(0, x)); return st.x; }
export const describe = (st) => ({
  op: NAME, part: st.onEdge ? 'edge (chamfer)' : 'face', value: st.op.depth.toFixed(2), unit: 'mm',
  sub: st.onEdge ? `flat about ${(2 * st.op.depth).toFixed(2)} mm wide on a square edge` : 'material taken off',
});
