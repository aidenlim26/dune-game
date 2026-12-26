# Windscar sound

The game imports `createSound()` from `src/sound/index.ts`. Create it once on the title screen. The local FLAC decodes in the background. The browser opens the output device only when `unlock()` runs inside the play or resume gesture.

- Use `setVolume(level)` with a fraction from 0 to 1. The master fader squares the value and ramps over 16 ms.
- `setActive(true)` enables combat. `setActive(false)` fades the master, stops one-shots and leaves the three wind layers running silently.
- Call `event(e, match)` once per simulation event before the next step. Call `update(dt, match, cameraYaw)` with elapsed simulation seconds and camera yaw in radians each rendered frame.
- `reset()` clears one-shots, footfall state and cue history between rounds. `dispose()` aborts loading and closes the context permanently.

## Sound sources

The 50 cuts in `public/sound/windscar.flac` combine original Sound-generated effects with procedural synthesis. The five sources cover steel, boots and cloth, leather impacts, melon cuts and dune wind. The offline mix adds granular sand, swept air, pressure transients, metal resonances and short reflections. The game contains no music. Each entry in `src/sound/takes.ts` gives a start time and duration in seconds. Update these files together.

At runtime, Web Audio synthesizes pressure, wind and blade noise. If the FLAC fails to load, these sounds still give basic combat feedback. The normal mix allows 17 one-shots and three wind layers. Nearby impacts and warnings have priority over distant clashes and footsteps. Enemy windups use a quick catch for a thrust, a long drag for a heavy attack, a scuff for a kick and a scrape for a cut.

## Knife movement

The rider's blade crosses centre at 42% of release. The three recorded cuts peak about 75 ms into each take. `src/sound/blade.ts` adjusts their playback rate to meet that crossing and renders three short air sounds at unlock. Each follows the tangential speed of the blade arc in `src/combat/moves.ts`. A moving lunge increases level without changing the release clock.

| Move | What to listen for |
| --- | --- |
| Sweep | Low air moving right to left, followed by a pressure pulse on contact |
| Reverse | A change of grip, then a short left-to-right draw |
| Collar | A narrow high pass with a separate metal tap when it hits armour |

Blocks and parries fade the attacker's release over 9 ms. The sleeve recoils while the steel rings. A hit through an open guard lets the blade continue. A second fighter can swing through the same instant.

The [Foley studio walkthrough](https://www.gear4music.com/blog/foley-recording/) illustrates how to time a prop movement against the picture. [Ben Cross on recording armour](https://www.asoundeffect.com/foley-mixing-armor-sound-effects/) describes building the fighter's movement into the weapon sound. These ideas informed the timing and separate cloth, blade and contact layers. All audio comes from the local bank and synthesis.

## Verification

Run from the game root with local Chrome available.

```sh
node_modules/.bin/tsx --test tests/sound*.test.ts tools/sound/verify.test.ts
```

The unit tests check camera coordinates, movement cadence, FLAC boundaries, blade timing and noise envelopes. The Chrome test clicks to unlock a real AudioContext and measures both channels after the master gain. It checks direction, silence, recovery, concurrent source count, peak levels, disposal and the missing-file fallback. It also exercises each knife input through the combat simulation and checks that a same-frame deflection stops only the appropriate blade. The test has no microphone input.
