// Keyboard fallback, so every operation can be tested without a mouse lock,
// a camera or a phone. Moves go through the same bus, so resistance applies.
//
//   Arrow keys work the current operation on the selected object, from the middle of
//   what you see of it. One press is one short stroke of hand travel (px), so effort
//   still applies: metal needs many presses.
//     Touch        all four arrows move the finger
//     Stretch      up pulls, down pushes     Bend   left / right
//     Dent, File, Drill   up works, down eases off
//   Shift = a longer stroke, Alt = a shorter one. Holding the key is one grip.
//
// Shortcuts (commands, not input) are passed in by the Studio.

import * as bus from './bus.js';

const SOURCE = 'keys';
const RELEASE_AFTER_MS = 250;

function step(e) {
  if (e.shiftKey) return 40;
  if (e.altKey) return 4;
  return 14;
}

const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] };

function typing(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function attach({ getHandle, commands = {} }) {
  let releaseTimer = null;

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
      const [x, y] = ARROWS[e.key];
      e.preventDefault();
      if (bus.state.grip && bus.state.source !== SOURCE) return; // the mouse has it
      if (!bus.state.grip) {
        const handle = getHandle();
        if (!handle) return;
        bus.press(SOURCE, handle.x, handle.y, handle);
      }
      bus.moveAlong(SOURCE, step(e), [x, y]);
      releaseSoon();
      return;
    }

    const shortcut = {
      'Delete': commands.remove,
      'Backspace': commands.remove,
      'Escape': commands.deselect,
      'r': commands.toggleResistance,
      '1': commands.cube, '2': commands.sphere, '3': commands.cylinder,
      't': () => commands.op('touch'), 's': () => commands.op('stretch'), 'b': () => commands.op('bend'),
      'h': () => commands.op('dent'), 'g': () => commands.op('file'), 'd': () => commands.op('drill'),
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
