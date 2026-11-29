// Structure: what the object itself is like where you touch it. Measured on the real
// mesh with rays (three-mesh-bvh), for primitives, cut parts and uploads alike.
//
//   thickness  straight through, along the inward normal, in mm
//   support    material behind the touch: mean length of a cone of inward rays.
//              Thin walls have little. So do places near an edge, because the
//              rays leave through the side. So one number tells both.

import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const bvhs = new WeakMap();

export function bvhOf(g) {
  let b = bvhs.get(g);
  if (!b) { b = new MeshBVH(g, { indirect: true }); bvhs.set(g, b); }
  return b;
}

// Directions in a 55 degree cone about +y, with weights for "mostly straight in".
const CONE = [];
for (let r = 0; r < 3; r++) {
  const tilt = [18, 36, 55][r] * Math.PI / 180, n = [6, 9, 12][r];
  for (let i = 0; i < n; i++) {
    const a = ((i + r * 0.5) / n) * Math.PI * 2;
    CONE.push({ d: new THREE.Vector3(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)), w: Math.cos(tilt) });
  }
}

const ray = new THREE.Ray(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);

/** Length of material from a surface point along a direction (both local). */
export function through(g, point, dir, max = Infinity) {
  const eps = 1e-4 * (g.boundingSphere?.radius || 10);
  ray.direction.copy(dir);
  ray.origin.copy(point).addScaledVector(dir, eps);
  const h = bvhOf(g).raycastFirst(ray, THREE.BackSide);
  return h ? Math.min(max, h.distance + eps) : 0;
}

/** Measure at a touch point with outward normal. */
export function measure(g, point, normal, size) {
  const inward = normal.clone().negate().normalize();
  q.setFromUnitVectors(Y, inward);
  const thickness = through(g, point, inward);
  const cap = size;
  let sum = Math.min(cap, thickness), w = 1;
  const d = new THREE.Vector3();
  for (const c of CONE) {
    d.copy(c.d).applyQuaternion(q);
    sum += Math.min(cap, through(g, point, d)) * c.w; w += c.w;
  }
  const support = sum / w;
  return { thickness, support, relative: support / size };
}

/** Solid spans [from, to] in mm along an axis into the object, for drilling. */
export function spans(g, point, inward) {
  ray.direction.copy(inward);
  ray.origin.copy(point).addScaledVector(inward, -1e-3);
  const hits = bvhOf(g).raycast(ray, THREE.DoubleSide).map((h) => ({ d: h.distance - 1e-3, inside: h.face.normal.dot(inward) < 0 })).sort((a, b) => a.d - b.d);
  const out = []; let from = null;
  for (const h of hits) {
    if (h.inside && from === null) from = Math.max(0, h.d);
    if (!h.inside && from !== null) { if (h.d - from > 1e-3) out.push([from, h.d]); from = null; }
  }
  return out;
}

/** Average surface normal around a point: on an edge it points out between the two faces. */
export function averageNormal(g, point, radius) {
  const a = g.attributes.position.array;
  const n = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const tri = new THREE.Triangle(), near = new THREE.Vector3(), f = new THREE.Vector3();
  const faces = [];
  for (let i = 0; i < a.length; i += 9) {
    A.fromArray(a, i); B.fromArray(a, i + 3); C.fromArray(a, i + 6);
    tri.set(A, B, C).closestPointToPoint(point, near);
    if (near.distanceTo(point) > radius) continue;
    tri.getNormal(f);
    // Each surface direction counts once, so a 90 degree edge gives a 45 degree file.
    if (!faces.some((x) => x.dot(f) > 0.97)) { faces.push(f.clone()); n.add(f); }
  }
  return n.lengthSq() > 1e-6 ? n.normalize() : null;
}
