# Breakthrough rider kit

> **Earlier construction notes.** The [V5 costume guide](Costumes.md) supersedes the descriptions of silhouettes, colors and cloth placement below. The player now wears a closed helmet and a narrow shoulder drape. The Ash Guard carries the long cloak.

Use `createFighter('rider', { ally: -1 })` for the left rider and `createFighter('rider', { ally: 1 })` for the right. Omit `ally` for the player. Defenders ignore this option.

| Rider | Hood | Cloak | Loose wrap |
| --- | --- | --- | --- |
| Left | Sand | Deep teal | Pale sea green |
| Player | Sand | Sand | Umber |
| Right | Blue | Weathered blue | Indigo |

Both allies wear turquoise armbands and matching scarf trim. Two flax stripes on each cloak rise toward the outside shoulder. The wide stripe, thin stripe and contrasting loose wrap help distinguish the riders from behind as they run.

## Construction

[Wing kit](../src/fighters/wing-kit.ts) changes only woven vertex colours. It identifies hood, collar and arm fabrics by the proportions of their original dye colours, which survive the baker's lighting and seam shading. It places the stripes in the cloak's unposed coordinates so the pattern bends with the folds. The existing material supplies the weave, dust and wear.

[The fighter factory](../src/fighters/index.ts) reuses the baked rider pattern when the player or portrait is already loaded. Each wing owns a copy of the geometry, about 3.54 MiB of attribute and index data at this revision. Fighters on the same wing share that geometry and costume material. The last user of each variant releases its buffers and texture handles. Each fighter has its own skeleton. Allies omit the camera arms and view motion.

Each ally offsets gusts and blinks by 0.31 seconds in opposite directions. The actor clock still drives movement and blade contact.

## Checks

Run `node --import tsx --test tests/wing-kit.test.ts` for mesh and palette checks, resource reuse, repeated disposal and a 120 Hz cut. The test checks the guard and blade tip against the player's pose on every step. Each rider has one skinned body with 41,875 vertices, 60,706 triangles and 40 bones at this revision.

An isolated Chrome render used the game's lighting, wear material and a plain sand plane. At about five metres, front, rear and running views showed both allies beside the player, a guard and a captain. Across three cycles of removing and rebuilding both allies, the warmed renderer returned to five geometries and eleven textures after each removal, then seven geometries and thirteen textures with both allies present. The shader program count stayed at six. These counts cover the comparison scene only.
