// Resistance: distance to the limit (mm) -> r in [0, 1], and the scaled move.
//
//   r = clamp(1 - d / w, 0, 1) ^ gamma
//   applied = raw * (1 - k * r)
//
// d     distance to the limit in mm, measured by each operation
// band  w, the warning band in mm: how early resistance starts
// gamma curve shape: above 1, resistance stays light and builds late
// k     strength: 0 is off, below 1 the form never fully freezes before the limit
//
// Settings live in the document (doc.resistance) so they can be tuned
// without touching any operation.

export const DEFAULTS = { on: true, k: 0.85, band: 1.0, gamma: 2 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Resistance for a distance d (mm) to the limit. 0 = free, 1 = at the limit. */
export function compute(d, settings = DEFAULTS) {
  if (!Number.isFinite(d)) return 0;
  const band = Math.max(1e-6, settings.band);
  return Math.pow(clamp(1 - d / band, 0, 1), settings.gamma);
}

/** The factor a raw move is multiplied by. Resistance off means 1. */
export function factor(r, settings = DEFAULTS) {
  if (!settings.on) return 1;
  return 1 - settings.k * r;
}

/** Scale a raw move by the resistance. */
export function scale(raw, r, settings = DEFAULTS) {
  return raw * factor(r, settings);
}

/** The value of r the outputs should show. With resistance off it still reports r
 *  (so the meter can be read), but `felt` is 0 so nothing pushes back. */
export function felt(r, settings = DEFAULTS) {
  return settings.on ? r : 0;
}
