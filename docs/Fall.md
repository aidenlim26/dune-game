# Windscar V2 falls

The pose at contact determines which leg can take weight. A runner can drop onto the leading knee and pitch forward. The same fighter backing away can sit onto the hips and roll onto the shoulders.

## Visual references

- [Michaels et al., Figure 1 and fall descriptions, pp. 2–3](https://www.nature.com/articles/s41598-025-85934-y.pdf#page=3) show different knee and hip contact patterns in staged sideways falls. In Windscar, a low sweep moves the belt first. A loaded boot resists sliding while an airborne boot carries more of the stride.
- [Role of the Upper Limb in Limiting Head Impact, Figure 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC11701743/) describes a hand reaching the mat before the upper arm. The game lets the free hand reach, the elbow give way and the shoulder settle before the head in a forward fall.

These are qualitative movement references. The game uses original impulses and joint limits. The timing and distances below describe game animation.

## Motion and replay

```text
live pose → lethal contact → buckling and blade release → sand contact → rest
                  ↑                     │
                  └── rewind to seed ───┘
```

Given the same contact pose and motion, the same simulation tick must produce the same skeleton and weapon. The match still moves the root. The fall reads the saved pre-impact velocity once, rotates it into local coordinates and caps its contribution. Hit direction and power drive the body. The signed blade arc turns opposite cuts in opposite directions. An overhead drives down while a rising cut lifts the shoulders slightly.

The solver advances at 120 Hz, including wrist, limb and blade rotations. Hit-stop repeats the same tick. A backward seek restores the original joints and particle positions and advances again. The body and blade stop at tick 238. A clip that starts after death can use the recorded velocity and technique. Without a recorded live skeleton it starts from the pose the renderer supplies, so an interrupted lunge cannot be reconstructed exactly.

The left fingers open in sequence and relax as the hand descends. The right glove has a single fixed grip mesh. Its wrist relaxes and the blade falls independently. The two end contacts follow the pommel and the curved point. The blade rolls onto its flat as the guard reaches the sand.

## Focused checks

Run from the repository root.

```sh
node --import tsx --test tests/fall.test.ts
node --import tsx --test --test-name-pattern='buried rider' tests/fighters-motion.test.ts
```

In the local guard study the running cut reached the knee at 0.30 s and the hips at 0.43 s. The retreating thrust reached the hips at 0.40 s and the first knee at 0.57 s. The tests check contact order, allowing pose timing to vary. The floor is a plane and the body uses joint clearances. Fine costume parts can overlap sand or other parts of the body.
