// Status bar: operation, value, force, material, input; undo, redo, export.
export function createStatusbar(el, { onUndo, onRedo, onExport }) {
  el.innerHTML = `${[['op', 'Op'], ['tool', 'Tool'], ['value', 'Value'], ['force', 'Force'], ['mat', 'Material'], ['input', 'Input']].map(([k, l]) => `<span class="item">${l} <b data-f="${k}"></b></span>`).join('')}
    <span class="spacer"></span><span class="item muted" data-f="saved"></span>
    <button data-f="undo">Undo</button><button data-f="redo">Redo</button><button data-f="export" class="primary">Export STL</button>`;
  const f = (n) => el.querySelector(`[data-f="${n}"]`);
  f('undo').addEventListener('click', onUndo); f('redo').addEventListener('click', onRedo); f('export').addEventListener('click', onExport);
  return {
    update(d, v, { canUndo, canRedo }) {
      f('op').textContent = v.op || '—'; f('tool').textContent = v.tool;
      f('value').textContent = v.value != null ? `${v.value} ${v.unit}` : '—';
      f('force').textContent = d.resistance.on ? (v.force || 0).toFixed(2) : 'off';
      f('mat').textContent = v.material; f('input').textContent = v.input;
      f('undo').disabled = !canUndo; f('redo').disabled = !canRedo; f('export').disabled = !d.objects.length;
    },
    saved(t) { f('saved').textContent = t; },
  };
}
