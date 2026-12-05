// Phone buzz: sends the force to a paired phone, about 30 times a second, plus short
// pulses for blows and edges. The phone decides how to show it: Android vibrates,
// iPhone (which cannot vibrate from a web page) tints the screen and plays a tone.
import * as host from '../input/phone-host.js';

let lastSent = 0, lastF = -1;

export function update(force, info = {}) {
  const now = performance.now();
  if (now - lastSent < 33 || !host.connected()) return;
  if (Math.abs(force - lastF) < 0.01 && now - lastSent < 250) return;
  lastSent = now; lastF = force;
  host.send({ t: 'fb', f: +force.toFixed(3), ...info });
}

export function pulse(kind, power = 1) { host.send({ t: 'pulse', k: kind, p: +power.toFixed(2) }); }
