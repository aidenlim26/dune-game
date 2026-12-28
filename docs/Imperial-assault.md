# Imperial assault

Pick a deployment on the map. The blue mark shows which aisle you can take after the breach. The next assault always changes the aisle, even if you restart on the same worm. The counterattack can come from either side. Watch for its direction when the sentry falls.

## Two ways through

1. Let the riders shoot the sentry, or aim at the yellow vent and call a shot with **4**. On a worm you can also left-click. **Space** dismounts. The [approach guide](V14.md) covers the tower and the stone burner.
2. Press **2** to split your column. Let the flanks close, then press **1** on the approach to rally at the ring. Hold **Z** to dive through the gate and surface inside the ring. A second light track fills as you take the aisle.
3. Stay inside and cut down enough defenders to match their numbers. Living allies speed up the hold. If you leave, you keep your progress. In overtime, leaving or diving ends the attempt.
4. Taking the aisle refills your stamina and stops the hall crews firing. You can also run straight through. Their guns stay active and any surviving reserves must fall alongside the eight royal guards.
5. On Master and Legend, the inner pair will leave the throne to intercept you if you skip the hold. Rally before you close with them. Break a block with **F**, then strike. Once the last required defender falls, press **F** within 2.25 m to capture the Emperor or strike with the knife.

| Difficulty | Time after breach | Solo hold, clear ring | Reserve swords |
| --- | ---: | ---: | ---: |
| Recruit | 60 s | 5 s | 1 |
| Veteran | 52 s | 6 s | 2 |
| Master | 46 s | 7 s | 3 |
| Legend | 42 s | 8 s | 3 |

You must be alive, on foot and above ground in the 5 m radius. Up to four allies add 25% speed each. Defenders in the ring reduce that speed to 55%. If they outnumber your side, progress stops. The last second matters. Stay in the ring as the clock expires to earn up to seven more seconds.

## What changes when you play again

The seed chooses one of three aisles and a west or east counterattack. The reserve swords are part of the original 50 defenders. Nobody spawns behind you. The plan uses a separate random draw so it cannot shift the sentry or combat rolls.

```text
Choose approach → Destroy sentry → Gate opens and the counterattack begins
                                     ├─ Hold ring → Guns silenced → Royal guard
                                     ├─ Push past → Guard and living reserves
                                     └─ Time runs out
                                          ├─ Outside → Reserves fall back to throne
                                          └─ Inside → One overtime attempt
                                              ├─ Hold completed → Guns silenced
                                              └─ Exit or timeout → Reserves fall back
Required defenders down → F to capture or knife strike → Victory
Commander falls in any live phase → Defeat
Restart → New aisle, fresh armies and full clock
```

Each run has one outcome. The ring can resolve once. Losing it never ends the assault by itself. Combat stops changing the outcome and the clock after victory or defeat.

The change of objective follows the pacing of [Torn Banner’s Breach of Baudwyn](https://chivalry2.com/2022/06/10/new-team-objective-map-the-breach-of-baudwyn/). The optional hold, timings and reserve tactics are original game rules. See [production references](Imperial-art.md) for the architecture. The segmented ring uses the ship's concentric plating and the tent's illuminated floor seams as guides. Its colours communicate game state.

Run `npm run check` for the combat routes, state transitions, map and world marker. Run `node tools/qa/assault.mjs` for the local Chrome deployment, breach, rally, pause and restart checks.
