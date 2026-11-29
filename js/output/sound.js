// Sound: the material answers through the ear as well as the eye.
//  - a body tone whose pitch is set by the material (low for clay, higher for metal)
//    and whose loudness follows the force you are pushing with,
//  - grains: small clicks while the material is giving way, faster when it flows faster,
//    dull and short for clay, bright and ringing for metal,
//  - a crack when a rigid material yields, a soft blip when it springs back.
// Web Audio only, no files to load.

let ctx = null;
let master, tone, toneFilter, toneGain, noise;
let enabled = true;
let mat = { tone: 120, grainHz: 600, grainDecay: 0.05 };
let lastGrain = 0;

/** Call from a user gesture (pointerdown, keydown): browsers only start audio after one. */
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);

  tone = ctx.createOscillator();
  tone.type = 'sawtooth';
  tone.frequency.value = mat.tone;
  toneFilter = ctx.createBiquadFilter();
  toneFilter.type = 'lowpass';
  toneFilter.frequency.value = 400;
  toneFilter.Q.value = 4;
  toneGain = ctx.createGain();
  toneGain.gain.value = 0;
  tone.connect(toneFilter).connect(toneGain).connect(master);
  tone.start();

  // One second of white noise, reused for every grain.
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

export function setEnabled(on) {
  enabled = on;
  if (!on) silence();
}

export function setMaterial(props) {
  mat = props;
}

/** Called every frame. force 0..1: how hard the hand pushes. active: a grip is on. */
export function update({ active, force }) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const level = enabled && active ? 0.07 * Math.min(1, force) : 0;
  toneGain.gain.setTargetAtTime(level, t, 0.04);
  tone.frequency.setTargetAtTime(mat.tone * (1 + 0.5 * force), t, 0.05);
  toneFilter.frequency.setTargetAtTime(mat.tone * (2 + 6 * force), t, 0.05);
}

/** The material giving way: call with how far it moved this frame (relative, 0..1). */
export function flow(amount) {
  if (!ctx || !enabled || amount <= 0) return;
  const t = ctx.currentTime;
  const gap = Math.max(0.012, 0.09 - amount * 0.5); // faster flow, denser grains
  if (t - lastGrain < gap) return;
  lastGrain = t;
  grain(0.25 + Math.min(0.6, amount * 3), mat.grainHz * (0.85 + Math.random() * 0.3), mat.grainDecay);
}

function grain(level, freq, decay) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = 6 + decay * 60; // ringing materials resonate more
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(bp).connect(g).connect(master);
  src.start(t, Math.random() * 0.9);
  src.stop(t + decay + 0.02);
}

/** A hammer blow. power 0..1. */
export function strike(power) {
  if (!ctx || !enabled) return;
  grain(0.5 + power, mat.grainHz * 0.6, Math.max(0.05, mat.grainDecay * (1 + power)));
  grain(0.3 + 0.5 * power, mat.grainHz * 1.7, mat.grainDecay);
}

/** A sharp edge under the finger. */
export function catchEdge(amount) {
  if (!ctx || !enabled) return;
  grain(0.3 + 0.4 * amount, 2600, 0.025);
}

/** The finger sliding: thin walls ring higher and hollower than thick ones. */
export function slide(speed, relThickness) {
  if (!ctx || !enabled || speed < 0.02) return;
  const t = ctx.currentTime;
  if (t - lastGrain < 0.03) return;
  lastGrain = t;
  grain(Math.min(0.2, 0.06 + speed * 0.1), 240 + 900 * Math.max(0, 1 - relThickness * 2.5), 0.04);
}

/** A rigid material yields: a crack. */
export function yieldCrack() {
  if (!ctx || !enabled) return;
  grain(1.2, mat.grainHz * 0.7, Math.max(0.05, mat.grainDecay * 1.4));
  grain(0.8, mat.grainHz * 1.6, mat.grainDecay);
}

/** The material springs back on release: a soft rising blip. */
export function springBack(amount) {
  if (!ctx || !enabled || amount <= 0) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(mat.tone * 2, t);
  o.frequency.exponentialRampToValueAtTime(mat.tone * 3.2, t + 0.18);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.06 + 0.1 * Math.min(1, amount), t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.3);
}

/** The hand touches the surface. */
export function touch() {
  if (!ctx || !enabled) return;
  grain(0.35, mat.grainHz * 0.5, 0.03);
}

export function silence() {
  if (!ctx) return;
  toneGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
}
