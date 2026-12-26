# War

These rules describe Quick clash. [V7](V7.md) covers new win conditions, support orders and Legend. The [original objective guide](V6.md) describes each route.

Choose the Ivory Legion on Arrakis, the Ash Guard on Giedi Prime or the Vermilion Court on Enfeil. You lead eleven riders against twelve soldiers of the chosen army. The fight starts at full strength in a 15 m radius arena. You can move or attack immediately. The [world guide](Worlds.md) shows the same choice in a duel.

## Opening lines

The centre fighters start 10.5 m apart. The enemy faces down the diagram. You face up. The rear riders leave a clear view behind you.

```text
 z (m)                Enemy
 -7           19    20    21        22    23
 -5         17    15    13   12   14    16    18
                              ↓

                              ↑
 +5.5    5      3       1    YOU    2       4      6
 +8   7      8       9                  10     11
                      Riders
```

| Army | What to watch | How to respond |
| --- | --- | --- |
| Ivory Legion | The front rank levels its blades and closes with thrusts. | Step across a committed point, then cut from the side. |
| Ash Guard | The centre pushes forward. A bash can break a held guard. | Leave room to dodge a bash and strike during overhead recovery. |
| Vermilion Court | The wings move wide. A deflection can lead to a quick counter. | Keep a rider nearby and watch the second blade before you commit. |

An available defender can move to intercept a runner who breaks through. Sprinting and swinging are audible. A slow approach from behind or a dive can still open a flank. Aim or lock with **Tab** and press **G** within 12 m to send a rider to that opponent. The order lasts up to four seconds. Wait seven seconds between calls. Objective runners and the bearer keep their duties.

A few riders dive into the sand on separate beats. The others close on foot. A fallen fighter stays on the field. Neither side receives replacements.

## Strength and rank

Each side has six line fighters, four veterans and two champions. The player occupies one champion slot and keeps the usual 100 health, 300 stamina and full weapon damage. A soldier's rank and the difficulty setting are separate.

| AI line fighter | Health on Veteran | Share of base attack damage on Veteran |
| --- | ---: | ---: |
| Rider | 40 | 34% |
| Ivory Legion | 124 | 32% |
| Ash Guard | 132 | 29% |
| Vermilion Court | 114 | 24% |

Veterans gain 22% health and 12% damage over the line. Champions gain 50% health and 25% damage. Both AI sides use the same difficulty multipliers for health and damage. The player keeps standard stats on all difficulties.

`War` converts each damage share to a force multiplier by dividing out the role's damage factor. The contact code applies that factor and enemy difficulty on impact. AI riders receive their difficulty factor in force. Attack type, armour seams, counters, guard and actual blade contact still determine the result.

## Result

After each contact pass, the score equals the number of dead enemies. Every rider can score. Rider losses never add to the score. The player's survival takes priority when the fight ends.

```text
Playing ── player dead, any score ─────────────────→ Defeat
   ├────── player alive, 12 enemies dead ──────────→ Victory
   └────── player alive, at least one foe alive ───→ Playing
```

The result event fires once. Scoring, damage, decisions and the match clock stop. The last swing reaches its follow-through, each surviving fighter eases to a stop and fallen fighters finish their falls.

## Reproducing the fight

Use `createMatch('war', difficulty, seed, army)`. Each tick advances the fighters and player controls, updates formation orders, then lets the 23 AI soldiers act on those orders. Body separation, guard interception and hits use the common 120 Hz simulation. A longer input sample carries button presses into the first substep only.

Run `node --import tsx --test tests/war.test.ts`. The tests check rosters, contact damage, both possible finishers, defeat priority, terminal falls, and equivalent 30 Hz and 120 Hz input. A scripted rider also fights all three armies on Veteran with seed 17419. The script aims at the nearest foe, guards late, dodges kicks and dives when in range. The design target is 15–40 seconds of simulation time for an engaged battle. A player who charges into several attacks can die sooner. There is no time limit or scripted damage.
