# Lighting the Salt Pass

The title pose, fighters, first-person hands and replay use the selected world's lighting. This page covers the desert. See the [V5 world guide](Worlds.md) for industrial light and coastal reflections. The [first-person hands](../src/fighters/index.ts) opt out of casting and receiving sun shadows. Turning the camera changes the reflection angle. It never moves the sun or its shadow camera.

## What changed

[The lighting rig](../src/world/keylight.ts) adds a broad, cool opening in the sky to the west and a warmer reflection from the sunlit bank below the horizon. It adds both to the existing linear, half-float environment texture once, before Three filters the texture by roughness. The side light picks out the eye sockets, shoulder plates and glove ridges. The lower light separates the veil folds and leather straps. Reducing the hemisphere intensity from 1.12 to 0.84 keeps depth in the folds.

The visible sky, sun direction, sun intensity, fog, terrain colors and film pass stay the same. The rig adds no lights, draw calls, textures or per-frame work. A second directional light produced a conspicuous pinpoint on the captain's visor in testing.

The fixed shadow camera now covers 52 × 22 metres in light space. Its asymmetric bounds include the standard at (24.2, 10.7) and the crest of the tall rear standard. The previous bounds missed both. A tighter filter and smaller High bias bring the moving shadows closer to the boots. [Grounding](../src/play/grounding.ts) still handles local contact under feet and fallen bodies. A larger bias at lower resolutions helps prevent self-shadow speckling.

| Menu setting | Measured depth texture | PCF radius in texels | Normal bias |
| --- | ---: | ---: | ---: |
| Performance | 1024 × 1024 | 0.82 | 16 mm |
| Balanced | 1536 × 1536 | 0.93 | 13 mm |
| High | 2048 × 2048 | 1.05 | 11 mm |
| Ultra | 2048 × 2048 | 1.05 | 11 mm |

[The stage](../src/play/stage.ts) uses High world settings for Ultra and increases the main image resolution separately. Three resizes the existing shadow target on the next render. The browser check observed WebGL depth allocations during changes in the title and pause menus. A separate arena run verified a constant shadow matrix across camera changes, quality switches and context restoration.

## Visual references

- [The desert portrait in the official stills gallery](https://hypebeast.com/zh/2024/1/dune-part-two-timothee-chalamet-zendaya-austin-butler-florence-pugh-josh-brolin-first-look-images-revealed) shows warm light under a hood while its rim stays bright. [Greig Fraser's discussion with The Cinematography Podcast](https://www.youtube.com/watch?v=e2mYT3-SFgU) describes using upward light to suggest reflection from sand.
- [Cinematography World's production stills](https://www.cinematography.world/dp-greig-fraser-acs-ascs-sumptuous-cinematography-creates-a-sensory-experience-for-dune-part-one/) show a cool shoulder reflection against a warmer out-of-focus backdrop. The comparison helped set the width of the cool reflection on dark plate.
- [Gaby Soto's cinematic lighting for Ghost of Tsushima](https://gabysoto.artstation.com/projects/B1XaQ6) keeps readable faces in backlit shots and checks character lighting under changing conditions. [Rob Simpson's probe breakdown](https://robsimpson.artstation.com/projects/3dE4dB) illustrates the role of indirect light. The Salt Pass uses its one static sky texture for this small arena.
- [Epic's shadow bias guide](https://dev.epicgames.com/documentation/unreal-engine/movable-light-mobility-in-unreal-engine?lang=en-US) illustrates why too much offset makes an object appear to float. The check here uses moving boots and the edge of a long shadow.

These references informed the lighting choices. The game contains no imagery from them.

## Local comparison

The ignored folders `.playtest/keylight-ab/paired-before/` and `.playtest/keylight-ab/after/` contain 16 paired Chrome screenshots and matching `stats.json` files. The baseline loaded the saved original world module with the same current game assets. At 1600 × 900 on High, all 16 pairs had matching draw, triangle, texture and geometry counts. The battle and replay cameras matched exactly. The title camera moved less than 0.04 mm between runs.

The following samples use display luma on a 0–255 scale. Each rectangle starts at the top-left pixel and excludes the end coordinates. The spread is the standard deviation within the rectangle.

| Capture and region | Rectangle | Mean before → after | Spread before → after |
| --- | --- | ---: | ---: |
| portrait.png · eyes | (1034,162)–(1132,180) | 27 → 33 | 9 → 13 |
| portrait.png · veil | (1040,212)–(1122,256) | 30 → 39 | 7 → 10 |
| first.png · weapon glove | (1262,626)–(1427,700) | 30 → 42 | 14 → 15 |
| south.png · sunlit torso | (760,444)–(834,503) | 94 → 95 | 36 → 35 |
| start.png · sand | (365,456)–(500,720) | 152 → 152 | 12 → 12 |

In `south.png`, the median width of the right shadow edge fell from 8.46 to 5.72 pixels between 20% and 80% of local contrast across rows 552–654. This measures one view. Fine detail still softens on Performance. See `.playtest/keylight-ab/measurements.txt`, `shadow-sizes.json` and `moving/report.json` for local results.

Run `node_modules/.bin/tsx --test tests/keylight.test.ts tests/world.test.ts` for probe and coverage checks. Run `node_modules/.bin/tsx --test tools/world/verify.test.ts` for the browser test. In the game, check the captain's visor in Practice Duel, then enter battle. Press C for the wide view, hold Alt to orbit while running, and use V for first person. Pause and change the graphics setting, resume and check the boot contacts. In a replay, pause and drag the camera to check the same pose from both sides.
