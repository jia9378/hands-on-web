// Upload: STL and OBJ become triangle meshes in mm. Coarse triangles are split so the
// mesh can bend and dent. Nothing leaves the browser.

import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import * as store from './meshstore.js';

export const MAX_TRIS = 400000;
const TARGET_TRIS = 60000;

export async function read(file) {
  const ext = file.name.toLowerCase().split('.').pop();
  let parts = [];
  if (ext === 'stl') {
    const data = await file.arrayBuffer();
    try { parts = [new STLLoader().parse(data)]; } catch (e) { throw new Error('That file is not a readable STL.'); }
  }
  else if (ext === 'obj') {
    const root = new OBJLoader().parse(await file.text());
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (o.isMesh) parts.push(o.geometry.clone().applyMatrix4(o.matrixWorld)); });
  } else throw new Error('Choose an .stl or .obj file.');

  const arrays = parts.map((g) => (g.index ? g.toNonIndexed() : g).attributes.position?.array).filter((a) => a && a.length >= 9);
  const n = arrays.reduce((s, a) => s + a.length, 0);
  if (!n) throw new Error('No triangles found in that file.');
  if (n / 9 > MAX_TRIS) throw new Error(`That file has ${Math.round(n / 9).toLocaleString()} triangles. The limit is ${MAX_TRIS.toLocaleString()}.`);
  let pos = new Float32Array(n), o = 0;
  for (const a of arrays) { pos.set(a, o); o += a.length; }
  for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) throw new Error('The file contains broken coordinates.');
  const raw = n / 9;
  pos = split(pos);

  const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const saved = await store.put(id, pos);
  return { meshId: id, up: ext === 'stl' ? 'z' : 'y', scale: 1, name: file.name, tris: raw, saved };
}

/** Split every edge longer than a limit at its midpoint. Neighbours split the same way, so no cracks. */
function split(pos) {
  const b = new THREE.Box3().setFromArray(pos);
  const limit = b.getSize(new THREE.Vector3()).length() / 26;
  const out = [];
  const stack = [];
  for (let i = 0; i < pos.length; i += 9) stack.push(Array.from(pos.subarray(i, i + 9)));
  let budget = Math.max(TARGET_TRIS, pos.length / 9) ;
  while (stack.length) {
    const t = stack.pop();
    const d = [0, 1, 2].map((k) => { const a = k * 3, c = ((k + 1) % 3) * 3; return Math.hypot(t[a] - t[c], t[a + 1] - t[c + 1], t[a + 2] - t[c + 2]); });
    const k = d.indexOf(Math.max(...d));
    if (d[k] <= limit || out.length + stack.length > budget * 2) { out.push(t); continue; }
    const A = t.slice(k * 3, k * 3 + 3), B = t.slice(((k + 1) % 3) * 3, ((k + 1) % 3) * 3 + 3), C = t.slice(((k + 2) % 3) * 3, ((k + 2) % 3) * 3 + 3);
    const M = [0, 1, 2].map((i) => (A[i] + B[i]) / 2);
    stack.push([...A, ...M, ...C], [...M, ...B, ...C]);
  }
  const r = new Float32Array(out.length * 9);
  out.forEach((t, i) => r.set(t, i * 9));
  return r;
}
