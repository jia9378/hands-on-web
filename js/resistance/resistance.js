// Resistance R: how much force this material, at this place, needs before it gives.
//
//   R = base(rigidity) · stiffness · structure · (1 + hardening · kh · strain²)
//
// rigidity   the material slider (materials.js)
// structure  measured on the object: thin sections and edges are low, thick ones high
// strain     how far the shape is from how it was made; moving back toward it is easier
//
// effort.js turns hand work into movement with R. Settings live in doc.resistance.

import { props } from './materials.js';

export const DEFAULTS = { on: true, strength: 1, hardening: 1 };

export function resist({ rigidity, structure = 1, strain = 0, away = true }, s = DEFAULTS) {
  const m = props(rigidity);
  const hard = away ? 1 + s.hardening * m.kh * strain * strain : 0.6;
  return m.base * s.strength * Math.min(6, Math.max(0.03, structure)) * hard;
}

/** Support behind the touch (relative to size) as a structure factor; 1 is the middle of a solid cube's face. */
export const fromSupport = (relative) => Math.pow(Math.max(0.01, relative) / 0.47, 1.7);

export function behaviour(rigidity, s = DEFAULTS) {
  const m = props(rigidity);
  return s.on ? m : { ...m, springback: 0, dentAmp: 0 };
}
