# Windscar mantle

> **Earlier construction notes.** The [V5 costume guide](Costumes.md) supersedes the descriptions of silhouettes, colors and cloth placement below. The player now wears a closed helmet and a narrow shoulder drape. The Ash Guard carries the long cloak.

The rider wears a bias-cut cloak, a short shoulder wrap with a turned binding, and a narrower loose end. The low corner falls to the left to keep the weapon arm clear. The captain wears a longer red cut with a quieter hem. Both use the existing costume material and two chains of six cloth joints.

## Visual references

- The [desert costume photograph and designer interview in Film Independent](https://www.filmindependent.org/blog/how-medieval-times-and-spanish-romanticism-inspired-the-sartorial-visuals-of-dune-part-two/) show fabric pulled into long, close gathers. The ends open into uneven, frayed bunches. This informed the changing widths of the folds and the local clusters of loose yarn.
- In [the rear view of a windblown cape in Alfa Beta Juega](https://alfabetajuega.com/reportaje/6-cosas-que-puedes-hacer-en-ghost-of-tsushima-que-no-encontraras-en-otro-juego), the free edge moves across the background while the arm remains easy to see. That informed the shorter weapon-side cut.
- [Sucker Punch’s costume design notes](https://blog.playstation.com/2020/10/26/from-brush-to-blade-the-concept-art-process-behind-ghost-of-tsushima/) describe using small wind-sensitive details alongside capes. Windscar gives the narrow wrap a quicker ripple and a different twist from the heavier cloth.

All geometry, tears, stitches and motion are generated locally. The references supplied no assets.

## Construction and motion

`src/fighters/mantle.ts` builds the cut pieces once per costume. Unequal pleats and diagonal creases shape the actual surface. The binding shares its attachment points with the shoulder panel. Small tapered strips follow the torn edge. Their colour, length and spacing vary deterministically.

`src/fighters/drape.ts` keeps the two roots aligned with the chest. The rest of each chain follows the changing wind, travel speed and turn. The middle joints lift away from the belt, and a twist or tuck reduces how far the cloth can swing away from the torso. The first-person index buffer excludes all mantle triangles.

## Local checks

Run from the repository root with the existing Vite server on port 5173 for the capture.

```sh
node --import tsx --test tools/mantle/verify.test.ts tools/poses/bake.test.ts tools/poses/timeline.test.ts
node tools/mantle/capture.mjs
```

The tests check skin weights, joint isolation, anchored roots and clearance from the torso and belt during sampled cuts and roll exits. The capture uses Chrome and the normal game controls. It writes the front menu, high chase view, wide guard view, lateral sprint and 120 frame intervals summarized in `.playtest/mantle/runtime.json`. Screenshots are in the same directory. The HUD is hidden during battle to reveal the cloth.

The new pattern has 6,279 vertices and 10,232 triangles per draped fighter. The original had 2,063 vertices and 3,592 triangles. Both share the fighter’s existing draw call. A local Node timing run across 13 batches of 15,000 updates measured about 4 microseconds per update. Building and shading the isolated pattern took about 19 ms warm, up from about 5 ms.

In a local Chrome run on High at 1600 × 900, the wide camera showed two fighters. Across 120 frame intervals, the game averaged 60 fps with a median of 16.7 ms and a 95th percentile of 16.8 ms. The scene used 29 draw calls. This measures the whole scene during that run. It does not isolate GPU cost or predict performance in a crowd.

The belt and rib checks use approximate volumes. Contact with other moving equipment, the ground or the other layer of fabric can still occur in extreme poses. Fine individual fibres can disappear at distance.
