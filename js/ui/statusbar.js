// Status bar: operation, value against limit, resistance, active input; Undo and Export STL.

const fmt = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : '—');

export function createStatusbar(el, { onUndo, onRedo, onExport }) {
  el.innerHTML = `
    <span class="item">Op <b data-f="op">—</b></span>
    <span class="item">Value <b data-f="value">—</b></span>
    <span class="item">r <b data-f="r">0.00</b></span>
    <span class="item">Material <b data-f="mat">—</b></span>
    <span class="item">Input <b data-f="input">Mouse</b></span>
    <span class="spacer"></span>
    <span class="item muted" data-f="saved"></span>
    <button data-f="undo">Undo</button>
    <button data-f="redo">Redo</button>
    <button data-f="export">Export STL</button>`;
  const f = (name) => el.querySelector(`[data-f="${name}"]`);
  f('undo').addEventListener('click', onUndo);
  f('redo').addEventListener('click', onRedo);
  f('export').addEventListener('click', onExport);

  return {
    update(d, live, { canUndo, canRedo }) {
      f('op').textContent = live.op || '—';
      f('value').textContent = live.value != null ? `${live.value} ${live.unit}` : '—';
      f('mat').textContent = live.material || '—';
      f('r').textContent = fmt(live.r || 0) + (d.resistance.on ? '' : ' (off)');
      f('input').textContent = live.input || 'Mouse';
      f('undo').disabled = !canUndo;
      f('redo').disabled = !canRedo;
      f('export').disabled = d.objects.length === 0;
    },
    saved(text) { f('saved').textContent = text; },
  };
}
