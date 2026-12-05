// Inspector: the operation and its value, the trace (effort over time, or the profile
// under the finger), material, the object, tuning and feedback. Built once, updated in place.

import { STOPS, stopFor } from '../resistance/materials.js';

const PARAMS = {
  cube: [['w', 'Width'], ['d', 'Depth'], ['h', 'Height']], sphere: [['r', 'Radius']],
  cylinder: [['r', 'Radius'], ['h', 'Height']], mesh: [['scale', 'Scale']],
};
const TYPES = { cube: 'Cube', sphere: 'Sphere', cylinder: 'Cylinder', mesh: 'Upload' };
const fmt = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : '—');

export function createInspector(el, on) {
  el.innerHTML = `
    <section><h3>Operation</h3>
      <div class="row"><span class="op-name" data-f="op"></span><span class="muted" data-f="obj"></span></div>
      <div class="muted line" data-f="part"></div>
      <div class="big" data-f="value"></div><div class="note line2" data-f="sub"></div></section>
    <section><div class="row head"><h3 data-f="tr-name"></h3><span class="muted" data-f="tr-info"></span></div>
      <svg class="trace" viewBox="0 0 240 72" preserveAspectRatio="none"><path class="tg" d="M0 18H240M0 36H240M0 54H240M40 0V72M80 0V72M120 0V72M160 0V72M200 0V72"/><path class="tl" data-f="tr"/></svg>
      <dl class="reads"><dt>Force</dt><dd data-f="force"></dd><dt>Resistance here</dt><dd data-f="R"></dd><dt>Wall behind</dt><dd data-f="wall"></dd></dl></section>
    <section><h3>Material</h3>
      <div class="row"><span class="material-name" data-f="mat-name"></span><span class="muted" data-f="mat-val"></span></div>
      <input type="range" min="0" max="1" step="0.01" data-f="rigidity" class="rigidity" list="stops" aria-label="Material, malleable to rigid">
      <datalist id="stops">${STOPS.map((s) => `<option value="${s.at}">`).join('')}</datalist>
      <div class="scale"><span>malleable</span><span>rigid</span></div><div class="note" data-f="mat-note"></div></section>
    <section data-f="tool"><h3 data-f="tool-name"></h3><div class="row"><label for="tsz" data-f="tool-label"></label><span><input id="tsz" type="number" min="0.4" max="200" step="0.5" data-f="toolSize"> mm</span></div>
      <input type="range" min="0" max="1" step="0.001" data-f="toolSlide" aria-label="Tool size"><div class="note" data-f="tool-note"></div></section>
    <section data-f="params-section"><h3>Object</h3><div data-f="params"></div>
      <div class="note" data-f="info"></div>
      <div class="row"><span class="muted" data-f="ops"></span><button data-f="reset">Reset shape</button></div><button data-f="flip">Swap Y and Z up</button>
      <div class="note">A new size remakes the shape and clears its operations.</div></section>
    <section><h3>Tuning</h3>
      <div class="row"><label for="rs">Stiffness</label><input id="rs" type="range" min="0.1" max="3" step="0.05" data-f="strength"><span class="val" data-f="strength-val"></span></div>
      <div class="row"><label for="rh">Hardening</label><input id="rh" type="range" min="0" max="3" step="0.05" data-f="hardening"><span class="val" data-f="hardening-val"></span></div></section>
    <section><h3>Feedback</h3>
      <label class="check"><input type="checkbox" data-f="fb-cursor"> Cursor, tether and dent</label>
      <label class="check"><input type="checkbox" data-f="fb-sound"> Sound</label></section>
    <section><h3>Keys</h3><div class="note">Arrows work the operation with short strokes (Shift longer, Alt shorter). R resistance, F frame, Del delete, ⌘Z undo, ⇧⌘Z redo. Alt-drag orbits over objects.</div></section>`;
  const f = (n) => el.querySelector(`[data-f="${n}"]`);
  const put = (n, t) => { const e = f(n); if (e.textContent !== t) e.textContent = t; };
  f('rigidity').addEventListener('input', (e) => on.rigidity(+e.target.value));
  // One size field for whichever tool is in hand. The slider is logarithmic, 0.5 to 60 mm.
  const SIZES = {
    drill: ['Drill', 'Hole diameter', 'drillRadius', 2, 'Small bits go in fast; large ones need more turns.'],
    dent: ['Hammer', 'Face diameter', 'hammerFace', 1, 'A small face dents deep and narrow; a large one spreads the blow.'],
    file: ['File', 'Width', 'fileWidth', 1, 'A wide file cuts a longer flat but takes off less per stroke.'],
  };
  const toLog = (mm) => Math.log(mm / 0.5) / Math.log(120), fromLog = (t) => 0.5 * Math.pow(120, t);
  let sizeKey = null;
  const setSize = (mm) => { if (sizeKey && mm >= 0.4) on.size(SIZES[sizeKey][2], mm / SIZES[sizeKey][3]); };
  f('toolSize').addEventListener('change', (e) => setSize(+e.target.value));
  f('toolSlide').addEventListener('input', (e) => setSize(+fromLog(+e.target.value).toFixed(1)));
  for (const k of ['strength', 'hardening']) f(k).addEventListener('input', (e) => on.resistance(k, +e.target.value));
  for (const k of ['cursor', 'sound']) f('fb-' + k).addEventListener('change', (e) => on.feedback(k, e.target.checked));
  let cur = null, built = '';
  f('reset').addEventListener('click', () => cur && on.reset(cur));
  f('flip').addEventListener('click', () => cur && on.flip(cur));

  function params(o) {
    cur = o?.id || null;
    const key = o ? o.id + o.type : '';
    if (key === built) return;
    built = key;
    f('params-section').style.display = o ? '' : 'none';
    f('params').innerHTML = '';
    for (const [k, l] of o ? PARAMS[o.type] : []) {
      const r = document.createElement('div'); r.className = 'row';
      r.innerHTML = `<label>${l}</label><span><input type="number" step="any" min="0.01" data-p="${k}"> ${k === 'scale' ? '×' : 'mm'}</span>`;
      const i = r.querySelector('input');
      i.setAttribute('aria-label', l);
      i.addEventListener('change', () => on.param(o.id, k, +i.value));
      f('params').append(r);
    }
  }

  return {
    update(d, v) {
      const o = d.objects.find((x) => x.id === d.selection) || null;
      put('op', v.op || 'Nothing selected'); put('obj', o ? `${TYPES[o.type]} ${o.id}` : '');
      put('part', v.part || ''); put('sub', v.sub || '');
      f('value').innerHTML = v.value != null ? `${v.value}<small> ${v.unit}</small>` : '<span class="muted">—</span>';
      put('tr-name', v.traceName); put('tr-info', v.traceInfo || '');
      f('tr').setAttribute('d', v.trace || '');
      put('force', fmt(v.force)); put('R', v.R != null ? `${fmt(v.R)}${v.R > 1 ? ' (strokes)' : ''}` : '—'); put('wall', v.wall != null ? `${fmt(v.wall)} mm` : '—');
      sizeKey = SIZES[d.op] ? d.op : null;
      f('tool').style.display = sizeKey ? '' : 'none';
      if (sizeKey) {
        const [name, label, key, k, note] = SIZES[sizeKey], mm = d[key] * k;
        put('tool-name', name); put('tool-label', label); put('tool-note', note);
        if (document.activeElement !== f('toolSize')) f('toolSize').value = fmt(mm, 1);
        if (document.activeElement !== f('toolSlide')) f('toolSlide').value = toLog(mm);
      }
      params(o);
      if (o) {
        for (const i of f('params').querySelectorAll('input')) if (document.activeElement !== i) i.value = +o.params[i.dataset.p].toFixed(3);
        put('ops', o.ops.length ? `${o.ops.length} operation${o.ops.length > 1 ? 's' : ''}` : 'As made');
        f('reset').disabled = !o.ops.length;
        f('flip').style.display = o.type === 'mesh' ? '' : 'none';
        put('info', o.info ? `${o.info.name}, ${o.info.tris.toLocaleString()} triangles, ${o.info.open ? 'open surface: cannot be drilled or filed' : 'closed solid'}. File units read as mm.` : '');
      }
      const s = stopFor(d.material.rigidity);
      if (document.activeElement !== f('rigidity')) f('rigidity').value = d.material.rigidity;
      put('mat-name', s.name); put('mat-val', fmt(d.material.rigidity)); put('mat-note', s.note);
      for (const k of ['strength', 'hardening']) { if (document.activeElement !== f(k)) f(k).value = d.resistance[k]; put(k + '-val', fmt(d.resistance[k])); }
      f('fb-cursor').checked = d.feedback.cursor; f('fb-sound').checked = d.feedback.sound;
    },
  };
}
