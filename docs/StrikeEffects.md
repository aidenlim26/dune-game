# Strike effects

The moving blade gives the direction of the strike. The point of contact tells the player whether the edge reached armour or met a guard. Both cues use simulation time, including during hit-stop and replay.

| Attack | Input | What to look for |
| --- | --- | --- |
| Sweep | Shift + left click | The point travels in a broad arc near the belt. Drops leave in the direction the edge was moving at each hit. |
| Reverse | R | The wrist stays high and the cut draws out to the right. The short trace ends before the hand returns. |
| Collar | E | The edge passes across the upper armour. The spray stays near the height of the cut before gravity pulls it down. |

## Reference observations

- In the [cropped charge at 0:02](https://www.youtube.com/shorts/6N3QAb3RIGM) and [wider shot at 0:47–0:50](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=47s), the backlit arm remains legible as other figures pass in front. The [centred camera reference](https://www.youtube.com/shorts/8oG1gjePFAU) also shows how briefly a blade can cross the middle of the frame. These views informed the short, translucent tip reflection.
- The [rolling figure at 0:10](https://www.youtube.com/watch?v=K5wD6ciYjoo&t=9s), [runners rising from sand at 0:16](https://www.youtube.com/watch?v=fOzRilqFwps&t=14s) and [dust at 1:02](https://www.youtube.com/watch?v=2t3jm2R0LCY&t=60s) show how quickly dust hides limbs. Leave space between droplets so the silhouette remains readable.
- [Maeil Business Newspaper’s multiple-exposure sabre photograph](https://www.mk.co.kr/en/sports/11084376) shows fine reflections separated by dark space. The shader lets the background show through the flat and concentrates light near the bevel.
- In the [Virginia Institute of Blacksmithing forge photograph](https://www.virginia.org/listing/virginia-institute-of-blacksmithing/15083/) and [Drakon Forge photographs](https://www.drakonforge.co.za/book-a-course), narrow orange sparks spread away from a compact hot point. These are colour and shape references. The parry uses a small, stylised flash to signal a successful defence.

The geometry, shaders and particle motion are original. The game loads no reference media.

## Implementation

- [Contact](../src/impact/index.ts) uses the event’s world position, including its height. It finds that point in the grip frame, then applies the [blade pose](../src/combat/path.ts) from one simulation step earlier. Measured fighter velocity adds the lunge. A parry uses the interrupted release pose. Older events without a height retain the previous blade alignment fallback.
- [Trails](../src/impact/trails.ts) sample the visible weapon locators. Exposure lasts up to 29% of release, capped at 46 ms and 70 cm of tip travel. Near the camera, it fades faster. The curve uses only past samples, so a new frame cannot pull an old arc backwards. Deflections and thrust retractions stop adding segments.
- [Fragments](../src/impact/fragments.ts) start at the contact point. Horizontal drag and vertical gravity determine each drop’s landing time and position. The parry glint stays at the same projected point as the camera moves. Depth testing lets hands and bodies obscure it. Reduced flash removes the glint and dims sparks. Turning blood off clears drops and [ground stains](../src/impact/stains.ts).
- Three shared batches cover the fight. Each holds up to 384 trail slices, airborne particles or deposits respectively. An empty batch issues no draw. A normal strike uses two draws, with one more if ground stains are present.

## Verification

Run these from the project root.

```sh
node --import tsx --test tests/impact.test.ts
node tools/impact/capture.mjs
node tools/impact/capture.mjs --film
```

The [Chrome fixture](../tools/impact/stage.ts) runs controlled exchanges through the combat resolver. It uses the first-person, centred chase and replay cameras. Each run writes PNGs and a draw-count report to a unique ignored folder under `.playtest/`. The baseline hides only the effects for the same camera and pose. The fixture measures geometry and draw calls. It does not benchmark whole-game frame time.

For a live check, enter Practice Duel, lock on with Tab and close to striking range. Try each attack in both views with V. Parry during the enemy’s final windup. In Last Exchange, pause with Space, orbit the crossing and advance with Right Arrow. The flash should stay on the crossing and the old trail should fade as the blade springs away.
