# Windscar footwork

The match owns position, velocity and aim. The rider and all three opponent rigs read those values to place the feet. No turn or foot lock delays mouse input, changes a collision or extends an attack. Sand reads the same stride clock. The right foot enters stance at zero and the left at half a cycle.

## What to look for

- **Run.** The heel folds up behind the knee. The boot starts drawing back before contact. Faster runs have a shorter contact interval and higher heel recovery. Side steps and retreats keep the foot closer to the ground.
- **Direction changes.** The pelvis turns toward travel while the upper body tracks aim. Velocity changes briefly lower the stance. The passing boot has room to clear the other ankle during a reversal.
- **Stop and turn.** The free boot returns first. A small aim correction leaves the stance alone. A larger flick opens one foot at a time. A half-turn takes several steps.
- **Strike.** The shorter draw cut keeps a compact stance. A sweep reaches farther. During a thrust the front boot lands early enough for the rear heel to come up. The back leg gathers before the lead foot returns.
- **Stagger.** The boot farther along the impact direction steps out. The other boot holds, gathers under the hips and takes the weight while the first returns. The selected foot stays the same through the reaction.

```mermaid
flowchart LR
  Ready -->|Move| Stride
  Stride -->|Reverse| Brake
  Brake -->|Continue| Stride
  Brake -->|Stop| Ready
  Stride -->|Stop| Brake
  Ready -->|Turn| Pivot
  Pivot -->|Alternate boots| Ready
  Ready -->|Attack| Lunge
  Stride -->|Attack| Lunge
  Lunge -->|Gather| Ready
  Stride -->|Hit| Catch
  Ready -->|Hit| Catch
  Lunge -->|Interrupted| Catch
  Catch -->|Transfer weight| Ready
```

A lock can yield when a shove or a turn exceeds leg reach. Sustained spins can move both boots once the stance falls a half-turn behind aim. This bounds the catch-up after the mouse stops. A running stride can have a flight phase. A stationary pivot always keeps a support boot.

## Reference observations

The [close battle edit](https://www.youtube.com/shorts/6N3QAb3RIGM) crops the lower legs. The [wider charge at 0:47](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=47s) shows how the lowered head and an outstretched arm separate the central runner from nearby silhouettes. The rider drops briefly into a change of direction so that the shift remains visible above the cloak.

In the [desert fight at 0:09](https://www.youtube.com/watch?v=K5wD6ciYjoo&t=9s), the moving fighter leans low. The [wide assault at 0:14](https://www.youtube.com/watch?v=fOzRilqFwps&t=14s) and [dusty ambush at 1:00](https://www.youtube.com/watch?v=2t3jm2R0LCY&t=60s) obscure the feet. The [duel camera example](https://www.youtube.com/shorts/8oG1gjePFAU) keeps the opponent above the foreground shoulders. These are silhouette and framing cues. The clips do not establish exact foot timing.

| Movement study | Applied decision |
| --- | --- |
| [Running cycle diagram, figure 1](https://www.mdpi.com/2673-7078/5/2/40) | Separate support, heel lift, forward swing and descent. Match the horizontal swing velocity to the stance velocity at both ends. |
| [Fencing lunge sequences, figure 2](https://www.mdpi.com/2673-7078/3/3/31) | Treat front-foot landing and rear-foot release as distinct events. |
| [Epic Games on orientation and stride warping](https://dev.epicgames.com/documentation/en-us/unreal-engine/pose-warping-in-unreal-engine) | Steer the lower body with movement direction while the weapon follows aim. |
| [Daniel Holden on foot locking and inverse kinematics](https://theorangeduck.com/page/inverse-kinematics-foot-locking) | Keep a contact point in world space and blend out the correction after toe-off. |

All movement is procedural. No reference image or animation data enters the game.

## Local verification

From the repository root, run the focused tests. The capture command needs the development server at [127.0.0.1:5173](http://127.0.0.1:5173/?inspect) and Chrome.

```sh
node_modules/.bin/tsx --test --test-concurrency=1 tests/locomotion.test.ts tests/fighters-motion.test.ts tests/sand.test.ts
node tools/locomotion/capture.mjs
```

The movement tests advance combat at 120 Hz and render poses at 30, 60 and 120 Hz. They sample shoe clearance, world-space drift, changes of direction, half-turns, repeated spins, support during strikes and stagger steps in eight directions. These are pose checks on level sand. They do not measure real-time frame rate.

The capture drives a live battle through normal keyboard and mouse input. It starts in centred third person, switches to wide with C and lets the sentry attack before restarting for a clean thrust. It switches to first person with V and returns to the centred view. The stagger frames appear when the sentry lands a hit. The sequence and read-only game samples are in `.playtest/motion-v2/game/sequence.jpg` and `.playtest/motion-v2/game/report.json`. The timestamps restart with the match.
