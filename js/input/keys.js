// Keyboard fallback, so every operation can be tested without a mouse lock,
// a camera or a phone. Moves go through the same bus, so resistance applies.
//
//   ArrowUp / ArrowDown     stretch the selected object from its top face, 0.5 mm of hand travel
//   ArrowLeft / ArrowRight  bend the selected object sideways at its top
//                           Shift = 2 mm, Alt = 0.1 mm of hand travel
//   Holding the key is one grip, so it is one undo step. Resistance still applies:
//   the same key press moves a rigid material less than a soft one.
//
// Shortcuts (commands, not input) are passed in by the Studio.

import * as bus from './bus.js';

const SOURCE = 'keys';
const RELEASE_AFTER_MS = 250;

function step(e) {
  if (e.shiftKey) return 2;
  if (e.altKey) return 0.1;
  return 0.5;
}

const ARROWS = {
  ArrowUp: ['stretch', 1], ArrowDown: ['stretch', -1],
  ArrowRight: ['bend', 1], ArrowLeft: ['bend', -1],
};

function typing(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function attach({ getHandle, commands = {} }) {
  let releaseTimer = null;
  let kind = null;

  function releaseSoon() {
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => bus.release(SOURCE), RELEASE_AFTER_MS);
  }

  window.addEventListener('keydown', (e) => {
    if (typing(e)) return;
    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      (e.shiftKey ? commands.redo : commands.undo)?.();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); commands.redo?.(); return; }
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); commands.save?.(); return; }
    if (mod) return;

    if (ARROWS[e.key]) {
      const [k, sign] = ARROWS[e.key];
      const handle = getHandle(k);
      if (!handle) return;
      e.preventDefault();
      if (bus.state.grip && bus.state.source !== SOURCE) return; // the mouse has it
      if (bus.state.grip && kind !== k) bus.release(SOURCE);
      if (!bus.state.grip) { bus.press(SOURCE, null, null, handle); kind = k; }
      bus.moveAlong(SOURCE, sign * step(e));
      releaseSoon();
      return;
    }

    const shortcut = {
      'Delete': commands.remove,
      'Backspace': commands.remove,
      'Escape': commands.deselect,
      'r': commands.toggleResistance,
      '1': commands.cube,
      '2': commands.sphere,
      '3': commands.cylinder,
      's': commands.stretch,
      'b': commands.bend,
      'f': commands.frame,
    }[e.key];
    if (shortcut) { e.preventDefault(); shortcut(); }
  });

  window.addEventListener('keyup', (e) => {
    if (ARROWS[e.key] && bus.state.source === SOURCE) {
      clearTimeout(releaseTimer);
      bus.release(SOURCE);
    }
  });
}
