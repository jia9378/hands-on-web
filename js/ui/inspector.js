// Inspector (right): the current operation, where you touched, its value, the
// material (malleable to rigid), a resistance meter, tuning, feedback toggles and
// the phone pairing spot. Built once; fields are updated in place.

import { STOPS, stopFor } from '../resistance/materials.js';

const PARAMS = {
  cube: [['w', 'Width'], ['d', 'Depth'], ['h', 'Height']],
  sphere: [['r', 'Radius']],
  cylinder: [['r', 'Radius'], ['h', 'Height']],
};

const TYPE_NAMES = { cube: 'Cube', sphere: 'Sphere', cylinder: 'Cylinder' };

const fmt = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : '—');

export function createInspector(el, handlers) {
  el.innerHTML = `
    <section>
      <h3>Operation</h3>
      <div class="row"><span class="op-name" data-f="op">Nothing selected</span><span class="muted" data-f="obj"></span></div>
      <div class="muted" data-f="part">&nbsp;</div>
      <div class="big" data-f="value">—</div>
      <div class="note" data-f="sub" style="margin-top:2px">&nbsp;</div>
      <div class="meter" title="Felt resistance r"><div class="fill" data-f="fill"></div></div>
      <div class="meter-scale"><span>free</span><span data-f="r">r 0.00</span><span>barely moves</span></div>
      <div class="phase" data-f="phase">&nbsp;</div>
    </section>
    <section>
      <h3>Material</h3>
      <div class="row"><span class="material-name serif" data-f="mat-name"></span><span class="muted" data-f="mat-val"></span></div>
      <input type="range" min="0" max="1" step="0.01" data-f="rigidity" class="rigidity" aria-label="Material rigidity, malleable to rigid">
      <div class="meter-scale stops">${STOPS.map((s) => `<span>${s.name}</span>`).join('')}</div>
      <div class="meter-scale"><span>malleable</span><span>rigid</span></div>
      <div class="note" data-f="mat-note"></div>
    </section>
    <section data-f="params-section">
      <h3>Object</h3>
      <div data-f="params"></div>
      <div class="row"><span class="muted" data-f="ops"></span><button data-f="reset">Reset shape</button></div>
      <div class="note">Typing a size remakes the shape and clears its stretches and bends.</div>
    </section>
    <section>
      <h3>Resistance tuning</h3>
      <div class="row"><label for="rs">Stiffness</label><input id="rs" type="range" min="0" max="3" step="0.05" data-f="strength"><span class="val" data-f="strength-val"></span></div>
      <div class="row"><label for="rh">Hardening</label><input id="rh" type="range" min="0" max="3" step="0.05" data-f="hardening"><span class="val" data-f="hardening-val"></span></div>
      <div class="note">Stiffness: how heavy it feels from the first move. Hardening: how much heavier it gets the further the shape is from how it was made.</div>
    </section>
    <section>
      <h3>Feedback</h3>
      <div class="row"><label><input type="checkbox" data-f="fb-cursor"> Cursor, spring and dent</label></div>
      <div class="row"><label><input type="checkbox" data-f="fb-sound"> Sound</label></div>
      <div class="row"><label class="muted"><input type="checkbox" data-f="fb-phone" disabled> Phone (later)</label></div>
    </section>
    <section>
      <h3>Phone</h3>
      <div class="qr-placeholder">QR pairing<br>later</div>
    </section>
    <section>
      <h3>Keys</h3>
      <div class="note" style="margin:0">↑ ↓ stretch the top (Shift ×10, Alt ÷10)<br>← → bend sideways<br>S stretch · B bend · 1 2 3 cube, sphere, cylinder<br>R resistance · F frame · Del delete<br>⌘Z undo · ⇧⌘Z redo · Alt-drag orbits over objects</div>
    </section>`;

  const f = (name) => el.querySelector(`[data-f="${name}"]`);

  f('rigidity').addEventListener('input', (e) => handlers.onRigidity(parseFloat(e.target.value)));
  for (const key of ['strength', 'hardening']) {
    f(key).addEventListener('input', (e) => handlers.onResistance(key, parseFloat(e.target.value)));
  }
  for (const key of ['cursor', 'sound']) {
    f('fb-' + key).addEventListener('change', (e) => handlers.onFeedback(key, e.target.checked));
  }

  let paramsFor = '';
  let currentId = null;
  f('reset').addEventListener('click', () => currentId && handlers.onResetShape(currentId));

  function buildParams(obj) {
    const box = f('params');
    const key = obj ? obj.id + obj.type : '';
    currentId = obj ? obj.id : null;
    if (key === paramsFor) return;
    paramsFor = key;
    box.innerHTML = '';
    f('params-section').style.display = obj ? '' : 'none';
    if (!obj) return;
    for (const [k, label] of PARAMS[obj.type] || []) {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = `<label>${label}</label><span><input type="number" step="0.5" min="0.1" data-p="${k}"> mm</span>`;
      const input = row.querySelector('input');
      input.addEventListener('change', () => handlers.onParam(obj.id, k, parseFloat(input.value)));
      box.append(row);
    }
  }

  /** Redraw from the document and the live frame state. */
  function update(d, live) {
    const obj = d.objects.find((o) => o.id === d.selection) || null;

    f('op').textContent = live.op || (obj ? 'Selected' : 'Nothing selected');
    f('obj').textContent = obj ? `${TYPE_NAMES[obj.type]} ${obj.id}` : '';
    f('part').textContent = live.part ? `Touching the ${live.part}` : ' ';
    f('value').innerHTML = live.value != null ? `${live.value}<small> ${live.unit}</small>` : '—';
    f('sub').textContent = live.sub || ' ';
    f('fill').style.width = `${Math.round((live.r || 0) * 100)}%`;
    f('fill').style.opacity = d.resistance.on ? 1 : 0.3;
    f('r').textContent = `r ${fmt(live.r || 0)}`;
    f('phase').textContent = live.phase || ' ';
    f('phase').className = 'phase' + (live.phase === 'Holding: push past the yield point' ? ' red' : '');

    buildParams(obj);
    if (obj) {
      for (const input of f('params').querySelectorAll('input')) {
        if (document.activeElement !== input) input.value = fmt(obj.params[input.dataset.p], 1);
      }
      const n = (obj.ops || []).length;
      f('ops').textContent = n ? `${n} change${n > 1 ? 's' : ''} since made` : 'As made';
      f('reset').disabled = !n;
    }

    const rig = d.material.rigidity;
    const stop = stopFor(rig);
    if (document.activeElement !== f('rigidity')) f('rigidity').value = rig;
    f('mat-name').textContent = stop.name;
    f('mat-val').textContent = `rigidity ${fmt(rig)}`;
    f('mat-note').textContent = stop.note;

    for (const key of ['strength', 'hardening']) {
      if (document.activeElement !== f(key)) f(key).value = d.resistance[key];
      f(key + '-val').textContent = fmt(d.resistance[key]);
    }
    f('fb-cursor').checked = d.feedback.cursor;
    f('fb-sound').checked = d.feedback.sound;
  }

  return { update };
}
