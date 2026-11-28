# Hands On CAD

A browser CAD tool where the form pushes back. Web Tools final project and the no-hardware branch of the thesis *Hands On*.

Plain HTML, CSS and JavaScript modules. No build step. Libraries load from jsDelivr through the import map in `studio.html` (pinned versions).

## Run locally

```bash
python3 -m http.server 8642
```

Then open http://localhost:8642/studio.html. (Opening the file directly does not work: ES modules need a server.)

## Studio controls

- **Stretch (S):** grab any face and pull it out or push it in. **Bend (B):** grab the side and push it sideways.
- The **material** slider runs from malleable (clay) to rigid (metal) and changes how hard the form pushes back.
- Drag empty space (or Alt-drag anywhere) to orbit, right-drag to pan, scroll to zoom.
- Keys: ↑ ↓ stretch the top, ← → bend (Shift ×4, Alt ÷5) · 1 2 3 cube, sphere, cylinder · R resistance on/off · F frame · Delete · ⌘Z / ⇧⌘Z.

How the mouse feel is designed, and why: [docs/mouse-feel.md](docs/mouse-feel.md).

## Build status

- [x] Phase 1: skeleton (scene in mm, grid, orbit, create, undo, STL export)
- [x] Phase 2: mouse + resistance (pointer lock, virtual cursor, on/off, meter, sound, keyboard fallback)
- [x] Mouse feel redesign: material-driven resistance, touch point and push direction, Stretch and Bend
- [ ] Phase 3: scale, curve, boolean difference, material tint per face
- [ ] Phase 4: webcam
- [ ] Phase 5: phone
- [ ] Phase 6: surface
- [ ] Phase 7: test sessions and write-up

Material values are starting points, to be tuned in testing.
