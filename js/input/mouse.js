// Mouse or trackpad: the base input.
// Pressing on a handle locks the pointer. While locked, movementX/Y go to the bus
// and the real cursor is hidden; the Studio draws a virtual cursor instead.
// Release or Esc ends the grip. If pointer lock is refused, the pointer is captured
// and hidden instead, so the drag still works.

import * as bus from './bus.js';

const SOURCE = 'mouse';

export function attach(viewportEl, canvas, { onHover = () => {} } = {}) {
  let gripping = false;
  let locked = false;
  let hovering = null;

  function setHover(handle) {
    const was = !!hovering;
    hovering = handle;
    viewportEl.classList.toggle('grab', !!handle);
    if (was !== !!handle) onHover(handle);
  }

  function localXY(e) {
    const rect = canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  canvas.addEventListener('pointermove', (e) => {
    if (gripping || bus.state.active !== SOURCE) return;
    if (e.altKey) { setHover(null); return; } // Alt-drag always orbits
    const [x, y] = localXY(e);
    setHover(bus.pick(x, y, SOURCE));
  });

  canvas.addEventListener('pointerleave', () => { if (!gripping) setHover(null); });

  function capture(id) {
    if (!gripping) return;
    try { canvas.setPointerCapture(id); } catch (err) { /* already released */ }
  }

  // Capture phase on the viewport so this runs before the orbit controls on the canvas.
  viewportEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.altKey || bus.state.active !== SOURCE || bus.state.grip) return;
    const [x, y] = localXY(e);
    const handle = bus.pick(x, y, SOURCE);
    if (!handle) return;
    e.stopPropagation();
    e.preventDefault();
    gripping = true;
    viewportEl.classList.add('dragging');
    bus.press(SOURCE, x, y, handle);
    try {
      const p = canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) {
        p.catch(() => {
          // Some browsers refuse unadjusted movement; try plain lock, then fall back to capture.
          const p2 = canvas.requestPointerLock();
          if (p2 && p2.catch) p2.catch(() => capture(e.pointerId));
        });
      }
    } catch (err) {
      capture(e.pointerId);
    }
  }, { capture: true });

  document.addEventListener('pointermove', (e) => {
    if (!gripping) return;
    if (e.movementX || e.movementY) bus.move(SOURCE, e.movementX, e.movementY);
  });

  function end() {
    if (!gripping) return;
    gripping = false;
    viewportEl.classList.remove('dragging');
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    bus.release(SOURCE);
  }

  document.addEventListener('pointerup', (e) => { if (e.button === 0) end(); });
  window.addEventListener('blur', end);

  document.addEventListener('pointerlockchange', () => {
    const now = document.pointerLockElement === canvas;
    if (now && !gripping) document.exitPointerLock(); // granted after a very quick click
    if (locked && !now) end(); // Esc, or the browser took the lock away
    locked = now;
  });

  return {
    get gripping() { return gripping; },
    clearHover() { setHover(null); },
  };
}
