// Virtual cursor: stays on the touch point of the material, so when the form
// resists, the cursor (and the surface under it) falls behind the hand.
// Three visual cues read the same force:
//  - the cursor squashes in the direction you push (cursor-size pseudo-haptics),
//  - a drawn spring joins the cursor to where your hand "is", stretching as tension builds,
//  - the spring turns from rule-grey to red as the force rises.

const NS = 'http://www.w3.org/2000/svg';
const COILS = 9;

export function createCursor({ cursorEl, ghostEl, springEl }) {
  let visible = false;
  const path = document.createElementNS(NS, 'path');
  springEl.append(path);

  function place(el, x, y, extra = '') {
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.transform = `translate(-50%, -50%) ${extra}`;
  }

  function show(x, y) {
    visible = true;
    cursorEl.style.display = ghostEl.style.display = 'block';
    springEl.style.display = 'block';
    place(cursorEl, x, y);
    place(ghostEl, x, y);
    path.setAttribute('d', '');
  }

  function hide() {
    visible = false;
    cursorEl.style.display = ghostEl.style.display = springEl.style.display = 'none';
    cursorEl.classList.remove('resisting', 'holding');
  }

  /**
   * cursor, hand: screen points. force: 0..1. dir: screen direction of the push.
   * holding: the material has not yielded yet.
   */
  function update({ cursor, hand, force = 0, dir = { x: 0, y: -1 }, holding = false, showSpring = true }) {
    if (!visible) return;
    const angle = Math.atan2(dir.y, dir.x);
    const squash = 1 - 0.45 * force;
    const widen = 1 + 0.3 * force;
    place(cursorEl, cursor.x, cursor.y, `rotate(${angle}rad) scale(${squash}, ${widen})`);
    cursorEl.classList.toggle('resisting', force > 0.05);
    cursorEl.classList.toggle('holding', holding);
    place(ghostEl, hand.x, hand.y);

    const dx = hand.x - cursor.x, dy = hand.y - cursor.y;
    const len = Math.hypot(dx, dy);
    if (!showSpring || len < 4) {
      path.setAttribute('d', '');
      ghostEl.style.opacity = 0;
      return;
    }
    ghostEl.style.opacity = 1;
    // A zigzag spring: the wire has a fixed length, so the coils flatten as it stretches.
    const ux = dx / len, uy = dy / len, px = -uy, py = ux;
    const wire = 150;
    const seg = len / (COILS * 2);
    const amp = Math.sqrt(Math.max(0, (wire / (COILS * 2)) ** 2 - seg ** 2)) + 0.6;
    let d = `M ${cursor.x} ${cursor.y}`;
    for (let i = 1; i < COILS * 2; i++) {
      const s = (i / (COILS * 2)) * len;
      const side = i % 2 ? 1 : -1;
      d += ` L ${cursor.x + ux * s + px * amp * side} ${cursor.y + uy * s + py * amp * side}`;
    }
    d += ` L ${hand.x} ${hand.y}`;
    path.setAttribute('d', d);
    const red = Math.min(1, force * 1.2);
    path.setAttribute('stroke', red > 0.15 ? '#B71313' : '#CCC4B3');
    path.setAttribute('stroke-opacity', String(0.35 + 0.65 * red));
    path.setAttribute('stroke-width', String(1 + red));
  }

  return { show, hide, update, get visible() { return visible; } };
}
