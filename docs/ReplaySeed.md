# Replaying a fall that started before the clip

A dead fighter's first visible replay tick must use the same body and blade pose as the live fall at that tick. A fighter who dies on camera falls from the animation already on screen.

```text
Live motion → save once before Fall → fall → rest
                  ↓
Clip opens → already dead → restore → Fall.update(elapsed) → first draw
           → still alive  → animate normally until impact
```

[FallSeeds](../src/play/seed-pose.ts) stores the local mesh transform and every bone in skeleton order. The mesh carries a partial shoulder roll. Quaternions preserve blade roll and wrist twist, and Euler order keeps the cloak aligned with the chest. The match supplies world position, yaw, strike and incoming velocity. The [solver](../src/fighters/fall.ts) integrates at 120 Hz and stops at tick 238.

The current rig needs 3,280 bytes of numeric data per death plus 41 rotation order strings and map overhead. The cache holds no scene, rig, actor or GPU references. A new live battle or wave clears it. Replay restarts reuse the same data.

## Live and replay poses

The [stage](../src/play/stage.ts) owns the pose cache. Only the first frame of a replay can restore a pose. During live play, the [fighter rig](../src/fighters/index.ts) captures the pose when starting a fall. If a seed is missing, the solver can still fall from the current pose.

The first cloth update fits a cloak to a body even when the clip opens after two seconds. The seed records cloth joints but excludes the wind spring history. A clip starting during the first few ticks of a fall can show a different initial fold.

## Focused check

```sh
node --import tsx --test tests/seed-pose.test.ts tests/fall.test.ts tests/replay.test.ts
```

The synthetic eight-fighter clip starts 300 ticks after an interrupted roll and 42 ticks after an interrupted reverse grip. It checks the complete local pose, including the weapon and cloak, on opening, hit-stop and replay restart.
