// Geometry from the document, in mm, in the object's local space (base on y = 0).
// A shape is its base (primitive or uploaded mesh) plus its operations, in order.
// The view, the measurements and the STL export all build from here, so they agree.
//
// Shapes are triangle soups (no index): three corners per triangle.
//  - stretch, bend and dent move corners;
//  - drill and file cut with a real boolean difference (three-bvh-csg).

import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import * as store from './meshstore.js';

const SEG = 33; // samples in a displacement profile

// ---------- base shapes ----------

export function baseGeometry(obj) {
  const p = obj.params;
  let g;
  if (obj.type === 'cube') {
    g = new THREE.BoxGeometry(p.w, p.h, p.d, 26, 26, 26); g.translate(0, p.h / 2, 0);
  } else if (obj.type === 'sphere') {
    g = new THREE.SphereGeometry(p.r, 56, 40); g.translate(0, p.r, 0);
  } else if (obj.type === 'cylinder') {
    g = new THREE.CylinderGeometry(p.r, p.r, p.h, 64, 24); g.translate(0, p.h / 2, 0);
  } else {
    g = new THREE.BufferGeometry();
    const src = store.get(p.meshId);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(src || 0), 3));
    if (p.up === 'z') g.rotateX(-Math.PI / 2);
    g.scale(p.scale, p.scale, p.scale);
    g.computeBoundingBox();
    const b = g.boundingBox;
    if (src) g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  }
  return soup(g);
}

/** Plain triangle soup with positions only, degenerate triangles removed. */
function soup(g) {
  const src = g.index ? g.toNonIndexed() : g;
  const a = src.attributes.position.array;
  const start = src.drawRange.start * 3;
  const n = Math.min(a.length - start, Number.isFinite(src.drawRange.count) ? src.drawRange.count * 3 : Infinity);
  const out = new Float32Array(n);
  let o = 0;
  for (let i = start; i + 8 < start + n; i += 9) {
    const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2];
    const vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-9) continue;
    for (let k = 0; k < 9; k++) out[o++] = a[i + k];
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(out.slice(0, o), 3));
  return r;
}

// ---------- moving corners ----------

/** Displacement profile lookup, 0..1 along an axis. Past the end it continues straight. */
export function sample(profile, t) {
  const n = profile.length - 1;
  if (t <= 0) return profile[0];
  if (t >= 1) return profile[n] + (profile[n] - profile[n - 1]) * n * (t - 1);
  const i = Math.floor(t * n);
  return profile[i] + (profile[i + 1] - profile[i]) * (t * n - i);
}

/** Move one point [x, y, z] (local mm) through one moving operation. */
export function applyOp(p, op) {
  if (op.type === 'stretch') {
    const s = p[0] * op.n[0] + p[1] * op.n[1] + p[2] * op.n[2];
    const t = (s - op.a) / op.L;
    const k = (op.profile ? sample(op.profile, t) : t) * op.delta;
    p[0] += op.n[0] * k; p[1] += op.n[1] * k; p[2] += op.n[2] * k;
  } else if (op.type === 'bend') {
    const t = (p[1] - op.y0) / op.L;
    const u = Math.min(1, Math.max(0, t));
    const f = op.profile ? sample(op.profile, t) : (u * u * (3 - u)) / 2;
    p[0] += op.tip[0] * f; p[2] += op.tip[1] * f;
  } else if (op.type === 'dent') {
    const dx = p[0] - op.p[0], dy = p[1] - op.p[1], dz = p[2] - op.p[2];
    const q = (dx * dx + dy * dy + dz * dz) / (op.r * op.r);
    if (q < 9) {
      const w = Math.exp(-q) * op.depth; // pushed in
      p[0] += op.dir[0] * w; p[1] += op.dir[1] * w; p[2] += op.dir[2] * w;
    }
  }
  return p;
}

// ---------- cutting ----------

const evaluator = new Evaluator();
evaluator.attributes = ['position', 'normal'];
evaluator.useGroups = false;

function cutterFor(op) {
  const n = new THREE.Vector3(...op.n); // outward
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  let g;
  if (op.type === 'drill') {
    const over = op.r + 1; // start a little outside the surface
    const len = op.depth + over;
    g = new THREE.CylinderGeometry(op.r, op.r, len, 48, Math.max(1, Math.min(24, Math.ceil(len / op.r))));
    g.translate(0, (over - op.depth) / 2, 0);
  } else { // file: everything above a plane sunk `depth` under the touch point
    const H = op.size * 0.5;
    const w = op.w || op.size * 1.3; // older files have no width
    g = new THREE.BoxGeometry(w, H, w, 12, 1, 12);
    g.translate(0, H / 2 - op.depth, 0);
  }
  g.applyQuaternion(q);
  g.translate(...op.p);
  return g;
}

function cut(geometry, op) {
  if (!(op.depth > 1e-4)) return geometry;
  const a = new Brush(geometry.clone());
  a.geometry.computeVertexNormals();
  const b = new Brush(cutterFor(op));
  a.updateMatrixWorld(); b.updateMatrixWorld();
  const res = evaluator.evaluate(a, b, SUBTRACTION);
  const out = soup(res.geometry);
  a.geometry.dispose(); b.geometry.dispose(); res.geometry.dispose();
  return out;
}

// ---------- evaluation, cached by prefix ----------

const cache = new Map();
const CACHE = 60;

function remember(key, g) {
  cache.delete(key); cache.set(key, g);
  if (cache.size > CACHE) cache.delete(cache.keys().next().value);
  return g;
}

const isCut = (op) => op.type === 'drill' || op.type === 'file';

function applyTo(g, op) {
  if (isCut(op)) return cut(g, op);
  const src = g.attributes.position.array;
  const out = new Float32Array(src.length);
  const p = [0, 0, 0];
  for (let i = 0; i < src.length; i += 3) {
    p[0] = src[i]; p[1] = src[i + 1]; p[2] = src[i + 2];
    applyOp(p, op);
    out[i] = p[0]; out[i + 1] = p[1]; out[i + 2] = p[2];
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(out, 3));
  return r;
}

/** The shape after the first `upTo` ops. Shared and cached: do not modify it. */
export function shape(obj, upTo = Infinity) {
  const ops = (obj.ops || []).slice(0, upTo);
  const key = obj.type + JSON.stringify(obj.params) + JSON.stringify(ops);
  const hit = cache.get(key);
  if (hit) return remember(key, hit);
  if (!ops.length) return remember(key, baseGeometry(obj));
  const before = shape(obj, ops.length - 1);
  return remember(key, applyTo(before, ops[ops.length - 1]));
}

/** One live op on top of a fixed shape, without filling the cache. */
export function preview(before, op) { return applyTo(before, op); }
export { isCut };

// ---------- measuring ----------

export function box(g) {
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox;
}

export function diagonal(g) { return box(g).getSize(new THREE.Vector3()).length(); }

export function extentAlong(g, n) {
  const a = g.attributes.position.array;
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < a.length; i += 3) {
    const s = a[i] * n[0] + a[i + 1] * n[1] + a[i + 2] * n[2];
    if (s < min) min = s; if (s > max) max = s;
  }
  return { min, max, length: max - min };
}

/** Cross-section area (mm²) at SEG slices along a unit axis, from the triangles themselves. */
export function areaProfile(g, n, ext) {
  const N = new THREE.Vector3(...n);
  const u = new THREE.Vector3(Math.abs(n[0]) < 0.9 ? 1 : 0, Math.abs(n[0]) < 0.9 ? 0 : 1, 0).cross(N).normalize();
  const v = N.clone().cross(u);
  const a = g.attributes.position.array;
  const area = new Array(SEG - 1).fill(0);
  const c = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < a.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      const x = a[i + k * 3], y = a[i + k * 3 + 1], z = a[i + k * 3 + 2];
      c[k][0] = (x * n[0] + y * n[1] + z * n[2] - ext.min) / ext.length * (SEG - 1) - 0.5;
      c[k][1] = x * u.x + y * u.y + z * u.z;
      c[k][2] = x * v.x + y * v.y + z * v.z;
    }
    const lo = Math.max(0, Math.ceil(Math.min(c[0][0], c[1][0], c[2][0])));
    const hi = Math.min(SEG - 2, Math.floor(Math.max(c[0][0], c[1][0], c[2][0])));
    if (hi < lo) continue;
    // outward normal in the slice plane fixes which way each cut segment runs
    const e1 = [c[1][0] - c[0][0], c[1][1] - c[0][1], c[1][2] - c[0][2]];
    const e2 = [c[2][0] - c[0][0], c[2][1] - c[0][1], c[2][2] - c[0][2]];
    const nu = e1[2] * e2[0] - e1[0] * e2[2], nv = e1[0] * e2[1] - e1[1] * e2[0];
    for (let s = lo; s <= hi; s++) {
      const pts = [];
      for (let k = 0; k < 3; k++) {
        const A = c[k], B = c[(k + 1) % 3];
        if ((A[0] < s) !== (B[0] < s)) {
          const t = (s - A[0]) / (B[0] - A[0]);
          pts.push([A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
        }
      }
      if (pts.length !== 2) continue;
      const [P, Q] = pts;
      const cross = (P[0] * Q[1] - P[1] * Q[0]) / 2;
      // the edge normal (dy, -dx) of P->Q must agree with the outward normal
      area[s] += ((Q[1] - P[1]) * nu - (Q[0] - P[0]) * nv >= 0) ? cross : -cross;
    }
  }
  const top = Math.max(...area.map(Math.abs), 1e-9);
  return area.map((x) => Math.max(Math.abs(x), top * 0.01));
}

/** Signed volume, mm³. */
export function volume(g) {
  const a = g.attributes.position.array;
  let v = 0;
  for (let i = 0; i < a.length; i += 9) {
    v += a[i] * (a[i + 4] * a[i + 8] - a[i + 5] * a[i + 7])
       - a[i + 1] * (a[i + 3] * a[i + 8] - a[i + 5] * a[i + 6])
       + a[i + 2] * (a[i + 3] * a[i + 7] - a[i + 4] * a[i + 6]);
  }
  return v / 6;
}

export function partName(obj, n) {
  const [x, y, z] = n;
  if (obj.type === 'sphere' || obj.type === 'mesh') return 'surface';
  if (Math.abs(y) > 0.9) return y > 0 ? 'top face' : 'bottom face';
  if (obj.type === 'cylinder') return 'curved side';
  if (Math.abs(x) > 0.9) return x > 0 ? 'right face' : 'left face';
  if (Math.abs(z) > 0.9) return z > 0 ? 'front face' : 'back face';
  return 'surface';
}
