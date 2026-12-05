# How it feels, and why

The rule: **resistance tells the truth about the object.** It is measured on the part, never added for show.

## Effort is the input (`resistance/effort.js`)

The tool is tied to the hand. The gap between them is the force, `F = tanh(gap / 55 px)`. Forward hand travel does work, and the form gives `dx = du · min(1, F / R)`.

- Small R (clay): the tool keeps up, so one push is enough.
- Large R (metal): the gap fills until the tether is taut at 150 px. Reaching further does nothing. Draw back and stroke again.
- The hammer stores speed while lifted and delivers it on contact, so a fast blow does more than a slow one.
- The drill is cranked. The circle's size is the lever, the turning is the work.
- The file trails by its friction and cuts only while it slides.
- Resistance off: the shape follows the hand exactly, as in normal CAD.

`R = base(material) · structure · (1 + hardening · strain²)`.

## Structure is felt (`core/structure.js`, `core/geometry.js`)

- **Touch, dent, file:** rays are cast into the material in a cone. Thin walls return short rays, and near an edge the rays leave through the side, so both give more easily.
- **Stretch:** the cross-section area is measured slice by slice. Every slice carries the same pull, so thin slices stretch more.
- **Bend:** a cantilever fixed at the base, with each slice's stiffness from its area squared. A neck bends, the thick part above it stays straight.
- **Drill:** the axis is measured for solid and cavity. The bit drops through air and softens just before it breaks through.

Values are relative to the part's size, so an uploaded part of any scale is workable. They are not engineering figures: there is no yield strength or Young's modulus here.

## Touch (`ops/touch.js`)

After Lécuyer, Burkhardt & Etienne (2004): hand travel is spent pixel by pixel. Uphill (toward the eye) costs more, downhill less. A steady slope fades as you get used to it, and a sharp edge costs a fixed amount extra. The two additions (the fade and the edge) are ours, not from the paper.

## What comes from the papers and what is ours

- From the papers: changing the control/display ratio to suggest slope (Lécuyer 2004) and weight through work (Samad 2019); using sound, keeping cues consistent and priming the user (Pusch & Lécuyer 2011).
- Ours, untested: stroke-based effort, the tether as a force gauge, cranking a drill, hammer speed, the material curves, springback, and edge catch. User testing has to show whether people feel them.

## Tool sizes

- **Hammer face:** the same blow spread over a bigger face presses less per mm². A small face dents deep and narrow, a large one broad and shallow. In testing, four equal blows on wood went 2.99 mm deep with a 2 mm face, 1.72 mm with 5 mm and 0.38 mm with 12 mm.
- **File width:** the width sets how long a flat the file cuts. A wider file takes off less per stroke.
- **Outline:** the outline of the face is drawn on the surface under the pointer, so you can see the size before you strike.

## Camera (`input/webcam.js`, `input/gesture.js`)

MediaPipe Hand Landmarker runs in the browser. The model is about 8 MB and loads from Google's model store the first time.

- **Pinch:** thumb and index tips meet, measured against palm size, with two thresholds so the pinch doesn't flicker. A pinch on the part grips it. A pinch on empty space turns the view.
- **Open palm:** turns the view.
- **Any other hand:** moves a pointer, so you can aim before you pinch.
- **Smoothing:** the position is smoothed with a One Euro filter, and the middle 70% of the camera frame covers the whole view.

The hand writes to the same bus as the mouse, so effort, tether and structure all apply.

## Phone (`input/phone-host.js`, `phone.html`, `js/phone/phone.js`)

**Pairing.** The Studio opens a PeerJS room and shows a QR code. The encoder is `ui/qr.js`, written for this project and checked with macOS's QR reader.

**On the phone:**
- one finger on the pad aims a pointer;
- holding Grip turns pad drags into pushes;
- with "Tilt pushes" on, leaning the phone keeps pushing.

**Feedback.** The Studio sends the force back about 30 times a second.
- Android vibrates, with pulse length following the force, and gives a short buzz on each blow and edge.
- An iPhone cannot vibrate from a web page, so its screen tints red and it plays a tone.

**What it needs.** The link is peer to peer. PeerJS's public server only introduces the two ends. A phone cannot open the Studio on localhost, and tilt needs HTTPS, so pairing needs the site on GitHub Pages.

## Limits

- Boolean cuts need a closed solid. Open uploads can be touched, stretched, bent and dented, not cut.
- Dents and bends move corners, they do not conserve volume.
- The cut meshes have T-junctions, as boolean results often do. Check an export in the slicer.
