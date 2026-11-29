// Uploaded meshes. The document only holds a meshId; the triangles live here, never
// change, and are kept in IndexedDB so undo and autosave stay light.

const DB = 'hands-on-cad', STORE = 'meshes';
const mem = new Map(); // meshId -> Float32Array of triangle corners, in file units

function db() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}

export function get(id) { return mem.get(id) || null; }

export async function put(id, positions) {
  mem.set(id, positions);
  try {
    const d = await db();
    await new Promise((ok, no) => {
      const t = d.transaction(STORE, 'readwrite');
      t.objectStore(STORE).put(positions, id);
      t.oncomplete = ok; t.onerror = () => no(t.error);
    });
    return true;
  } catch (e) { return false; } // private window: works until the tab closes
}

/** Bring back the meshes a saved document needs. Returns the ids that are missing. */
export async function restore(ids) {
  const missing = [];
  for (const id of ids) {
    if (mem.has(id)) continue;
    try {
      const d = await db();
      const v = await new Promise((ok, no) => {
        const q = d.transaction(STORE).objectStore(STORE).get(id);
        q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
      });
      if (v) mem.set(id, v); else missing.push(id);
    } catch (e) { missing.push(id); }
  }
  return missing;
}
