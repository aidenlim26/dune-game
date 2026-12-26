# Windscar fighter materials

`costumeMaterial()` in [surface.ts](../src/fighters/surface.ts) supplies the skinned body and first-person arms. It keeps one opaque, double-sided `MeshStandardMaterial` per outfit. The material adds no meshes, decals, passes or image requests. All texture data comes from [textiles.ts](../src/fighters/textiles.ts).

## Authoring a panel

Use `cloth(hex)`, `hide(hex)`, `enamel(hex)` or `metal(hex)` from [tailor.ts](../src/fighters/tailor.ts). A custom `Finish` is an sRGB hex color, roughness and metalness. Each panel keeps a single finish. The shader uses the existing values as identifiers. Changing the dye alone preserves the surface.

| Finish | Roughness | Metalness | Response |
| --- | ---: | ---: | --- |
| Cloth | 0.93 | 0 | Irregular twill, faded crowns and lighter fibres at grazing angles |
| Hide | 0.61 | 0.035 | Fine grain, lighter scuffs and polished lips on straps, gloves and boots |
| Enamel | 0.54 | 0.19 | Matte paint with dark chips exposing a more reflective base |
| Metal | 0.38 | 0.57 | Brighter scratches, variable gloss and sand in the grain |
| Captain's dark plates | 0.34 | 0.31 | Worn hard finish with a broader color range than enamel |
| Helmet lens | 0.13 | 0.32 | Smooth smoked glass with a cool reflection from the scene's sky probe |
| Rider blade body and edge | 0.34 / 0.23 | 0.10 / 0.13 | Warm shell layers cross the facets, with a smoother edge |
| Pearl and nacre inlays | 0.28 / 0.31 | 0.12 | The blade's continuous growth bands with a cooler base tint |

`Tailor.panel` stores the dye, panel lighting and baked contact shade in vertex color. The shader applies deposits and wear after that color so a pale mark can show on dark leather. The existing `finish` attribute uses **x** for roughness, **y** for metalness, **z** for raised edges and **w** for sand exposure. The weapon uses 0.017, the upper body 0.104, thighs 0.33, shins 0.63 and feet 0.97.

- For a new fabric, use roughness at least 0.76. Hide occupies 0.58 to below 0.76. Keep both below 0.14 metalness.
- Hard surfaces start at 0.14 metalness. Enamel ends just below 0.26. A non-weapon finish below 0.20 roughness in this hard range selects the visor. Low-metal skin and eyes keep their own colors and highlights.
- Shell uses weapon exposure below 0.05, roughness below 0.46 and metalness below 0.26. The separate steel and gold finishes stay metallic. A new weapon in this range will also get growth bands.

## Texture budget

The first outfit bakes two repeating 512 × 512 RGBA8 maps with a fixed seed. Each outfit owns disposable texture handles that share the same two Three.js sources. Their combined base data uses 2 MiB, or about 2.67 MiB including GPU mip levels. Both use linear data, trilinear mip filtering and 2× anisotropy.

| Sampler | Red | Green | Blue | Alpha | Coordinates |
| --- | --- | --- | --- | --- | --- |
| `map` | Dye variation | Scuffs and pits | Dust coverage | Grain height | Three projections in joint-local rest space |
| `normalMap` | Warp slope | Weft slope | Yarn brightness | Shell layers | One lookup using garment UVs or weapon-local Z and Y |

Four texture reads supply the costume detail. A derivative of the projected height field perturbs leather and plate normals without stretching grain over a pinched UV seam. The blade reads one continuous field across bevels. Woven normals follow the tailored UVs at 3.8 repeats per metre. Mips average the signed slopes toward a flat normal in the distance. Dirt is fixed to the neutral pose. It does not accumulate during a fight.

## Visual references

- The [Costume Designers Guild interview with Jacqueline West and Robert Morgan](https://costumedesignersguild.com/dune-past-present-future/) pairs sand-colored wraps with darker underlayers. Windscar uses the same principle to separate the faded crown, shaded lining and dark straps.
- The [desert hood still in What to Watch](https://www.whattowatch.com/news/how-to-watch-dune-part-two) shows coarse fibres on the lit side and broad shade below the rim. The weave changes both relief and dye value.
- The [desert costume stills in Slashfilm](https://www.slashfilm.com/595288/take-a-closer-look-a-the-intricate-costumes-and-funky-nose-plugs-of-dune/) show how panels and flexible joints read differently under shared lighting. The hard surfaces retain broad reflections while sleeves scatter light.
- The [80 Level game character production breakdown](https://80.lv/articles/game-character-production-industry-standards) links leather wear to friction and surface smoothness. The straps use their raised edges to control rub and gloss together.
- [Epic's physically based materials guide](https://dev.epicgames.com/documentation/en-us/unreal-engine/physically-based-materials-in-unreal-engine) illustrates how coatings affect roughness and metalness. Paint chips and dust affect both channels here.

The references informed material choices only. The maps contain no film imagery or external textures.

## Checks

Run `node --import tsx --test tools/materials/surface.test.ts` for source sharing, mip settings, normal balance and shell direction. Run `npm run types` and `npm run lint` for integration.

For a live check, open the local Vite URL with `?inspect`. Choose The Salt Pass, lock on with Tab, use Z to ambush the first guard, then press V and hold the right mouse button during the second wave. Check the moving hood, visor, forearm and blade in direct sun and in shadow. The development-only `window.windscar()` reports scene counts. A single isolated fighter or arm mesh should take one color draw after the probe warms up. The full scene also renders shadows, the environment and effects.
