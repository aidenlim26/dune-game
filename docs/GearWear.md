# Weapon and armour wear

Only a confirmed hit or guard break leaves a mark. The [combat event](../src/shared.ts) supplies the contact point in metres. [Wear placement](../src/wear/index.ts) uses the fighter's position and facing from that step and the last pose before recoil. Each mark then travels with the gear. A kick leaves a dry scuff on the defender.

| Action | What to look for |
| --- | --- |
| Shift + left click · Sweep | A broad, low score across the belt and pouches, with a longer wipe along the cutting edge. If the target ducks, the same attack can catch a higher plate. |
| R · Reverse | A short diagonal score with a gap before the last nick. The blade chips lean in the direction of the draw. |
| E · Collar | A nearly level scrape on the upper armour. A lateral hit can also nick the near shoulder. A raised shoulder can sit beside the helmet during windup. |
| High contact | A short dry chip on a helmet plate or visor. On the hooded rider the mark stays on the collar. |

The [brush](../src/wear/paint.ts) tapers the two ends of a cut. The shader uses the material and bevel values already on the mesh to expose brighter chips where a stroke crosses a rivet or buckle. The fittings remain attached. All damage is cosmetic. A contact selects a surface by joint and height, so the mark can span multiple overlapping pieces on that joint.

## How marks stay attached

The [material](../src/wear/surface.ts) samples one 512 × 512 RGBA mask in unposed joint coordinates. The first-person and world blades share that mask. No detached decals, new meshes or additional draw passes are needed.

| Mask rows | Surface |
| --- | --- |
| 4–48 | Belt and fittings on the hips |
| 58–248 | Plates, straps, collar and the back of the mantle |
| 262–378 | Blade, following the profile of the forged edge |
| 390–507 | Left shoulder, helmet in the middle 256 columns, right shoulder |

The chest, belt and helmet wrap at the back. Four columns on each side of the helmet repeat the opposite edge for filtering. Each shoulder clips to its own strip. Grooves, bright lips, optional stains and dust occupy separate channels. Turning blood off clears the stain channel on both fighters. Turning it back on only affects future hits. The CPU mask survives `release()` so the renderer can upload the same marks after a graphics reset. Disposal restores the original materials.

## Visual references

- In [The Met’s close-up of a steel bascinet](https://images.metmuseum.org/CRDImages/aa/original/sfsb04.3.241%286_12-07%29s4d5.JPG), the raised rivets catch small bright highlights beside a dark, uneven line. That contrast informed the chipped edges on fasteners. [The catalogue entry](https://www.metmuseum.org/art/collection/search/21988) gives the object’s context.
- [Finarte’s helmet detail](https://api.finarte.it/api/lotto/immagine/173117/1) shows fine lines fading across a curved plate beside a brighter ridge. The dry helmet scrape narrows near the crown and breaks before its final nick.
- The [close combat breakdown](https://www.youtube.com/shorts/6N3QAb3RIGM) and the [wider trailer view around 47 seconds](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=47s) show how quickly an arm can obscure the point of contact. The sweep and collar strokes continue from the first contact across the curved plate. The [overhead camera example](https://www.youtube.com/shorts/8oG1gjePFAU) informed the check for small, readable marks on the top of a shoulder.

All mark patterns are generated locally. The game includes no images or footage from the references.

## Local verification

Run these commands from the project root.

```sh
node --import tsx --test tests/wear*.test.ts
node_modules/.bin/oxlint src/wear tests/wear*.test.ts tools/wear
node tools/wear/capture.mjs
```

The [Chrome check](../tools/wear/capture.mjs) writes comparisons to `.playtest/wear-v2-contacts/studio/`. Compare `clean-gear.png`, `helmet.png`, `collar.png`, `reverse.png` and `sweep.png` in order. The contacts accumulate. Compare `turned.png` with `sweep.png` to check that only the helmet mark follows the head. The test also checks redraw after release, the blood toggle, disposal and a second fighter sharing the same geometry. Its 150-contact timing measures both brush calls together and excludes rendering.

For a live check, choose The Salt Pass, lock on with Tab and strike at close range. Press V after contact to inspect the blade. Restart between attacks to isolate the marks. Use the blood setting to check that dry chips remain.
