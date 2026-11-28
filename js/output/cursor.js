// Virtual cursor: drawn as an overlay. It moves by the scaled amount, so it falls
// behind the hand when the form resists. A faint dashed ghost marks where the hand
// "is" (the unscaled move), joined by a tether, so the lag can be seen.

export function createCursor({ cursorEl, ghostEl, tetherEl }) {
  let visible = false;

  function place(el, x, y) {
    el.style.left = x + 'px';
    el.style.top = y + 'px';
  }

  function show(x, y) {
    visible = true;
    for (const el of [cursorEl, ghostEl]) { el.style.display = 'block'; place(el, x, y); }
    tetherEl.style.display = 'none';
  }

  function hide() {
    visible = false;
    cursorEl.style.display = ghostEl.style.display = tetherEl.style.display = 'none';
    cursorEl.classList.remove('resisting', 'at-limit');
  }

  /** cursor: where the tool puts it; hand: the unscaled position; r: felt resistance. */
  function update({ cursor, hand, r = 0, atLimit = false, showGhost = true }) {
    if (!visible) return;
    place(cursorEl, cursor.x, cursor.y);
    cursorEl.classList.toggle('resisting', r > 0.02);
    cursorEl.classList.toggle('at-limit', atLimit);
    const dx = hand.x - cursor.x, dy = hand.y - cursor.y;
    const gap = Math.hypot(dx, dy);
    place(ghostEl, hand.x, hand.y);
    if (showGhost && gap > 3) {
      ghostEl.style.display = 'block';
      tetherEl.style.display = 'block';
      place(tetherEl, cursor.x, cursor.y);
      tetherEl.style.width = gap + 'px';
      tetherEl.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    } else {
      ghostEl.style.display = 'none';
      tetherEl.style.display = 'none';
    }
  }

  return { show, hide, update, get visible() { return visible; } };
}
