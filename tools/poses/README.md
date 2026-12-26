# Windscar pose lab

Run from the Git root with the project's dependencies installed.

```sh
# Run from the repository root
npm run dev -- --port 5319 --strictPort
```

Open [Pose lab](http://127.0.0.1:5319/tools/poses/index.html). This is a separate Vite development page. It does not start a match or change game settings.

## Check a strike

[Inspect the rider's cut](http://127.0.0.1:5319/tools/poses/index.html?kind=rider&clip=cut&view=side&guides=1). The page opens paused at the contact cue. Step left and right across it. Switch fighters to compare the same phase with a different silhouette. Try **Armor** with **Studio**, **Low sun** and **Silhouette**.

- The amber timeline segments show active attack frames. A diamond marks the sampled frame nearest the forward sweep or maximum extension. **Contact** cycles through these cues in a sequence.
- **Blade path** draws the real tip path during release in cyan. A dashed line projects the current tip onto the ground. The amber ray shows the combat calculation for this frame. Gap is the horizontal distance between the two endpoints. Kicks have no blade comparison.
- The cue is a timing reference. Actual hits also depend on target position, radius, evasion, defense and the sweep since the previous tick.
- The grid stays fixed. Rings follow the root at 0.5 m intervals. **Cutaway** reveals underground poses during Burrow and Rise. Switch it off to check when the silhouette disappears.
- **First person** uses the rider's camera-mounted arms and a fixed 70° lens. Falls use the full body. The viewer omits game camera shake, effects and opponents.

## Controls

| Input | Result |
| --- | --- |
| Space / L | Play or pause / toggle repeat |
| ← / → | Pause and step one simulation frame. Hold Shift to step ten. |
| Home / End | Go to the first / last sample |
| ↑ / ↓ | Previous / next motion |
| 1–4 | Rider, guard, heavy, captain |
| C / B / G | Next contact cue / blade path / grid |
| V / R | First person / reset camera |
| Drag / right-drag / wheel | Orbit / pan / zoom |

Drag the timeline to pause and scrub. Use the speed menu for 0.1× through 2×. Movement and reaction clips show a direction menu for travel or incoming impact. The clock shows the sample time and the last sample time, starting at frame zero.

## Repeat a review

Use query parameters to open a specific pose. For example, [review a left-side knockdown](http://127.0.0.1:5319/tools/poses/index.html?kind=captain&clip=dead&direction=left&frame=62&view=side) or [play the full attack chain](http://127.0.0.1:5319/tools/poses/index.html?clip=chain&play=1&guides=1).

- `kind` accepts `rider`, `guard`, `heavy` or `captain`.
- `clip` accepts the keys in `timeline.ts`. The five sequences are `chain`, `counter`, `dodge`, `emerge` and `collapse`.
- `direction` accepts `forward`, `right`, `back` or `left`.
- `view` accepts `angle`, `front`, `side`, `back`, `top`, `armor` or `first`. Use `light=studio`, `light=sun` or `light=silhouette`.
- `frame` is a zero-based simulation tick. Add `play=1` to start playback or `guides=1` to show blade measurements.

## Capture a contact sheet

```sh
node tools/poses/sheet.mjs rider
```

This command starts its own loopback Vite server, opens installed Google Chrome through Playwright, then closes both. It writes one PNG to `tools/poses/.playtest/rider-contact-sheet.png`. The optional argument selects the fighter. Rerunning replaces that fighter's sheet. Each row shows six frames of a cut, backcut, roll, front impact or left impact.

## Implementation and checks

`record(kind, clip, direction)` creates an isolated veteran combat fighter and records synthetic actor states at the shared 120 Hz step. The clips deliberately allow every kind to demonstrate every action. Scripted impulses, defense and chaining create repeatable examples. They do not model live AI decisions.

`bake(model, take)` advances the real fighter in order once, including cloth and fall physics. It saves the local transforms and visibility of the body and arms plus world-space blade endpoints. Seeking restores the selected sample without stepping the simulation backwards. The lab keeps only the current take.

```sh
node_modules/.bin/tsc -p tools/poses
node_modules/.bin/oxlint tools/poses
node --import tsx --test tools/poses/*.test.ts
```
