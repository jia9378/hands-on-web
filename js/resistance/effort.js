// Effort: the shape moves by the work the hand puts in, not by how far the hand goes.
//
// The tool is tied to the hand by a tether. The gap between them IS the force:
//     F = tanh(gap / 55 px)                     0..1
// Each bit of forward hand travel does work F·du, and the material gives
//     dx = du · min(1, F / R)
// where R is the resistance of this material at this place (resistance.js).
//  - Clay (small R): the tool keeps up, the gap stays short, one push is enough.
//  - Metal (large R): the tool barely moves, the gap grows until the tether is taut,
//    and further reaching does nothing. Draw back and stroke again. Rhythm is the input.
// Drawing back costs nothing and the shape stays. A hammer also stores speed while it is
// lifted: on contact it delivers ½·m·v² at once.
// With resistance off, dx = du: plain CAD.

export const REACH = 150; // px: the tether is taut
const LREF = 55;
export const LIFT = 160;  // px: how far a tool can be lifted back

export const force = (gap) => (gap > 0 ? Math.tanh(gap / LREF) : 0);

export class Stroke {
  constructor() { this.gap = 0; this.work = 0; this.count = 0; this.low = 0; this.pushing = false; this.taut = false; this.impact = 0; }

  /**
   * One hand move of du px along the push direction.
   * R(x): resistance after the tool has moved x px in this call.
   * Returns how far the tool moves, px.
   */
  move(du, R, { on = true, hammer = 0, speed = 0, stay = 1 } = {}) {
    this.impact = 0;
    if (!on) { this.gap = 0; return du; }
    if (du <= 0) {
      this.gap = Math.max(-LIFT, this.gap + du);
      if (this.gap < this.low) this.low = this.gap;
      if (this.pushing && this.high - this.gap > 14) { this.pushing = false; this.low = this.gap; }
      this.taut = false;
      return 0;
    }
    let left = du, x = 0;
    if (!this.pushing && this.gap + du > this.low + 6) { this.pushing = true; this.count += 1; this.high = this.gap; }
    while (left > 1e-9) {
      const step = Math.min(1, left); left -= step;
      if (this.gap < 0) {
        this.gap += step;
        if (this.gap >= 0 && hammer) { // contact
          const e = hammer * Math.min(9, speed * speed);
          this.impact = Math.min(1, e / 4);
          const dx = Math.min(26, e * 9 / Math.max(0.2, R(x)));
          this.work += e * 9; x += dx;
        }
        continue;
      }
      if (this.gap >= REACH) { this.taut = true; break; } // out of reach: no work
      const F = force(this.gap) * stay;
      const adv = step * Math.min(1, F / Math.max(1e-3, R(x)));
      this.gap += step - adv;
      this.work += F * step;
      x += adv;
    }
    this.high = Math.max(this.high ?? 0, this.gap);
    return x;
  }

  /** The other way round: friction. The tool trails the hand and slides when pulled hard enough. */
  static slide(gap, friction) { return Math.max(0, gap - friction); }
}
