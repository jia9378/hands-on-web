// Resistance: how much of the hand's move reaches the form (the control/display gain).
//
//   gain = 1 / ((1 + k0 + kh · (|strain| / 0.5)²) · lever)        moving away from the made shape
//   gain = 1 / ((1 + k0) · lever)                                 moving back toward it
//   r    = 1 − gain                                               the one value every output reads
//
// k0 and kh come from the material's rigidity (materials.js). strain is how far the
// shape already is from how it was made, so the further you stretch or bend, the
// harder it gets (strain hardening), and returning toward the made shape is easier,
// as if the material wanted to go back. lever is > 1 when you push near a fixed end.
//
// Settings live in the document (doc.resistance), so they can be tuned without
// touching any operation. With resistance off the gain is 1: plain CAD.

import { props } from './materials.js';

export const DEFAULTS = { on: true, strength: 1, hardening: 1 };

const STRAIN_REF = 0.5;
const MIN_GAIN = 0.02;

/** The gain for one small step of a move. */
export function gain({ strain = 0, away = true, rigidity = 0, lever = 1 }, settings = DEFAULTS) {
  if (!settings.on) return 1;
  const m = props(rigidity);
  const k0 = m.k0 * settings.strength;
  const kh = away ? m.kh * settings.hardening * Math.pow(Math.abs(strain) / STRAIN_REF, 2) : 0;
  return Math.min(1, Math.max(MIN_GAIN, 1 / ((1 + k0 + kh) * Math.max(1, lever))));
}

/** Resistance felt for a gain: 0 = free, 1 = the form barely moves. */
export function fromGain(g) {
  return Math.min(1, Math.max(0, 1 - g));
}

/** Material behaviour, with resistance off switching every extra cue off too. */
export function behaviour(rigidity, settings = DEFAULTS) {
  const m = props(rigidity);
  if (settings.on) return m;
  return { ...m, yieldFrac: 0, springback: 0, dentAmp: 0 };
}
