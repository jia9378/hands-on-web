# Hands On CAD

A browser CAD tool where the form pushes back. Web Tools final project and the no-hardware branch of the thesis *Hands On*.

Plain HTML, CSS and JavaScript modules. No build step. Libraries load from jsDelivr through the import map in `studio.html` (pinned versions).

## Run locally

```bash
python3 -m http.server 8642
```

Then open http://localhost:8642/studio.html. (Opening the file directly does not work: ES modules need a server.)

## Studio controls

- Drag the top face of a cylinder or cube to extrude. Drag empty space to orbit, right-drag to pan, scroll to zoom.
- ↑ ↓ extrude the selected object by 0.1 mm (Shift 1 mm, Alt 0.01 mm).
- 1 2 3 create cube, sphere, cylinder · R resistance on/off · F frame · Delete · ⌘Z / ⇧⌘Z.

## Build status

- [x] Phase 1: skeleton (scene in mm, grid, orbit, create, undo, STL export)
- [x] Phase 2: mouse + extrude + resistance (pointer lock, virtual cursor, on/off, meter, sound, keyboard fallback)
- [ ] Phase 3: scale, curve, boolean difference, material tint per face
- [ ] Phase 4: webcam
- [ ] Phase 5: phone
- [ ] Phase 6: surface
- [ ] Phase 7: test sessions and write-up

Material limit values are examples, not a casting spec yet.
