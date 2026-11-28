// three.js renderer, camera, grid and orbit. The scene is in millimetres:
// one three.js unit is one mm, y is up (STL export turns it to z-up).
// The view is rebuilt from the document; nothing here owns model state.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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

/** Geometry for one document object, in mm, base on y = 0. */
export function geometryFor(obj) {
  const p = obj.params;
  let g;
  switch (obj.type) {
    case 'cube':
      g = new THREE.BoxGeometry(p.w, p.h, p.d);
      g.translate(0, p.h / 2, 0);
      break;
    case 'sphere':
      g = new THREE.SphereGeometry(p.r, 64, 32);
      g.translate(0, p.r, 0);
      break;
    case 'cylinder': {
      const wall = p.wall || 0;
      if (wall > 0 && wall < p.r) {
        // A ring: an annulus extruded by h, flat caps and sharp edges.
        const shape = new THREE.Shape();
        shape.absarc(0, 0, p.r, 0, Math.PI * 2, false);
        const hole = new THREE.Path();
        hole.absarc(0, 0, p.r - wall, 0, Math.PI * 2, true);
        shape.holes.push(hole);
        g = new THREE.ExtrudeGeometry(shape, { depth: p.h, bevelEnabled: false, curveSegments: 96 });
        g.rotateX(-Math.PI / 2); // extrude +z becomes +y
      } else {
        g = new THREE.CylinderGeometry(p.r, p.r, p.h, 96, 1);
        g.translate(0, p.h / 2, 0);
      }
      break;
    }
    default:
      g = new THREE.BufferGeometry();
  }
  return g;
}

/** The world position of the object's top face centre, in mm. */
export function topOf(obj) {
  const [x, y, z] = obj.transform.position;
  const h = obj.type === 'sphere' ? obj.params.r * 2 : obj.params.h;
  return new THREE.Vector3(x, y + h, z);
}

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(COLORS.paper, 1);
  container.prepend(renderer.domElement);
  renderer.domElement.tabIndex = 0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
  camera.position.set(38, 30, 46);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 2, 0);
  controls.enableDamping = false;
  controls.screenSpacePanning = true;
  controls.minDistance = 5;
  controls.maxDistance = 1500;
  controls.update();

  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(0.6, 1, 0.4);
  camera.add(sun); // light follows the view, so the tones read the same from any side
  scene.add(camera);

  // Grid: 1 mm minor, 10 mm major, 200 mm across.
  const minor = new THREE.GridHelper(200, 200, COLORS.minor, COLORS.minor);
  const major = new THREE.GridHelper(200, 20, COLORS.rule, COLORS.rule);
  major.position.y = 0.001;
  scene.add(minor, major);

  const ramp = toonRamp();
  const group = new THREE.Group();
  scene.add(group);

  // Dashed limit guide (red), shown at a height above the active object.
  const limitGroup = new THREE.Group();
  limitGroup.visible = false;
  scene.add(limitGroup);
  const limitMat = new THREE.LineDashedMaterial({ color: COLORS.red, dashSize: 0.6, gapSize: 0.4 });
  let limitKey = '';

  const views = new Map(); // id -> { key, mesh, edges, fillMat, edgeMat }
  const raycaster = new THREE.Raycaster();

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function buildView(obj) {
    const geom = geometryFor(obj);
    const fillMat = new THREE.MeshToonMaterial({
      color: COLORS.panel.clone(), gradientMap: ramp,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    const mesh = new THREE.Mesh(geom, fillMat);
    mesh.userData.id = obj.id;
    const edgeMat = new THREE.LineBasicMaterial({ color: COLORS.text.clone() });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom, 30), edgeMat);
    mesh.add(edges);
    return { mesh, edges, fillMat, edgeMat };
  }

  /** Redraw from the document. Only objects whose parameters changed are rebuilt. */
  function sync(d) {
    const seen = new Set();
    for (const obj of d.objects) {
      seen.add(obj.id);
      const key = obj.type + JSON.stringify(obj.params);
      let v = views.get(obj.id);
      if (!v || v.key !== key) {
        if (v) dispose(v);
        v = { ...buildView(obj), key, tint: 0 };
        views.set(obj.id, v);
        group.add(v.mesh);
      }
      const [x, y, z] = obj.transform.position;
      v.mesh.position.set(x, y, z);
      const [rx, ry, rz] = obj.transform.rotation;
      v.mesh.rotation.set(rx, ry, rz);
      v.selected = d.selection === obj.id;
      paint(v);
    }
    for (const [id, v] of views) {
      if (!seen.has(id)) { dispose(v); views.delete(id); }
    }
  }

  function paint(v) {
    const base = v.selected ? COLORS.selected : COLORS.panel;
    v.fillMat.color.copy(base).lerp(COLORS.red, 0.55 * v.tint);
    v.edgeMat.color.copy(v.selected ? COLORS.ink : COLORS.text).lerp(COLORS.red, v.tint);
  }

  function dispose(v) {
    group.remove(v.mesh);
    v.mesh.geometry.dispose();
    v.edges.geometry.dispose();
    v.fillMat.dispose();
    v.edgeMat.dispose();
  }

  /** Blend an object toward red by r (0..1). Read by output/tint.js. */
  function setTint(id, r) {
    for (const [vid, v] of views) {
      const t = vid === id ? r : 0;
      if (v.tint !== t) { v.tint = t; paint(v); }
    }
  }

  /** Show the dashed limit at height (mm, above the object's base), or hide it. */
  function showLimit(obj, height) {
    if (!obj || !Number.isFinite(height)) { limitGroup.visible = false; return; }
    const key = obj.id + JSON.stringify(obj.params) + height + obj.transform.position;
    limitGroup.visible = true;
    if (key === limitKey) return;
    limitKey = key;
    for (const c of [...limitGroup.children]) { c.geometry.dispose(); limitGroup.remove(c); }
    const pts = [];
    const [x, y, z] = obj.transform.position;
    if (obj.type === 'cube') {
      const hw = obj.params.w / 2 + 0.6, hd = obj.params.d / 2 + 0.6;
      pts.push([-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-hw, -hd]);
    } else {
      const r = obj.params.r + 0.6;
      for (let i = 0; i <= 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
    }
    const geom = new THREE.BufferGeometry().setFromPoints(pts.map(([a, b]) => new THREE.Vector3(x + a, y + height, z + b)));
    const line = new THREE.Line(geom, limitMat);
    line.computeLineDistances();
    limitGroup.add(line);
  }

  function ndc(x, y) {
    const w = container.clientWidth, h = container.clientHeight;
    return new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1);
  }

  /** Raycast at a screen point (px in the viewport). Returns { id, face, point } or null. */
  function pick(x, y) {
    raycaster.setFromCamera(ndc(x, y), camera);
    const hits = raycaster.intersectObjects(group.children, false);
    if (!hits.length) return null;
    const hit = hits[0];
    const id = hit.object.userData.id;
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null;
    const face = n && n.y > 0.9 ? 'top' : n && n.y < -0.9 ? 'bottom' : 'side';
    return { id, face, point: hit.point.clone() };
  }

  /** World point (mm) to viewport px. */
  function project(v3) {
    const p = v3.clone().project(camera);
    return { x: (p.x + 1) / 2 * container.clientWidth, y: (1 - p.y) / 2 * container.clientHeight };
  }

  /** Screen px for one mm along a world axis at a point: the vector a 1 mm move travels on screen. */
  function screenAxis(origin, axis) {
    const a = project(origin);
    const b = project(origin.clone().add(axis));
    return { x: b.x - a.x, y: b.y - a.y };
  }

  /** Fit the camera to all objects (or the grid centre when empty). */
  function frame(d) {
    const box = new THREE.Box3();
    for (const v of views.values()) box.expandByObject(v.mesh);
    if (box.isEmpty()) box.set(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 4, 10));
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dir = camera.position.clone().sub(controls.target).normalize();
    const dist = Math.max(20, size / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 1.2);
    controls.target.copy(centre);
    camera.position.copy(centre).addScaledVector(dir, dist);
    controls.update();
  }

  function render() {
    renderer.render(scene, camera);
  }

  return {
    renderer, camera, controls, scene,
    sync, setTint, showLimit, pick, project, screenAxis, frame, render,
    meshes: () => [...views.values()].map((v) => v.mesh),
  };
}
