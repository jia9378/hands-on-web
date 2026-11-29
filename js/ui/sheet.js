// The drawing sheet over the model view: border with zone marks, title block, axis triad,
// and overall dimensions of the selected object with extension lines and arrowheads.

import * as THREE from 'three';

const NS = 'http://www.w3.org/2000/svg';

export function createSheet(svg, scene) {
  svg.innerHTML = '<g class="border"></g><g class="title"></g><g class="triad"></g><g class="dims"></g>';
  const [border, title, triad, dims] = svg.children;
  let size = '';

  function frame(w, h) {
    const m = 8, k = 22; let s = `<rect x="${m}" y="${m}" width="${w - 2 * m}" height="${h - 2 * m}"/><rect x="${k}" y="${k}" width="${w - 2 * k}" height="${h - 2 * k}" class="heavy"/>`;
    const nx = Math.max(2, Math.round(w / 190)), ny = Math.max(2, Math.round(h / 190));
    for (let i = 0; i < nx; i++) {
      const x0 = k + (w - 2 * k) * i / nx, xm = x0 + (w - 2 * k) / nx / 2;
      if (i) s += `<path d="M${x0} ${m}V${k}M${x0} ${h - k}V${h - m}"/>`;
      s += `<text x="${xm}" y="${k - 4}">${i + 1}</text><text x="${xm}" y="${h - m - 3}">${i + 1}</text>`;
    }
    for (let i = 0; i < ny; i++) {
      const y0 = k + (h - 2 * k) * i / ny, ym = y0 + (h - 2 * k) / ny / 2, c = String.fromCharCode(65 + i);
      if (i) s += `<path d="M${m} ${y0}H${k}M${w - k} ${y0}H${w - m}"/>`;
      s += `<text x="${(m + k) / 2}" y="${ym + 4}">${c}</text><text x="${w - (m + k) / 2}" y="${ym + 4}">${c}</text>`;
    }
    border.innerHTML = s;
  }

  function block(w, h, d, v) {
    const W = 300, H = 66, x = w - 22 - W, y = h - 22 - H;
    const esc = (t) => String(t).replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
    const cell = (cx, cy, l, t) => `<text class="l" x="${x + cx + 7}" y="${y + cy + 12}">${l}</text><text x="${x + cx + 7}" y="${y + cy + 26}">${esc(t)}</text>`;
    title.innerHTML = `<rect class="back" x="${x}" y="${y}" width="${W}" height="${H}"/><path d="M${x} ${y + 33}H${x + W}M${x + 180} ${y}V${y + H}M${x + 90} ${y + 33}V${y + H}M${x + 240} ${y}V${y + 33}"/>`
      + cell(0, 0, 'PART', (d.name || 'untitled').slice(0, 24)) + cell(180, 0, 'UNITS', 'mm') + cell(240, 0, 'REV', String(d.objects.reduce((a, o) => a + o.ops.length, 0)))
      + cell(0, 33, 'MATERIAL', v.material) + cell(90, 33, 'OPERATION', v.op === 'Boolean difference' ? 'Boolean −' : v.op || '—') + cell(180, 33, 'TOOL', v.tool);
  }

  function axes(h) {
    const o = scene.controls.target, at = scene.project(o), L = 34, cx = 62, cy = h - 62;
    const k = 1 / scene.mmPerPx(o);
    triad.innerHTML = [['X', [1, 0, 0]], ['Z', [0, 1, 0]], ['Y', [0, 0, -1]]].map(([n, a]) => {
      const s = scene.screenAxis(o, new THREE.Vector3(...a)), x = s.x / k * L, y = s.y / k * L;
      return `<path d="M${cx} ${cy}l${x} ${y}"/><text x="${cx + x * 1.3}" y="${cy + y * 1.3 + 4}">${n}</text>`;
    }).join('') + `<circle cx="${cx}" cy="${cy}" r="2.5"/>`;
    return at;
  }

  // One dimension: from A to B in the model, drawn offset along `off` (world).
  function dim(A, B, off, gap, text) {
    const a = scene.project(A), b = scene.project(B);
    const o = scene.screenAxis(A.clone().lerp(B, 0.5), off); const ol = Math.hypot(o.x, o.y);
    if (a.behind || b.behind || ol < 1e-6 || Math.hypot(b.x - a.x, b.y - a.y) < 26) return '';
    const ox = o.x / ol, oy = o.y / ol;
    const p = { x: a.x + ox * gap, y: a.y + oy * gap }, q = { x: b.x + ox * gap, y: b.y + oy * gap };
    const l = Math.hypot(q.x - p.x, q.y - p.y), ux = (q.x - p.x) / l, uy = (q.y - p.y) / l;
    const head = (t, s) => `M${t.x} ${t.y}l${s * ux * 10 - uy * 3} ${s * uy * 10 + ux * 3}l${uy * 6} ${-ux * 6}z`;
    let ang = Math.atan2(uy, ux) * 57.2958; if (ang > 90 || ang < -90) ang += 180;
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, tw = text.length * 7.2 + 10;
    return `<path d="M${a.x + ox * 6} ${a.y + oy * 6}L${p.x + ox * 6} ${p.y + oy * 6}M${b.x + ox * 6} ${b.y + oy * 6}L${q.x + ox * 6} ${q.y + oy * 6}M${p.x} ${p.y}L${q.x} ${q.y}"/><path class="head" d="${head(p, 1)}${head(q, -1)}"/>
      <g transform="translate(${mx} ${my}) rotate(${ang})"><rect class="back" x="${-tw / 2}" y="-9" width="${tw}" height="18"/><text y="4.5">${text}</text></g>`;
  }

  return function update(d, v, show) {
    const w = svg.clientWidth, h = svg.clientHeight;
    if (size !== `${w},${h}`) { size = `${w},${h}`; frame(w, h); }
    block(w, h, d, v); axes(h);
    const obj = d.objects.find((o) => o.id === d.selection), b = obj && scene.boxOf(obj.id);
    if (!show || !b) { dims.innerHTML = ''; return; }
    const off = new THREE.Vector3(...obj.transform.position), lo = b.min.clone().add(off), hi = b.max.clone().add(off);
    const c = scene.camera.position, mid = lo.clone().lerp(hi, 0.5);
    const fx = c.x > mid.x ? hi.x : lo.x, fz = c.z > mid.z ? hi.z : lo.z; // sides facing the eye
    const bx = fx === hi.x ? lo.x : hi.x, bz = fz === hi.z ? lo.z : hi.z;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const dz = V(0, 0, fz === hi.z ? 1 : -1), dx = V(fx === hi.x ? 1 : -1, 0, 0);
    const n = (x) => x.toFixed(2);
    // Height goes on whichever silhouette corner is further right on screen.
    const c1 = scene.project(V(fx, lo.y, bz)), c2 = scene.project(V(bx, lo.y, fz)), right = c1.x > c2.x;
    dims.innerHTML = dim(V(lo.x, lo.y, fz), V(hi.x, lo.y, fz), dz, 40, n(hi.x - lo.x))
      + dim(V(fx, lo.y, lo.z), V(fx, lo.y, hi.z), dx, 40, n(hi.z - lo.z))
      + (right ? dim(V(fx, lo.y, bz), V(fx, hi.y, bz), dz.clone().negate(), 40, n(hi.y - lo.y)) : dim(V(bx, lo.y, fz), V(bx, hi.y, fz), dx.clone().negate(), 40, n(hi.y - lo.y)));
  };
}
