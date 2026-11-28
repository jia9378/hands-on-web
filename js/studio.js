// Boots the Studio and runs the frame loop:
//   input bus -> operation -> resistance -> outputs, once per frame.
// Operations never talk to inputs or outputs directly; this loop passes moves in
// and hands the one resistance value r to every output.

import * as THREE from 'three';
import * as doc from './core/doc.js';
import { createScene, topOf } from './core/scene.js';
import * as stl from './core/export.js';
import * as bus from './input/bus.js';
import * as mouse from './input/mouse.js';
import * as keys from './input/keys.js';
import * as resistance from './resistance/resistance.js';
import { MATERIALS } from './resistance/materials.js';
import * as create from './ops/create.js';
import * as extrude from './ops/extrude.js';
import { createCursor } from './output/cursor.js';
import * as sound from './output/sound.js';
import * as tint from './output/tint.js';
import * as phoneBuzz from './output/phone-buzz.js';
import { createToolbar } from './ui/toolbar.js';
import { createInspector } from './ui/inspector.js';
import { createStatusbar } from './ui/statusbar.js';

const UP = new THREE.Vector3(0, 1, 0);
const INPUT_NAMES = { mouse: 'Mouse', keys: 'Keys', webcam: 'Webcam', phone: 'Phone' };

const $ = (id) => document.getElementById(id);
const viewportEl = $('viewport');

// ---------- view ----------

const scene = createScene(viewportEl);
const canvas = scene.renderer.domElement;
tint.attach(scene);
const cursor = createCursor({ cursorEl: $('vcursor'), ghostEl: $('vghost'), tetherEl: $('vtether') });

let tool = 'extrude';
let grip = null; // the grip in progress: handle, source, cursor and hand positions, r
let live = {};   // what the inspector and status bar show this frame
let uiDirty = true;

// ---------- picking: which handle is under a screen point ----------

bus.setPicker((x, y) => {
  if (tool !== 'extrude') return null;
  const hit = scene.pick(x, y);
  if (!hit || hit.face !== 'top') return null;
  const obj = doc.find(hit.id);
  if (!extrude.canExtrude(obj)) return null;
  return { id: obj.id, op: 'extrude', face: 'top' };
});

const mouseInput = mouse.attach(viewportEl, canvas, {
  onHover: (handle) => { scene.controls.enabled = !handle; },
});

keys.attach({
  getHandle: () => {
    const obj = doc.selected();
    return tool === 'extrude' && extrude.canExtrude(obj) ? { id: obj.id, op: 'extrude', face: 'top' } : null;
  },
  commands: {
    undo: () => { if (doc.undo()) uiDirty = true; },
    redo: () => { if (doc.redo()) uiDirty = true; },
    save: () => { doc.save(); statusbar.saved('Saved in this browser'); },
    remove: () => { const o = doc.selected(); if (o && !grip) create.remove(o.id); },
    deselect: () => { if (!grip) doc.setting((d) => { d.selection = null; }); },
    toggleResistance: () => setResistance(!doc.get().resistance.on),
    cube: () => make('cube'),
    sphere: () => make('sphere'),
    cylinder: () => make('cylinder'),
    extrude: () => setTool(tool === 'extrude' ? null : 'extrude'),
    frame: () => scene.frame(doc.get()),
  },
});

// Audio may only start after a user gesture.
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => sound.unlock(), { capture: true });
}

// Click (without dragging) on an object selects it; on empty space clears the selection.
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

// ---------- the grip: one operation from press to release ----------

function startGrip(ev) {
  const obj = doc.find(ev.handle.id);
  if (!obj) return;
  scene.controls.enabled = false;
  doc.begin();
  doc.setting((d) => { d.selection = obj.id; }, 'select');
  const at = ev.x != null ? { x: ev.x, y: ev.y } : null;
  grip = {
    handle: ev.handle,
    source: ev.source,
    from: extrude.value(obj),
    dir: 0,
    r: 0,
    atLimit: false,
    cursor: at && { ...at },
    hand: at && { ...at },
  };
  if (at) cursor.show(at.x, at.y);
}

function clampToView(p) {
  p.x = Math.min(viewportEl.clientWidth - 2, Math.max(2, p.x));
  p.y = Math.min(viewportEl.clientHeight - 2, Math.max(2, p.y));
}

function moveGrip(ev) {
  const d = doc.get();
  const obj = doc.find(grip.handle.id);
  if (!obj) return;
  const settings = d.resistance;

  // 1. The raw move, in mm along the face normal.
  let rawMm, axis = null, perp = { x: 0, y: 0 };
  if (ev.along != null) {
    rawMm = ev.along;
  } else {
    axis = scene.screenAxis(topOf(obj), UP); // px travelled by a 1 mm move
    const len2 = axis.x * axis.x + axis.y * axis.y;
    if (len2 < 0.25) {
      // Looking straight down the normal: fall back to vertical mouse travel.
      rawMm = -ev.dy * 0.05;
      axis = null;
    } else {
      rawMm = (ev.dx * axis.x + ev.dy * axis.y) / len2;
      perp = { x: ev.dx - axis.x * rawMm, y: ev.dy - axis.y * rawMm };
    }
  }
  if (rawMm === 0) return;

  // 2–4. Measure the distance to the limit before the move, turn it into r, scale
  // the move and apply it. A fast flick is split into small steps so it cannot
  // jump over the warning band in one go.
  const dir = Math.sign(rawMm);
  const STEP = Math.max(0.01, settings.band / 20);
  const steps = Math.min(400, Math.ceil(Math.abs(rawMm) / STEP));
  let r = 0, k = 1;
  const result = { applied: 0, atLimit: false };
  doc.live((state) => {
    const o = state.objects.find((x) => x.id === obj.id);
    for (let i = 0; i < steps; i++) {
      r = resistance.compute(extrude.distance(o, state.material, dir), settings);
      k = resistance.factor(r, settings);
      const step = extrude.apply(o, state.material, (rawMm / steps) * k);
      result.applied += step.applied;
      result.atLimit = step.atLimit;
      if (step.atLimit) break;
    }
  });
  // The share of the hand's move that reached the form, for the cursor's sideways part.
  k = rawMm ? Math.max(0, Math.min(1, result.applied / rawMm)) : k;
  if (!settings.on) k = 1;

  if (result.atLimit && !grip.atLimit) sound.tick();
  grip.dir = dir;
  grip.atLimit = result.atLimit;
  grip.r = settings.on ? r : 0;

  // 5. The virtual cursor moves by what was applied; the hand by what was asked.
  if (grip.cursor) {
    grip.hand.x += ev.dx; grip.hand.y += ev.dy;
    clampToView(grip.hand);
    if (d.feedback.cursor && settings.on) {
      if (axis) {
        grip.cursor.x += perp.x * k + axis.x * result.applied;
        grip.cursor.y += perp.y * k + axis.y * result.applied;
      } else {
        grip.cursor.x += ev.dx * k;
        grip.cursor.y += ev.dy * k;
      }
    } else {
      grip.cursor.x += ev.dx;
      grip.cursor.y += ev.dy;
    }
    clampToView(grip.cursor);
  }
}

function endGrip() {
  const obj = doc.find(grip.handle.id);
  if (obj) doc.live((state) => extrude.record(state.objects.find((x) => x.id === obj.id), grip.from));
  doc.end();
  grip = null;
  cursor.hide();
  sound.silence();
  scene.controls.enabled = true;
  mouseInput.clearHover();
  uiDirty = true;
}

// ---------- commands ----------

function make(type) {
  if (grip) return;
  create.create(type);
  if (doc.get().objects.length === 1) scene.frame(doc.get());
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
  const obj = doc.selected();
  let text = 'Create a solid from the toolbar. Drag to orbit, right-drag to pan, scroll to zoom.';
  if (doc.get().objects.length) text = 'Click an object to select it. Drag empty space to orbit.';
  if (tool === 'extrude' && doc.get().objects.some(extrude.canExtrude)) {
    text = 'Drag the top face of a cylinder or cube to extrude. ↑ ↓ keys extrude the selected one.';
  }
  if (obj && !extrude.canExtrude(obj) && tool === 'extrude') text = 'A sphere has no flat face to extrude.';
  $('hint').textContent = text;
}

// ---------- UI ----------

const toolbar = createToolbar($('toolbar'), {
  onCreate: make,
  onTool: (id) => setTool(tool === id ? null : id),
});

const inspector = createInspector($('inspector'), {
  onMaterial: (id) => doc.setting((d) => { d.material = { ...MATERIALS[id] }; }, 'material'),
  onResistance: (key, v) => doc.setting((d) => { d.resistance[key] = v; }, 'resistance'),
  onFeedback: (key, on) => {
    doc.setting((d) => { d.feedback[key] = on; }, 'feedback');
    if (key === 'sound') sound.setEnabled(on);
  },
  onParam: (id, key, v) => create.setParam(id, key, v),
});

const statusbar = createStatusbar($('statusbar'), {
  onUndo: () => { doc.undo(); },
  onRedo: () => { doc.redo(); },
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
  if (reason === 'create' || reason === 'remove' || reason === 'select' || reason === 'undo' || reason === 'redo') hint();
});

// ---------- the frame loop ----------

function computeLive() {
  const d = doc.get();
  const obj = grip ? doc.find(grip.handle.id) : doc.selected();
  const out = { op: null, value: NaN, limit: NaN, limitName: '', r: 0, atLimit: false, input: INPUT_NAMES[bus.state.active] };
  if (grip) out.input = INPUT_NAMES[grip.source];
  if (!obj) return out;

  if (extrude.canExtrude(obj) && tool === 'extrude') {
    const dir = grip ? grip.dir : 0;
    const { min, max } = extrude.limits(d.material);
    const h = extrude.value(obj);
    // Heading for (or nearest to) which limit?
    // Idle, show the maximum (the usual extrude target) unless the minimum is the near one.
    const towardMin = dir < 0 || (dir === 0 && h - min < max - h && h - min < d.resistance.band);
    out.op = grip ? 'Extrude' : 'Extrude (ready)';
    out.value = h;
    out.limit = towardMin ? min : max;
    out.limitName = towardMin ? 'min height' : 'max height';
    out.r = grip ? grip.r : resistance.felt(resistance.compute(extrude.distance(obj, d.material, 0), d.resistance), d.resistance);
    out.atLimit = grip ? grip.atLimit : (h <= min + 1e-6 || h >= max - 1e-6);
    out.limitHeight = towardMin ? min : max;
  } else {
    out.op = 'Selected';
  }
  return out;
}

let lastSig = '';
function frame() {
  // 1. Read input, in order.
  for (const ev of bus.drain()) {
    if (ev.type === 'press' && !grip) startGrip(ev);
    else if (ev.type === 'move' && grip && ev.source === grip.source) moveGrip(ev);
    else if (ev.type === 'release' && grip && ev.source === grip.source) endGrip();
  }

  // 2. Redraw the model from the document.
  const d = doc.get();
  scene.sync(d);

  // 3. Feed back: every output reads the same r.
  live = computeLive();
  const obj = grip ? doc.find(grip.handle.id) : doc.selected();
  const felt = live.r;
  sound.update(felt, !!grip);
  tint.update(obj ? obj.id : null, felt);
  phoneBuzz.update(felt);
  if (grip && grip.cursor) {
    cursor.update({ cursor: grip.cursor, hand: grip.hand, r: felt, atLimit: grip.atLimit, showGhost: d.feedback.cursor });
  }
  scene.showLimit(obj && Number.isFinite(live.limitHeight) ? obj : null, live.limitHeight);

  // 4. UI, only when something changed.
  const sig = JSON.stringify(live) + uiDirty;
  if (uiDirty || sig !== lastSig) {
    inspector.update(d, live);
    statusbar.update(d, live, { canUndo: doc.canUndo(), canRedo: doc.canRedo() });
    lastSig = sig;
    uiDirty = false;
  }

  scene.render();
  requestAnimationFrame(frame);
}

// ---------- boot ----------

const restored = doc.load();
const d0 = doc.get();
$('filename').value = d0.name;
setResistance(d0.resistance.on);
sound.setEnabled(d0.feedback.sound);
if (!restored || d0.objects.length === 0) create.create('cylinder'); // start with a ring to try
scene.sync(doc.get());
scene.frame(doc.get());
setTool('extrude');

// For testing from the console.
window.handsOn = { doc, bus, scene, resistance, stl };

requestAnimationFrame(frame);
