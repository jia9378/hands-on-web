// STL export. Built from the document (not the screen), in mm, turned z-up for slicers.

import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { buildGeometry } from './geometry.js';

export function toSTL(d, { binary = true } = {}) {
  const root = new THREE.Group();
  for (const obj of d.objects) {
    const mesh = new THREE.Mesh(buildGeometry(obj));
    mesh.position.fromArray(obj.transform.position);
    mesh.rotation.fromArray(obj.transform.rotation);
    root.add(mesh);
  }
  root.rotation.x = Math.PI / 2; // y-up (screen) to z-up (slicer); units stay mm
  root.updateMatrixWorld(true);
  const out = new STLExporter().parse(root, { binary });
  root.traverse((o) => o.geometry && o.geometry.dispose());
  return out;
}

export function download(d) {
  const data = toSTL(d);
  const blob = new Blob([data], { type: 'model/stl' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (d.name || 'hands-on-cad').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.stl';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
