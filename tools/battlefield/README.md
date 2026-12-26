# Windscar distant battle

Use `createBattlefield(scene, groundHeight)` from [the entry point](../../src/battlefield/index.ts).
The object owns one group and two instanced draws. It has no combat actors, targets, hit events or audio.

| Call | Behaviour |
| --- | --- |
| `update(dt, camera, wave)` | Call after moving the camera. Time is in seconds. A positive wave enables the field and later waves slightly increase the pace. Zero elapsed time preserves the current poses. |
| `setVisible(false)` | Hide the group and freeze its clock for menus. The group starts hidden until the first positive wave update. |
| `setVisible(true)` | Restore the active wave. Continue calling update before each render. |
| `setQuality('low' / 'medium' / 'high')` | Select 13, 26 or 40 engagements before camera culling. The next update applies the selection. Each visible warrior has two, three or four drifting dust puffs. |
| `dispose()` | Remove the group and release both geometries, both materials and the pose texture. Safe to repeat. |

[Motion](../../src/battlefield/motion.ts) sets the routes in metres. Each strip gives two endpoints and an optional time offset. Short strips hold a duel. Longer strips alternate pursuit and melee. The route check uses the world's `canStage` function before accepting an engagement. Both participants sample the same exchange clock. They aim their blades at the same point in space when attacking and parrying.

[Poses](../../src/battlefield/pose.ts) place the boots on the supplied terrain and solve the elbows and knees. A row of 13 joint transforms feeds each visible instance. The vertex shader moves the cloth and applies directional haze. [Dust](../../src/battlefield/dust.ts) combines contact shadows and drifting boot puffs in a second batch. Shadows approximate the low sun with four terrain samples. Steep ridges can interrupt them.

## Reproduce the checks

From the nested project root, run the following commands with local Chrome installed.

```sh
node_modules/.bin/tsx --test tests/battlefield.test.ts
node_modules/.bin/oxlint src/battlefield tools/battlefield tests/battlefield.test.ts
node tools/battlefield/capture.mjs --motion --bench
```

The capture runner serves only on loopback and closes its server and browser. See the ignored `.playtest/` directory here for output.

- `front.png`, `hidden.png` and `low.png` compare the same camera and time on a plain floor.
- `duel*.png` show individual poses at 0.24 second intervals. The close camera exaggerates the detail seen from the playable ring.
- `world-*.png` show the terrain from multiple directions. `pass.png`, `ring.png` and the optional silent `motion.mp4` use the world and film passes.
- `report.json` includes browser errors and draw counts. With `--bench` it also reports 120 frames after 24 warmup frames. The benchmark draws only the battlefield and clears the canvas at 1920 × 1080. GPU samples require the WebGL timer extension. Frame intervals can be limited by display refresh.

For manual review, run `npm run dev` and open `/tools/battlefield/?world&film` on its local URL. Remove both options to isolate the figures on a plain floor. Use 0–9 to change view, left and right arrows to pan, Space to pause, period to advance a frame, V to toggle visibility, Q for quality and W to cycle waves.
