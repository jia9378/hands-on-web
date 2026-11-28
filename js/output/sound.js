// Sound: a Web Audio tone whose pitch and volume follow r, with a short tick
// when the value reaches the limit. No files to load.

const BASE_HZ = 160;
const TOP_HZ = 720;
const MAX_GAIN = 0.12;

let ctx = null;
let osc = null;
let gain = null;
let enabled = true;

/** Call from a user gesture (pointerdown, keydown): browsers only start audio after one. */
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = BASE_HZ;
  gain = ctx.createGain();
  gain.gain.value = 0;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
}

export function setEnabled(on) {
  enabled = on;
  if (!on) silence();
}

/** r: felt resistance 0..1; active: a grip is in progress. */
export function update(r, active) {
  if (!ctx || !gain) return;
  const t = ctx.currentTime;
  const on = enabled && active && r > 0.001;
  const level = on ? MAX_GAIN * Math.min(1, r * 1.2) : 0;
  gain.gain.setTargetAtTime(level, t, 0.03);
  osc.frequency.setTargetAtTime(BASE_HZ + (TOP_HZ - BASE_HZ) * r, t, 0.03);
}

export function silence() {
  if (!ctx || !gain) return;
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
}

/** A short click when the value reaches the limit. */
export function tick() {
  if (!ctx || !enabled) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.setValueAtTime(1800, t);
  o.frequency.exponentialRampToValueAtTime(600, t + 0.04);
  g.gain.setValueAtTime(0.18, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + 0.07);
}
