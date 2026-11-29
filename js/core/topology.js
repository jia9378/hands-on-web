// What a triangle soup needs to be drawn as a technical drawing: smooth normals
// within a surface, sharp edges as lines, and whether it is closed (solid).
// Built once per shape; while a shape is being worked only positions change.

import * as THREE from 'three';
import { bvhOf } from './structure.js';

const SHARP = Math.cos((32 * Math.PI) / 180);

export function buildTopology(geometry) {
  const a = geometry.attributes.position.array;
  const corners = a.length / 3, tris = corners / 3;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3()).length() || 1;
  const q = 1 / (size * 2e-5);

  // Weld corners that share a place.
  const map = new Map();
  const id = new Int32Array(corners);
  let verts = 0;
  for (let i = 0; i < corners; i++) {
    const k = `${Math.round(a[i * 3] * q)},${Math.round(a[i * 3 + 1] * q)},${Math.round(a[i * 3 + 2] * q)}`;
    let v = map.get(k);
    if (v === undefined) { v = verts++; map.set(k, v); }
    id[i] = v;
  }

  const fn = faceNormals(a);
  const at = Array.from({ length: verts }, () => []);
  for (let i = 0; i < corners; i++) at[id[i]].push((i / 3) | 0);

  // Which faces smooth together at each corner.
  const start = new Int32Array(corners + 1);
  const list = [];
  for (let i = 0; i < corners; i++) {
    start[i] = list.length;
    const t = (i / 3) | 0;
    for (const f of at[id[i]]) if (dot(fn, t, f) >= SHARP) list.push(f);
  }
  start[corners] = list.length;

  // Edges: sharp ones are drawn. An edge with one face may only be a boolean's
  // T-junction, so it is drawn only if no near-parallel face shares both its ends' places.
  const edges = new Map();
  for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
    const c0 = t * 3 + k, c1 = t * 3 + (k + 1) % 3, u = id[c0], v = id[c1];
    if (u === v) continue;
    const key = u < v ? u * verts + v : v * verts + u;
    const e = edges.get(key);
    if (e) e.f.push(t); else edges.set(key, { c0, c1, f: [t] });
  }
  const sharp = [], open = [];
  for (const e of edges.values()) {
    if (e.f.length === 2) { if (dot(fn, e.f[0], e.f[1]) < SHARP) sharp.push(e.c0, e.c1); }
    else if (e.f.length === 1) open.push(e);
  }
  // A boolean leaves edges whose neighbour is split differently (T-junctions), so ask the
  // mesh itself what else passes through the middle of the edge.
  if (open.length) {
    const eps = size * 3e-5, mid = new THREE.Vector3(), near = new THREE.Vector3(), bvh = bvhOf(geometry);
    for (const e of open) {
      mid.set(a[e.c0 * 3] + a[e.c1 * 3], a[e.c0 * 3 + 1] + a[e.c1 * 3 + 1], a[e.c0 * 3 + 2] + a[e.c1 * 3 + 2]).multiplyScalar(0.5);
      let others = 0, turned = false;
      bvh.shapecast({
        intersectsBounds: (bx) => bx.distanceToPoint(mid) <= eps,
        intersectsTriangle: (tri, t) => {
          if (t === e.f[0] || tri.closestPointToPoint(mid, near).distanceTo(mid) > eps) return false;
          others++; if (dot(fn, e.f[0], t) < SHARP) turned = true;
          return turned;
        },
      });
      if (turned || !others) sharp.push(e.c0, e.c1);
      if (!others) e.hole = true;
    }
  }
  return { start, list: Int32Array.from(list), sharp: Int32Array.from(sharp), openShare: open.filter((e) => e.hole).length / Math.max(1, edges.size) };
}

function faceNormals(a) {
  const out = new Float32Array(a.length / 3);
  for (let i = 0, o = 0; i < a.length; i += 9, o += 3) {
    const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2];
    const vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
  }
  return out;
}

const dot = (n, i, j) => n[i * 3] * n[j * 3] + n[i * 3 + 1] * n[j * 3 + 1] + n[i * 3 + 2] * n[j * 3 + 2];

export function normals(positions, topo, out = new Float32Array(positions.length)) {
  const fn = faceNormals(positions);
  for (let i = 0; i < out.length / 3; i++) {
    let x = 0, y = 0, z = 0;
    for (let k = topo.start[i]; k < topo.start[i + 1]; k++) {
      const f = topo.list[k] * 3; x += fn[f]; y += fn[f + 1]; z += fn[f + 2];
    }
    const l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  return out;
}

/** Sharp edges as line segment positions. */
export function edgeLines(positions, topo) {
  const out = new Float32Array(topo.sharp.length * 3);
  for (let i = 0; i < topo.sharp.length; i++) {
    const c = topo.sharp[i] * 3;
    out[i * 3] = positions[c]; out[i * 3 + 1] = positions[c + 1]; out[i * 3 + 2] = positions[c + 2];
  }
  return out;
}
