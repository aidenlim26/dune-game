# Windscar pose lab

Use **Controls → Move viewer** on the title or pause screen. The viewer opens in its own tab with the three new attacks at half speed. It uses the same fighters and combat timings as the game. Closing it leaves your round paused.

To use the development tools, run from the Git root with the project's dependencies installed.

```sh
# Run from the repository root
npm run dev -- --port 5319 --strictPort
```

Open [Pose lab](http://127.0.0.1:5319/tools/poses/index.html). The development server also supports exporting pose sheets.

## Check a strike

[Inspect the rider's cut](http://127.0.0.1:5319/tools/poses/index.html?kind=rider&clip=cut&view=side&guides=1). The page opens paused at the contact cue. Step left and right across it. Switch fighters to compare the same phase with a different silhouette. Try **Armor** with **Studio**, **Low sun** and **Silhouette**.

- The amber timeline segments show active attack frames. A diamond marks the sampled frame nearest the forward sweep or maximum extension. **Contact** cycles through these cues in a sequence.
- **Blade path** draws the tip in bright cyan and the weapon guard in faint cyan. Each dot is one simulation tick during release. Wider spacing means faster movement. The amber diamond stays at the contact sample on the tip path.
- A dashed line projects the current tip onto the ground. The amber ground ray follows the combat calculation on active ticks only. Gap is the horizontal distance from the tip to the ray endpoint. Kicks have no blade comparison.
- The cue is a timing reference. Actual hits also depend on target position, radius, evasion, defense and the sweep since the previous tick.
- The grid stays fixed. Rings follow the root at 0.5 m intervals. **Cutaway** reveals underground poses during Burrow and Rise. Switch it off to check when the silhouette disappears.
- **First person** uses the rider's camera-mounted arms and a fixed 70° lens. Falls use the full body. The viewer omits game camera shake, effects and opponents.

## Study the new strikes

| Strike | In-game input | What to check |
| --- | --- | --- |
| [Sweep from above](http://127.0.0.1:5319/tools/poses/index.html?clip=sweep&view=top&guides=1) | Shift + left click | Follow the broad low arc as the lead foot advances. |
| [Reverse from the side](http://127.0.0.1:5319/tools/poses/index.html?clip=reverse&view=side&guides=1) | R | The blade tip passes below the grip. Switch to Top to see the opposite direction of travel. |
| [Collar from the front](http://127.0.0.1:5319/tools/poses/index.html?clip=collar&view=front&guides=1) | E | Check the height and level finish of the short slash. |

Two original studies test the transitions. [Sweep → Reverse → Collar](http://127.0.0.1:5319/tools/poses/index.html?clip=flurry&impact=2&view=angle&guides=1&speed=0.25) opens at the grip change's contact cue. [Sweep → Heavy → Sweep](http://127.0.0.1:5319/tools/poses/index.html?clip=charge&impact=2&view=side&guides=1) shows a held follow-up. The rider starts a backcut and converts it to a heavy during windup. The charge percentage follows the fighter's continuous windup clock. Other fighters start a heavy directly. Press **C** to compare the repeated sweeps at their own positions.

The [short movement reference](https://www.youtube.com/shorts/6N3QAb3RIGM) and [wide view around 0:48](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=48s) show how easily a hand and blade overlap in silhouette. Use Side and Top to separate them. [Multiple-exposure fencing photos](https://www.mk.co.kr/en/sports/11084376) informed the fixed-interval marks along the path. All samples come from Windscar's own fighter and combat code.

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
- `clip` accepts the keys in `timeline.ts`. The sequences are `chain`, `flurry`, `charge`, `counter`, `dodge`, `emerge` and `collapse`.
- `direction` accepts `forward`, `right`, `back` or `left`.
- `view` accepts `angle`, `front`, `side`, `back`, `top`, `armor` or `first`. Use `light=studio`, `light=sun` or `light=silhouette`.
- `impact=2` selects the second contact cue. `frame` selects a zero-based simulation tick and takes precedence over `impact`.
- Add `play=1` to start playback, `guides=1` to show blade measurements or `speed=0.25` to set a speed from the playback menu.

## Capture a contact sheet

```sh
node tools/poses/sheet.mjs rider
node tools/poses/sheet.mjs rider flurry
node tools/poses/sheet.mjs captain reverse
node tools/poses/sheet.mjs rider strikes
```

The command starts a loopback Vite server, opens installed Google Chrome through Playwright, then closes both. The first argument selects the fighter. The default rider sheet at `tools/poses/.playtest/rider-contact-sheet.png` retains the original cut, backcut, roll and two falls.

The optional second argument accepts one strike, a sequence with an attack, or `strikes` for all ten. These sheets go to `tools/poses/.playtest/studies/` under names such as `rider-flurry-contact-sheet.png`. Each row shows the start, preparation or charge transition, first active tick, contact cue, last active tick and recovery. Times run from the start of the clip. Repeating a command replaces only that sheet. [Preview the three-strike study](http://127.0.0.1:5319/tools/poses/index.html?sheet=1&clip=flurry) in the browser.

## Implementation and checks

`record(kind, clip, direction)` creates an isolated veteran combat fighter and records synthetic actor states at the shared 120 Hz step. The clips deliberately allow every kind to demonstrate every action. Scripted impulses, defense and chaining create repeatable examples. They do not model live AI decisions.

`bake(model, take)` advances the real fighter in order once, including cloth and fall physics. It saves the local transforms and visibility of the body and arms plus world-space blade endpoints. Seeking restores the selected sample without stepping the simulation backwards. The lab keeps only the current take.

```sh
node_modules/.bin/tsc -p tools/poses
node_modules/.bin/oxlint tools/poses
node --import tsx --test tools/poses/*.test.ts
```
