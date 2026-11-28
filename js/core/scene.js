// three.js renderer, camera, grid and orbit. The scene is in millimetres:
// one three.js unit is one mm, y is up (STL export turns it to z-up).
// The view is rebuilt from the document; nothing here owns model state.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildGeometry } from './geometry.js';

const COLORS = {
  paper: new THREE.Color('#FBF6E6'),
  panel: new THREE.Color('#FFFDF7'),
  ink: new THREE.Color('#000000'),
  text: new THREE.Color('#464646'),
  rule: new THREE.Color('#CCC4B3'),
  minor: new THREE.Color('#EFE9D9'),
  red: new THREE.Color('#B71313'),
  selected: new THREE.Color('#F3ECD8'),
};

// Three flat tones: line drawing, no gradients.
function toonRamp() {
  const data = new Uint8Array([150, 215, 255]);
  const tex = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(COLORS.paper, 1);
  container.prepend(renderer.domElement);
  renderer.domElement.tabIndex = 0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
  camera.position.set(60, 48, 72);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 10, 0);
  controls.enableDamping = false;
  controls.screenSpacePanning = true;
  controls.minDistance = 5;
  controls.maxDistance = 1500;
  controls.update();

  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(0.8, 1, 0.3);
  sun.target.position.set(0, 0, -1);
  camera.add(sun, sun.target); // light follows the view, so the tones read the same from any side
  scene.add(camera);

  // Grid: 1 mm minor, 10 mm major, 200 mm across.
  const minor = new THREE.GridHelper(200, 200, COLORS.minor, COLORS.minor);
  const major = new THREE.GridHelper(200, 20, COLORS.rule, COLORS.rule);
  major.position.y = 0.001;
  scene.add(minor, major);

  const ramp = toonRamp();
  const group = new THREE.Group();
  scene.add(group);

  // Force arrow at the touch point (red: resistance only).
  const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1, COLORS.red, 1, 0.6);
  arrow.visible = false;
  arrow.line.material.depthTest = false;
  arrow.cone.material.depthTest = false;
  arrow.renderOrder = 10;
  scene.add(arrow);

  const views = new Map(); // id -> view
  const dents = new Map(); // id -> live dent (view only)
  const raycaster = new THREE.Raycaster();

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function buildView(obj, dent) {
    const geom = buildGeometry(obj, { dent });
    const fillMat = new THREE.MeshToonMaterial({
      color: COLORS.panel.clone(), gradientMap: ramp,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    const mesh = new THREE.Mesh(geom, fillMat);
    mesh.userData.id = obj.id;
    const edgeMat = new THREE.LineBasicMaterial({ color: COLORS.text.clone() });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom, 35), edgeMat);
    mesh.add(edges);
    return { mesh, edges, fillMat, edgeMat };
  }

  /** Redraw from the document. Only objects whose shape changed are rebuilt. */
  function sync(d) {
    const seen = new Set();
    for (const obj of d.objects) {
      seen.add(obj.id);
      const dent = dents.get(obj.id) || null;
      const key = obj.type + JSON.stringify(obj.params) + JSON.stringify(obj.ops) + JSON.stringify(dent);
      let v = views.get(obj.id);
      if (!v || v.key !== key) {
        const tint = v ? v.tint : 0;
        if (v) dispose(v);
        v = { ...buildView(obj, dent), key, tint };
        views.set(obj.id, v);
        group.add(v.mesh);
      }
      v.mesh.position.fromArray(obj.transform.position);
      v.mesh.rotation.fromArray(obj.transform.rotation);
      v.selected = d.selection === obj.id;
      paint(v);
    }
    for (const [id, v] of views) {
      if (!seen.has(id)) { dispose(v); views.delete(id); }
    }
  }

  function paint(v) {
    const base = v.selected ? COLORS.selected : COLORS.panel;
    v.fillMat.color.copy(base).lerp(COLORS.red, 0.4 * v.tint);
    v.edgeMat.color.copy(v.selected ? COLORS.ink : COLORS.text).lerp(COLORS.red, v.tint);
  }

  function dispose(v) {
    group.remove(v.mesh);
    v.mesh.geometry.dispose();
    v.edges.geometry.dispose();
    v.fillMat.dispose();
    v.edgeMat.dispose();
  }

  /** Blend one object toward red by r (0..1). Read by output/tint.js. */
  function setTint(id, r) {
    for (const [vid, v] of views) {
      const t = vid === id ? r : 0;
      if (Math.abs(v.tint - t) > 1e-3) { v.tint = t; paint(v); }
    }
  }

  /** A live dent under the touch point, in the object's local mm. null clears it. */
  function setDent(id, dent) {
    if (dent) dents.set(id, dent);
    else dents.delete(id);
  }

  /** The force arrow: world point, unit direction, length in mm (0 hides it). */
  function setForce(point, dir, length) {
    if (!point || length <= 0.01) { arrow.visible = false; return; }
    arrow.visible = true;
    arrow.position.copy(point);
    arrow.setDirection(dir);
    arrow.setLength(length, Math.min(length * 0.35, 3), Math.min(length * 0.22, 1.8));
  }

  function ndc(x, y) {
    const w = container.clientWidth, h = container.clientHeight;
    return new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1);
  }

  /** Raycast at a screen point (px in the viewport). Returns { id, point, normal } in world mm, or null. */
  function pick(x, y) {
    raycaster.setFromCamera(ndc(x, y), camera);
    const hits = raycaster.intersectObjects(group.children, false);
    if (!hits.length) return null;
    const hit = hits[0];
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    return { id: hit.object.userData.id, point: hit.point.clone(), normal };
  }

  /** World point (mm) to viewport px. */
  function project(v3) {
    const p = v3.clone().project(camera);
    return { x: (p.x + 1) / 2 * container.clientWidth, y: (1 - p.y) / 2 * container.clientHeight };
  }

  /** Screen px travelled by a 1 mm move along a world axis at a point. */
  function screenAxis(origin, axis) {
    const a = project(origin);
    const b = project(origin.clone().add(axis));
    return { x: b.x - a.x, y: b.y - a.y };
  }

  /** Fit the camera to all objects (or the grid centre when empty). */
  function frame() {
    const box = new THREE.Box3();
    for (const v of views.values()) box.expandByObject(v.mesh);
    if (box.isEmpty()) box.set(new THREE.Vector3(-15, 0, -15), new THREE.Vector3(15, 20, 15));
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dir = camera.position.clone().sub(controls.target).normalize();
    const dist = Math.max(30, size / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 2.2);
    controls.target.copy(centre);
    camera.position.copy(centre).addScaledVector(dir, dist);
    controls.update();
  }

  function render() {
    renderer.render(scene, camera);
  }

  return {
    renderer, camera, controls, scene,
    sync, setTint, setDent, setForce, pick, project, screenAxis, frame, render,
  };
}
