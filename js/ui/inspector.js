// Inspector (right): the current operation and its value in mm, the material and
// its limit, a resistance meter, resistance tuning, feedback toggles, and the
// phone pairing spot. Built once; fields are updated in place.

import { MATERIALS } from '../resistance/materials.js';

const PARAMS = {
  cube: [['w', 'Width'], ['d', 'Depth'], ['h', 'Height']],
  sphere: [['r', 'Radius']],
  cylinder: [['r', 'Outer radius'], ['h', 'Height'], ['wall', 'Wall (0 = solid)']],
};

const TYPE_NAMES = { cube: 'Cube', sphere: 'Sphere', cylinder: 'Cylinder' };

const fmt = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : '—');

export function createInspector(el, handlers) {
  el.innerHTML = `
    <section>
      <h3>Operation</h3>
      <div class="row"><span class="op-name" data-f="op">Nothing selected</span><span class="muted" data-f="obj"></span></div>
      <div class="big" data-f="value">—<small> mm</small></div>
      <div class="row"><span>Limit</span><span class="limit" data-f="limit">—</span></div>
      <div class="meter" title="Resistance r"><div class="fill" data-f="fill"></div></div>
      <div class="meter-scale"><span>free</span><span data-f="r">r 0.00</span><span>limit</span></div>
    </section>
    <section data-f="params-section">
      <h3>Object</h3>
      <div data-f="params"></div>
    </section>
    <section>
      <h3>Material</h3>
      <select data-f="material" style="width:100%"></select>
      <div class="row"><label>Minimum wall</label><span data-f="minWall"></span></div>
      <div class="row"><label>Minimum height</label><span data-f="minHeight"></span></div>
      <div class="row"><label>Maximum height</label><span data-f="maxHeight"></span></div>
      <div class="note">Example values. Confirm with the caster before testing.</div>
    </section>
    <section>
      <h3>Resistance</h3>
      <div class="row"><label for="rk">Strength k</label><input id="rk" type="range" min="0" max="1" step="0.01" data-f="k"><span class="val" data-f="k-val"></span></div>
      <div class="row"><label for="rb">Band w (mm)</label><input id="rb" type="range" min="0.1" max="3" step="0.05" data-f="band"><span class="val" data-f="band-val"></span></div>
      <div class="row"><label for="rg">Curve γ</label><input id="rg" type="range" min="0.5" max="4" step="0.1" data-f="gamma"><span class="val" data-f="gamma-val"></span></div>
      <div class="note">The value stops at the limit (hard stop).</div>
    </section>
    <section>
      <h3>Feedback</h3>
      <div class="row"><label><input type="checkbox" data-f="fb-cursor"> Cursor</label></div>
      <div class="row"><label><input type="checkbox" data-f="fb-sound"> Sound</label></div>
      <div class="row"><label class="muted"><input type="checkbox" data-f="fb-phone" disabled> Phone (phase 5)</label></div>
    </section>
    <section>
      <h3>Phone</h3>
      <div class="qr-placeholder">QR pairing<br>phase 5</div>
    </section>
    <section>
      <h3>Keys</h3>
      <div class="note" style="margin:0">↑ ↓ extrude 0.1 mm (Shift 1, Alt 0.01)<br>1 2 3 cube, sphere, cylinder<br>R resistance · F frame · Del delete<br>⌘Z undo · ⇧⌘Z redo · Esc release</div>
    </section>`;

  const f = (name) => el.querySelector(`[data-f="${name}"]`);

  // Material list
  const sel = f('material');
  for (const m of Object.values(MATERIALS)) sel.append(new Option(m.name, m.id));
  sel.addEventListener('change', () => handlers.onMaterial(sel.value));

  for (const key of ['k', 'band', 'gamma']) {
    f(key).addEventListener('input', (e) => handlers.onResistance(key, parseFloat(e.target.value)));
  }
  for (const key of ['cursor', 'sound']) {
    f('fb-' + key).addEventListener('change', (e) => handlers.onFeedback(key, e.target.checked));
  }

  let paramsFor = '';
  function buildParams(obj) {
    const box = f('params');
    const key = obj ? obj.id + obj.type : '';
    if (key === paramsFor) return;
    paramsFor = key;
    box.innerHTML = '';
    f('params-section').style.display = obj ? '' : 'none';
    if (!obj) return;
    for (const [k, label] of PARAMS[obj.type] || []) {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = `<label>${label}</label><span><input type="number" step="0.1" min="0" data-p="${k}"> mm</span>`;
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
    f('value').innerHTML = Number.isFinite(live.value) ? `${fmt(live.value)}<small> mm</small>` : '—<small> mm</small>';
    f('limit').textContent = Number.isFinite(live.limit) ? `${fmt(live.limit)} mm ${live.limitName || ''}` : '—';
    f('fill').style.width = `${Math.round((live.r || 0) * 100)}%`;
    f('fill').style.opacity = d.resistance.on ? 1 : 0.3;
    f('r').textContent = `r ${fmt(live.r || 0)}`;

    buildParams(obj);
    if (obj) {
      for (const input of f('params').querySelectorAll('input')) {
        if (document.activeElement !== input) input.value = fmt(obj.params[input.dataset.p]);
      }
    }

    sel.value = d.material.id;
    f('minWall').textContent = fmt(d.material.minWall) + ' mm';
    f('minHeight').textContent = fmt(d.material.minHeight) + ' mm';
    f('maxHeight').textContent = fmt(d.material.maxHeight) + ' mm';

    for (const key of ['k', 'band', 'gamma']) {
      if (document.activeElement !== f(key)) f(key).value = d.resistance[key];
      f(key + '-val').textContent = fmt(d.resistance[key], key === 'gamma' ? 1 : 2);
    }
    f('fb-cursor').checked = d.feedback.cursor;
    f('fb-sound').checked = d.feedback.sound;
  }

  return { update };
}
