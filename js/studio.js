// Boots the Studio and runs the frame loop:
//   input bus -> operation -> structure and material -> effort -> outputs.
// Operations never talk to inputs or outputs; this loop passes moves in and hands the
// same force to every output. How and why: docs/mouse-feel.md.

import * as THREE from 'three';
import * as doc from './core/doc.js';
import { createScene } from './core/scene.js';
import { shape, preview, isCut, diagonal } from './core/geometry.js';
import * as structure from './core/structure.js';
import * as store from './core/meshstore.js';
import * as upload from './core/import.js';
import * as stl from './core/export.js';
import * as bus from './input/bus.js';
import * as mouse from './input/mouse.js';
import * as keys from './input/keys.js';
import * as resistance from './resistance/resistance.js';
import { Stroke, force as tetherForce, REACH } from './resistance/effort.js';
import { stopFor } from './resistance/materials.js';
import * as create from './ops/create.js';
import * as touch from './ops/touch.js';
import * as stretch from './ops/stretch.js';
import * as bend from './ops/bend.js';
import * as dent from './ops/dent.js';
import * as file from './ops/file.js';
import * as drill from './ops/boolean.js';
import { createCursor } from './output/cursor.js';
import * as sound from './output/sound.js';
import * as tint from './output/tint.js';
import * as phoneBuzz from './output/phone-buzz.js';
import * as webcam from './input/webcam.js';
import * as phoneHost from './input/phone-host.js';
import { createPairing } from './ui/pairing.js';
import { createToolbar, TOOLS, toolFor } from './ui/toolbar.js';
import { createInspector } from './ui/inspector.js';
import { createStatusbar } from './ui/statusbar.js';
import { createSheet } from './ui/sheet.js';

const OPS = { touch, stretch, bend, dent, file, drill };
const INPUTS = { mouse: 'Mouse', keys: 'Keys', webcam: 'Webcam', phone: 'Phone' };
const RELEASE_MS = 220;
const $ = (id) => document.getElementById(id);
const V = (a) => new THREE.Vector3(...a);

const viewportEl = $('viewport');
const scene = createScene(viewportEl);
const canvas = scene.renderer.domElement;
tint.attach(scene);
const cursor = createCursor($('hand'));
const sheet = createSheet($('sheet'), scene);

let grip = null, releasing = null, uiDirty = true, last = null;
const forces = new Array(240).fill(0); // the effort trace

const behaviour = () => resistance.behaviour(doc.get().material.rigidity, doc.get().resistance);

// ---------- picking ----------

function handleAt(x, y) {
  const d = doc.get();
  if (!OPS[d.op]) return null;
  const hit = scene.pick(x, y);
  return hit ? { id: hit.id, hit, x, y } : null;
}
bus.setPicker((x, y) => handleAt(x, y));

const mouseInput = mouse.attach(viewportEl, canvas, { onHover: (h) => { scene.controls.enabled = !h; } });

keys.attach({
  // The middle of what you see of the selected object.
  getHandle: () => {
    const obj = doc.selected(), b = obj && scene.boxOf(obj.id);
    if (!b || releasing) return null;
    const p = scene.project(b.getCenter(new THREE.Vector3()).add(V(obj.transform.position)));
    const hit = scene.pick(p.x, p.y, obj.id);
    return hit ? { id: obj.id, hit, x: p.x, y: p.y } : null;
  },
  commands: {
    undo: () => { if (!grip && !releasing) doc.undo(); },
    redo: () => { if (!grip && !releasing) doc.redo(); },
    save: () => { doc.save(); statusbar.saved('Saved in this browser'); },
    remove: () => { const o = doc.selected(); if (o && !grip) create.remove(o.id); },
    deselect: () => { if (!grip) doc.setting((d) => { d.selection = null; }, 'select'); },
    toggleResistance: () => setResistance(!doc.get().resistance.on),
    cube: () => make('cube'), sphere: () => make('sphere'), cylinder: () => make('cylinder'),
    op: (id) => setOp(id),
    frame: () => scene.frame(doc.get().selection),
  },
});

for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, () => sound.unlock(), { capture: true });

let downAt = null;
canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || grip) return;
  const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
  downAt = null;
  if (moved > 4) return;
  const r = canvas.getBoundingClientRect(), hit = scene.pick(e.clientX - r.left, e.clientY - r.top);
  doc.setting((d) => { d.selection = hit ? hit.id : null; }, 'select');
});

// ---------- a grab, from press to release ----------

function startGrip(ev) {
  if (releasing) finishRelease();
  const d = doc.get(), obj = doc.find(ev.handle.id), M = OPS[d.op];
  if (!obj || !M) return;
  if ((d.op === 'drill' || d.op === 'file') && obj.info?.open) { toast('This upload is not a closed solid, so it cannot be cut. Close its holes in CAD and upload it again.'); return; }
  const hit = ev.handle.hit, g0 = shape(obj), size = diagonal(g0);
  scene.controls.enabled = false;
  doc.setting((s) => { s.selection = obj.id; }, 'select');
  const normal = hit.normal.clone();
  if (normal.dot(scene.camera.position.clone().sub(hit.point)) < 0) normal.negate();
  const m = structure.measure(g0, hit.local, normal, size);
  const support = { ...m, structure: resistance.fromSupport(m.relative) };
  const p = hit.local.toArray(), n = normal.toArray();
  const st = d.op === 'touch' ? touch.begin({ ...hit, normal }, ev.x, ev.y)
    : M.begin(obj, g0, p, n, { support, radius: d.drillRadius, face: d.hammerFace, width: d.fileWidth });
  grip = {
    id: obj.id, M, op: d.op, tool: d.tool, st, g0, size, source: ev.source, support,
    at0: hit.point.clone(), at: { x: ev.x, y: ev.y }, stroke: new Stroke(), x: 0, sign: 0, seek: [0, 0],
    dir: d.op === 'dent' ? V(st.dir) : null, screen: { x: 0, y: 1 }, pxmm: 1, force: 0, R: 0,
    handV: [0, 0], turn: 0, gap: 0, lastCut: 0, cutCost: 0, cutDepth: 0, speed: 0,
  };
  if (grip.dir) aimAxis();
  sound.touch();
}

/** The push direction on screen. Seen end-on, up the screen means away from you. */
function aimAxis() {
  const P = grip.at0, full = 1 / scene.mmPerPx(P), a = scene.screenAxis(P, grip.dir), l = Math.hypot(a.x, a.y);
  if (l > 0.35 * full) { grip.screen = { x: a.x / l, y: a.y / l }; grip.pxmm = l; return; }
  const away = grip.dir.dot(scene.camera.getWorldDirection(new THREE.Vector3())) > 0;
  grip.screen = { x: 0, y: away ? -1 : 1 }; grip.pxmm = full * 0.8;
}

/** First few px of a grab decide which way it goes. Returns false until they do. */
function findDirection(dx, dy) {
  if (grip.dir) return true;
  grip.seek = [grip.seek[0] + dx, grip.seek[1] + dy];
  const [sx, sy] = grip.seek;
  if (Math.hypot(sx, sy) < 6) return false;
  if (grip.M === stretch) {
    grip.dir = V(grip.st.dir); aimAxis();
    const s = sx * grip.screen.x + sy * grip.screen.y;
    if (Math.abs(s) < 3) { grip.dir = null; return false; }
    grip.sign = s > 0 ? 1 : -1;
    if (grip.sign < 0) { grip.dir.negate(); grip.screen = { x: -grip.screen.x, y: -grip.screen.y }; }
    return true;
  }
  // Bend: the floor direction that looks like this move.
  const P = grip.at0, ax = scene.screenAxis(P, V([1, 0, 0])), az = scene.screenAxis(P, V([0, 0, 1]));
  const det = ax.x * az.y - az.x * ax.y;
  let w;
  if (Math.abs(det) > 0.12 * Math.hypot(ax.x, ax.y) * Math.hypot(az.x, az.y)) w = [(sx * az.y - az.x * sy) / det, 0, (ax.x * sy - sx * ax.y) / det];
  else w = new THREE.Vector3().setFromMatrixColumn(scene.camera.matrixWorld, 0).setY(0).multiplyScalar(Math.sign(sx) || 1).toArray();
  const l = Math.hypot(...w) || 1;
  grip.dir = V(w.map((v) => v / l));
  bend.aim(grip.st, grip.dir.toArray());
  grip.sign = 1; aimAxis();
  return true;
}

function resistHere(step = 1) {
  const d = doc.get(), { M, st } = grip;
  const s = M === drill ? drill.structureAt(st) : st.structure;
  return resistance.resist({ rigidity: d.material.rigidity, structure: s, strain: M.strain ? M.strain(st) : 0, away: M.away ? M.away(st, step) : true }, d.resistance);
}

function moveGrip(ev) {
  const d = doc.get(), on = d.resistance.on, { M, st } = grip;

  if (M === touch) {
    const [dx, dy] = ev.along != null ? [ev.kind[0] * ev.along, ev.kind[1] * ev.along] : [ev.dx, ev.dy];
    const bx = st.x, by = st.y, e0 = st.owed;
    touch.move(st, dx, dy, (x, y) => scene.pick(x, y, grip.id), scene.mmPerPx(st.hit.point), on);
    if (st.owed > e0) { sound.catchEdge(st.edge); phoneBuzz.pulse('edge', st.edge); }
    grip.at = { x: st.x, y: st.y };
    const n = st.hit.normal.clone();
    if (n.dot(scene.camera.position.clone().sub(st.hit.point)) < 0) n.negate();
    touch.read(st, grip.g0, st.hit.local, n, grip.size);
    grip.support = { ...st.info, structure: resistance.fromSupport(st.info.relative) };
    sound.slide(Math.hypot(st.x - bx, st.y - by) / 8, st.info.relative);
    grip.force = on ? Math.min(1, Math.max(0, (st.cost - 1) / 2.5) + (st.owed > 0 ? 0.5 : 0)) : 0;
    return;
  }

  if (M === drill) {
    // Crank: the gap from the bit to the hand is the lever, the turning is the work.
    let dA, dx = ev.dx, dy = ev.dy;
    if (ev.along != null) { dA = ev.kind[1] < 0 || ev.kind[0] > 0 ? ev.along / 14 * 0.6 : 0; grip.handV = [0, 70]; } else {
      const [hx, hy] = grip.handV, nx = hx + dx, ny = hy + dy, l = Math.hypot(nx, ny);
      const k = l > REACH ? REACH / l : 1;
      const was = Math.atan2(hy, hx); grip.handV = [nx * k, ny * k];
      dA = Math.hypot(hx, hy) < 10 || l < 10 ? 0 : Math.abs(Math.atan2(Math.sin(Math.atan2(ny, nx) - was), Math.cos(Math.atan2(ny, nx) - was)));
    }
    const F = tetherForce(Math.hypot(...grip.handV));
    grip.force = on ? F : 0; grip.gap = Math.hypot(...grip.handV);
    const R = Math.sqrt(resistHere()); grip.R = R * R;
    const perTurn = st.op.r * 1.3 * (on ? Math.min(6, F / R) : 1);
    const before = drill.ahead(st);
    grip.x = M.set(st, grip.x + perTurn * dA / (2 * Math.PI));
    grip.turn += dA * 57.2958; st.turns += dA / (2 * Math.PI); grip.stroke.work += F * dA * 40;
    if (dA) sound.flow(before.inMaterial ? 0.1 : 0.01);
    if (before.inMaterial && !drill.ahead(st).inMaterial) { sound.strike(0.5); phoneBuzz.pulse('through', 0.6); } // through a wall
    cutLive(); return;
  }

  if (M === file) {
    // The file trails the hand by its friction and cuts only while it slides.
    const [dx, dy] = ev.along != null ? [ev.along, 0] : [ev.dx, ev.dy];
    const R = Math.pow(resistHere(), 0.6); grip.R = R;
    const friction = on ? 14 + 75 * Math.min(1, R / 4.4) : 0;
    const gx = grip.handV[0] + dx, gy = grip.handV[1] + dy, gap = Math.hypot(gx, gy);
    const slide = Math.max(0, gap - friction);
    const k = gap > 0 ? (gap - slide) / gap : 0;
    grip.handV = [gx * k, gy * k]; grip.gap = gap - slide;
    if (gap > 2) grip.screen = { x: gx / gap, y: gy / gap };
    grip.force = on ? tetherForce(grip.gap) : 0;
    // The tool rides along a short stroke about the touch point.
    const o = grip.off || [0, 0], nx = o[0] + grip.screen.x * slide, ny = o[1] + grip.screen.y * slide, l = Math.hypot(nx, ny), c = l > 90 ? 90 / l : 1;
    grip.off = [nx * c, ny * c];
    const p = scene.project(grip.at0); grip.at = { x: p.x + grip.off[0], y: p.y + grip.off[1] };
    const F = on ? Math.max(0.25, grip.force) : 1;
    grip.x = M.set(st, grip.x + slide * grip.size * 1.6e-4 * (on ? Math.min(3, F / R) : 1));
    grip.stroke.work += F * slide;
    const s = Math.sign(grip.screen.x * (grip.lastS?.x ?? 1) + grip.screen.y * (grip.lastS?.y ?? 0));
    if (slide > 0) { sound.flow(slide / 60); if (s < 0 || !grip.lastS) { grip.stroke.count += 1; } grip.lastS = { ...grip.screen }; }
    cutLive(); return;
  }

  // Stretch, bend, dent: push along one direction, tethered.
  let du;
  if (ev.along != null) {
    const [kx, ky] = ev.kind;
    const back = M === bend ? kx < 0 : M === dent ? ky > 0 || kx < 0 : false;
    if (!grip.dir) {
      if (M === stretch) { grip.sign = ky > 0 || kx < 0 ? -1 : 1; grip.dir = V(st.dir).multiplyScalar(grip.sign); }
      else { grip.dir = new THREE.Vector3().setFromMatrixColumn(scene.camera.matrixWorld, 0).setY(0).normalize().multiplyScalar(kx < 0 ? -1 : 1); bend.aim(st, grip.dir.toArray()); grip.sign = 1; }
      aimAxis();
    }
    if (M === dent && back) return;
    // A key press is one whole stroke: draw back, then push.
    grip.stroke.move(-REACH, () => 1); grip.stroke.gap = M === dent ? -20 : 0;
    du = ev.along * 5; grip.speed = 1;
  } else {
    if (!findDirection(ev.dx, ev.dy)) return;
    du = ev.dx * grip.screen.x + ev.dy * grip.screen.y;
    grip.speed = Math.abs(du) / Math.max(4, ev.ms || 16);
  }
  const R = resistHere(grip.sign || 1) * (M === dent ? 0.8 : 1);
  grip.R = R;
  const hammer = grip.tool === 'hammer';
  const px = grip.stroke.move(du, () => R, { on, hammer: hammer ? 1.1 : 0, speed: grip.speed, stay: hammer ? 0.12 : 1 });
  if (grip.stroke.impact) { sound.strike(grip.stroke.impact); phoneBuzz.pulse('strike', grip.stroke.impact); grip.hit = 1; }
  grip.force = on ? Math.max(tetherForce(grip.stroke.gap) * (hammer ? 0.35 : 1), grip.hit || 0) : 0;
  if (px) {
    const mm = (px / grip.pxmm) * (M === stretch ? grip.sign : 1);
    const was = grip.x;
    grip.x = M.set(st, grip.x + mm);
    sound.flow((Math.abs(grip.x - was) / grip.size) * 22);
    scene.setLive(grip.id, preview(grip.g0, st.op));
  }
}

/** Boolean cuts are redone while you work only as often as this machine can keep up with. */
function cutLive(force = false) {
  const now = performance.now(), { st } = grip;
  if (!force && (now - grip.lastCut < Math.max(60, grip.cutCost * 4) || Math.abs(st.op.depth - grip.cutDepth) < grip.size * 0.0025)) return;
  try { scene.setLive(grip.id, preview(grip.g0, st.op)); } catch (e) { console.error(e); }
  grip.cutCost = performance.now() - now; grip.lastCut = performance.now(); grip.cutDepth = st.op.depth;
}

function endGrip() {
  const g = grip; grip = null;
  cursor.hide(); sound.silence(); mouseInput.clearHover();
  scene.controls.enabled = true; scene.setDent(g.id, null); tint.update(null, 0);
  uiDirty = true;
  last = { M: g.M, st: g.st, on: doc.get().resistance.on, support: g.support, work: g.stroke.work, count: g.stroke.count };
  if (g.M === touch || Math.abs(g.x) < g.size * 1e-4) { scene.setLive(g.id, null); return; }
  const back = g.M === stretch || g.M === bend ? behaviour().springback : 0;
  releasing = { g, from: g.x, to: g.x * (1 - back), t0: performance.now() };
  if (back < 0.01) finishRelease(); else sound.springBack(back * 4);
}

function stepRelease(now) {
  const { g, from, to, t0 } = releasing, k = Math.min(1, Math.max(0, (now - t0) / RELEASE_MS)), e = 1 - (1 - k) ** 3;
  g.M.set(g.st, from + (to - from) * e);
  if (k >= 1) finishRelease(); else scene.setLive(g.id, preview(g.g0, g.st.op));
}

function finishRelease() {
  const { g, to } = releasing; releasing = null;
  g.M.set(g.st, to);
  const op = JSON.parse(JSON.stringify(g.st.op, (k, v) => (typeof v === 'number' ? +v.toFixed(6) : v)));
  scene.setLive(g.id, null);
  const obj = doc.find(g.id);
  if (!obj) return;
  if (isCut(op)) { // make sure the cut works before it is kept
    try { if (!preview(g.g0, op).attributes.position.count) throw new Error('empty'); } catch (e) { toast('That cut left nothing, so it was not applied.'); return; }
  }
  doc.change((d) => { d.objects.find((o) => o.id === g.id).ops.push(op); }, 'op');
}

// ---------- commands ----------

function make(type) { if (grip) return; create.create(type); scene.sync(doc.get()); scene.frame(doc.get().selection); }

async function bring(f) {
  toast(`Reading ${f.name}…`);
  await new Promise((r) => setTimeout(r, 30));
  try {
    const { meshId, up, scale, name, tris, saved } = await upload.read(f);
    const params = { meshId, up, scale };
    const probe = shape({ type: 'mesh', params, ops: [] }), s = probe.boundingBox || (probe.computeBoundingBox(), probe.boundingBox);
    const z = s.getSize(new THREE.Vector3());
    const o = create.create('mesh', params, { name, tris, radius: Math.max(z.x, z.z) / 2 });
    scene.sync(doc.get());
    doc.live(() => { o.info.open = scene.openShare(o.id) > 0; });
    scene.frame(o.id); setOp('touch');
    toast(`${name}: ${z.x.toFixed(1)} × ${z.z.toFixed(1)} × ${z.y.toFixed(1)} mm.${saved ? '' : ' It could not be saved in this browser, so it is gone when you close the tab.'}`);
    doc.save();
  } catch (e) { toast(e.message || 'That file could not be read.'); }
}

function setOp(op) { if (!grip) doc.setting((d) => { d.tool = toolFor(op, d.tool); d.op = op; }, 'tool'); }
function setTool(t) { if (!grip) doc.setting((d) => { d.tool = t; if (!TOOLS[t].ops.includes(d.op)) d.op = TOOLS[t].ops[0]; }, 'tool'); }

function setResistance(on) { doc.setting((d) => { d.resistance.on = on; }, 'resistance'); showSwitch(); }
function showSwitch() {
  const on = doc.get().resistance.on, s = $('resistance-switch');
  s.classList.toggle('on', on); s.setAttribute('aria-checked', String(on)); s.querySelector('.state').textContent = on ? 'On' : 'Off';
}

let toastT;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 5200); }

const HINTS = {
  touch: 'Touch: press and stroke across the form. Uphill slows you, downhill runs, sharp edges catch.',
  stretch: 'Stretch: press on a face and push or pull. When the tether is taut, draw back and stroke again.',
  bend: 'Bend: press on the side and push it over. Thin necks bend first; low down is hard.',
  dent: 'Hammer: press on the form, draw back against the arrow, then strike along it. Speed is power.',
  file: 'File: press on an edge and stroke back and forth.',
  drill: 'Drill: press where the hole goes, then turn the brace in circles. A wider circle gives more force.',
};

// ---------- UI ----------

const toolbar = createToolbar($('toolbar'), { onCreate: make, onUpload: bring, onTool: setTool, onOp: setOp });
const inspector = createInspector($('inspector'), {
  rigidity: (v) => doc.setting((d) => { d.material.rigidity = v; }, 'material'),
  resistance: (k, v) => doc.setting((d) => { d.resistance[k] = v; }, 'resistance'),
  size: (key, v) => { if (v > 0.1 && v < 500) doc.setting((d) => { d[key] = v; }, 'size'); },
  feedback: (k, on) => { doc.setting((d) => { d.feedback[k] = on; }, 'feedback'); if (k === 'sound') sound.setEnabled(on); },
  param: (id, k, v) => { create.setParam(id, k, v); scene.sync(doc.get()); scene.frame(id); },
  reset: (id) => create.resetShape(id),
  flip: (id) => { const o = doc.find(id); doc.change((d) => { const x = d.objects.find((q) => q.id === o.id); x.params.up = x.params.up === 'z' ? 'y' : 'z'; x.ops = []; }, 'param'); },
});
const statusbar = createStatusbar($('statusbar'), {
  onUndo: () => { if (!grip && !releasing) doc.undo(); }, onRedo: () => { if (!grip && !releasing) doc.redo(); }, onExport: () => stl.download(doc.get()),
});
// ---------- camera and phone ----------

/** Pointers for inputs that aim before they grip (hand, phone). */
const pointers = {
  at: {}, last: null,
  set(source, p) {
    const el = $('ptr-' + source);
    this.at[source] = p ? { x: p.x, y: p.y } : null;
    if (p) this.last = source;
    if (el) { el.style.display = p ? 'block' : 'none'; if (p) el.style.transform = `translate(${p.x}px, ${p.y}px)`; }
  },
  current() { return (this.last && this.at[this.last]) || null; },
};

/** Turn the view about its target: an open palm, or a grip on empty space. */
function orbit(dx, dy) {
  const c = scene.controls, off = scene.camera.position.clone().sub(c.target);
  const s = new THREE.Spherical().setFromVector3(off);
  s.theta -= dx * 0.008;
  s.phi = Math.min(Math.PI - 0.05, Math.max(0.05, s.phi - dy * 0.008));
  scene.camera.position.copy(c.target).add(new THREE.Vector3().setFromSpherical(s));
  scene.camera.lookAt(c.target);
  c.update();
}

let cam = null;
const camBtn = document.querySelector('[data-input="webcam"]');
async function toggleWebcam() {
  if (cam) { cam.stop(); cam = null; $('cam').classList.remove('show'); camBtn.setAttribute('aria-pressed', 'false'); return; }
  $('cam').classList.add('show'); camBtn.setAttribute('aria-pressed', 'true');
  try {
    cam = await webcam.start({ video: $('cam-video'), overlay: $('cam-overlay'), viewport: viewportEl, onState: (t) => { $('cam-state').textContent = t; } });
    toast('Pinch on the part to grip it. Pinch on empty space, or open your palm, to turn the view.');
  } catch (e) {
    cam = null; $('cam').classList.remove('show'); camBtn.setAttribute('aria-pressed', 'false');
    toast(e.message || 'The camera could not start.');
  }
}
camBtn.addEventListener('click', () => { camBtn.blur(); toggleWebcam(); });
setInterval(() => { if (cam) $('cam-state').textContent = `${cam.stats.gesture} · ${cam.stats.fps} fps`; }, 250);

const pairing = createPairing($('pairing'), viewportEl);
const phoneBtn = document.querySelector('[data-input="phone"]');
phoneBtn.addEventListener('click', () => { phoneBtn.blur(); pairing.open(); });
phoneHost.onStatus((s) => {
  phoneBtn.setAttribute('aria-pressed', String(s === 'connected'));
  phoneBtn.classList.toggle('waiting', s === 'waiting' || s === 'opening');
  if (s === 'connected') toast('Phone connected.');
});

const sw = $('resistance-switch');
sw.addEventListener('click', () => setResistance(!doc.get().resistance.on));
sw.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setResistance(!doc.get().resistance.on); } });
$('filename').addEventListener('input', (e) => doc.setting((d) => { d.name = e.target.value; }, 'name'));

for (const t of ['dragover', 'drop', 'dragleave']) viewportEl.addEventListener(t, (e) => {
  e.preventDefault(); $('drop').classList.toggle('show', t === 'dragover');
  if (t === 'drop' && e.dataTransfer.files[0]) bring(e.dataTransfer.files[0]);
});

let savedT;
doc.subscribe((d, why) => {
  uiDirty = true;
  if (['undo', 'redo', 'reset', 'param', 'remove', 'tool'].includes(why)) last = null;
  if (why !== 'live' && why !== 'select') { statusbar.saved('Saved in this browser'); clearTimeout(savedT); savedT = setTimeout(() => statusbar.saved(''), 2000); }
  toolbar.set(d.tool, d.op); $('hint').textContent = HINTS[d.op];
});

// ---------- the frame loop ----------

function readout() {
  const d = doc.get(), g = grip || releasing?.g, src = g || last;
  const v = { op: null, part: '', value: null, unit: '', sub: '', force: grip ? grip.force : 0, R: null, wall: null,
    material: stopFor(d.material.rigidity).name, tool: TOOLS[d.tool].label, input: INPUTS[grip ? grip.source : pointers.last || 'mouse'] };
  if (src) { Object.assign(v, src.M.describe(src.st, d.resistance.on)); v.wall = src.support?.thickness ?? null; }
  else if (d.op) v.op = OPS[d.op].NAME;
  if (grip && grip.R) v.R = grip.R;
  if (src && src.M === touch) {
    const t = src.st.trace; v.traceName = 'Profile under the finger'; v.traceInfo = '';
    if (t.length > 1) { const lo = Math.min(...t), hi = Math.max(...t), s = Math.max(hi - lo, 0.05); v.traceInfo = `${(hi - lo).toFixed(2)} mm rise`; v.trace = 'M' + t.map((z, i) => `${(i / 219 * 240).toFixed(1)} ${(8 + (z - lo) / s * 56).toFixed(1)}`).join('L'); }
  } else {
    v.traceName = 'Effort';
    const w = g ? g.stroke.work : src?.work, c = g ? g.stroke.count : src?.count;
    if (w != null) v.traceInfo = g?.M === drill || src?.M === drill ? `${(src.st.turns || 0).toFixed(1)} turns, work ${(w / 100).toFixed(1)}` : `${c} stroke${c === 1 ? '' : 's'}, work ${(w / 100).toFixed(1)}`;
    v.trace = 'M' + forces.map((f, i) => `${(i / 239 * 240).toFixed(1)} ${(68 - f * 62).toFixed(1)}`).join('L');
  }
  return v;
}

function step(now) {
  // 1. Input, in order. Straight pushes are joined per frame so speed is honest.
  const evs = [];
  for (const e of bus.drain()) {
    const p = evs[evs.length - 1];
    if (e.type === 'move' && e.dx != null && p?.type === 'move' && p.dx != null && p.source === e.source && doc.get().op !== 'drill') { p.dx += e.dx; p.dy += e.dy; } else evs.push({ ...e });
  }
  const ms = Math.max(1, now - (step.t || now - 16)); step.t = now;
  for (const e of evs) {
    if (e.type === 'point') { pointers.set(e.source, e.x == null ? null : e); continue; }
    if (e.type === 'orbit') { orbit(e.dx, e.dy); continue; }
    if (e.type === 'press' && !grip) startGrip(e);
    else if (e.type === 'move' && grip && e.source === grip.source) { e.ms = ms; moveGrip(e); } else if (e.type === 'release' && grip && e.source === grip.source) endGrip();
  }
  if (releasing) stepRelease(now);
  phoneHost.tick();

  const d = doc.get(), m = behaviour();
  sound.setMaterial(m);

  // 2. Every output reads the same grab.
  if (grip) {
    const g = grip, show = d.feedback.cursor && d.resistance.on;
    if (g.hit) g.hit = g.hit > 0.05 ? g.hit * 0.8 : 0;
    const pos = V(doc.find(g.id).transform.position);
    if (g.M === stretch || g.M === bend) {
      const P = g.at0.clone();
      if (g.dir) P.addScaledVector(g.M === stretch ? V(g.st.dir) : g.dir, g.x);
      g.at = scene.project(P);
    } else if (g.M === dent) g.at = scene.project(g.at0.clone().addScaledVector(g.dir, g.x));
    else if (g.M === drill) g.at = scene.project(g.at0.clone().addScaledVector(V(g.st.dir), g.x));
    // The surface itself gives a little under the touch: more where there is little behind it.
    if (show && m.dentAmp && (g.M === touch || ((g.M === stretch || g.M === bend) && g.dir))) {
      const thin = Math.min(2.5, 1 / Math.max(0.3, g.support.structure));
      const dir = g.M === touch ? g.st.hit.normal.clone().negate() : g.dir;
      const p = g.M === touch ? g.st.hit.local : scene_local(g, pos);
      const amp = m.dentAmp * g.size * thin * (g.M === touch ? 0.35 : g.force);
      scene.setDent(g.id, { point: p.toArray(), dir: dir.toArray(), amp: Math.min(amp, (g.support.thickness || g.size) * 0.4), radius: m.dentRadius * g.size });
    }
    const tool = g.tool, gap = g.stroke.gap;
    let hand = null, crank = null, lift = 0, dir = g.screen;
    if (g.M === drill) { hand = { x: g.at.x + g.handV[0], y: g.at.y + g.handV[1] }; const a = scene.screenAxis(g.at0, V(g.st.dir)); const l = Math.hypot(a.x, a.y) || 1; crank = { turn: Math.atan2(a.y / l, a.x / l) * 57.2958 - 90 }; }
    else if (g.M === file) hand = { x: g.at.x + g.handV[0], y: g.at.y + g.handV[1] };
    else if (g.M !== touch && g.dir) { lift = Math.max(0, -gap); hand = { x: g.at.x + dir.x * gap, y: g.at.y + dir.y * gap }; if (lift) hand = { x: g.at.x - dir.x * lift, y: g.at.y - dir.y * lift }; }
    if (!show) { hand = null; }
    cursor.show({ at: g.at, hand, force: show ? g.force : 0, tool, dir, lift: tool === 'hammer' || tool === 'cursor' || tool === 'pliers' ? (tool === 'hammer' ? lift : 0) : 0, taut: show && g.stroke.taut, guide: !!g.dir, crank: show ? crank : null });
    sound.update({ active: true, force: g.force * (g.M === touch ? 0.3 : 1) });
    tint.update(g.id, show && g.M !== touch ? g.force * 0.55 : 0);
    phoneBuzz.update(g.force, { op: OPS[g.op].NAME, grip: 1 });
    forces.push(g.force); forces.shift();
  } else { sound.update({ active: false, force: 0 }); tint.update(null, 0); phoneBuzz.update(0, { op: OPS[d.op].NAME, grip: 0 }); }

  // 3. Draw.
  scene.sync(d);
  const v = readout();
  if (uiDirty || grip || releasing) {
    inspector.update(d, v);
    statusbar.update(d, v, { canUndo: doc.canUndo(), canRedo: doc.canRedo() });
    uiDirty = false;
  }
  sheet(d, v, !grip || grip.M !== touch);
  scene.render();
}

/** The touch point now, in the object's own mm. */
function scene_local(g, pos) {
  const P = g.at0.clone().sub(pos);
  return P.addScaledVector(g.M === stretch ? V(g.st.dir) : g.dir, g.x);
}

/** Outline of the tool's face on the surface at a world point: a circle for the hammer and
 *  drill, a square for the file, laid in the surface's own plane. */
function footprintAt(point, normal, op, d) {
  const r = op === 'drill' ? d.drillRadius : op === 'dent' ? d.hammerFace / 2 : op === 'file' ? d.fileWidth / 2 : 0;
  if (!r) return null;
  const n = normal.clone().normalize();
  const u = new THREE.Vector3(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize(), v = n.clone().cross(u);
  const pts = [];
  if (op === 'file') for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(scene.project(point.clone().addScaledVector(u, a * r).addScaledVector(v, b * r)));
  else for (let i = 0; i < 40; i++) { const t = (i / 40) * Math.PI * 2; pts.push(scene.project(point.clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r))); }
  return pts;
}

let hoverAt = null;
canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); hoverAt = { x: e.clientX - r.left, y: e.clientY - r.top }; });
canvas.addEventListener('pointerleave', () => { hoverAt = null; });

function showFootprint() {
  const d = doc.get();
  if (!['dent', 'file', 'drill'].includes(d.op)) return cursor.footprint(null);
  if (grip && grip.M !== touch) return cursor.footprint(footprintAt(grip.at0, V(grip.st.dir).negate(), d.op, d));
  const at = grip ? null : hoverAt || pointers.current();
  const hit = at && scene.pick(at.x, at.y);
  cursor.footprint(hit ? footprintAt(hit.point, hit.normal, d.op, d) : null);
}

function frame(now) { step(now); showFootprint(); requestAnimationFrame(frame); }

// ---------- boot ----------

const restored = doc.load();
const missing = await store.restore(doc.get().objects.filter((o) => o.type === 'mesh').map((o) => o.params.meshId));
if (missing.length) { doc.live((d) => { d.objects = d.objects.filter((o) => !missing.includes(o.params.meshId)); }); toast('An uploaded file could not be found in this browser and was left out.'); }
if (!TOOLS[doc.get().tool] || !OPS[doc.get().op]) doc.setting((d) => { d.tool = 'cursor'; d.op = 'touch'; });
$('filename').value = doc.get().name;
showSwitch();
sound.setEnabled(doc.get().feedback.sound);
if (!restored || !doc.get().objects.length) create.create('cylinder');
scene.sync(doc.get());
scene.frame();
toolbar.set(doc.get().tool, doc.get().op); $('hint').textContent = HINTS[doc.get().op];

window.handsOn = { doc, bus, scene, stl, step, bring, shape, setOp, setTool, orbit, pointers, phoneHost, get grip() { return grip; }, get cam() { return cam; } };
requestAnimationFrame(frame);
