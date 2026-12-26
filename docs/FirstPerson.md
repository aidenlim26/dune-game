# Windscar first-person hands

The player needs to see the opponent prepare a strike, see the knife cross the target and know when the arm can move again. Keep the horizon steady. Let the distance between the hands carry the weight shift.

## What changed

In the original Chrome captures, the guard covered the locked opponent's helmet. At the end of a light draw the whole grip moved outside the frame. The new ready pose shows the socket, fingers and pommel. A held guard sits below the aim point until an incoming blade gives it a reason to rise.

[ViewMotion](../src/fighters/view.ts) runs on the rider's camera-mounted skeleton. It reads the shared pose and actor without modifying either. The body, camera, combat clock, hit detection, skin and weapon geometry have their own owners. The view adds no draw calls or new assets.

| Input | What to look for |
| --- | --- |
| V, then Tab | The right hand frames the opponent. The left hand stays clear of the attack line. |
| A or D | The hands lag slightly against travel. The blade remains ready during a change of direction. |
| Left click, then left click | The first swing finishes low on the left. The next draw begins there and opens to the right. |
| Hold left click | The wrist climbs above a normal draw. A charged backcut takes the remaining preparation time to change sides. |
| Shift + left click, R, E | The broad sweep passes low. The reverse grip turns below the sightline and draws outward. The collar cut crosses high. |
| Q, middle click | A thrust extends and withdraws. An overhead shows the pommel high on the right, then carries the point down past the opponent. |
| Right click | The guard moves to the predicted crossing. A block recoils more than a timed parry. Press Q to see the quick reply. |
| Space, Z | The hands fold into a roll. During the sand burst the grip leaves the bottom of the frame, then rises through the target. |

## Timing and contact

The invariant is that gameplay owns the moment of contact. A transition may change the starting grip. It cannot delay a release or advance a frozen hit.

```text
Ready → Draw → Release → Follow-through → Ready
          ↓        ↓            ↓
        Guard    Clash       Next draw
          ↓        ↓
       Intercept  Recoil → Ready
          ↓
       Quick reply → Release
```

Each stroke has three poses in camera space. The free hand leads the draw, then the wrist turns. A quadratic curve carries the edge through the middle pose at speed. Sweeping attacks use the signed [combat arc](../src/combat/moves.ts) and cross the centre at 42% of release. A thrust reaches full extension at 45%. The overhead passes shoulder height at the same fraction. The first actual hit can occur earlier, depending on distance and angle.

A confirmed `bladeClash` samples that exact interrupted phase. The recoil reads `hitAge`, so it remains still through hit-stop. A raised guard uses `guardIntercept` in defender space, transforms it through the current camera and compensates for the curve of the ivory edge. Extreme off-axis contacts are limited to arm's reach. A first-person pose is a visual approximation of the physical blade at those extremes.

## Reference observations

- [Ryan Duffin's first-person staging session, summarised by Wolfire](https://www.wolfire.com/blog/2013/04/GDC13-Summary-Animation-Bootcamp-Part-5-6/) explains the perspective problem with a full-body pose. Windscar gives each hand a separate screen position and keeps the centre open between actions.
- [Arkane's first-person melee presentation, slides 16–20 and 26–27](https://ubm-twvideo01.s3.amazonaws.com/o1/vault/gdc07/slides/S3736i1.pdf#page=16) discusses field of view and anticipation. Windscar uses the existing windup to show intent, without adding a delay to a click.
- [Deep Silver's sword parry image under Improved immersion](https://www.deepsilver.com/games/kingdom-come-deliverance-ii) shows a distinct crossing between two blades. [Breeze Assets' knife study](https://sketchfab.com/3d-models/modern-animated-fps-weapons-knife-8eda7a90a8d44a4faf0c21175f5321be) shows a gloved grip against a plain background. These are still-image references for silhouette and contact. They cannot establish timing.
- [Windscar's earlier footage notes](Choreography.md) describe changing height and shoulder direction during a charge. In this view the checking hand advances as the knife draws back, then clears the line as the knife extends. All poses and timing curves here are original.

## Repeating the checks

Run `node_modules/.bin/tsx --test tests/viewmodel.test.ts tests/fighters-motion.test.ts tests/combat-contact.test.ts` from the game directory. The [view tests](../tests/viewmodel.test.ts) sample all ten moves, guard crossings at three positions, recoil, repeated attacks, a feint, a charged backcut and sidesteps.

With the development server on port 5173, run `node tools/viewmodel/capture.mjs review` to capture an isolated Chrome session at 1440 × 810. The script drives the UI, steps the browser clock and reads the inspect report. It checks the simulation events for the block, parry and riposte. Frames and the event log go to `.playtest/first-person/review/`. A frame labelled contact samples the release near its centre. The report records whether it actually hit.

For the local comparison, the original and new view calculations received the same V2 poses at 120 Hz. At the end of the light draw the grip moved from 102.8% to 90.2% of the frame width. The largest one-step tip displacement on the light cut fell from 26.1 cm to 12.9 cm in camera space. The camera-space grip, tip and pommel stayed at least 21.5 cm in front of the lens across the ten sampled moves. These measurements cover only those three points. The Chrome comparison uses live builds, so background actors and timing can differ.
