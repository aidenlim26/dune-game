# Armor construction

See the [V5 costume guide](Costumes.md) for all four fitted uniforms, colors and measurements. The body mesh shares a skeleton and material with the weapon. The [armor builder](../src/fighters/wardrobe.ts) gives each moving joint its own overlapping shells.

## Layer order

1. The undersuit covers the neck, elbow, hip and knee bends. The [chest pieces](../src/fighters/plates.ts) sit over it. Their vents and panel borders follow the curvature of the chest.
2. The belt follows the hips. Each outer thigh plate follows one leg. Knee cups, folded liners and shin protection leave a clear bend behind the knee.
3. The [upper arms](../src/fighters/arms.ts) rotate from pivots inside the shoulders. Rims conceal the change from a hard cap to a flexible sleeve. The glove and weapon move together.
4. The [headgear](../src/fighters/helmets.ts) rotates independently. Inspect the fit under the Court brim and around the two sealed respirators in the [helmet view](../public/armour/detail.jpg).

## Check the fit

Run the [body measurement test](../tests/fit.test.ts) in the neutral stance. Then open **Controls → Move viewer** and pause at contact. Orbit around the off-hand, shoulder, belt and knee as the hips turn. Repeat for the kick, thrust and roll. Use **Controls → Armory** for front, side, back and helmet views under constant lighting.
