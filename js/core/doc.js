// The one document state. All geometry is in millimetres.
// Every change goes through here; the view redraws from it.

import { DEFAULT_RIGIDITY } from '../resistance/materials.js';
import { DEFAULTS as RESISTANCE } from '../resistance/resistance.js';

const STORAGE_KEY = 'hands-on-cad:doc:v3';
const OLD_KEY = 'hands-on-cad:doc:v2'; // read once, never written
const MAX_HISTORY = 200;

function blankDoc() {
  return {
    units: 'mm',
    name: 'untitled',
    material: { rigidity: DEFAULT_RIGIDITY },
    resistance: { ...RESISTANCE },
    feedback: { cursor: true, sound: true, phone: false },
    tool: 'cursor', // cursor, pliers, hammer, file, drill
    op: 'touch',
    drillRadius: 3,
    hammerFace: 5, // mm, diameter of the hammer's face
    fileWidth: 12, // mm, width of the file's cutting face
    objects: [],
    curves: [],
    selection: null,
    session: null,
    nextId: 1,
  };
}

const clone = (o) => JSON.parse(JSON.stringify(o));

// What undo restores: the model, not the settings or the selection.
const modelOf = (d) => ({ objects: d.objects, curves: d.curves, nextId: d.nextId });

let state = blankDoc();
const undoStack = [];
const redoStack = [];
const listeners = new Set();
let pending = null; // snapshot taken at begin() of a live edit, such as a drag

function emit(reason) {
  for (const fn of listeners) fn(state, reason);
}

function pushUndo(snapshot) {
  undoStack.push(snapshot);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
}

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
}

export function get() { return state; }

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A one-shot change that is recorded in undo history. */
export function change(fn, reason = 'change') {
  const before = clone(modelOf(state));
  fn(state);
  if (JSON.stringify(before) !== JSON.stringify(modelOf(state))) pushUndo(before);
  scheduleSave();
  emit(reason);
}

/** A change to settings (material, resistance, feedback) that undo does not touch. */
export function setting(fn, reason = 'setting') {
  fn(state);
  scheduleSave();
  emit(reason);
}

/** Start a live edit. Changes made with live() are recorded as one undo step at end(). */
export function begin() {
  pending = clone(modelOf(state));
}

export function live(fn, reason = 'live') {
  fn(state);
  emit(reason);
}

export function end() {
  if (!pending) return;
  if (JSON.stringify(pending) !== JSON.stringify(modelOf(state))) pushUndo(pending);
  pending = null;
  scheduleSave();
  emit('end');
}

export function undo() {
  if (pending || !undoStack.length) return false;
  redoStack.push(clone(modelOf(state)));
  Object.assign(state, undoStack.pop());
  scheduleSave();
  emit('undo');
  return true;
}

export function redo() {
  if (pending || !redoStack.length) return false;
  undoStack.push(clone(modelOf(state)));
  Object.assign(state, redoStack.pop());
  scheduleSave();
  emit('redo');
  return true;
}

export function canUndo() { return undoStack.length > 0; }
export function canRedo() { return redoStack.length > 0; }

export function newId() {
  return 'o' + state.nextId++;
}

export function find(id) {
  return state.objects.find((o) => o.id === id) || null;
}

export function selected() {
  return state.selection ? find(state.selection) : null;
}

export function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) { /* storage full or blocked: keep working */ }
}

export function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(OLD_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (saved.units !== 'mm') return false;
    state = { ...blankDoc(), ...saved };
    emit('load');
    return true;
  } catch (e) {
    return false;
  }
}

export function reset() {
  pushUndo(clone(modelOf(state)));
  const { name, material, resistance, feedback, tool, op, drillRadius, hammerFace, fileWidth } = state;
  const keep = { name, material, resistance, feedback, tool, op, drillRadius, hammerFace, fileWidth };
  state = { ...blankDoc(), ...keep };
  scheduleSave();
  emit('reset');
}
