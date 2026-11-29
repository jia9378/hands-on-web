// Left toolbar: Create and upload; the toolbox (what the hand holds); the operations that
// tool can do. A red dot marks operations that push back.

import { ICONS } from '../output/tools.js';

export const TOOLS = {
  cursor: { label: 'Cursor', ops: ['touch', 'stretch', 'bend'], tip: 'Plain cursor, no tether' },
  pliers: { label: 'Pliers', ops: ['stretch', 'bend'], tip: 'Pull and bend, tied to your hand by a tether' },
  hammer: { label: 'Hammer', ops: ['dent'], tip: 'Draw back and strike' },
  file: { label: 'File', ops: ['file'], tip: 'Stroke back and forth' },
  drill: { label: 'Drill', ops: ['drill'], tip: 'Turn in circles to cut a hole' },
};
const OPS = [
  ['touch', 'Touch', 'T', false], ['stretch', 'Stretch', 'S', true], ['bend', 'Bend', 'B', true],
  ['dent', 'Dent', 'H', true], ['file', 'File edge', 'G', true], ['drill', 'Boolean −', 'D', true],
];
const LATER = ['Extrude', 'Curve', 'Fillet', 'Surface'];

/** The tool to hold for an operation, keeping the current one when it can do it. */
export const toolFor = (op, now) => (TOOLS[now].ops.includes(op) ? now : Object.keys(TOOLS).find((t) => TOOLS[t].ops.includes(op)));

export function createToolbar(el, { onCreate, onUpload, onTool, onOp }) {
  el.innerHTML = `<h3>Create</h3>
    ${[['cube', 'Cube', 1], ['sphere', 'Sphere', 2], ['cylinder', 'Cylinder', 3]].map(([id, l, k]) => `<button data-create="${id}"><span>${l}</span><kbd>${k}</kbd></button>`).join('')}
    <button data-upload title="STL or OBJ. The file stays in your browser."><span>Upload file</span><kbd>STL OBJ</kbd></button>
    <input type="file" accept=".stl,.obj" hidden>
    <h3>Toolbox</h3><div class="toolbox">
    ${Object.entries(TOOLS).map(([id, t]) => `<button data-tool="${id}" title="${t.tip}"><svg viewBox="0 0 24 24">${ICONS[id]}</svg><span>${t.label}</span></button>`).join('')}</div>
    <h3>Operation</h3>
    ${OPS.map(([id, l, k, r]) => `<button data-op="${id}"><span>${l}${r ? '<i class="dot" title="Pushes back"></i>' : ''}</span><kbd>${k}</kbd></button>`).join('')}
    <h3>Later</h3><p class="later">${LATER.join(', ')}</p>`;
  const file = el.querySelector('input');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.create) onCreate(b.dataset.create);
    else if (b.dataset.tool) onTool(b.dataset.tool);
    else if (b.dataset.op) onOp(b.dataset.op);
    else if ('upload' in b.dataset) file.click();
    b.blur();
  });
  file.addEventListener('change', () => { if (file.files[0]) onUpload(file.files[0]); file.value = ''; });
  return {
    set(tool, op) {
      for (const b of el.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
      for (const b of el.querySelectorAll('[data-op]')) b.setAttribute('aria-pressed', String(b.dataset.op === op));
    },
  };
}
