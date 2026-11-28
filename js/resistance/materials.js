// Material: one value, rigidity, from 0 (malleable, like clay) to 1 (rigid, like metal).
// Everything the hand feels is derived from it here, so the slider changes the
// whole behaviour at once. Values are starting points, to be tuned in testing.

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.min(1, Math.max(0, t));

/** Named points along the slider, used for labels and for priming the user. */
export const STOPS = [
  { at: 0.0, name: 'Clay', note: 'Soft. Gives the moment you push, dents under your touch, and stays where you leave it.' },
  { at: 0.33, name: 'Wax', note: 'Gives easily at first, then gets firmer the further you pull it.' },
  { at: 0.66, name: 'Wood', note: 'Holds briefly before it gives, gets stiff quickly, and springs back a little.' },
  { at: 1.0, name: 'Metal', note: 'Holds until you push past its yield point, then fights harder the further it goes, and springs back when you let go.' },
];

export const DEFAULT_RIGIDITY = 0.33;

/** The nearest named material for a rigidity value. */
export function stopFor(rigidity) {
  let best = STOPS[0];
  for (const s of STOPS) if (Math.abs(s.at - rigidity) < Math.abs(best.at - rigidity)) best = s;
  return best;
}

/**
 * How a material of this rigidity behaves under the hand.
 *   k0         stiffness at rest: the cursor's gain is 1 / (1 + k0) before any hardening
 *   kh         strain hardening: extra stiffness as the shape moves away from how it was made
 *   yieldFrac  hand travel (as a share of the object's size) before the form starts to give
 *   springback share of the permanent change that recovers on release
 *   dentAmp    how deep the surface dents under the touch, as a share of the object's size
 *   dentRadius how wide the dent spreads, as a share of the object's size
 *   tone, grainHz, grainDecay   sound: a body tone, and the grain of the material giving way
 */
export function props(rigidity) {
  const t = clamp01(rigidity);
  return {
    k0: lerp(0.12, 3.2, Math.pow(t, 1.4)),
    kh: lerp(0.8, 9, t),
    yieldFrac: t < 0.2 ? 0 : lerp(0, 0.12, (t - 0.2) / 0.8),
    springback: 0.2 * Math.pow(t, 1.5),
    dentAmp: lerp(0.09, 0.02, t),
    dentRadius: lerp(0.16, 0.5, t),
    tone: lerp(85, 380, t),
    grainHz: lerp(220, 3400, t),
    grainDecay: lerp(0.035, 0.16, t),
  };
}
