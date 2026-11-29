// Create solid: places a cube, sphere or cylinder, sized in mm. No resistance.
// Objects keep their parameters and a list of operations (ops) applied on top.
// position is the centre of the object's base, on the grid (y up).

import * as doc from '../core/doc.js';

export const DEFAULTS = {
  cube: { w: 20, d: 20, h: 20 },
  sphere: { r: 10 },
  cylinder: { r: 8, h: 30 },
};

export function footprint(obj) {
  const p = obj.params;
  if (obj.type === 'mesh') return obj.info?.radius || 15;
  if (obj.type === 'cube') return Math.max(p.w, p.d) / 2;
  return p.r;
}

function freeX(objects, radius) {
  if (!objects.length) return 0;
  let maxX = -Infinity;
  for (const o of objects) maxX = Math.max(maxX, o.transform.position[0] + footprint(o) * 1.6);
  return maxX + 8 + radius;
}

export function create(type, params = {}, info = null) {
  let made = null;
  doc.change((d) => {
    const obj = {
      id: doc.newId(),
      type,
      params: { ...DEFAULTS[type], ...params },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      ops: [],
    };
    if (info) obj.info = info;
    obj.transform.position[0] = freeX(d.objects, footprint(obj));
    d.objects.push(obj);
    d.selection = obj.id;
    made = obj;
  }, 'create');
  return made;
}

export function remove(id) {
  doc.change((d) => {
    d.objects = d.objects.filter((o) => o.id !== id);
    if (d.selection === id) d.selection = null;
  }, 'remove');
}

/** Typing a size remakes the primitive, so its stretches and bends are cleared. */
export function setParam(id, key, value) {
  if (!Number.isFinite(value) || value <= 0) return;
  doc.change((d) => {
    const o = d.objects.find((x) => x.id === id);
    if (!o) return;
    o.params[key] = value;
    o.ops = [];
  }, 'param');
}

/** Back to the shape as made. */
export function resetShape(id) {
  doc.change((d) => {
    const o = d.objects.find((x) => x.id === id);
    if (o) o.ops = [];
  }, 'reset-shape');
}
