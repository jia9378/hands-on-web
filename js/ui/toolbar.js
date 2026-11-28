// Left toolbar: Create (Cube, Sphere, Cylinder); Edit (Extrude, Scale, Curve,
// Boolean difference, Surface). A red dot marks the operations that push back.

const CREATE = [
  { id: 'cube', label: 'Cube', key: '1' },
  { id: 'sphere', label: 'Sphere', key: '2' },
  { id: 'cylinder', label: 'Cylinder', key: '3' },
];

const EDIT = [
  { id: 'extrude', label: 'Extrude', resists: true, ready: true, key: 'E' },
  { id: 'scale', label: 'Scale', resists: true, phase: 3 },
  { id: 'curve', label: 'Curve', resists: true, phase: 3 },
  { id: 'boolean', label: 'Boolean diff.', resists: true, phase: 3 },
  { id: 'surface', label: 'Surface', resists: false, phase: 6 },
];

export function createToolbar(el, { onCreate, onTool }) {
  const h = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };

  el.append(h('h3', { textContent: 'Create' }));
  for (const c of CREATE) {
    const b = h('button', { title: `${c.label} (${c.key})` }, h('span', { textContent: c.label }));
    b.addEventListener('click', () => onCreate(c.id));
    el.append(b);
  }

  el.append(h('h3', { textContent: 'Edit' }));
  const toolButtons = new Map();
  for (const t of EDIT) {
    const right = t.ready
      ? (t.resists ? h('span', { className: 'dot', title: 'Pushes back' }) : '')
      : h('span', { className: 'later', textContent: `ph ${t.phase}` });
    const b = h('button', { title: t.ready ? `${t.label} (${t.key})` : `${t.label}: phase ${t.phase}` },
      h('span', { textContent: t.label }), right);
    b.disabled = !t.ready;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => onTool(t.id));
    toolButtons.set(t.id, b);
    el.append(b);
  }

  return {
    setTool(id) {
      for (const [tid, b] of toolButtons) b.setAttribute('aria-pressed', String(tid === id));
    },
  };
}
