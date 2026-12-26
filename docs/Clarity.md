# Windscar image sharpness

Use **60%** for play. On the chase camera this brings out the weave of the hood and the seams of the scarf. At 100% the sand and the brightest folds start to compete with the sentry. At 0% the film still applies anti-aliasing, bloom, the colour grade and portrait focus.

## Renderer contract

`film.setSharpness(amount)` accepts 0 to 1. The film clamps finite inputs and resets non-finite inputs to 0.6. One uniform changes on the next draw. Low quality bypasses film entirely and retains the setting for a later switch back to Medium or High.

The filter reuses the four diagonal samples in the finish pass and adds four bilinear samples 1.5 drawing-buffer pixels from the centre. A pair can extend the local brightness range only if both neighbours agree the centre is a peak or a trough. This protects flat areas beside steps. The filter reduces gain on isolated pixels, broad brightness jumps and distant detail beyond 13 m. All three colour channels receive the same multiplier before tone mapping. At 60% it can change linear colour by at most 9.6%.

The filter adds no draw, render target or history buffer. Medium keeps directional edge smoothing. High selects the largest supported MSAA count within the existing 128 MiB multisample budget. With a 4.2 MP display budget, keep the film on High and call `resize()` after resizing the renderer. On the tested M1 Pro, 2732 × 1536 selects 2× MSAA and 1920 × 1080 selects 4×. The filter already uses physical pixels.

## What the references informed

- [Ghost of Yōtei in the village encounter](https://www.aproposmagazine.com/en/articles/ghost-of-yotei-playstation-5) shows how fog separates the combatants from the background. The [Sucker Punch rendering article](https://blog.playstation.com/2025/10/23/ghost-of-yotei-tech-deep-dive/) describes their approach to local fog. Windscar fades the sharpening of distant troops to keep the existing dust legible.
- [Team Ninja’s crossed blades in Rise of the Ronin](https://blog.playstation.com/2024/02/23/rise-of-the-ronin-inside-team-ninjas-diverse-weapons-and-combat-styles/) keep narrow bright edges distinct from the gloves. This informed the test for extra lines around strong highlights.
- [The cloth close-up in CinemaBlend](https://www.cinemablend.com/movies/denis-villeneuve-recalls-how-dune-part-twos-epic-sandworm-riding-sequence-came-together-tired) and [the dust-filled wide shot in GamesRadar](https://www.gamesradar.com/entertainment/movies/the-32-greatest-sci-fi-movie-moments-of-all-time/) show two scales of detail in *Dune: Part Two*. The folds carry texture while the pale sky and blowing dust stay smooth.
- [AMD’s contrast-adaptive sharpening overview](https://gpuopen.com/fidelityfx-cas/) explains varying the strength by local contrast. Windscar uses its own scene-linear filter. The game includes no external reference imagery or shader code from these sources.

## Matched frames

Chrome rendered the title portrait, opening chase view and first-person view in the game at 1920 × 1080. For each angle the comparison replayed the finish pass against the same HDR colour, depth, glow and focus textures. The previous column uses the original finish shader. This isolates sharpening while art and animation change.

| Area | 0% | Previous | 60% | 100% |
| --- | ---: | ---: | ---: | ---: |
| Portrait cloth | 4.44 | 4.95 | 5.87 | 6.86 |
| Chase hood | 4.07 | 4.55 | 5.23 | 6.05 |
| Chase scarf | 4.25 | 4.63 | 5.33 | 6.09 |
| Sentry | 5.10 | 5.87 | 6.52 | 7.52 |
| Dune ripples | 3.49 | 3.77 | 4.21 | 4.73 |
| Distant fight | 4.17 | 4.56 | 4.52 | 4.76 |

Values are RMS differences in display luma between adjacent pixels, combining horizontal and vertical differences. The same mask selects pixels with a 3 × 3 luma range from 4 to under 26 code values at 0%. This measures texture contrast. Higher values can also indicate noise. The sampled portrait background and clear sky showed no change at 60%. The mean image luma stayed within 0.01 code values of 0% in both scenes.

## GPU cost

Chrome on Apple M1 Pro with ANGLE Metal ran the fixed desert preview. Each pair used the same camera pose and alternated which shader ran first. The GPU timer covered the whole scene and film. Each row has 96 pairs after 24 warm-up frames, with no disjoint samples.

| Preview | Previous median | 60% median | Median paired change |
| --- | ---: | ---: | ---: |
| 1080p, 4× MSAA, no defocus | 6.91 ms | 7.35 ms | +0.34 ms |
| 1080p, 4× MSAA, portrait | 6.09 ms | 6.43 ms | +0.39 ms |
| 2732 × 1536, 2× MSAA, no defocus | 5.44 ms | 5.78 ms | +0.34 ms |

GPU load varied between runs. Compare the paired changes within each row. The preview omits the live battle simulation and HUD. These times cannot predict gameplay frame rates.

## Verification

Run `node_modules/.bin/tsx --test tests/film.test.ts tools/film/verify.test.ts` from the game root with Chrome installed. The browser test checks a shallow step, one-pixel stripes, an HDR glint and a six-pixel wave at four quarter-pixel offsets. At 60% the wave contrast varied by 0.41% across those offsets. The step, stripes and sampled glint values were identical at all three settings. This controlled pattern cannot rule out shimmer on every moving material.

The context lifecycle preserves the selected sharpness and the caller’s render target. The renderer releases the film’s GPU handles during the loss event. Three recreates them on the next draw. Disposal removes the listener and can run twice.

```text
Playing → graphics lost → paused → graphics restored → paused → resume → playing
Title   → graphics lost → graphics restored → title
Either  → page closed → film disposed
```

The isolated test restored the chart twice and retired all six film textures. The game also resumed at 60% after a forced context loss during battle. For manual checks, open [the portrait at 60%](http://127.0.0.1:5173/tools/film/?sharpness=0.6) or [the first-person view at 100%](http://127.0.0.1:5173/tools/film/?first&sharpness=1).

Local evidence is under `.playtest/film-clarity/final/`. Open `comparison.png` for native-size crops. The full `close-*`, `start-*` and `eyes-*` PNGs, frame metadata, `metrics.txt`, `*-gpu.json` and `verification.tap` remain outside version control.
