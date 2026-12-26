# Windscar V5 · Armor and weapons

Open **Controls → Armory** to inspect the same meshes used in combat. Choose a name below the image for its dimensions. **Compare** shows the earlier model on the left and the refit on the right. All eight views use the same camera and lighting on both sides. Drag the divider or use the arrow keys. **Escape** first closes the comparison, then returns to the lineup.

![The four fitted fighters shown at the same scale](../public/armour/quarter.jpg)

[Original front](../public/armour/old-front.jpg) · [Fitted front](../public/armour/front.jpg) · [Profile](../public/armour/side.jpg) · [Back](../public/armour/back.jpg) · [Visors](../public/armour/masks.jpg) · [Collars](../public/armour/rear.jpg)

## Proportions

The supplied full-body concept sheet was the best guide to scale. The figures on that sheet suggest a helmet around 11–12% of standing height and armored shoulders around 28–29%. Stance, perspective and the outer edge of a cape affect those estimates. The close shots give better evidence for seams, fasteners and finishes. The 3D dimensions below describe this build. The source images do not establish the actors' measurements.

The rig uses a 441 mm thigh, 442 mm shin, 316 mm upper arm and 270 mm forearm. It keeps the shoulder pivot inside the shell. The elbow and wrist can bend without moving the shoulder plate with the entire forearm. Each glove closes around its grip. The rider leans into a longer attack and draws the hand back when the opponent is already close.

| Neutral pose in mm | Rider | Vermilion Court | Ash Guard | Ivory Legion |
| --- | ---: | ---: | ---: | ---: |
| Standing height | 1,856 | 1,846 | 1,864 | 1,863 |
| Helmet or mask width | 207 | 202 | 222 | 207 |
| Armored shoulders | 539 | 543 | 546 | 540 |
| Shoulder span ÷ height | 29.0% | 29.4% | 29.3% | 29.0% |
| Waist | 338 | 322 | 326 | 333 |
| Pelvis | 340 | 340 | 345 | 343 |
| Upper arm | 119 | 118 | 132 | 112 |
| Forearm | 118 | 115 | 119 | 118 |
| Thigh | 175 | 189 | 186 | 169 |
| Calf | 139 | 141 | 138 | 126 |
| Boot | 121 | 121 | 121 | 121 |

The most visible difference is at the shoulder. The earlier armor measured 658 mm on the rider, 699 mm on the Court fighter, 762 mm on the Ash Guard and 673 mm on the Legion fighter. The refit reduces those spans by 18%, 22%, 28% and 20%, respectively. The earlier knife measured 771 mm when its full pommel was included.

Widths are straight across a section, including its covering. The [fit test](../tests/fit.test.ts) measures the neutral mesh on the skeleton at fixed levels. The Court uses an estimated head crown under its 462 mm hat. A separate test checks the brim. Keep these measurements separate from the animated footprint. Lunging, turning and parrying change projected width.

## What the references establish

![Helmet, gorget and shoulder construction](../public/armour/detail.jpg)

- **Rider · Fedaykin.** The helmet in images 5–7 takes precedence over the earlier hood. The raised brow runs over a narrow dark opening. Cheek pieces meet a stepped jaw. Two pairs of diagonal vents flank the chest. The abdominal seals in images 5–6 sit below them. The belt, upper arms and separate thigh plates follow image 7. A short shoulder drape leaves the back seals visible from the chase camera.
- **Vermilion Court · Enfeil.** Images 1–4 establish the wide, shallow cone, exposed eyes, central mask seam, fluted cheek panels and raised neck piece. Twelve raised ribs run over the woven crown. Three dark overlapping leaves sit under each cool steel shoulder cap. Fine lines follow the fan of the chest plates and the spiral of each bracer. [Jacqueline West discussed the headgear and its weatherproofing in Vogue](https://www.vogue.com/article/dune-part-three-costumes-jacqueline-west-interview). Her [description of the coated fibers](https://malaysia.news.yahoo.com/dune-part-three-costume-designer-183000495.html) informed the ridged surface.
- **Ash Guard · Harkonnen.** The left figure in image 8 sets the shape of the sealed black dome, paired metal air lines, central valve, transverse chest band, scalloped shoulders and diagonal waist strap. The dark skirt sits over the thigh. The long torn cloak now belongs to this fighter. [Keith Christensen's early costume work](https://dunenewsnet.com/2021/11/concept-artist-keith-christensen-shares-his-surreal-experience-working-on-dune-movie/) shows how the film designs evolved. The supplied sheet guides the choices where those versions differ.
- **Ivory Legion · Sardaukar.** Images 8 and 9 show a smoke-tinted face shield with a slotted respirator, pale shell, wrapped upper arms and dark hip straps. The red streaks come from the concept sheet. The stance follows the formation in [the supplied clip at 0:45](https://www.youtube.com/watch?v=lEIAg1GGJyM&t=45s).

The unseen backs, clasp positions and fine engraving paths are interpretations. The reference photos remain outside the game. The Armory uses local renders of the working models.

## Color and relief

| Suit | Shell | Edge | Undersuit |
| --- | --- | --- | --- |
| Rider | `#A69A89` | `#BEB19B` | `#4B4844` |
| Vermilion Court | `#49473D` | `#8C8069` | `#171819` |
| Ash Guard | `#3B4041` | `#707675` | `#202223` |
| Ivory Legion | `#D7D5CE` | `#B8B5AF` | `#7B7874` |

These are [base colors](../src/fighters/wardrobe.ts) before lighting. The studio holds exposure and light direction constant. In battle, wet metal catches the Enfeil sky, the desert adds warm reflected light and Giedi Prime removes hue. Rolled rims, wires and plate edges have volume. The [surface shader](../src/fighters/surface.ts) filters fine engraving, woven grain and tooling marks as the camera pulls away.

## Weapons

![Four weapons rendered to a common scale, from the rider's knife down to the Legion sword](../public/armour/weapons.jpg)

| Fighter | Overall | Grip center to point | Visible construction |
| --- | ---: | ---: | --- |
| Rider | 482 mm | 393 mm | Curved ivory tooth, carved branching lines, recessed socket and metal grip |
| Vermilion Court | 949 mm | 716 mm | Narrow saber, long wrapped grip, small oval guard with a bronze lip |
| Ash Guard | 837 mm | 678 mm | Dark milled faces, distinct bevel and clipped point |
| Ivory Legion | 789 mm | 647 mm | Recessed channel, serrations and a compact pommel |

Overall length is the projection from pommel to tip along the grip axis. Lengths round to the nearest millimeter. The rider's 481.5 mm model follows a [48 cm full-scale replica listing](https://www.figurine.bg/en/products/dune-replica-11-crysknife-of-paul-atreides-48-cm). [United Cutlery's account of the licensed replica](https://www.unitedcutlery.com/info.aspx?id=53) informed the carved lines and metallic handle. Images 4, 8 and 9 guide the other grips and blade shapes. The sword lengths are estimates for combat reach. The [weapon mesh](../src/fighters/weapon.ts) and [collision path](../src/combat/path.ts) share a point and bend for each weapon.

## Recheck the model

Run `node tools/qa/wardrobe.mjs` for eight studio views in `.playtest/fitting`. The [studio](../tools/qa/studio.mjs) uses the same materials, joint centers and geometry as combat. Run `node --import tsx --test tests/fit.test.ts tools/weapon/geometry.test.ts tests/battlefield.test.ts` for the measured sections, closed blade surfaces and distant formations. Run `npm run build` and `node tools/qa/armour.mjs` to check the packaged Armory.

If the rig changes, `node --import tsx tools/contact/profiles.ts` regenerates the tracked [turn profiles](../src/combat/turns.ts). Review the resulting changes and repeat the [contact checks](Worlds.md#blade-contact).
