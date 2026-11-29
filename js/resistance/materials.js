// Material: one value, rigidity, from 0 (malleable, like clay) to 1 (rigid, like metal).
// Everything the hand feels is derived from it here. Starting values, to be tuned in testing.

const lerp = (a, b, t) => a + (b - a) * t;

export const STOPS = [
  { at: 0.0, name: 'Clay', note: 'Gives in one push and stays where you leave it.' },
  { at: 0.33, name: 'Soft plastic', note: 'Follows with a clear lag. One or two pushes.' },
  { at: 0.66, name: 'Wood', note: 'Needs several strokes, and more of them as it goes.' },
  { at: 1.0, name: 'Metal', note: 'Barely gives to a push. Work it with many strokes; it springs back a little.' },
];

export const DEFAULT_RIGIDITY = 0.33;

export function stopFor(r) {
  return STOPS.reduce((b, s) => (Math.abs(s.at - r) < Math.abs(b.at - r) ? s : b));
}

/** base: force to give. kh: hardening with strain. The rest is feel and sound. */
export function props(rigidity) {
  const t = Math.min(1, Math.max(0, rigidity));
  return {
    base: 0.28 * Math.pow(12 / 0.28, t),
    kh: lerp(2, 8, t),
    springback: 0.12 * Math.pow(t, 1.5),
    dentAmp: lerp(0.035, 0.006, t),
    dentRadius: lerp(0.10, 0.22, t),
    tone: lerp(85, 380, t),
    grainHz: lerp(220, 3400, t),
    grainDecay: lerp(0.035, 0.16, t),
  };
}
