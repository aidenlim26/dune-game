# Sand in Breakthrough

The player keeps the eight pairs of jets from the solo eruption. Each wing rider throws four pairs at the same launch speeds. Narrower clouds leave room to see a nearby blade. Every dive still cuts both banks of the trench at 23.7 cm intervals. In Breakthrough the banks share a low cloud per segment. This also leaves room for footsteps and a falling fighter when the player dives later.

The three instanced layers hold 224 impressions, 320 plumes and 4,096 grains. A full layer recycles an older record, so a flat count at the limit can hide missing effects. In the high-quality, first-tick dive with the default veteran seed, the original three solo effects needed 652 plumes and 7,486 grains at peak. The new opening peaked at 258 plumes and 3,067 grains in a 120 Hz simulation with the fallback gait. Counts vary with the visible poses, timing and distance to the camera.

## Timing

- The stage handles combat events before drawing the next pose. Each burst uses the elapsed match time since the last sample so a late tick in a long frame cannot start early. A zero-time sample establishes the clock for a replay.
- The displayed boots drive prints, including when a lunge or turn delays a step. A lifted sole must rise 16 mm before it can print again. The mark appears within 1.5 mm of ground level. When no rig is available, the locomotion clock estimates the step.
- A death arms a single impact. The first low hip, shoulder or head triggers it at the current body position after knockback. The fallback delay only applies without a rig.

## Local check

Run `node --import tsx --test tests/sand.test.ts tests/sand-squad.test.ts`. The squad tests cover three quality levels, delayed and sideways dives, a replay starting during the dive, and eight interpolated poses.

For a visual check open `/tools/sand/?rush` on the local development server. Press **Z** and then **Space** six times to see the rising strike at 0.9 s. Use **1** for chase, **2** for eyes and **5** for the fixed overview. Use **Right** for one simulation tick. **R** resets the same formation. Remove `?rush` to check the solo dive.
