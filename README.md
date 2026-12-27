# Windscar · The Salt Pass

Fight a friend online in a private duel, or play solo on three worlds. Command a 50-strong assault on a desert fortress or lead eleven riders across an ash field, sunlit dunes or a flooded volcanic shore. Break the line with a curved blade, turn a parry into a counter or dive under the defenders. Windscar runs locally with Three.js, TypeScript and WebGL 2. After the first build, the solo game also works offline.

![Windscar main menu and the rider in the Salt Pass](media/Windscar.jpg)

## [Play V15 online](https://windscar.vercel.app/)

Open **[Online duel](https://windscar.vercel.app/#online)** and choose **Create room**. Send **Copy link** or the eight-character code to one friend. Keep the tab open. Once both players choose **Ready**, you have 90 seconds to win by blade or remaining health. Both players can choose **Rematch**. See [private room rules and hosting](docs/V15.md).

![Two riders dueling in the Salt Pass](media/OnlineDuel.jpg)

Choose **[Imperial assault](docs/V14.md)** to lead 50 Fremen against 50 Sardaukar. Two riders on different worms fire at the sentry automatically. A new yellow vent opens every four seconds. Aim and press **4** to call an extra shot, or left-click while riding. On foot you carry only a crysknife. Flank with **2**, break the royal guard and use **F** at the throne to capture the Emperor, or strike with your blade.

![The sentry shield after a direct hit](media/ShieldBreach.jpg)

**Custom games → [Harvester Run](docs/V11.md)** opens the previous mission. Ride a sandworm into a 120-metre basin. Aim at the left ring to cut reinforcements or the right ring to silence the guns. Fight through the gate, defeat the captain or cut both power feeds, then slash the reactor and get clear in 14 seconds.

![The three riders approaching the shielded spice harvester](media/Harvester.jpg)

**Custom games → [The Ambush](docs/V10.md)** takes you back to the convoy with two riders. Defeat the convoy guards, then make a choice with your blade. Cut the bindings under the green flag to gain two allies against four defenders, or destroy the relay to fight just two defenders alone. Both routes end with a solo captain duel.

![The convoy approaching the pass with the two captives on the left and a signal relay on the right](media/Raid.jpg)

## Play offline

Use a desktop browser with graphics acceleration, a keyboard and a mouse. On macOS, double-click **Play Windscar.command**. For a fresh checkout, install Node.js 22.12 or newer, then run the following in the repository.

```sh
npm ci
npm run play
```

Open the address printed in Terminal, normally [127.0.0.1:4173](http://127.0.0.1:4173/). The launcher serves only a snapshot of the packaged files on this computer. Press Control-C in the terminal to stop it. For development use `npm run dev`.

Choose **Duel → Last Blade** to face the final captain immediately on Legend. You start with 240 health, the captain with 460. The two marks on the health bar show when the captain will change tactics. [Read the V9 combat guide](docs/V9.md).

Choose **Arena → Objectives → Ivory Legion** to rally at the ridge and take the standard. **Quick clash** remains the default. Choose **Duel → Blade drills** for a short parry, riposte and feint lesson. Press **E** for a quick reverse cut, **R** for the armored collar and **T** for an overhead. Try **T → Q** to feint. The [V7 combat notes and multiplayer plan](docs/V7.md) use the previous bindings.

Choose **Arena** and hover over an army to see its battlefield. In **Duel**, the same choice gives you one opponent on that world. Drag a model to turn it or adjust the height of the view. Scroll to zoom and double-click to reset. The keyboard equivalents are **[** and **]** to turn, **−** and **+** to zoom and **Home** to reset.

Aim freely with the mouse. Face the attacker and tap right click just before impact to earn a counter. A glancing parry deflects the attack. At close range try **B → V**. Use **A** or **D** with **C** to step around a kick. In Arena, point at a defender and press **G** to call for help. Press **Z** for the ambush.

[Watch V5 gameplay](media/Windscar.mp4) · [Worlds and reference notes](docs/Worlds.md) · [Costume sources and dimensions](docs/Costumes.md)

## Inspect the V5 models

![Rider, Vermilion Court, Ash Guard and Ivory Legion at the same scale](public/armour/quarter.jpg)

Open **Controls → Armory** or visit [the Armory on the default local server](http://127.0.0.1:4173/armour/index.html). Choose a view, then a soldier to inspect the material, dimensions and armor layers. Choose **Weapons** for the four complete blades on one scale, then select a fighter for the individual grip and blade measurements. The Armory opens in a separate tab so you can return to a paused fight.

[Front](public/armour/front.jpg) · [Side](public/armour/side.jpg) · [Back](public/armour/back.jpg) · [Helmets](public/armour/detail.jpg) · [Blades](public/armour/weapons.jpg)

## Arena

![The two ranks meet at the mouth of the pass](media/Army.jpg)

| Army | World | Opening move | Response |
| --- | --- | --- | --- |
| Ivory Legion | Arrakis | Raises swords, lowers into a braced advance and thrusts | Step past the point and turn |
| Ash Guard | Giedi Prime | Presses the centre with guard breaks and heavy blows | Dodge sideways and answer during recovery |
| Vermilion Court | Enfeil | Circles the wings and counters | Feint a cut and change to a thrust |

| Giedi Prime · The Foundry | Enfeil · Black Tide |
| --- | --- |
| ![Ash Guard advancing under a black sun](media/Foundry.jpg) | ![Vermilion Court on the rain-soaked shore](media/Enfeil.jpg) |

The [battle rules](docs/War.md) cover all 24 active fighters. Line soldiers, veterans and champions have different strength, timing and tactics. Watch for decorated shoulders on higher ranks. Riders and defenders can fall permanently. In Quick clash, your team must defeat all twelve defenders while you survive. In Objectives, complete two stages in 90 seconds or eliminate the defenders at any time. Protect the bearer on Enfeil. **Legend** adds quicker decisions, stronger flank coverage and more varied counters to Master’s combat stats. The more distant companies show how the battle is going beyond the playable area.

## Controls

| Action | Input |
| --- | --- |
| Steer a worm and adjust speed | A / D and W / S |
| Brake, dismount in Imperial assault | Shift alone, Space |
| Call an extra breaker in Imperial assault | Aim at yellow and press 4, or left-click while mounted |
| Fire at a gold ring in Harvester Run | Aim and left-click while mounted |
| Rally, flank, dispatch stone burner team | 1, 2, 3 |
| Arrest the Emperor | F within 2.25 m |
| Move in any direction, sprint | W A S D, Shift |
| Aim, look around without changing direction | Mouse, hold Alt or Option in third person |
| Cut, link a return cut, charge a heavy attack | Left click, click again, hold left |
| Wide sweep across several enemies | Shift + left click |
| Interrupt at close range with a reverse-grip cut | E or mouse button 4 |
| High cut across the collar of heavy armor | R or mouse button 5 |
| Guard, timed parry, riposte | Hold right, tap right just before impact, attack after a parry |
| Thrust, running lunge | Q or wheel up, sprint forward into Q |
| Overhead, break a guard | T or wheel down, F |
| Redirect an early windup | Begin a cut or overhead, then press Q |
| Roll, backward roll | Direction + Space, Space alone |
| Ambush from sand, ash or the wet shore | Tap Z |
| Travel underground | Hold Z, steer with the mouse and WASD |
| Surface quietly, slash or roll | Release Z alone, with left click or with Space |
| Quickstep in any direction, default left | Direction + C, or C alone |
| Bind an incoming blade, cut inside | B, then V at arm’s length |
| Call one rider to attack your target in Arena | G within 12 m |
| First or third person | X |
| Pause, mute, hide the display | Escape or P, M, H |
| Retry from the result | R |

Choose **Controls → Move viewer** to study the sweep, reverse grip and high cut at half speed. Drag to orbit, press **C** to stop on the next contact, **V** for first person and **Space** to resume. The viewer opens in its own tab and never takes control of the fight.

**Duel** lets you face a sentinel, ironclad or blade captain. Under **Custom games**, **The Salt Pass** has three waves and five opponents. **Gauntlet** has eight waves and eighteen opponents. The arrows beside Difficulty change the next encounter.

In encounters with replay, select **Watch last exchange** after a lethal finish on the result screen for a cinematic replay. Drag to orbit, scroll to zoom, press Space to pause, or press the right arrow to advance one simulation tick. The diamond marks the lethal contact. Replay controls include quarter, half and normal speed. H hides the overlay. Escape returns to the result.

| Sand ambush | First-person guard |
| --- | --- |
| ![A blade emerging through two plumes of sand](media/Ambush.jpg) | ![The rider faces the advancing formation](media/Guard.jpg) |

## Graphics and controls

High is the default. Ultra renders up to 4.2 million pixels, including supersampling on standard displays. Balanced uses fewer pixels. Performance bypasses the film pass. The image sharpness slider affects the other three modes. Reduce camera motion, turn off blood or reduce flashes in Settings. Preferences stay in this browser and are specific to the local address.

A centered crosshair is on by default in both views. It widens while sprinting, adds an arc when guarding and turns gold during a counter window. Disable it independently in Settings. Camera motion controls the small bank and forward weight shift during an attack. Neither changes the direction used to test a hit.

The starting camera follows behind the middle of the fighter, above the helmet. Mouse turns pivot instantly. The hips, feet and cloth follow with different delays. In close combat the lens rises to hold the opponent’s weapon in view. First person has a separate arm rig. You always control horizontal aim.

## Breakthrough in V3

![Two allied riders attack the flanks as the centre rider faces the captain](media/Breakthrough.jpg)

Choose **Custom games → Breakthrough** for a single 3-v-5 fight. Two riders dive in on the flanks while you face a blade captain. Pale turquoise chevrons mark your allies. One rider favours a low sweep and the other uses close reverse cuts. You can attack any defender. Your companions cannot hurt you. If you fall, the battle ends.

The player's reserve has grown from 100 to 300. You can sprint for 25 seconds and spend three times as much on attacks and rolls before exhaustion. The costs of each move, the other fighters' reserves and the time needed to recover while resting remain the same.

Quick cut transitions keep the wrist aligned at low frame rates. The forward cut carries 11 ms more of the motion and recovery takes 11 ms less. Remote fights leave the local clock running. When two fighters fall at once, the replay follows the contact that decided the result.

## What changed in V2

A basic cut takes 170 ms to reach the active phase, down from 235 ms. The whole cut lasts 549 ms before any follow-up. Each new attack has its own reach, release arc, grip, sound and impact mark. Quick follow-ups can start before the arm returns to rest. The simulation runs at 120 Hz. The renderer samples between ticks and shows the actual contact pose on a hit.

Veteran is the default. Guards can work around the player's sides. Ironclads brace, and the captain can feint or counter repeated attacks. Recruit gives more time to react. Master shortens the warning.

Each version on [main](https://github.com/aidenlim26/dune-game) integrates feature branches after local checks. Compare [V1 and V2](https://github.com/aidenlim26/dune-game/compare/V1...V2), [V2 and V3](https://github.com/aidenlim26/dune-game/compare/V2...V3), [V3 and V4](https://github.com/aidenlim26/dune-game/compare/V3...V4), [V4 and V5](https://github.com/aidenlim26/dune-game/compare/V4...V5), [V5 and V6](https://github.com/aidenlim26/dune-game/compare/V5...V6), [V6 and V7](https://github.com/aidenlim26/dune-game/compare/V6...V7), [V7 and V8](https://github.com/aidenlim26/dune-game/compare/V7...V8), [V8 and V9](https://github.com/aidenlim26/dune-game/compare/V8...V9), [V9.1 and V10](https://github.com/aidenlim26/dune-game/compare/V9.1...V10), [V10 and V11](https://github.com/aidenlim26/dune-game/compare/V10...V11), [V11 and V12](https://github.com/aidenlim26/dune-game/compare/V11...V12), [V12 and V13](https://github.com/aidenlim26/dune-game/compare/V12...V13), [V13 and V14](https://github.com/aidenlim26/dune-game/compare/V13...V14) or [V14 and V15](https://github.com/aidenlim26/dune-game/compare/V14...V15).

## Inside the build

- [Breakthrough](docs/Breakthrough.md), [allied tactics](docs/Companions.md), [uniforms](docs/WingKit.md) and [replay poses](docs/ReplaySeed.md)
- [Build plan, states and checks](docs/BuildPlan.md)
- [Footage study](docs/Choreography.md), [attack references](docs/AttackStudy.md) and [pose lab](tools/poses/README.md)
- [Enemy tactics](docs/EnemyTactics.md), [footwork](docs/Locomotion.md) and [fall simulation](docs/Fall.md)
- [First-person motion](docs/FirstPerson.md), [hand articulation](docs/Hands.md) and [gear wear](docs/GearWear.md)
- [Lighting](docs/Lighting.md), [contact shadows](docs/Grounding.md) and [hit effects](docs/StrikeEffects.md)
- [Blade craft](docs/Blade.md), [armor](docs/Harness.md), [cloth](docs/Mantle.md) and [materials](docs/Materials.md)
- [Image clarity](docs/Clarity.md), [sound](tools/sound/README.md), [background battle](tools/battlefield/README.md) and [texture credits](public/world/CREDITS.md)

Windscar uses hand-built geometry, original movement, three arenas, an extraction basin and the imperial command post. The V5 costumes adapt the supplied reference images. World names identify the film references. The game uses local CC0 ground and rock maps, generated nonmusical sound effects, Three.js, and the Marcellus and Barlow Semi Condensed fonts. See [third-party licenses](public/credits). Reference footage is linked for study only.

## Verify

```sh
npm run check
npm run test:browser
npm run test:v6
npm run test:v7
npm run test:v9
npm run test:v10
npm run test:v11
npm run test:v12
npm run test:v14
npm run test:v15
npm run test:raid
node --import tsx tools/qa/arena.ts
node tools/qa/worlds.mjs low
node tools/qa/armies.mjs --profile
node tools/qa/front.mjs captain veteran
node tools/qa/battle.mjs
node tools/qa/battle.mjs --veteran
node tools/qa/battle.mjs --gauntlet --profile
node tools/qa/recovery.mjs
node tools/qa/release.mjs
node tools/qa/armour.mjs
node tools/qa/wardrobe.mjs
node --import tsx tools/contact/measure.ts --full --summary
node --import tsx tools/contact/recovery.ts
node --import tsx tools/contact/recovery.ts --thrust
node --import tsx --test --test-concurrency=1 tools/film/verify.test.ts tools/world/verify.test.ts tools/sound/verify.test.ts
```

Browser checks use an isolated Chrome profile and real keys and clicks. They write screenshots and logs under `.playtest/`. The release check requires a completed build. The development query `?inspect` exposes a read-only snapshot to these tests. Production excludes the hook. The browser runs are hardware-dependent. A capped 60 Hz capture cannot establish a 120 Hz display rate.

For a clean gameplay recording, run `node tools/qa/record.mjs captain`. Use `guard` for the desert, `heavy` for the foundry and `captain` for the coast. Other options include `ambush`, `duel`, `battle`, `rush`, `eyes` and `footwork`. The capture takes only the local game canvas and its sound mix. It omits the HTML interface and the crosshair layer. If the exchange ends, the tool saves its replay as a second clip.
