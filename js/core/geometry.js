// Geometry from the document, in mm, in the object's local space (base on y = 0).
// A shape is its primitive plus its list of operations (ops), applied in order.
// The view and the STL export both build from here, so they always agree.

import * as THREE from 'three';

/** The primitive as made, before any operation. Subdivided so it can bend and dent. */
export function baseGeometry(obj) {
  const p = obj.params;
  let g;
  switch (obj.type) {
    case 'cube':
      g = new THREE.BoxGeometry(p.w, p.h, p.d, 16, 32, 16);
      g.translate(0, p.h / 2, 0);
      break;
    case 'sphere':
      g = new THREE.SphereGeometry(p.r, 64, 48);
      g.translate(0, p.r, 0);
      break;
    case 'cylinder':
      g = new THREE.CylinderGeometry(p.r, p.r, p.h, 96, 32);
      g.translate(0, p.h / 2, 0);
      break;
    default:
      g = new THREE.BufferGeometry();
  }
  return g;
}

/** Cantilever deflection shape, 0 at the fixed base, 1 at the free end. */
export function bendShape(t) {
  const u = Math.min(1, Math.max(0, t));
  return (u * u * (3 - u)) / 2;
}

/** Move one point [x, y, z] (local mm) through one operation. Mutates and returns p. */
export function applyOp(p, op) {
  if (op.type === 'stretch') {
    const [nx, ny, nz] = op.n;
    const s = p[0] * nx + p[1] * ny + p[2] * nz;
    const k = ((s - op.a) / op.L) * op.delta;
    p[0] += nx * k; p[1] += ny * k; p[2] += nz * k;
  } else if (op.type === 'bend') {
    const f = bendShape((p[1] - op.y0) / op.L);
    p[0] += op.tip[0] * f;
    p[2] += op.tip[1] * f;
  }
  return p;
}

/** Push a point through all operations, then an optional live dent. */
export function deformPoint(point, ops, dent) {
  const p = [...point];
  for (const op of ops) applyOp(p, op);
  if (dent) applyDent(p, dent);
  return p;
}

function applyDent(p, dent) {
  const dx = p[0] - dent.point[0], dy = p[1] - dent.point[1], dz = p[2] - dent.point[2];
  const w = Math.exp(-(dx * dx + dy * dy + dz * dz) / (dent.radius * dent.radius));
  p[0] += dent.dir[0] * dent.amp * w;
  p[1] += dent.dir[1] * dent.amp * w;
  p[2] += dent.dir[2] * dent.amp * w;
}

/**
 * The object's current geometry: primitive, then ops (or the first `upTo` of them),
 * then a live dent under the touch point (view only, never stored).
 */
export function buildGeometry(obj, { dent = null, upTo = Infinity } = {}) {
  const g = baseGeometry(obj);
  const ops = (obj.ops || []).slice(0, upTo);
  if (ops.length || dent) {
    const pos = g.attributes.position;
    const p = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
      p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i);
      for (const op of ops) applyOp(p, op);
      if (dent) applyDent(p, dent);
      pos.setXYZ(i, p[0], p[1], p[2]);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }
  g.computeBoundingBox();
  return g;
}

/** Smallest and largest projection of the shape on a unit axis n (local mm). */
export function extentAlong(geometry, n) {
  const pos = geometry.attributes.position;
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const s = pos.getX(i) * n[0] + pos.getY(i) * n[1] + pos.getZ(i) * n[2];
    if (s < min) min = s;
    if (s > max) max = s;
  }
  return { min, max, length: max - min };
}

/** A friendly name for where on the object a normal points. */
export function partName(obj, n) {
  const [x, y, z] = n;
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  if (obj.type === 'sphere') return 'surface';
  if (ay > 0.9) return y > 0 ? 'top face' : 'bottom face';
  if (obj.type === 'cylinder') return 'curved side';
  if (ax > 0.9) return x > 0 ? 'right face' : 'left face';
  if (az > 0.9) return z > 0 ? 'front face' : 'back face';
  return 'surface';
}
