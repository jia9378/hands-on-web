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

## Limits

- Boolean cuts need a closed solid. Open uploads can be touched, stretched, bent and dented, not cut.
- Dents and bends move corners, they do not conserve volume.
- The cut meshes have T-junctions, as boolean results often do. Check an export in the slicer.
