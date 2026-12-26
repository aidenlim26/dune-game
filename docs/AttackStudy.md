# Windscar attack study

**Let players identify the attack before the rider’s body hides the blade.** Sweep starts wide and low. Reverse shows a hanging point. Collar draws a high, level line. See [Choreography](Choreography.md) for the roll, emergence and general weight shift.

## Six beats in the supplied footage

Times are approximate positions in each player. The [Enfeil Short, 0:00–0:03](https://www.youtube.com/shorts/6N3QAb3RIGM) crops and repeats the charge. I checked both Warner Bros. trailers and the supplied Part Two battle at 2160p. The teaser shows a little more of the recovery.

| Beat | What is visible | What remains uncertain |
| --- | --- | --- |
| 1 · [Enfeil, final trailer 0:47.2–0:48.5](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=47s) | The [point-down close-up](https://www.looper.com/2125859/dune-part-three-trailer-plot-point-books-skipped-holy-war/) leaves a bright gap between glove and thigh. After a cut, the central helmet drops as an open hand rises above it. The other arm trails low. | The cut prevents tracking the grip from one shot to the next. |
| 2 · [Enfeil, final trailer 0:49.3–0:50.9](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=49s) and [teaser 1:25.9–1:26.5](https://www.youtube.com/watch?v=3_9vCamtuPY&t=85s) | The round helmet reappears upright. The arms fold in, a thin horizontal line flashes at 0:50.7 and the arms spread by 0:50.8. The teaser holds longer. The extended arm drops and the torso pitches forward by 1:26.5. | Motion blur hides the grip. Neither edit shows the feet settling. |
| 3 · [Part Two, 0:35.3–0:37.3](https://www.youtube.com/watch?v=fOzRilqFwps&t=35s) | The runner’s arms open in the air. The hips sink on landing, then rise between widely spaced knees. The shoulders turn while the stance stays wide. | A foreground figure hides the boots. [Movieclips, 3:52–3:54](https://www.youtube.com/watch?v=2HSKZhb3J_M&t=232s) shows the same obstruction. |
| 4 · [Part Two, 0:43.7–0:44.6](https://www.youtube.com/watch?v=fOzRilqFwps&t=43s) and [0:48.5](https://www.youtube.com/watch?v=fOzRilqFwps&t=48s) | The fighter with the blue armband rises from the sand. A blade hangs below the right fist at 0:44.1. The hand lifts past the helmet. The point-down shape returns in profile at 0:48.5. | A reverse grip is plausible. Even the [clearer profile, 4:04.9–4:05.1](https://www.youtube.com/watch?v=2HSKZhb3J_M&t=244s) leaves the fingers indistinct. A grip switch remains unconfirmed. |
| 5 · [Desert vision, 0:12.9–0:13.8](https://www.youtube.com/watch?v=K5wD6ciYjoo&t=12s) | The forearms cross high. One elbow opens out, then the other arm folds across the chest beneath it. The legs stay apart through both changes. | The overlapping arms obscure which blade makes each streak. |
| 6 · [Ambush, 1:00.5–1:03.9](https://www.youtube.com/watch?v=2t3jm2R0LCY&t=60s) | A bright diagonal is visible on the right before the dust rises. An arm appears above the cloud, vanishes, then a wider shot restores several separate outlines. | The edit breaks continuity. The visible arm and the earlier blade could belong to different figures. |

## Original timing for the rider

In the [Pose lab sequence viewed from behind](http://127.0.0.1:5173/tools/poses/index.html?kind=rider&clip=flurry&view=back&light=silhouette), the rider hides the tip at all three forward crossings. The sweep also reaches the bottom of the live chase view.

**Timing suggestion.** Establish the outline by 80% of windup. Accelerate through the forward crossing, about 40% into the active phase. Show the exit on the far side before the elbow folds. These percentages use [`phaseT`](../src/shared.ts), which restarts at each phase. Keep the [combat durations](../src/combat/moves.ts) and [blade paths](../src/combat/path.ts). A forward crossing is a timing cue. Only the simulation can confirm a hit.

| Move | By 80% of windup | Active motion and recovery |
| --- | --- | --- |
| [Sweep · Shift + left click](http://127.0.0.1:5173/tools/poses/index.html?kind=rider&clip=flurry&view=back&light=silhouette&frame=23) | Widen the stance. Keep the weapon low and the free elbow high. | Let the hips lead the broad turn. Carry the shoulder past centre and let the trailing boot catch up during the first third of recovery. |
| [Reverse · R](http://127.0.0.1:5173/tools/poses/index.html?kind=rider&clip=flurry&view=back&light=silhouette&frame=81) | Show the tip below the fist beside the hood. Finish the grip change here. Keep the step short. | Draw out to the opposite side. Keep the point down through the first quarter of recovery, then restore the ready grip as the elbow folds. |
| [Collar · E](http://127.0.0.1:5173/tools/poses/index.html?kind=rider&clip=flurry&view=back&light=silhouette&frame=128) | Raise the elbow to the armour line. Leave a sliver of sky between glove and hood. | Keep the high pass nearly level and the feet close. Brake the shoulder early. Lower the hand once the tip has cleared the hood. |

## How to review the motion

[Roger Yuan, 0:32–0:45](https://www.youtube.com/watch?v=X5LR1wR1TN8&t=32s) describes rehearsing short groups of moves. In [Warner Bros.’ rehearsal footage, 1:10–1:16](https://www.youtube.com/watch?v=ekAN_2o5Mo8&t=70s), quick travelling steps give way to a smaller adjustment as the performers separate. [Stunt supervisor Lee Morrison](https://www.slashfilm.com/1602390/dune-2-making-of-timothee-chalamet-austin-butler-final-fight/) recalls slowing the duel for clarity.

1. Play the three moves together at 1×. Use **Contact** to cycle through the forward crossings. Step either side with the arrow keys. At full speed, the outgoing arm should lead into the next windup without a return to idle. [Aputure’s backlit wide shot](https://aputure.com/en-US/case-studies/lighting-dune-part-two) shows how a gap around a bent elbow keeps the arm visible.
2. In the [camera reference, 0:03.4–0:03.7](https://www.youtube.com/watch?v=8oG1gjePFAU&t=3s), a fast turn briefly loses the opponent before the camera finds them above the player’s shoulders. In Windscar, keep the opponent and reticle visible through the turn. On a miss, check for one pass and a clear stop. On a block, look for a rebound from the interrupted pose.
