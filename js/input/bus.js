// The input bus: one place every input writes to.
//
// Inputs (mouse, keys, later webcam, phone, hardware) only write events here.
// The Studio's frame loop drains the queue once per frame, in order.
//
// Event shapes:
//   { type: 'press',   source, x, y, handle }   grip starts on a handle
//   { type: 'move',    source, dx, dy }         screen-space move in px
//   { type: 'move',    source, along }          move already along the handle, in mm (keys)
//   { type: 'release', source }                 grip ends
//   { type: 'orbit',   source, dx, dy }         turn the view (open palm, or a grip on empty space)
//   { type: 'point',   source, x, y | null }    where a hand or phone is aiming, before it grips

let queue = [];
let picker = () => null;

export const state = {
  grip: false,
  source: null,
  active: 'mouse', // the input the user switched to in the top bar
};

/** The Studio sets this: given a screen point, return a handle under it or null. */
export function setPicker(fn) { picker = fn; }

/** Inputs call this synchronously (inside the user gesture) to see if a grip would land on a handle. */
export function pick(x, y, source) { return picker(x, y, source); }

export function press(source, x, y, handle) {
  state.grip = true;
  state.source = source;
  queue.push({ type: 'press', source, x, y, handle });
}

export function move(source, dx, dy) {
  queue.push({ type: 'move', source, dx, dy });
}

export function moveAlong(source, along, kind) {
  queue.push({ type: 'move', source, along, kind });
}

export function release(source) {
  if (!state.grip || state.source !== source) return;
  state.grip = false;
  state.source = null;
  queue.push({ type: 'release', source });
}

export function orbit(source, dx, dy) {
  queue.push({ type: 'orbit', source, dx, dy });
}

export function point(source, p) {
  queue.push({ type: 'point', source, x: p ? p.x : null, y: p ? p.y : null });
}

/** Drain everything written since the last frame. */
export function drain() {
  const out = queue;
  queue = [];
  return out;
}
