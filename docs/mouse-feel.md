# How the mouse feels: the pseudo-haptic design

This note explains how Hands On CAD makes a plain mouse feel like it is pushing on a material. It also explains why each cue is there. Code references are to `js/`.

## What the papers say, in short

- **Pusch & Lécuyer (2011), *Pseudo-Haptics: From the Theoretical Foundations to Practical System Design Guidelines*.** The brain merges sight, sound and the body's own sense of movement into one best guess. An illusion holds only when the cues agree with each other and with what we already know about the world. The design steps are:
  - Find a physical law the user already knows.
  - Tie it to visible spatial parameters.
  - Keep each conflict small.
  - Add extra cues (sound, touch) for the parts you can't control.
  - Prime the user with the story before they start.

  They also point out that sound is barely used, and that lag and an incoherent picture break the illusion.
- **Lécuyer, Burkhardt & Etienne (2004), *Feeling Bumps and Holes*.** Changing the cursor's speed (the control/display ratio) alone is enough for people to feel a shape and even draw its profile. Changes in speed that are stronger and steeper are recognised better than gentle, linear ones.
- **Samad et al. (2019), *Pseudo-Haptic Weight*.** Moving the shown hand less than the real one makes an object feel heavier. People report this as a real sensation, not a metaphor, and it does not break their sense that the hand is theirs. They explain it as the brain estimating the *work* done: the same effort for less visible movement must mean a heavier object. The offset builds up while you hold the object and is removed after you let go.

## The laws we borrow

| What you feel | Physical law it follows | Where in code |
| --- | --- | --- |
| A rigid material is heavy to move from the start | Stiffness: force = k · displacement, with k set by the material | `resistance/materials.js` `k0` |
| The further you stretch or bend, the harder it gets | Strain hardening: stiffness rises with strain | `resistance/resistance.js` `kh · (strain/0.5)²` |
| Going back toward the made shape is easier | Elastic recovery: the material "wants" to return | `away` in `ops/stretch.js` and `ops/bend.js` |
| Metal holds, then suddenly gives | Yield point: elastic until the stress passes yield, then plastic flow | `yieldFrac`, the *hold → yield → flow* phases in `studio.js` |
| Pushing near the base of a bend is hard, near the top is easy | Lever and cantilever beam: deflection ∝ t²(3 − t) | `bendShape`, `lever` in `ops/bend.js` |
| Metal springs back a little when you let go | Elastic springback after plastic bending | `springback`, the release animation in `studio.js` |

## The cues, all driven by the same grab

1. **Control/display gain (the "hard to move" cue, kept as the core).** The surface moves less than your hand by a factor of `gain`. The cursor is pinned to the touch point on the surface, not to your hand. So the cursor, and the material under it, visibly fall behind your hand, and you have to move further to get the same change. This is the cue from Lécuyer and from Samad.
2. **Hold and yield.** A rigid material first shows only a small elastic give. Then, as soon as your hand passes the yield point, it gives way with a crack. This is a change in speed that is strong and sudden, which Lécuyer found easiest to read.
3. **Touch point and force direction.** Where you grab and which way you move are both used:
   - **Stretch:** your move is projected on the surface normal. Pulling out lengthens the shape and pushing in compresses it, anchored at the opposite side.
   - **Bend:** your move across the floor plane bends the shape like a beam fixed at its base. The higher you touch, the easier it bends.
4. **Local dent.** The surface under the cursor dents in the direction you push, or bulges if you pull. This happens before and while the material gives, in the spirit of the visual-deformation stiffness piston in Lécuyer's 2000 work. Clay dents deep and narrow; metal dents shallow and wide. The dent is only shown, never saved, and it recovers when you let go.
5. **Force arrow.** A red arrow at the touch point shows the direction you are pushing and how hard.
6. **Cursor squash and spring.** The cursor squashes along the push direction, as in the cursor-size cue of Lécuyer's 2008 follow-up study. A drawn spring joins the cursor to a faint mark where your hand "is", so the tension can be seen. The spring turns red as the force rises.
7. **Sound** (the modality the guidelines say is underused):
   - a body tone whose pitch comes from the material and whose loudness follows the force,
   - grain clicks while the material flows, denser when it flows faster,
   - a crack at the yield point,
   - a blip when it springs back.

   The timbre runs from dull and short for clay to bright and ringing for metal.
8. **Priming.** The material slider names the material and says in one line how it will behave, for example "holds until you push past its yield point". This follows the guidelines' advice on priming the user.

## What stays out, on purpose

- **No height limit.** Resistance comes from the material and from how far the shape already is from how it was made, not from a number to hit.
- **No smoothing delay.** The cursor stays exactly on the material, every frame. The guidelines warn that lag gets read as the system being slow, not as a material.
- **Resistance off** turns off the gain change, the yield, the springback, the dent, the arrow and the spring. That gives plain CAD for the comparison test.

## Knobs to tune in testing

- **Material slider:** rigidity from 0 to 1.
- **Stiffness:** scales `k0`, how heavy the material feels from the first move.
- **Hardening:** scales `kh`, how much heavier it gets with strain.
- **Material curves:** the per-material values (yield, springback, dent, sound) are in `props()` in `resistance/materials.js`.
