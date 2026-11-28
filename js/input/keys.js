// Keyboard fallback, so every operation can be tested without a mouse lock,
// a camera or a phone. Moves go through the same bus, so resistance applies.
//
//   ArrowUp / ArrowDown   extrude the selected object's top face by 0.1 mm
//                         Shift = 1 mm, Alt = 0.01 mm
//   Holding the key is one grip, so it is one undo step.
//
// Shortcuts (commands, not input) are passed in by the Studio.

import * as bus from './bus.js';

const SOURCE = 'keys';
const RELEASE_AFTER_MS = 250;

function step(e) {
  if (e.shiftKey) return 1;
  if (e.altKey) return 0.01;
  return 0.1;
}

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

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const handle = getHandle();
      if (!handle) return;
      e.preventDefault();
      if (bus.state.grip && bus.state.source !== SOURCE) return; // the mouse has it
      if (!bus.state.grip) bus.press(SOURCE, null, null, handle);
      bus.moveAlong(SOURCE, (e.key === 'ArrowUp' ? 1 : -1) * step(e));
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
      'e': commands.extrude,
      'f': commands.frame,
    }[e.key];
    if (shortcut) { e.preventDefault(); shortcut(); }
  });

  window.addEventListener('keyup', (e) => {
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && bus.state.source === SOURCE) {
      clearTimeout(releaseTimer);
      bus.release(SOURCE);
    }
  });
}
