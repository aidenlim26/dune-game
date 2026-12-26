# Windscar sound

The game imports `createSound()` from `src/sound/index.ts`. Create it once on the title screen. The local FLAC decodes in the background. The browser opens the output device only when `unlock()` runs inside the play or resume gesture.

- Use `setVolume(level)` with a fraction from 0 to 1. The master fader squares the value and ramps over 16 ms.
- `setActive(true)` enables combat. `setActive(false)` fades the master, stops one-shots and leaves the three wind layers running silently.
- Call `event(e, match)` once per simulation event before the next step. Call `update(dt, match, cameraYaw)` with elapsed simulation seconds and camera yaw in radians each rendered frame.
- `reset()` clears one-shots, footfall state and cue history between rounds. `dispose()` aborts loading and closes the context permanently.

## Sound sources

The 50 cuts in `public/sound/windscar.flac` combine original Sound-generated effects with procedural synthesis. The five sources cover steel, boots and cloth, leather impacts, melon cuts and dune wind. The offline mix adds granular sand, swept air, pressure transients, metal resonances and short reflections. The game contains no music. Each entry in `src/sound/takes.ts` gives a start time and duration in seconds. Update these files together.

At runtime, Web Audio synthesizes pressure, wind and blade noise. If the FLAC fails to load, these sounds still give basic combat feedback. The normal mix allows 17 one-shots and three wind layers. Nearby impacts and warnings have priority over distant clashes and footsteps. Enemy windups use a quick catch for a thrust, a long drag for a heavy attack, a scuff for a kick and a scrape for a cut.

## Verification

Run from the game root with local Chrome available.

```sh
node_modules/.bin/tsx --test tests/sound.test.ts tools/sound/verify.test.ts
```

The first file checks camera coordinates, movement cadence and FLAC sample boundaries. The Chrome test clicks to unlock a real AudioContext and measures both channels after the master gain. It checks direction, silence, recovery, concurrent source count, peak levels, disposal and the missing-file fallback. The test has no microphone input.
