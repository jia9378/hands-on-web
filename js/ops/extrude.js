// Extrude: pulls a face along its normal. For now, the top face of a cylinder
// (or cube), which changes its height h.
//
// d, the distance to the limit:
//   pulling up    d = maxHeight - h
//   pushing down  d = h - minHeight
// The value stops at the limit: you cannot push past it.
//
// This module only does geometry and measurement. It does not read inputs or
// drive outputs; the Studio's frame loop passes moves in and reads results out.

export const NAME = 'Extrude';
export const RESISTS = true;

export function canExtrude(obj) {
  return !!obj && (obj.type === 'cylinder' || obj.type === 'cube');
}

export function value(obj) {
  return obj.params.h;
}

export function limits(material) {
  return { min: material.minHeight, max: material.maxHeight };
}

/** Distance to the limit in mm, in the direction of the move (dir > 0 up, < 0 down, 0 nearest). */
export function distance(obj, material, dir = 0) {
  const { min, max } = limits(material);
  const h = obj.params.h;
  const up = Math.max(0, max - h);
  const down = Math.max(0, h - min);
  if (dir > 0) return up;
  if (dir < 0) return down;
  return Math.min(up, down);
}

/** Which limit the move is heading for. */
export function limitFor(material, dir) {
  const { min, max } = limits(material);
  return dir < 0 ? min : max;
}

/**
 * Apply a move of delta mm to the top face. Mutates obj.params.h.
 * Never pushes past a limit. If the object is already beyond one (e.g. a tall
 * cube made before the material was chosen) it does not snap, it just can't go further.
 * Returns { applied, atLimit }.
 */
export function apply(obj, material, delta) {
  const { min, max } = limits(material);
  const h = obj.params.h;
  let next = h + delta;
  if (delta > 0) next = Math.min(next, Math.max(h, max));
  if (delta < 0) next = Math.max(next, Math.min(h, min));
  next = Math.round(next * 10000) / 10000; // keep values tidy (0.1 µm)
  obj.params.h = next;
  const atLimit = (delta > 0 && next >= max) || (delta < 0 && next <= min);
  return { applied: next - h, atLimit };
}

/** Record the finished extrude on the object's own history. */
export function record(obj, from) {
  if (Math.abs(obj.params.h - from) < 1e-6) return;
  obj.history.push({ op: 'extrude', face: 'top', from, to: obj.params.h });
}
