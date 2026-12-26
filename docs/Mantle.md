# Moving cloth

The [rider](../public/armour/back.jpg) carries a narrow drape on one shoulder. It leaves the spine panels visible to the chase camera. The Ash Guard carries a wide, dark cloak with an uneven hem and a separate fold running diagonally across it. The Court and Legion silhouettes rely on their plates and have no trailing cape.

[Pattern geometry](../src/fighters/mantle.ts) sets the folds, hems, bindings and joint weights. [Drape motion](../src/fighters/drape.ts) follows the torso, travel speed, crosswind and wetness. Rain increases the hang of wet fabric. A roll draws the loose material toward the body. The cloth shares the fighter mesh.

Run the tests with `node --import tsx --test tools/mantle/*.test.ts tests/weather-cloth.test.ts`. For a moving view, turn the Ash Guard on the army selection screen and watch the lower hem settle. Then start a duel, lock the camera and roll past the opponent. The solver uses constraints and approximate body volumes. Extreme turns can produce brief intersections.
