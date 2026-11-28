// Create solid: places a cube, sphere or cylinder, sized in mm. No resistance.
// Objects keep their parameters so walls can be measured exactly.
// position is the centre of the object's base, on the grid (y up).

import * as doc from '../core/doc.js';

export const DEFAULTS = {
  cube: { w: 10, d: 10, h: 10 },
  sphere: { r: 5 },
  // A ring: outer radius, height (band width), wall (0 = solid cylinder). Example sizes.
  cylinder: { r: 9, h: 2, wall: 1.6 },
};

export function footprint(obj) {
  const p = obj.params;
  if (obj.type === 'cube') return Math.max(p.w, p.d) / 2;
  return p.r;
}

function freeX(objects, radius) {
  if (!objects.length) return 0;
  let maxX = -Infinity;
  for (const o of objects) maxX = Math.max(maxX, o.transform.position[0] + footprint(o));
  return maxX + 6 + radius;
}

export function create(type, params = {}) {
  let made = null;
  doc.change((d) => {
    const obj = {
      id: doc.newId(),
      type,
      params: { ...DEFAULTS[type], ...params },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      history: [],
    };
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

/** Edit a parameter by typing a number. Typed values are not resisted, but still clamped to sense. */
export function setParam(id, key, value) {
  if (!Number.isFinite(value)) return;
  doc.change((d) => {
    const o = d.objects.find((x) => x.id === id);
    if (!o) return;
    const v = Math.max(0, value);
    if (o.type === 'cylinder' && key === 'wall') o.params.wall = Math.min(v, o.params.r);
    else if (v > 0) o.params[key] = v;
  }, 'param');
}
