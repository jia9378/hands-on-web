// What stands for the hand on screen.
//  cursor mode: a ring on the touch point, nothing else. It still falls behind.
//  tool mode:   the tool, tied by a tether to where the hand really is. The gap is the force,
//               so the tether carries a scale in tenths and thickens to red as it tightens.

import { TOOL_ART } from './tools.js';

export function createCursor(svg) {
  svg.innerHTML = `<g class="tether"><path class="t-line"/><path class="t-ticks"/><circle class="t-hand" r="6"/><path class="t-cross" d="M-10 0 H10 M0 -10 V10"/></g>
    <g class="guide"><path class="g-line"/></g><g class="crank"><circle class="c-ring"/><path class="c-arm"/></g>
    <g class="tool"></g><g class="finger"><circle r="9"/><circle r="1.6" class="dot"/></g><text class="t-force"></text><path class="footprint"/>`;
  const $ = (c) => svg.querySelector('.' + c);
  const el = Object.fromEntries(['tether', 't-line', 't-ticks', 't-hand', 't-cross', 'guide', 'g-line', 'crank', 'c-ring', 'c-arm', 'tool', 'finger', 't-force'].map((k) => [k, $(k)]));
  let art = '';
  const vis = (e, on) => { e.style.display = on ? '' : 'none'; };
  let held = false;
  const foot = svg.querySelector('.footprint');
  hide();
  function hide() { held = false; if (!foot.getAttribute('d')) svg.style.display = 'none'; else for (const c of svg.children) if (c !== foot) c.style.display = 'none'; }

  /** The tool's working face drawn on the surface (screen points), or null. */
  function footprint(pts) {
    foot.setAttribute('d', pts ? 'M' + pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L') + 'Z' : '');
    if (pts) svg.style.display = '';
    else if (!held) svg.style.display = 'none';
  }

  /**
   * at: tool point. hand: where the hand is. force 0..1. tool: name or 'cursor'.
   * dir: screen direction of the push (unit). lift: px the tool is lifted. squash: cursor press.
   */
  function show({ at, hand, force = 0, tool = 'cursor', dir = { x: 0, y: 1 }, lift = 0, taut = false, guide = true, crank = null }) {
    svg.style.display = ''; held = true;
    const tether = tool !== 'cursor' && hand;
    const tip = { x: at.x - dir.x * lift, y: at.y - dir.y * lift };
    vis(el.finger, tool === 'cursor'); vis(el.tool, tool !== 'cursor');
    vis(el.tether, !!tether); vis(el['t-force'], !!tether); vis(el.crank, !!crank);
    const cls = force > 0.05 ? (taut ? 'hot taut' : 'hot') : '';
    svg.setAttribute('class', `hand ${cls}`);

    const a = Math.atan2(dir.y, dir.x);
    if (tool === 'cursor') {
      el.finger.setAttribute('transform', `translate(${tip.x} ${tip.y}) rotate(${a * 57.2958}) scale(${1 - 0.4 * force} ${1 + 0.25 * force})`);
    } else {
      if (art !== tool) { el.tool.innerHTML = TOOL_ART[tool]; art = tool; }
      // pliers, hammer and drill point along the push; a file lies along its stroke
      let turn = tool === 'file' ? a * 57.2958 : a * 57.2958 - 90;
      if (tool === 'drill' && crank) turn = crank.turn;
      const flip = tool === 'file' && Math.abs(turn) > 90 ? ' scale(1 -1)' : '';
      el.tool.setAttribute('transform', `translate(${tip.x} ${tip.y}) rotate(${turn})${flip}`);
    }

    vis(el.guide, guide && !crank);
    el['g-line'].setAttribute('d', `M ${at.x - dir.x * 46} ${at.y - dir.y * 46} L ${at.x + dir.x * 170} ${at.y + dir.y * 170}`);

    if (crank) {
      el['c-ring'].setAttribute('cx', at.x); el['c-ring'].setAttribute('cy', at.y); el['c-ring'].setAttribute('r', 55);
      el['c-arm'].setAttribute('d', `M ${at.x} ${at.y} L ${hand.x} ${hand.y}`);
    }
    if (tether) {
      const dx = hand.x - tip.x, dy = hand.y - tip.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      const gap = len;
      el['t-line'].setAttribute('d', `M ${tip.x} ${tip.y} L ${hand.x} ${hand.y}`);
      el['t-line'].setAttribute('stroke-width', 1.2 + 2.2 * force);
      let t = '';
      for (let s = 15; s < gap - 4; s += 15) { const w = s % 75 === 0 ? 7 : 4; t += `M ${tip.x + ux * s - uy * w} ${tip.y + uy * s + ux * w} L ${tip.x + ux * s + uy * w} ${tip.y + uy * s - ux * w} `; }
      el['t-ticks'].setAttribute('d', t);
      el['t-hand'].setAttribute('transform', `translate(${hand.x} ${hand.y})`);
      el['t-cross'].setAttribute('transform', `translate(${hand.x} ${hand.y})`);
      el['t-force'].setAttribute('x', hand.x + 16); el['t-force'].setAttribute('y', hand.y + 5);
      el['t-force'].textContent = taut ? 'taut: draw back' : force > 0.02 ? `F ${force.toFixed(2)}` : '';
    }
  }
  return { show, hide, footprint };
}
