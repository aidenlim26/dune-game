# Windscar rider movement

**Let the player read speed in the rider’s changing height and weight.** A brief dip makes the next burst look faster. A visible landing gives it mass. The short blade can stay close while the whole silhouette changes.

## What the footage shows

Times refer to the linked players. I checked the images at those points. Edits and camera movement limit what we can infer about speed.

**Enfeil.** Compare the [supplied Short](https://www.youtube.com/shorts/6N3QAb3RIGM) with [Warner Bros.’ final trailer, 0:47–0:51](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=47s). The Short crops and repeats the charge. The wider view shows why it feels fast. The camera keeps a round helmet near centre while other figures cross in opposite directions. At 0:48 the head dips and one arm stretches clear of the torso. At 0:49–0:50 the shoulders turn as the bodies overlap. That change of outline survives even when the blade disappears.

By 0:51 the shot has changed. The recovery, precise foot placement and any roll in that exchange remain unverified. [Production coverage](https://www.skydance.com/news/dune-part-three-delivers-an-epic-conclusion-to-denis-villeneuves-trilogy) identifies the opening battlefield as wet, muddy Enfeil. Use the sand clips below for footing.

| Supplied footage | Visible movement |
| --- | --- |
| [Desert vision, 0:09–0:11](https://www.youtube.com/watch?v=K5wD6ciYjoo&t=9s) | A clear forward roll. The legs pass over the lowered torso, then the figure opens into a wide, bent-knee pose. The change in height makes the recovery legible. |
| [Part Two battle, 0:14–0:17](https://www.youtube.com/watch?v=fOzRilqFwps&t=14s) and [0:40–0:41](https://www.youtube.com/watch?v=fOzRilqFwps&t=40s) | Some runners are already upright while others still rise through sand. Later, a fighter rolls forward and stays low on one knee as taller figures pass. |
| [Ambush, 1:00–1:04](https://www.youtube.com/watch?v=2t3jm2R0LCY&t=60s) | Dust obscures the legs and briefly swallows whole figures. Heads, shoulders and raised arms stand out in the wider view. Exact steps are hard to see. |

## Why the timing differs

[Fight coordinator Roger Yuan](https://www.youtube.com/watch?v=AvqgxCw75JA&t=78s) links compact motion to short Atreides blades in the [studio feature transcript](https://dunenewsnet.com/2021/12/inside-dune-the-training-room-blu-ray-extra/). His [interview](https://kungfukingdom.com/interview-with-roger-yuan/) distinguishes the factions and discusses motion capture for the vision. That evidence leaves the exact Fremen technique open. In Frank Herbert’s [*Dune*, Book II, the duel](https://www.litcharts.com/lit/dune/book-2-part-11), shield training changes a fighter’s timing enough for Fremen observers to misread his intent.

## Original animation choices

Give the sword guard a taller stance and a long, visible tip arc. The rider’s shorter blade can disappear against the body, so make the weight shift the main warning. Try these poses using `phaseT` within each simulation phase. Keep the existing hit timing.

- **Windup.** Shift the pelvis over one planted foot. Lower one shoulder. Leave daylight between the opposite elbow and ribs. Hold that outline for the last quarter of windup.
- **Active.** Accelerate the chest turn early. Let the hand catch up. Keep the strongest pose inside the active window and reserve impact reactions for confirmed events.
- **Recover.** Let the knees absorb the stop in the first third while the cloth continues. Ease back to an off-centre stance over the rest. Keep the planted boot fixed as the hips travel over it. Put a small sand puff at the boot.
- **Roll and rise.** Give the roll a compact middle and a low, uneven exit. Give the burrow rise a strong upward silhouette. Keep dust below the shoulders.

**Readability check.** Hide trails and dust. In third person, can you tell windup from recovery by silhouette alone? In first person, keep the horizon level and let the hand spacing show the same change of weight.
