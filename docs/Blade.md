# Windscar weapons

Each fighter has a distinct outline at arm’s length. Close up, the highlights travel across a series of bevels, a recessed channel and the metal fittings. The models share the existing [fighter material](Materials.md). The pale blade gets its milky appearance from the ivory finish and facets. It stays opaque.

| Fighter | Shape and finish |
| --- | --- |
| Rider | A narrow heel opens into a curved ivory belly. Uneven bronze branches frame a gold needle. Cool ridges continue towards the point. A green enamel stud sits above the hooked guard. |
| Sentinel | A straight, shouldered double edge surrounds a dark central channel with two red stamps. The short guard has a pale enamel strip. |
| Ironclad | A broad cleaver widens into a clipped point. Three copper bars sit close to the thick spine. The angular guard has a dark stud. |
| Blade captain | A long sabre carries a tapered gold inlay. The swept guard and red enamel echo the armour. A longer grip leaves room for four turns of brass binding. |

## What informed the design

- The [United Cutlery crysknife replica close-up](https://www.ss-knife.com.tw/images/product/ob/uc_392_3.jpg) shows dark incisions against fine lengthwise grain. The [pale tip under direct light](https://cdn2.vendiloshop.it/496537-thickbox_default/dune-replica-1-1-crysknife-of-paul-atreides-48cm-united-cutlery.jpg) shows a soft tonal shift across a ridge. Those observations guided the contrast between the carved heel and quiet point on the rider’s blade.
- [Wētā Workshop’s swordsmiths](https://www.wetaworkshop.com/projects/master-swordsmiths-collection) describe fitted bronze and hand-finished leather. The [steel close-up](https://www.wetaworkshop.com/web/image/sh.image.gallery/596/image_1920) shows a bright cutting edge beside a dark channel. The steel weapons use separate grinds and finishes for these regions. The grip uses a continuous spiral tucked under the fittings.

The silhouettes, marks and fittings are original procedural geometry. The game loads no reference photos, prop models or new textures.

## Geometry and verification

[Weapon construction](../src/fighters/weapon.ts) uses the shared `BLADE_ROOT`, length, bend and point from [combat](../src/combat/path.ts). Each cross-section centres on the curve used for [guard interception](../src/combat/intercept.ts). Hard edges duplicate normals but use identical positions along the seam. Paired triangles close the tip at the trail locator. Inlays occupy facets of the same mesh, so the blade needs no separate decal draw.

Run `node --import tsx --test tools/weapon/geometry.test.ts` from the project root. The [geometry check](../tools/weapon/geometry.test.ts) verifies the shared curve, tip, triangle winding, paired seams and first-person face count. It checks the exposed blade above the fittings. For a visual check, open Practice Duel and hover each portrait. Enter battle, press V, hold right click to inspect both bevels, then release and left click to see the trail.
