# Breakthrough

Three riders face five defenders in one fight. You control the centre rider from the first tick. The two other riders dive on separate lines, with the right rider following just behind the left.

```text
  Guard 6    Ironclad 4               Ironclad 5    Guard 7
                          Captain 3
                 ↑            ↑            ↑
                 │          5.8 m          │
             Rider 1          │         Rider 2
                            You 0
```

Aim straight ahead and press **E** to strike the captain from the sand. The opening hit leaves the captain alive. Watch the weapon hand for a change of line, parry just before contact and answer with **Q**. When a flank opens, turn to help the other rider.

## Result and score

Every fallen defender counts once, whoever landed the blow. An ally falling leaves the score unchanged. The game checks your health first after resolving contact.

```text
Playing ── player falls ───────────────────────────────→ Defeat
   │
   ├────── player lives and last defender falls ───────→ Victory
   │
   └────── player and at least one defender live ─────→ Keep fighting
```

The result freezes the clock, input and score. The last strike and fall finish playing. There are no reinforcements or heals between fights.

## How the line moves

- The captain starts in guard. Each pair of flank defenders faces a different rider. After the opening, soldiers reconsider nearby riders every 0.2 seconds. Distance, an incoming attack and the number of soldiers already engaging a rider influence the choice.
- Soldiers finish a committed attack before turning on a new rider. They skip evading riders when choosing a new target. A fallen rider releases their pursuers as soon as the soldiers are free to turn.
- Each rider has a separate attack window. Two distant fights can proceed together. When fights meet, a soldier waits if another live blade threatens a rider in shared reach. A nearby staggered rider also delays a fresh attack. The [usual parry and recovery rules](EnemyTactics.md) apply within each fight.
- All eight fighters use the same 120 Hz clock, body separation and blade contacts. The wing riders and defenders share the match's seeded random stream. The player uses the regular controller.

## Checks

Run `node --import tsx --test tests/rush.test.ts` for the formation, first-tick dive, target changes, overlapping reach, score and replay checks. The seeded tests compare idle input with precisely timed parries, counters and sand dives on all three difficulties. A separate test gives the two wing riders one health point to exercise a lost flank under real blade contact.

The input scripts measure whether a fight can finish. They do not predict human win rates.
