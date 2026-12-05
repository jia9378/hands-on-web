# Hands On CAD

A browser CAD tool where the form pushes back. Web Tools final project and the no-hardware branch of the thesis *Hands On*.

Plain HTML, CSS and JavaScript modules. No build step. Libraries load from jsDelivr through the import map in `studio.html` (pinned versions).

## Run locally

```bash
python3 -m http.server 8642
```

Then open http://localhost:8642/studio.html. (Opening the file directly does not work: ES modules need a server.)

## Studio

- **Upload** an STL or OBJ (button, or drop it on the model view). It stays in your browser.
- **Touch (T)** reads a form. **Stretch (S)** and **Bend (B)** work it with the plain cursor or the pliers. **Hammer (H)** dents, **File (G)** chamfers an edge, **Drill (D)** cuts a hole (boolean difference): press, then turn in circles.
- With a tool, the gap between tool and hand is the force. When the tether is taut, draw back and stroke again.
- The material slider runs from malleable (clay) to rigid (metal).
- **Tool sizes:** hammer face, file width and drill diameter are set in the inspector.
- **Webcam:** pinch on the part to grip, pinch on empty space or open your palm to turn the view.
- **Phone:** press Phone in the top bar and scan the code. This needs the site on GitHub Pages, because a phone cannot open localhost.
- Drag empty space (or Alt-drag) to orbit, right-drag to pan, scroll to zoom. Arrow keys work the current operation without the mouse. R resistance, F frame, Delete, ⌘Z / ⇧⌘Z.

How the feel works, and why: [docs/mouse-feel.md](docs/mouse-feel.md).

## Build status

- [x] Phase 1: skeleton (scene in mm, grid, orbit, create, undo, STL export)
- [x] Phase 2: mouse + resistance (pointer lock, virtual cursor, on/off, meter, sound, keyboard fallback)
- [x] Mouse feel redesign: material-driven resistance, touch point and push direction, Stretch and Bend
- [x] Touch, upload, effort, tethered tools, felt structure, drill (boolean difference)
- [x] Adjustable tool sizes, webcam hands, phone as a tool
- [ ] Next: extrude and curve, fillet, scale
- [ ] Phase 4: webcam
- [ ] Phase 5: phone
- [ ] Phase 6: surface
- [ ] Phase 7: test sessions and write-up

Material values are starting points, to be tuned in testing.
