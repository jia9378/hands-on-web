// Boots the Studio and runs the frame loop:
//   input bus -> operation -> resistance -> outputs, once per frame.
// Operations never talk to inputs or outputs directly; this loop passes moves in
// and hands the same resistance r and force to every output.
//
// How a grab feels (see docs/mouse-feel.md for the reasons):
//  1. Touch: you grab a point on the surface. Where you touch and which way you
//     push decide what happens: push or pull a face to stretch, push sideways to bend.
//  2. Hold: a rigid material does not give at first. The surface dents a little
//     under the cursor and the spring between cursor and hand tightens.
//  3. Yield: once you push past the yield point it gives, with a crack.
//  4. Flow: it moves, but less than your hand (control/display gain < 1), and
//     less and less the further the shape is from how it was made.
//  5. Release: the dent recovers and a rigid material springs back a little.

import * as THREE from 'three';
import * as doc from './core/doc.js';
import { createScene } from './core/scene.js';
import { buildGeometry } from './core/geometry.js';
import * as stl from './core/export.js';
import * as bus from './input/bus.js';
import * as mouse from './input/mouse.js';
import * as keys from './input/keys.js';
import * as resistance from './resistance/resistance.js';
import { stopFor } from './resistance/materials.js';
import * as create from './ops/create.js';
import * as stretch from './ops/stretch.js';
import * as bend from './ops/bend.js';
import { createCursor } from './output/cursor.js';
import * as sound from './output/sound.js';
import * as tint from './output/tint.js';
import * as phoneBuzz from './output/phone-buzz.js';
import { createToolbar } from './ui/toolbar.js';
import { createInspector } from './ui/inspector.js';
import { createStatusbar } from './ui/statusbar.js';

const OPS = { stretch, bend };
const INPUT_NAMES = { mouse: 'Mouse', keys: 'Keys', webcam: 'Webcam', phone: 'Phone' };
const ELASTIC_GIVE = 0.25;   // share of the hand's move shown as elastic give before yield
const RELEASE_MS = 260;      // dent recovery and springback animation
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

const $ = (id) => document.getElementById(id);
const viewportEl = $('viewport');

// ---------- view ----------

const scene = createScene(viewportEl);
const canvas = scene.renderer.domElement;
tint.attach(scene);
const cursor = createCursor({ cursorEl: $('vcursor'), ghostEl: $('vghost'), springEl: $('vspring') });

let tool = 'stretch';
let grip = null;       // the grab in progress
let releasing = null;  // the springback animation after a grab
let uiDirty = true;

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const len2 = (v) => Math.hypot(v[0], v[1]);

function material() {
  return resistance.behaviour(doc.get().material.rigidity, doc.get().resistance);
}

function sizeOf(obj) {
  const g = buildGeometry(obj);
  const s = g.boundingBox.getSize(new THREE.Vector3());
  g.dispose();
  return Math.max(s.x, s.y, s.z);
}

// ---------- picking: which handle is under a screen point ----------

bus.setPicker((x, y) => {
  if (!OPS[tool]) return null;
  const hit = scene.pick(x, y);
  if (!hit) return null;
  const obj = doc.find(hit.id);
  if (!obj) return null;
  const pos = v3(obj.transform.position);
  return {
    id: obj.id, op: tool,
    point: hit.point.clone().sub(pos).toArray(), // local mm
    normal: hit.normal.toArray(),
  };
});

const mouseInput = mouse.attach(viewportEl, canvas, {
  onHover: (handle) => { scene.controls.enabled = !handle; },
});

keys.attach({
  getHandle: (kind) => {
    const obj = doc.selected();
    if (!obj) return null;
    const g = buildGeometry(obj);
    const top = g.boundingBox.max.y;
    const c = g.boundingBox.getCenter(new THREE.Vector3());
    g.dispose();
    return { id: obj.id, op: kind, point: [c.x, top, c.z], normal: [0, 1, 0] };
  },
  commands: {
    undo: () => { if (!grip && doc.undo()) uiDirty = true; },
    redo: () => { if (!grip && doc.redo()) uiDirty = true; },
    save: () => { doc.save(); statusbar.saved('Saved in this browser'); },
    remove: () => { const o = doc.selected(); if (o && !grip) create.remove(o.id); },
    deselect: () => { if (!grip) doc.setting((d) => { d.selection = null; }, 'select'); },
    toggleResistance: () => setResistance(!doc.get().resistance.on),
    cube: () => make('cube'),
    sphere: () => make('sphere'),
    cylinder: () => make('cylinder'),
    stretch: () => setTool('stretch'),
    bend: () => setTool('bend'),
    frame: () => scene.frame(),
  },
});

// Audio may only start after a user gesture.
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => sound.unlock(), { capture: true });
}

// A click on empty space clears the selection (a click on an object is a grab, which selects it).
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || grip) return;
  const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
  downAt = null;
  if (moved > 4) return;
  const rect = canvas.getBoundingClientRect();
  const hit = scene.pick(e.clientX - rect.left, e.clientY - rect.top);
  doc.setting((d) => { d.selection = hit ? hit.id : null; }, 'select');
});

// ---------- the grab: one operation from press to release ----------

function startGrip(ev) {
  if (releasing) finishRelease();
  const obj = doc.find(ev.handle.id);
  const M = OPS[ev.handle.op];
  if (!obj || !M) return;
  scene.controls.enabled = false;
  doc.begin();
  doc.setting((d) => { d.selection = obj.id; }, 'select');

  const st = M.begin(obj, ev.handle.point, ev.handle.normal);
  doc.live((state) => state.objects.find((o) => o.id === obj.id).ops.push(st.op));
  const size = sizeOf(obj);
  const m = material();
  const at = ev.x != null ? { x: ev.x, y: ev.y } : null;

  grip = {
    id: obj.id, M, st, size, source: ev.source,
    yieldAt: m.yieldFrac * size,      // hand travel (mm) before the material gives
    yielded: m.yieldFrac === 0,
    u: [0, 0],                        // hand travel since the grab, mm
    elastic: [0, 0], plastic: [0, 0], // give before yield, and the permanent change
    r: 0, force: 0, moving: 0, flow: 0,
    lastStep: M === stretch ? [1, 0] : [1, 0],
    cursor: at && { ...at },
    hand: at && { ...at },
  };
  if (at) cursor.show(at.x, at.y);
  sound.touch();
}

function clampToView(p) {
  p.x = Math.min(viewportEl.clientWidth - 2, Math.max(2, p.x));
  p.y = Math.min(viewportEl.clientHeight - 2, Math.max(2, p.y));
}

/** The touch point now, in world mm, without the dent. */
function touchWorld() {
  const obj = doc.find(grip.id);
  return v3(grip.M.touchPoint(grip.st)).add(v3(obj.transform.position));
}

/** Turn a screen move (px) into the hand's move in mm, in the op's own terms. */
function handMove(ev) {
  if (ev.along != null) return [ev.along, 0];
  const P = touchWorld();
  if (grip.M === stretch) {
    const a = scene.screenAxis(P, v3(grip.st.n));
    const l2 = a.x * a.x + a.y * a.y;
    if (l2 < 0.25) return [-ev.dy * grip.size / 300, 0]; // looking straight down the normal
    return [(ev.dx * a.x + ev.dy * a.y) / l2, 0];
  }
  // Bend: solve the screen move for a move across the floor plane (x, z).
  const ax = scene.screenAxis(P, X), az = scene.screenAxis(P, Z);
  const det = ax.x * az.y - az.x * ax.y;
  if (Math.abs(det) > 0.05 * Math.hypot(ax.x, ax.y) * Math.hypot(az.x, az.y)) {
    return [(ev.dx * az.y - az.x * ev.dy) / det, (ax.x * ev.dy - ev.dx * ax.y) / det];
  }
  // Seen edge-on: move along the camera's right, flattened onto the floor.
  const right = new THREE.Vector3().setFromMatrixColumn(scene.camera.matrixWorld, 0).setY(0).normalize();
  const ar = scene.screenAxis(P, right);
  const s = (ev.dx * ar.x + ev.dy * ar.y) / Math.max(1e-6, ar.x * ar.x + ar.y * ar.y);
  return [right.x * s, right.z * s];
}

function moveGrip(ev) {
  const d = doc.get();
  const { M, st } = grip;
  const raw = handMove(ev);
  if (!raw[0] && !raw[1]) return;
  const before = M.value(st).slice();
  grip.u = [grip.u[0] + raw[0], grip.u[1] + raw[1]];
  grip.moving = 1;
  let rest = raw;

  // Hold: below the yield point the material only gives elastically.
  if (!grip.yielded) {
    const ul = len2(grip.u);
    if (ul < grip.yieldAt) {
      grip.elastic = [grip.u[0] * ELASTIC_GIVE, grip.u[1] * ELASTIC_GIVE];
      doc.live(() => M.set(st, grip.elastic));
      grip.r = resistance.fromGain(ELASTIC_GIVE) * (d.resistance.on ? 1 : 0);
      grip.lastStep = raw;
      afterMove(ev, before, raw);
      return;
    }
    // Yield: it gives, with a crack. The part of the move past the yield point flows.
    grip.yielded = true;
    sound.yieldCrack();
    const unit = [grip.u[0] / ul, grip.u[1] / ul];
    grip.elastic = [unit[0] * grip.yieldAt * ELASTIC_GIVE, unit[1] * grip.yieldAt * ELASTIC_GIVE];
    const over = ul - grip.yieldAt;
    rest = [unit[0] * over, unit[1] * over];
  }

  // Flow: small steps, each scaled by the gain for the shape as it is at that moment.
  const steps = Math.min(200, Math.max(1, Math.ceil(len2(rest) / (grip.size * 0.004))));
  const stepV = [rest[0] / steps, rest[1] / steps];
  let g = 1;
  doc.live(() => {
    for (let i = 0; i < steps; i++) {
      g = resistance.gain({
        strain: M.strain(st), away: M.away(st, stepV),
        rigidity: d.material.rigidity, lever: M.lever(st),
      }, d.resistance);
      const want = [grip.elastic[0] + grip.plastic[0] + stepV[0] * g, grip.elastic[1] + grip.plastic[1] + stepV[1] * g];
      const got = M.set(st, want); // the op may refuse to pass through itself
      grip.plastic = [got[0] - grip.elastic[0], got[1] - grip.elastic[1]];
    }
  });
  grip.r = resistance.fromGain(g);
  grip.lastStep = raw;
  afterMove(ev, before, raw);
}

function afterMove(ev, before, raw) {
  const now = grip.M.value(grip.st);
  grip.flow += Math.hypot(now[0] - before[0], now[1] - before[1]);
  // The hand moves by what it asked for; the cursor stays on the touch point (drawn each frame).
  if (grip.hand && ev.dx != null) {
    grip.hand.x += ev.dx; grip.hand.y += ev.dy;
    clampToView(grip.hand);
  }
}

function endGrip() {
  const g = grip;
  grip = null;
  cursor.hide();
  sound.silence();
  scene.setForce(null);
  mouseInput.clearHover();
  scene.controls.enabled = true;

  const m = material();
  const from = g.M.value(g.st).slice();
  const final = g.yielded
    ? [g.plastic[0] * (1 - m.springback), g.plastic[1] * (1 - m.springback)]
    : [0, 0];
  const back = Math.hypot(from[0] - final[0], from[1] - final[1]);
  if (back > g.size * 0.002) sound.springBack(Math.min(1, (back / g.size) * 20));
  releasing = { g, from, final, t0: performance.now(), dent: g.dent };
  uiDirty = true;
}

/** Ease the dent out and let the material spring back, then commit the grab. */
function stepRelease(now) {
  const { g, from, final, t0 } = releasing;
  const k = Math.min(1, (now - t0) / RELEASE_MS);
  const e = 1 - Math.pow(1 - k, 3);
  doc.live(() => g.M.set(g.st, [from[0] + (final[0] - from[0]) * e, from[1] + (final[1] - from[1]) * e]));
  scene.setDent(g.id, releasing.dent && k < 1 ? { ...releasing.dent, amp: releasing.dent.amp * (1 - e) } : null);
  if (k >= 1) finishRelease();
}

function finishRelease() {
  const { g, final } = releasing;
  releasing = null;
  doc.live((state) => {
    const o = state.objects.find((x) => x.id === g.id);
    if (!o) return;
    g.M.set(g.st, final);
    if (Math.hypot(final[0], final[1]) < g.size * 1e-4) o.ops = o.ops.filter((op) => op !== g.st.op);
  });
  scene.setDent(g.id, null);
  doc.end();
  uiDirty = true;
}

// ---------- commands ----------

function make(type) {
  if (grip) return;
  create.create(type);
  scene.sync(doc.get());
  scene.frame();
}

function setTool(id) {
  tool = id;
  toolbar.setTool(id);
  hint();
}

function setResistance(on) {
  doc.setting((d) => { d.resistance.on = on; }, 'resistance');
  const sw = $('resistance-switch');
  sw.classList.toggle('on', on);
  sw.setAttribute('aria-checked', String(on));
  sw.querySelector('.state').textContent = on ? 'On' : 'Off';
}

function hint() {
  let text = 'Create a solid from the toolbar.';
  if (doc.get().objects.length) {
    if (tool === 'stretch') text = 'Stretch: grab any face and pull it out or push it in. Drag empty space or Alt-drag to orbit.';
    else if (tool === 'bend') text = 'Bend: grab the side and push it sideways. Near the top bends easily, near the base is hard.';
    else text = 'Pick Stretch or Bend, then grab the object. Drag to orbit.';
  }
  $('hint').textContent = text;
}

// ---------- UI ----------

const toolbar = createToolbar($('toolbar'), {
  onCreate: make,
  onTool: (id) => setTool(tool === id ? null : id),
});

const inspector = createInspector($('inspector'), {
  onRigidity: (v) => doc.setting((d) => { d.material.rigidity = v; }, 'material'),
  onResistance: (key, v) => doc.setting((d) => { d.resistance[key] = v; }, 'resistance'),
  onFeedback: (key, on) => {
    doc.setting((d) => { d.feedback[key] = on; }, 'feedback');
    if (key === 'sound') sound.setEnabled(on);
  },
  onParam: (id, key, v) => create.setParam(id, key, v),
  onResetShape: (id) => create.resetShape(id),
});

const statusbar = createStatusbar($('statusbar'), {
  onUndo: () => { if (!grip) doc.undo(); },
  onRedo: () => { if (!grip) doc.redo(); },
  onExport: () => stl.download(doc.get()),
});

$('resistance-switch').addEventListener('click', () => setResistance(!doc.get().resistance.on));
$('resistance-switch').addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setResistance(!doc.get().resistance.on); }
});
$('filename').addEventListener('input', (e) => doc.setting((d) => { d.name = e.target.value; }, 'name'));

let savedTimer = null;
doc.subscribe((d, reason) => {
  uiDirty = true;
  if (reason !== 'live' && reason !== 'select') {
    statusbar.saved('Saved in this browser');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => statusbar.saved(''), 2000);
  }
  if (reason === 'create' || reason === 'remove' || reason === 'undo' || reason === 'redo') hint();
});

// ---------- the frame loop ----------

function computeLive() {
  const d = doc.get();
  const out = {
    op: null, part: null, value: null, unit: '', sub: '', r: 0, phase: '',
    material: stopFor(d.material.rigidity).name,
    input: INPUT_NAMES[grip ? grip.source : bus.state.active],
  };
  const g = grip || (releasing && releasing.g);
  if (g) {
    Object.assign(out, g.M.describe(g.st));
    out.r = grip ? grip.r : 0;
    if (!d.resistance.on) out.phase = 'Resistance off: plain CAD';
    else if (!grip) out.phase = 'Released';
    else if (!grip.yielded) out.phase = 'Holding: push past the yield point';
    else out.phase = grip.moving ? 'Giving way' : 'Held';
    return out;
  }
  const obj = doc.selected();
  if (obj && OPS[tool]) {
    out.op = `${OPS[tool].NAME} (ready)`;
    out.sub = tool === 'stretch' ? 'Grab any face: pull out to stretch, push in to compress.' : 'Grab the side and push it sideways.';
  } else if (obj) out.op = 'Selected';
  return out;
}

let lastSig = '';
let lastT = performance.now();
function frame(now) {
  step(now);
  requestAnimationFrame(frame);
}

/** One frame of the loop. Exposed for tests, which can drive it without a visible page. */
function step(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;

  // 1. Read input, in order.
  for (const ev of bus.drain()) {
    if (ev.type === 'press' && !grip) startGrip(ev);
    else if (ev.type === 'move' && grip && ev.source === grip.source) moveGrip(ev);
    else if (ev.type === 'release' && grip && ev.source === grip.source) endGrip();
  }
  if (releasing) stepRelease(now);

  const d = doc.get();
  const m = material();
  sound.setMaterial(m);

  // 2. Feed back: force, dent, arrow, cursor, sound and tint all read the same grab.
  if (grip) {
    const obj = doc.find(grip.id);
    const holding = !grip.yielded;
    const target = !d.resistance.on ? 0
      : holding ? Math.min(1, len2(grip.u) / Math.max(1e-6, grip.yieldAt))
      : grip.moving ? 0.25 + 0.75 * grip.r : 0.6 * grip.r;
    grip.force += (target - grip.force) * Math.min(1, dt * 14);
    grip.moving = Math.max(0, grip.moving - dt * 8);

    const dirLocal = grip.M.forceDir(grip.st, grip.lastStep);
    const tp = grip.M.touchPoint(grip.st);
    const show = d.feedback.cursor && d.resistance.on;
    grip.dent = show && m.dentAmp > 0 ? {
      point: tp, dir: dirLocal,
      amp: m.dentAmp * grip.size * grip.force,
      radius: m.dentRadius * grip.size,
    } : null;
    scene.setDent(grip.id, grip.dent);

    const pos = v3(obj.transform.position);
    const P = v3(tp).add(pos);
    if (grip.dent) P.addScaledVector(v3(dirLocal), grip.dent.amp);
    const dirW = v3(dirLocal);
    if (show && grip.force > 0.02) {
      const L = grip.size * (0.15 + 0.35 * grip.force);
      // A push comes from outside the surface; a pull leads away from it.
      const pushing = grip.M === stretch ? grip.lastStep[0] < 0 : true;
      scene.setForce(pushing ? P.clone().addScaledVector(dirW, -L) : P, dirW, L);
    } else scene.setForce(null);

    if (grip.cursor) {
      const c = scene.project(P);
      if (d.feedback.cursor && d.resistance.on) { grip.cursor.x = c.x; grip.cursor.y = c.y; }
      else { grip.cursor.x = grip.hand.x; grip.cursor.y = grip.hand.y; }
      clampToView(grip.cursor);
      const sd = scene.screenAxis(P, dirW);
      const sl = Math.hypot(sd.x, sd.y) || 1;
      cursor.update({
        cursor: grip.cursor, hand: grip.hand, force: show ? grip.force : 0,
        dir: { x: sd.x / sl, y: sd.y / sl }, holding: show && holding,
        showSpring: show,
      });
    }

    sound.update({ active: true, force: d.resistance.on ? grip.force : 0.15 });
    if (grip.flow > 0) sound.flow((grip.flow / grip.size) * 25);
    grip.flow = 0;
    tint.update(grip.id, show ? grip.force * 0.8 : 0);
    phoneBuzz.update(grip.r);
  } else {
    sound.update({ active: false, force: 0 });
    tint.update(null, 0);
  }

  // 3. Redraw the model from the document.
  scene.sync(d);

  // 4. UI, only when something changed.
  const live = computeLive();
  const sig = JSON.stringify(live);
  if (uiDirty || sig !== lastSig) {
    inspector.update(d, live);
    statusbar.update(d, live, { canUndo: doc.canUndo(), canRedo: doc.canRedo() });
    lastSig = sig;
    uiDirty = false;
  }

  scene.render();
}

// ---------- boot ----------

const restored = doc.load();
const d0 = doc.get();
$('filename').value = d0.name;
setResistance(d0.resistance.on);
sound.setEnabled(d0.feedback.sound);
if (!restored || d0.objects.length === 0) create.create('cube'); // something to push on
scene.sync(doc.get());
scene.frame();
setTool('stretch');

// For testing from the console.
window.handsOn = { doc, bus, scene, resistance, stl, step, get grip() { return grip; } };

requestAnimationFrame(frame);
