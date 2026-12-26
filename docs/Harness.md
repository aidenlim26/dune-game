# Windscar body armour and field gear

> **Earlier construction notes.** The [V5 costume guide](Costumes.md) supersedes the descriptions of silhouettes, colors and cloth placement below. The player now wears a closed helmet and a narrow shoulder drape. The Ash Guard carries the long cloak.

[wardrobe.ts](../src/fighters/wardrobe.ts) builds the chest, waist, thighs, knees, shins and boots once per fighter kind. The original `kit`, finish exports, `rim` and `dressBody` remain available to the rest of the costume. The build shares the fighter's existing geometry, skeleton and material. It adds no texture requests or animation steps.

## Fit and construction

- **Rider.** The shoulder strap passes under the scarf and folds into the waist. A replacement tab and pale stitches mark the lower strap. The right hip carries a filter and a double-tab pouch. Loops on the opposite thigh and a stitched left kneecap break the symmetry. A hose runs along the right flank under the cloak. Both ends follow the chest during a twist.
- **Guard and heavy.** Two enamel scales or three dark metal scales taper towards each knee. The back of the thigh remains flexible. The belt and backpack filters have separate caps and retaining bands. A small red stripe and three angled marks identify the pale armour at a distance.
- **Captain.** Six overlapping torso sections and five thigh sections carry narrow copper edges. The red sash follows the hips while the shorter undersuit turns with the torso.
- **All fighters.** The hips carry the belt. The thigh joint carries its own straps, pouch or plates. The shin carries the knee cup and folded liner. The laces follow the curved instep. Reversed heel lugs and toe tread meet the foot contact plane.

[harness.ts](../src/fighters/harness.ts) uses a shared surface for a panel and its attached parts. A `Cut` takes coordinates across and down the pattern plus a depth in metres. `inset` selects a region on that surface. `panel` puts extra vertices at the turned edges. `tape` follows a line for piping, stitching and paint. The pouch has a shaped gusset, folded lid and separate fasteners.

## Visual references

- The [Costume Designers Guild interview and costume images](https://costumedesignersguild.com/dune-past-present-future/) show how layers distinguish soft material from fitted protection. The rider's curved thigh inserts sit between a sleeve and two binding straps.
- In [WIRED's construction interview](https://www.wired.com/video/watch/wired-news-and-science-dune-costume-designers-break-down-dunes-stillsuits), the designers describe the need for flexible joints. The [costume display photograph](https://www.pinterest.com/pin/paul-atreides-stillsuit-dune-part-12021--98305204359484317/) shows the shift from broad plates to narrow ribbing. Here the soft sections sit at the ribs, hips and knee bends.
- The [desert armour close-up](https://www.pinterest.com/pin/atreides-armour-dune-2021--49891508363745895/) shows seams running around a soft insert and a harness attachment. Windscar uses that construction principle for the side stays and filter housings.
- [RedHot's game art gallery](https://www.redhotgameart.com/en/by-title/horizon-forbidden-west) shows leather bags with unequal folds, curved flaps and contrasting closures. [Guerrilla's outfit design discussion](https://blog.playstation.com/2021/09/27/horizon-forbidden-west-evolving-aloy/) explains how material choice helps each outfit read clearly. These informed the mix of polished buckles, waxed straps and softer cloth pouches.

The team created the patterns locally. No reference images, game assets or external models ship with the outfit.

## Cost and checks

Counts cover only `dressBody`. The head, arms, weapon and cloak have independent budgets.

| Fighter | Original triangles | Revised triangles | Difference |
| --- | ---: | ---: | ---: |
| Rider | 18,208 | 19,786 | +1,578 |
| Guard | 17,720 | 19,650 | +1,930 |
| Heavy | 17,912 | 19,970 | +2,058 |
| Captain | 20,608 | 20,802 | +194 |

Run `node --import tsx --test tools/harness/fit.test.ts tools/poses/*.test.ts` from the project root. The fit test reports current counts, verifies finite attributes and checks that the costume stays out of the first-person arm index. It checks the boot contact plane and limits the front and side projection of the lower thigh to 128 mm below the 300 mm mark. This catches the old flared plates. It cannot detect every overlap during motion.

For a visual check, use the existing pose viewer at `/tools/poses/`. Compare the front and rear at rest, then inspect sprint, kick, roll, cut and overhead. In the live game, choose The Salt Pass, lock on with Tab, ambush with Z and roll with Space during wave two. Inspect the torso twist and the strap and plate joins while the legs bend.

A local Playwright Chrome run at 1600 × 900 sampled 58–60 FPS during the revised menu and combat sequence. The original body in the same scene sampled 60 FPS. Both runs reported 23 draw calls on the menu, 29 at the start and 36 during the five-figure wave. The FPS readings are snapshots from `window.windscar()` on one machine. Other work continued in the shared project during the comparison.
