// Tint: the object near its limit blends toward red as r rises.
// (Phase 3 refines this to per-face tint; for now the whole active object tints.)

let scene = null;
let enabled = true;

export function attach(s) { scene = s; }

export function setEnabled(on) { enabled = on; if (!on && scene) scene.setTint(null, 0); }

export function update(id, r) {
  if (!scene) return;
  scene.setTint(enabled ? id : null, enabled ? r : 0);
}
