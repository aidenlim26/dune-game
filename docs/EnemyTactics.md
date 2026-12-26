# Windscar enemy tactics

The guards split around the rider while the heavy advances down the middle. Turn to face the next windup, or move out of the triangle before it closes. A fighter can begin an attack as an ally recovers.

| Opponent | Visible behaviour | Player response |
| --- | --- | --- |
| Guard | Takes an open angle, alternates cuts, reaches with a thrust and sweeps across sideways movement. | Sidestep a committed thrust. Turn before holding guard against a flanker. |
| Heavy | Braces for 0.85 s, favours overheads, broad sweeps and charged cuts. | Kick the raised guard at close range. Strike the armour line during recovery. |
| Captain | Can sidestep a strong attack, answer a block with a short draw cut and redirect one early windup on Veteran or Master. | Wait for the final line before parrying. Mix attacks to keep the captain from anticipating the next cut. |

## Fairness rules

Opponents sample visible position, motion and animation. A fighter gets one defence decision per credible swing after the difficulty's reaction delay. Two similar cuts within 1.6 s increase the chance of a defence on Veteran and Master. Turning away, cancelling a windup or diving can fool the observer. The sand dive leaves only a last known position. No AI receives the rider's input.

Each fighter chooses an affordable attack before reaching striking distance. Only a fighter within reach can claim an opening. A counter gets priority, followed by a combination of distance, flank angle and time since the fighter was ready. That last term gives the heavy a chance between alternating guards. Below 16 stamina, an opponent steps back to recover to 36. An earned riposte uses the same free counter as the player.

**Invariant** — While one enemy blade can still connect, a second enemy cannot start an attack. After a hit or guard break, the next ordinary windup may overlap the last quarter of the rider's stagger. The rider regains control before the new blow can land. A successful parry earns its own counter.

```text
Approach or flank ──→ windup ──────────→ swing ──→ recover ──→ reposition
       │                 │                 │
       │                 └─ captain feint  └─ next fighter can prepare
       │                    → new windup      once this edge is spent
       ├─ visible threat → defend → block or parry → counter
       └─ low stamina    → step out → recover → approach
```

A captain pays for both lines of a feint. The second gets a fresh windup. A riposte cannot redirect. The last part of a windup and the entire release commit to the chosen direction. Attacks beyond 1.15 radians from the rider's facing add 0.28 s of warning before the usual counter multiplier.

## Seeded checks

The comparison used seeds 0–20 at 120 Hz. Both versions used the same V2 moves, fighter and contact code. Only the opponent and encounter code changed. The figures are simulated player wins out of 21 runs. Human win rates remain unmeasured.

| Battle strategy | Recruit, before → after | Veteran, before → after | Master, before → after |
| --- | --- | --- | --- |
| Repeat cut | 21 → 21 | 20 → 3 | 1 → 0 |
| Repeat thrust | 21 → 21 | 7 → 1 | 1 → 0 |
| Mix guard, evade, dive and attacks | 21 → 21 | 21 → 12 | 12 → 5 |

- The repeat scripts face and approach the nearest opponent. They attack every 18 ticks in range. The mixed script responds to windups, keeps stamina for defence and uses collar cuts against armour.
- Against an idle rider, median guard duel time fell from 11.06 to 8.78 s on Veteran and from 8.08 to 6.82 s on Master. After an opening sand dive, Veteran flank windups rose from 0.14 to 2.29 per battle on average.
- The mixed script cleared the eight-wave gauntlet in all 21 Recruit runs. It won zero of 21 on Veteran and zero of 21 on Master. A separate script that waited for the last 7% of windup, countered and used sand dives cleared all 18 opponents in every run on each difficulty within 240 s. This check assumes precise aim and timing.
- Across 945 trials per version, the count of damaging hits that landed before the rider regained control after a previous damaging hit fell from six to zero.

Run `node --import tsx --test --test-concurrency=1 tests/combat*.test.ts tests/enemy*.test.ts` for the regression checks. The battle test deliberately parries the opening guard. The immediate sand opener has a separate test across all difficulties.

## Visual references

- In the [close charge at 1–3 seconds](https://www.youtube.com/shorts/6N3QAb3RIGM), the nearest bodies fill the frame. The [wider view at 47–49 seconds](https://www.youtube.com/watch?v=uJqaGLmZpGo&t=47s) and [the opening silhouette](https://www.looper.com/2125859/dune-part-three-trailer-plot-point-books-skipped-holy-war/) show how spacing changes as the two groups meet. Guards fan out before they enter reach.
- The [desert rush at 9 seconds](https://www.youtube.com/watch?v=K5wD6ciYjoo&t=9s), [sand emergence at 15 seconds](https://www.youtube.com/watch?v=fOzRilqFwps&t=15s) and [dust at 60 seconds](https://www.youtube.com/watch?v=2t3jm2R0LCY&t=60s) show separated upper bodies while feet disappear in dust. Staggered arrival and separate approach angles keep the attacking shoulder visible.
- The [NJIT fencing photograph](https://news.njit.edu/njit-womens-fencing-posts-5-1-mark-fdu-invitational) shows one extended line opposite a low response. The [close melee camera reference](https://www.youtube.com/shorts/8oG1gjePFAU) leaves little room to see either side. These guided the committed release and longer warning from the flank. All timings are game tuning choices.
