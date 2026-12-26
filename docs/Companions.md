# Breakthrough companions

Both riders decide from fighter positions, visible actions and seeded choices. The player can move on the first tick. The left rider dives immediately. The right rider takes a few steps before diving about 0.18 seconds later.

| Rider | Entry and attack | Defence |
| --- | --- | --- |
| Left | Surfaces close and low. Follows a landed rise with a sweep, then alternates cuts and sweeps. | Steps diagonally out of the attack line with the blade raised. |
| Right | Surfaces farther back. A closing defender can meet the rise. Alternates high collar cuts and short reverse cuts. | Holds position to block and counter at close range. |

**Invariant** — Each rider can start a follow-up during recovery only if the rise contacted the same defender, that defender is still staggered and in reach, and the rider still owns the opening. Fighter movement and blade collision determine the result of every swing.

```text
Approach → dive → rise → staggered defender in reach → follow-up
    ↑                └→ miss or defender moved away → recover
    ├─ change angle ← recover ← strike
    ├─ regain stamina ← step out
    ├─ block or slip away ← visible windup
    └─ cover flank ← player takes the duel
```

Riders leave the captain and opponents within 2.35 metres of the player to the player. For other defenders, both wings compare distance with a small preference for their own side. If one rider falls, the survivor can cross to the other flank. A committed swing can still clip another opponent who steps into its path.

Run `node --import tsx --test tests/wing.test.ts` for the isolated 120 Hz drills. They use the combat action clock, body separation and blade contacts. The encounter owns defender assignments and victory or defeat.
