# Build plan and scope

The playable goal is a short, replayable melee battle. Quality is judged at the instant a player turns, commits to an attack, defends or changes target. The scope includes one original 3D arena, 12 riders, three opposing armies, repeated practice and an endurance mode. Campaign, multiplayer, touch controls and licensed movie assets are outside this build.

## Work in order

1. **Read the motion.** Study the [wider charge in the studio trailer](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=47s), [the duel camera reference](https://www.youtube.com/shorts/8oG1gjePFAU), other [fight clips](Choreography.md), and [Chivalry 2’s combat overview](https://chivalry2.com/faq/). Use weight shifts and a free hand to signal intent. Preserve clear silhouettes over the middle of the rider's hood.
2. **Validate the fight.** Simulate at 120 Hz. Store mouse and button edges until a step consumes them. Separate anticipation, active blade travel and recovery. Test crossing arcs, directional rolls, early redirects, stamina, strike limits, deflection, hit-stop and the end of a round.
3. **Pose the body.** Share blade paths between the collision and arm solvers. Distribute turns between eyes, shoulders, hips and planted feet. Let the cloth follow its anchors. Keep a separate first-person arm posture. Use release velocity and ground contacts for the fall.
4. **Light and dress the arena.** Build original tailored costumes and weapons. Separate fiber, leather, shell and plate reflections. Keep sun direction consistent. Use wind, footprints and smaller background fights to show scale. Check shadows, image contrast and distant focus on moving geometry.
5. **Make hits readable.** Use the event position for deflection sparks, gear marks and spray. Play layered sounds from the correct side. Hold the action briefly at contact while the camera stays responsive. Offer a blood toggle and a reduced-flash setting.
6. **Ship a stable round.** Verify the menu, keyboard and mouse flow, camera switch, outcomes, replay, option persistence, graphics restoration and the offline package. Test the assembled release before updating the main branch.

## State and safety

Only active combat may consume attack inputs, advance the score, or capture the pointer. A terminal contact fixes the outcome. Replay reads copied snapshots. Restart creates a new match. The recording stays in memory.

```mermaid
stateDiagram-v2
  [*] --> Menu
  Menu --> Armies: Army clash
  Armies --> Menu: Back
  Armies --> Playing: Choose a defending army
  Menu --> Playing: Battle, Breakthrough, duel or gauntlet
  Playing --> Paused: P, Escape, lost focus or lost graphics
  Paused --> Playing: Resume with graphics available
  Paused --> Menu
  Paused --> Playing: Restart with a new match
  Playing --> Closing: Final contact
  Closing --> Result: Fall settles
  Result --> Replay: Watch last exchange
  Replay --> Result: Back
  Result --> Playing: Retry
  Result --> Menu
```

Settings and controls return to their opener. The movement viewer runs in a separate page. It cannot alter the live round or its settings. The release test opens it from a paused fight, steps through all three contact markers and returns to the same pause screen.

At a contact, the renderer uses one pose for both ends of the interpolation interval. Between contacts, it samples the body, wrist, feet, blade path and camera together. At a phase transition the old and new segments meet at their endpoints. The [pose sampling tests](../tests/pose-sampling.test.ts) check this at 240 presentation samples per second.

No input should survive leaving play. A delayed pointer request must relinquish the mouse if the round closed in the meantime. The graphics recovery check loses a context twice, then checks both resume and restart for GL errors.

## Army and squad invariants

In [Army clash](War.md), only the 24 fighters inside the ring affect the outcome. One army defends against one team of riders. Team points count every defeated defender. Your own kills only count lethal strikes from the player. Victory requires an alive player. Restart replaces the entire roster and retains the selected army and difficulty. The [army route](../tools/qa/armies.mjs) selects every faction, checks rank diversity, checks focus and resets each match.

In [Breakthrough](Breakthrough.md), the player and two riders fight on one side. Hits, parries, assists and target locks may cross sides only. Every enemy death counts once. A living player wins when no defenders remain. Player death takes precedence if both sides land lethal attacks together. The replay follows the deciding contact, even when a companion falls in the same tick. Only local contacts can stop the combat clock.

Run the [squad browser route](../tools/qa/breakthrough.mjs) for defeat, review, retry and the return to a solo duel. Use `node tools/qa/battle.mjs --rush` for the opposite outcome. The [endurance test](../tests/endurance.test.ts) uses 3,000 fixed steps of sprint, exhaustion and a second sprint after recovery.

## Acceptance evidence

| Concern | Check |
| --- | --- |
| Framing and movement | Camera projection tests at three landscape aspect ratios, browser free look, sprint and roll |
| Blade work | Fixed-step contact tests, animated rig tests, [interactive slow pose inspection](../tools/poses/README.md) |
| Visual impact | First-person and chase shots, armor wear, guard crossing and sand test scenes |
| Round lifecycle | Fake-input invariants and browser journeys through win, loss, restart, blur, replay and recovery |
| Delivery | Strict TypeScript, lint, tests, production build, loopback-only web server and packaged browser run |

The [real-time camera design presentation](https://media.gdcvault.com/gdc05/slides/GD_Haigh-Hutchinson_FundamentalsReal-TimeCameraDesign2.pdf) and [GDC animation talk](https://www.gdcvault.com/play/1022985) provide background on camera behavior and movement continuity. The game uses authored procedural poses, inverse kinematics and constrained physics. It has no motion capture database.
