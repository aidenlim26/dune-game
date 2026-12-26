# Three battlefields in V5

Choose **Army clash** to fight alongside eleven riders. Choose **Practice duel** to isolate one opponent. Move the mouse over the army names or use the up and down arrows to preview each site. Press Enter to start. In the preview, drag horizontally to turn the soldier, drag vertically to inspect the uniform, and use the wheel to change distance. Double-click to reset.

The game uses hand-built meshes, procedural clothing materials and original movement and effects. The [costume guide](Costumes.md) traces each revision to the supplied images. The film references shaped the terrain, light and visual language of each army. The three engagements are fictional exercises with a common 15 m fighting radius.

## Arrakis · The Salt Pass

![Ivory Legion crossing the rippled sand](../media/Army.jpg)

The Ivory Legion advances in pale segmented armor. Its soldiers carry a sword upright, brace with both hands, then tip the point forward. Watch the weight shift onto the leading foot. The movement takes its cue from [the formation at 0:45–0:55](https://www.youtube.com/watch?v=lEIAg1GGJyM&t=45s). Individual fighters vary their gaze, wrist timing and reach.

Production designer Patrice Vermette describes combining the rock formations of Wadi Rum and the dunes of Liwa in [his interview with Pushing Pixels](https://www.pushing-pixels.org/2024/04/10/production-design-of-dune-interview-with-patrice-vermette.html). The game layers overlapping crescent ridges behind eroded stone. A low sun casts long shadows across the ripples. The sand reflects warm light under the rider’s jaw guard. An ambush lifts coarse grains first and leaves finer dust moving across the pass.

## Giedi Prime · The Foundry

![Ash Guard under an eclipsed sun](../media/Foundry.jpg)

The Ash Guard fights low, with a broad blade and a forward checking hand. Curved bands of dark armor cover the neck and shoulders. A narrow highlight on the visor helps you read the direction of the head before an attack.

Greig Fraser describes using infrared photography for Giedi Prime in [his KPBS interview](https://www.kpbs.org/news/arts-culture/2024/03/08/dune-cinematographer-greig-fraser-sheds-light-on-his-craft). Windscar approximates the contrast in the renderer. The world is monochrome. Friendly markers and the interface retain color for readability. A black disc hangs above the pouring halls. Flue gas, loose ash and the rider's mantle follow the same crosswind. **Z** throws a veil of ash, with industrial airflow underneath the sound of the blades.

## Enfeil · Black Tide

![Vermilion Court moving through the rain](../media/Enfeil.jpg)

The Vermilion Court uses lateral movement and short counters. Its fighters wear a low conical hat with twelve raised ribs. A fluted mask covers the lower face. Blue steel caps sit above overlapping dark shoulder plates.

Denis Villeneuve describes staging the fighting in rain and mud in [TheWrap](https://www.thewrap.com/creative-content/movies/dune-part-three-opening-battle-scene-details-denis-villeneuve/). [Condé Nast Traveler's location report](https://www.cntraveler.com/story/dune-part-three-expands-its-universe-from-the-liwa-desert-to-the-volcanic-shores-of-iceland) identifies the black sand beach at Ingólfshöfði in Iceland. Here the front line meets on a wet beach between basalt cliffs and breaking surf. Soaked cloth hangs closer to the legs. A dive sends clumps and a ring of water across the sand.

On High and Ultra the game mirrors the moving bodies into a separate buffer, then distorts the image with wet sand and rain. The reflection buffer is capped at 768 × 432. Balanced and Performance retain the shoreline and surface lighting without the extra body pass.

## Model review

| Ivory Legion | Ash Guard | Vermilion Court |
| --- | --- | --- |
| ![Respirator, glove and visor](../media/Ivory.jpg) | ![Layered dark shell](../media/Ash.jpg) | ![Woven hat and fluted mask](../media/Court.jpg) |

The rider has a sealed sand-colored helmet, narrow visor, angled chest vents, articulated gloves and a short shoulder drape. [Robert Morgan's discussion of costume function](https://freshfiction.tv/interview-dune-costume-designer-robert-morgan-molds-form-with-function/) helped guide the distinction between flexible joints and load-bearing surfaces. Zooming in follows the animated head so the face stays in frame through a turn. The menu reads these gestures separately from combat inputs.

## A stable world from preview to replay

The selected opponent owns the world for the entire round. A casualty, camera change or replay seek cannot change the battlefield. The other modes use the Salt Pass for their mixed rosters.

```text
Title → Army clash or Practice duel → Preview → Fight → Result → Replay
  ↑                                     │        │        ↑        │
  └────────────────────── Back ─────────┘        │        └────────┘
                                                 ↓
                                               Pause → Resume in place
                                                 └───→ Restart on the same world
```

[World selection](../src/campaign.ts) and the [shared renderer](../src/world/index.ts) keep one active landscape. Each new site loads on first preview. Repeated changes reuse its meshes and materials. The [world test](../tools/qa/worlds.mjs) checks a full cycle of previews, stable resource counts, control reset, both attacks in every duel, and a return to Breakthrough. The [recovery check](../tools/qa/recovery.mjs) restores graphics mid-fight, changes quality while paused and returns to another loaded world.

## Blade contact

The combat simulation uses simplified moving body shapes. The [moving-target check](../tools/contact/recovery.ts) compares decisions to the closest distance between the visible meshes along an unopposed swing. The check counts a gap of 21 mm or less as contact. It stresses specific turns and recoveries, so the counts do not estimate errors in a typical match.

| Probe | Cases | Hit awarded outside tolerance | Contact missed |
| --- | ---: | ---: | ---: |
| Heavy cut against a recovering high cut | 504 | 4 | 6 |
| Thrust against a turn | 300 | 5 | 9 |

The separate [stationary sweep](../tools/contact/measure.ts) registered 534 contacts across 631 cases. Every awarded hit overlapped the target during the swing. The 95th percentile gap at the sampled moment was 9 mm. Turning opponents still account for some early and missed contacts, as shown above.
