# Contact shadows on sand

During a pivot, a planted boot can face the same way while the rider turns through 180°. [Grounding](../src/play/grounding.ts) reads the posed joints after the stage updates their world matrices. It finds the joints once per fighter root and keeps them in a weak map. Each frame uses the current pose directly, including after a replay seek.

## What to look for

- **Boots** — The [LOWA Zephyr photographs on loose sand](https://military.eu/fr/p/lowa/chaussures-zephyr-gtx-mid-mk2-lowa-desert-2791740) show how the sole meets the sand during a step. The shadow follows two points over the tread. As the heel lifts, the darkest part moves toward the ball of the foot. Both points drive one soft ellipse so their shadows cannot stack.
- **Shoulder rolls and falls** — The [GDC capsule overlay on page 18](https://gpuopen.com/download/gdc-2019-agtd4-high-zombie-throughput-in-modern-graphics.pdf#page=18) separates the limbs from the trunk. Here, each low limb contributes a soft patch. The chest patch centres 238 mm above the waist along the local spine, matching the [fall solver](../src/fighters/fall.ts). A segment that points straight up projects to a circle.
- **Lift and burial** — [Epic's capsule placement guide](https://dev.epicgames.com/documentation/unreal-engine/capsule-shadows-quick-start-in-unreal-engine?lang=en-US) highlights foot placement and small overlaps between joints. The patches fade with clearance above the sand and with burial below it. The existing [sun shadow](Lighting.md) supplies the long silhouette.

The artwork and texture are procedural. The projection assumes the level combat floor. It does not follow individual grains, cloth hems or blade edges.

## Local check

Run `node_modules/.bin/tsx --test tests/grounding.test.ts`. The tests cover a planted pivot, heel and toe loading, vertical projection, fading, per-root reuse, a sprint reversal, a roll and a settled body.

The 1400 × 740 Chrome comparison used the same camera, posed fighters and warmed renderer for both images. A turning rider, a fallen guard and a rolling rider used one contact draw in both frames. The scene stayed at 25 draws, 15 geometries and 22 textures. Contact patches increased from 11 to 21, adding 20 triangles. These counts describe the test pose. The comparison does not measure frame rate.
