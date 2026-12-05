// Reading a hand from MediaPipe's 21 landmarks. Pure functions, so they can be tested
// without a camera. Landmark numbers: 0 wrist, 4 thumb tip, 8 index tip, 9 middle knuckle,
// 6/10/14/18 finger middle joints, 8/12/16/20 finger tips.

const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));

export const PINCH_ON = 0.3, PINCH_OFF = 0.45;

/**
 * pinched: thumb and index tips together, measured against palm size so distance
 * from the camera does not matter, with two thresholds so it does not flicker.
 * palm: all four fingers straight out and not pinching.
 * point: where the hand acts, between thumb and index tips (0..1 of the frame).
 */
export function read(lm, wasPinched = false) {
  const palm = d(lm[0], lm[9]) || 1e-6;
  const pinchRatio = d(lm[4], lm[8]) / palm;
  const pinched = wasPinched ? pinchRatio < PINCH_OFF : pinchRatio < PINCH_ON;
  let straight = 0;
  for (const [tip, mid] of [[8, 6], [12, 10], [16, 14], [20, 18]]) if (d(lm[tip], lm[0]) > d(lm[mid], lm[0]) * 1.18) straight++;
  return {
    pinched, pinchRatio,
    open: !pinched && straight === 4 && pinchRatio > PINCH_OFF * 1.4,
    point: { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 },
  };
}

/** One Euro filter (Casiez, Roussel & Vogel 2012): steady when still, quick when moving. */
export class OneEuro {
  constructor(minCutoff = 1.4, beta = 0.02, dCutoff = 1) { Object.assign(this, { minCutoff, beta, dCutoff, x: null, dx: 0, t: 0 }); }
  static alpha(cutoff, dt) { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); }
  filter(v, t) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-3, (t - this.t) / 1000); this.t = t;
    const dv = (v - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (dv - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (v - this.x);
    return this.x;
  }
  reset() { this.x = null; this.dx = 0; }
}

/** Camera frame (0..1, as seen by the camera) to viewport px, mirrored like a mirror.
 *  The middle 70% of the frame covers the whole view, so the hand need not reach the edge. */
export function toView(p, w, h, margin = 0.15) {
  const s = 1 - 2 * margin;
  return { x: (1 - (p.x - margin) / s) * w, y: ((p.y - margin) / s) * h };
}
