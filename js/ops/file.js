// File: stroke back and forth to take material off. On an edge it cuts a flat between the
// two faces (a chamfer); on a face it lowers the face. Cut with a real boolean.
// The file's width is the user's choice: it sets how long a stretch it cuts, and a wider
// file takes off less per stroke for the same push.

import * as THREE from 'three';
import { diagonal } from '../core/geometry.js';
import { averageNormal } from '../core/structure.js';

export const NAME = 'File';

const REF_WIDTH = 12;

export function begin(obj, g, point, normal, { support, width = REF_WIDTH }) {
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
  return { op: { type: 'file', p: p.toArray(), n: n.toArray(), size, w: width, depth: 0 }, dir: n.toArray(), point, size, onEdge, width, structure: support.structure * Math.min(4, Math.max(0.25, width / REF_WIDTH)), x: 0 };
}
export const strain = () => 0;
export const away = () => true;
export function set(st, x) { st.x = st.op.depth = Math.min(st.size * 0.25, Math.max(0, x)); return st.x; }
export const describe = (st) => ({
  op: NAME, part: st.onEdge ? 'edge (chamfer)' : 'face', value: st.op.depth.toFixed(2), unit: 'mm',
  sub: `${st.width.toFixed(1)} mm file. ` + (st.onEdge ? `Flat about ${(2 * st.op.depth).toFixed(2)} mm wide on a square edge` : 'Material taken off'),
});
