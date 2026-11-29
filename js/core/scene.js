// three.js renderer, camera, grid and orbit, drawn like a technical drawing on a dark
// sheet: pale part, heavy black edges, hidden edges dashed. One unit is one mm, y is up.
// The view is rebuilt from the document; nothing here owns model state.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { shape, preview, box } from './geometry.js';
import { buildTopology, normals, edgeLines } from './topology.js';
import { bvhOf } from './structure.js';

const C = {
  sheet: '#1E2830', minor: '#26323B', major: '#394854',
  part: '#DAD7CC', chosen: '#F5F1E4', ink: '#0B0F12', hidden: '#7F8C96', red: '#E8412F',
};

function toonRamp() {
  const t = new THREE.DataTexture(new Uint8Array([60, 82, 104, 126, 146, 166, 184, 200, 214, 226, 237, 247, 252, 255, 255, 255].map((v, i) => Math.round(60 + 195 * Math.pow(i / 15, 1.35)))), 16, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(C.sheet, 1);
  container.prepend(renderer.domElement);
  renderer.domElement.tabIndex = 0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20000);
  camera.position.set(70, 52, 84);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 10, 0);
  controls.minDistance = 2; controls.maxDistance = 6000;
  controls.update();

  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(2.1, 1.7, 0.1); sun.target.position.set(0, 0, -1);
  camera.add(sun, sun.target); scene.add(camera);

  const minor = new THREE.GridHelper(200, 200, C.minor, C.minor);
  const major = new THREE.GridHelper(200, 20, C.major, C.major);
  minor.position.y = -0.02; major.position.y = -0.01;
  scene.add(minor, major);

  const ramp = toonRamp();
  const group = new THREE.Group();
  scene.add(group);
  const res = new THREE.Vector2(1, 1);
  const views = new Map(), dents = new Map(), live = new Map();
  const ray = new THREE.Raycaster();
  const red = new THREE.Color(C.red);

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
    res.set(w, h);
    for (const v of views.values()) { v.edgeMat.resolution.copy(res); v.hidMat.resolution.copy(res); }
  }
  new ResizeObserver(resize).observe(container);

  function lines(pos) {
    const g = new LineSegmentsGeometry();
    g.setPositions(pos.length ? pos : new Float32Array(6));
    return g;
  }

  function buildView(obj, g) {
    const topo = buildTopology(g);
    const pos = g.attributes.position.array;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(normals(pos, topo), 3));
    const fill = new THREE.MeshToonMaterial({ color: C.part, gradientMap: ramp, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
    const mesh = new THREE.Mesh(geom, fill);
    mesh.userData.id = obj.id;
    const edgeMat = new LineMaterial({ color: C.ink, linewidth: 2, resolution: res.clone() });
    const hidMat = new LineMaterial({ color: C.hidden, linewidth: 1, resolution: res.clone(), dashed: true, dashSize: 1, gapSize: 0.8, transparent: true, opacity: 0.55, depthWrite: false });
    hidMat.depthFunc = THREE.GreaterDepth;
    const lg = lines(edgeLines(pos, topo));
    const edges = new LineSegments2(lg, edgeMat), hid = new LineSegments2(lg, hidMat);
    hid.computeLineDistances();
    edges.renderOrder = 2; hid.renderOrder = 1;
    mesh.add(edges, hid); group.add(mesh);
    return { mesh, fill, edgeMat, hidMat, edges, hid, topo, base: g, tint: 0, box: box(g).clone() };
  }

  function drop(v) {
    group.remove(v.mesh);
    v.mesh.geometry.dispose(); v.edges.geometry.dispose();
    v.fill.dispose(); v.edgeMat.dispose(); v.hidMat.dispose();
  }

  /** Move an existing view's corners without rebuilding what connects to what. */
  function move(v, pos) {
    const p = v.mesh.geometry.attributes.position, n = v.mesh.geometry.attributes.normal;
    p.array.set(pos); p.needsUpdate = true;
    normals(p.array, v.topo, n.array); n.needsUpdate = true;
    v.mesh.geometry.computeBoundingSphere();
    const e = edgeLines(p.array, v.topo);
    if (e.length) { v.edges.geometry.dispose(); const lg = lines(e); v.edges.geometry = lg; v.hid.geometry = lg; v.hid.computeLineDistances(); }
  }

  function dentArray(src, d) {
    const out = src.slice(), r2 = d.radius * d.radius;
    for (let i = 0; i < out.length; i += 3) {
      const x = out[i] - d.point[0], y = out[i + 1] - d.point[1], z = out[i + 2] - d.point[2];
      const q = (x * x + y * y + z * z) / r2;
      if (q > 9) continue;
      const w = Math.exp(-q) * d.amp;
      out[i] += d.dir[0] * w; out[i + 1] += d.dir[1] * w; out[i + 2] += d.dir[2] * w;
    }
    return out;
  }

  /** Redraw from the document. */
  function sync(d) {
    const seen = new Set();
    for (const obj of d.objects) {
      seen.add(obj.id);
      const L = live.get(obj.id);
      const g = L ? L.geometry : shape(obj);
      const dent = dents.get(obj.id);
      const dk = dent ? `${dent.amp.toFixed(4)},${dent.point.map((x) => x.toFixed(3))}` : '';
      let v = views.get(obj.id);
      if (!v || (v.src !== g && v.base.attributes.position.count !== g.attributes.position.count) || (v.src !== g && !L)) {
        const tint = v ? v.tint : 0;
        if (v) drop(v);
        v = buildView(obj, g); v.tint = tint; v.src = g; v.dk = '';
        views.set(obj.id, v);
      } else if (v.src !== g || v.dk !== dk) {
        move(v, dent ? dentArray(g.attributes.position.array, dent) : g.attributes.position.array);
        v.src = g; v.dk = dk; v.box = box(g).clone();
      }
      v.mesh.position.fromArray(obj.transform.position);
      const chosen = d.selection === obj.id;
      v.fill.color.set(chosen ? C.chosen : C.part).lerp(red, 0.45 * v.tint);
    }
    for (const [id, v] of views) if (!seen.has(id)) { drop(v); views.delete(id); }
  }

  /** Show a shape that is still being worked, or null to go back to the document. */
  function setLive(id, geometry) { if (geometry) live.set(id, { geometry }); else live.delete(id); }
  function setDent(id, dent) { if (dent && dent.amp > 1e-4) dents.set(id, dent); else dents.delete(id); }
  function setTint(id, r) { for (const [k, v] of views) v.tint = k === id ? r : 0; }

  const ndc = (x, y) => new THREE.Vector2((x / container.clientWidth) * 2 - 1, 1 - (y / container.clientHeight) * 2);

  /** What is under a viewport point: { id, point, normal (world), depth mm from the eye }. */
  function pick(x, y, only = null) {
    ray.setFromCamera(ndc(x, y), camera);
    let best = null;
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    for (const [id, v] of views) {
      if (only && id !== only) continue;
      const local = ray.ray.clone();
      local.origin.sub(v.mesh.position);
      const h = bvhOf(v.src).raycastFirst(local, THREE.DoubleSide);
      if (!h || (best && h.distance >= best.distance)) continue;
      // Smooth normal, so a round form feels round and not like its triangles.
      const a = h.face.a, n = v.mesh.geometry.attributes.normal, p = v.src.attributes.position;
      const bc = THREE.Triangle.getBarycoord(h.point, new THREE.Vector3().fromBufferAttribute(p, h.face.a), new THREE.Vector3().fromBufferAttribute(p, h.face.b), new THREE.Vector3().fromBufferAttribute(p, h.face.c), new THREE.Vector3());
      const nn = new THREE.Vector3();
      if (bc) [h.face.a, h.face.b, h.face.c].forEach((c, i) => nn.addScaledVector(new THREE.Vector3().fromBufferAttribute(n, c), bc.getComponent(i)));
      else nn.fromBufferAttribute(n, a);
      best = { id, distance: h.distance, local: h.point.clone(), point: h.point.clone().add(v.mesh.position), normal: nn.normalize() };
    }
    if (best) best.depth = best.point.clone().sub(camera.position).dot(fwd);
    return best;
  }

  function project(p) {
    const q = p.clone().project(camera);
    return { x: (q.x + 1) / 2 * container.clientWidth, y: (1 - q.y) / 2 * container.clientHeight, behind: q.z > 1 };
  }
  function screenAxis(o, axis) { const a = project(o), b = project(o.clone().add(axis)); return { x: b.x - a.x, y: b.y - a.y }; }
  /** mm covered by one px at a world point. */
  function mmPerPx(p) {
    const depth = Math.max(0.1, p.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())));
    return (2 * depth * Math.tan((camera.fov * Math.PI) / 360)) / container.clientHeight;
  }

  function frame(onlyId = null) {
    const b = new THREE.Box3();
    for (const [id, v] of views) if (!onlyId || id === onlyId) b.union(v.box.clone().translate(v.mesh.position));
    if (b.isEmpty()) b.set(new THREE.Vector3(-15, 0, -15), new THREE.Vector3(15, 20, 15));
    const c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3()).length();
    const dir = camera.position.clone().sub(controls.target).normalize();
    controls.target.copy(c);
    camera.position.copy(c).addScaledVector(dir, size / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 1.65);
    camera.near = Math.max(0.05, size / 100); camera.far = size * 60 + 2000; camera.updateProjectionMatrix();
    controls.update();
  }

  resize();
  return {
    renderer, camera, controls, sync, setLive, setDent, setTint, pick, project, screenAxis, mmPerPx, frame,
    render: () => renderer.render(scene, camera),
    boxOf: (id) => views.get(id)?.box, openShare: (id) => views.get(id)?.topo.openShare ?? 0,
    triangles: (id) => (views.get(id)?.src.attributes.position.count || 0) / 3, preview,
  };
}
