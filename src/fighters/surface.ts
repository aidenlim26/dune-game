import { DoubleSide, MeshStandardMaterial, Vector2, type Material } from 'three'
import { surfaceMaps } from './textiles'

const varying = /* glsl */ `
varying vec4 vFinish;
varying float vPattern;
varying vec3 vRestPosition;
varying vec3 vRestNormal;
`

// The tailor assigns one finish per panel. Keep this classification independent
// of palette and of the contact shadow already baked into the vertex colour.
const pigment = /* glsl */ `
  float woven = step(0.76, vFinish.x);
  float hide = step(0.58, vFinish.x) - woven;
  float weapon = 1.0 - step(0.05, vFinish.w);
  // Bare skin and eyes have low metalness too. Keep the visor coating
  // and plate scratches off both, even when an eye is as glossy as glass.
  float plated = step(0.14, vFinish.y);
  float glass = plated * (1.0 - weapon) * (1.0 - step(0.2, vFinish.x));
  float ivory = weapon * (1.0 - step(0.46, vFinish.x)) * (1.0 - step(0.26, vFinish.y));
  float hard = plated * (1.0 - glass - ivory);
  float enamel = hard * (1.0 - step(0.26, vFinish.y));
  float lacquer = (hard - enamel) * (1.0 - step(0.4, vFinish.y));
  float honed = weapon * (1.0 - smoothstep(0.26, 0.34, vFinish.x));

  // Project wear in the unposed joint space. A case's UVs pinch to a point
  // at either end, so only cloth reads the tailor's UVs for surface relief.
  vec3 w = vRestNormal * vRestNormal;
  w *= w;
  w /= max(dot(w, vec3(1.0)), 0.00001);
  vec3 p = vRestPosition * vec3(2.39, 2.52, 2.68);
  p.xz += p.y * vec2(0.071, -0.105);
  vec4 wear = w.x * texture2D(map, p.zy + vec2(0.47, 0.13))
            + w.y * texture2D(map, p.xz + vec2(0.21, 0.67))
            + w.z * texture2D(map, p.xy);
  vec2 grainUV = vec2(vRestPosition.z * 6.0 + 0.33, vRestPosition.y * 1.2);
  vec4 fibre = texture2D(normalMap, mix(vNormalMapUv, grainUV, ivory));
  float fade = wear.r - 0.52;
  float grain = wear.a - 0.5;
  float yarn = fibre.b - 0.49;
  float layer = fibre.a - 0.5;
  // The tool path lives on each pattern piece, never in screen space.
  // Attenuate above the pixel footprint so distant ranks do not sparkle.
  vec2 mm = vNormalMapUv * (1000.0 / 3.8);
  float trace = mm.x / 3.45 + 0.17 * sin(mm.y * 0.075 + mm.x * 0.22) + 0.16 * grain;
  if (vPattern > 1.5) trace = mm.y / 2.78 + 0.09 * sin(mm.x * 0.084) + 0.21 * grain;
  if (vPattern > 2.5) trace = (mm.x + mm.y) / 4.6;
  if (vPattern > 3.5) trace = (vRestPosition.y + vRestPosition.z * .6) * 198.0;
  if (vPattern > 4.5) trace = mm.y / 7.4 + 0.18 * sin(mm.x * .042);
  if (vPattern > 5.5) trace = (mm.y + mm.x * .43) * .292 + .12 * grain;
  if (vPattern > 6.5) trace = mm.x / 6.1 + 0.1 * sin(mm.y * .14);
  float mask = (step(.5, vPattern) - step(7.5, vPattern)) * (1.0 - smoothstep(.17, .57, fwidth(trace)));
  float ridge = sin(6.2831853 * trace);
  if (vPattern > 2.5 && vPattern < 3.5) ridge *= sin(1.366 * (mm.x - mm.y));
  float carving = mask * (0.58 - pow2(.5 - .5 * ridge) * 1.46);
  float edge = smoothstep(0.035, 0.38, vFinish.z);
  float crown = saturate(vRestNormal.y * 0.85 + 0.14);
  float rub = edge * saturate(0.44 + 0.68 * fade + 0.56 * wear.b);
  float exposed = saturate(wear.g * (0.74 + edge) + edge * smoothstep(0.41, 0.79, wear.b) * 0.67);
  float chip = hard * exposed * (1.0 - 0.84 * honed - 0.37 * lacquer);

  // The same pockets hold dry grit or droplets. Droplets disappear in the
  // mips, leaving a broader wet film on ledges and along the wash.
  float water = suitRain * saturate(0.24 + 0.36 * crown + 0.61 * wear.b + 0.13 * layer);
  float bead = suitRain * smoothstep(0.54, 1.0, wear.b) * (hard + glass + 0.47 * hide);
  float pocket = saturate(0.6 * wear.b - 0.86 * grain - 0.24 * edge);
  float dust = (0.008 + 0.33 * pow2(vFinish.w) + 0.034 * crown)
             * (0.095 + 0.91 * pocket) * (woven + hide + hard) * (1.0 - 0.89 * suitRain);

  // Keep the seam shading in the dye. Bleach the tops of exposed linen
  // bundles, then let soaked cloth and suede absorb more of the incident light.
  vec3 dye = diffuseColor.rgb;
  dye *= 1.0 + (0.57 * woven + 0.64 * hide + 0.48 * hard) * fade - 0.105 * enamel;
  dye *= 1.0 + woven * (0.85 * yarn + 0.14 * crown + 0.19 * rub - 0.06);
  dye *= 1.0 + grain * (0.31 * woven + 0.57 * hide + 0.17 * hard);
  dye = mix(dye, vec3(0.62, 0.5, 0.33), woven * (0.012 + 0.085 * crown) * wear.r);
  dye = mix(dye, vec3(0.235, 0.148, 0.087), hide * (0.23 * rub + 0.46 * exposed));
  dye *= 1.0 - water * (0.54 * woven + 0.38 * hide + 0.055 * enamel);

  // The base below paint is darker than bare polished alloy. Keep the
  // brighter growth bands continuous across the facets of the shell blade.
  vec3 substrate = mix(vec3(0.39, 0.34, 0.28), vec3(0.075, 0.059, 0.043), enamel);
  dye = mix(dye, substrate, chip * 0.91);
  dye *= 1.0 + carving * 0.58;
  // Under the guard's smoked face shield, suggest the orbital shadows,
  // cheeks and nose through bronze glazing. Use the unshifted lens surface
  // and retain the environment reflection as the fighter turns.
  if (vPattern > 7.5) {
    vec2 f = vec2(abs(vRestPosition.x), vRestPosition.y) * 1000.0;
    float eye = f.y - 16.0 - .12 * (f.x - 32.0);
    float side = smoothstep(43.0, 77.0, f.x) + smoothstep(58., 92., f.y) * .72;
    float orbit = exp(-pow2((f.x-32.) / 27.) - pow2((f.y-16.) / 17.));
    float brow = exp(-pow2((eye - 13.0) * .193)) * (1.0 - smoothstep(4.,26.,abs(f.x-34.)));
    float bridge = exp(-pow2(f.x * .113)) * (1.0 - smoothstep(-9., 32., f.y));
    float cheek = exp(-pow2((f.x-46.)*.046) - pow2((eye+23.)*.081));
    float slit = (1.0 - smoothstep(.0, 1., pow2((f.x-31.)*.057) + pow2(eye*.21)));
    float light = .85 + .5*cheek - .72*orbit - .27*brow + .74*bridge
      + .39 * slit * smoothstep(2., 9., abs(f.x-31.)) + .17*fade;
    dye *= mix(max(.07, light), .073, saturate(side));
  }
  dye *= 1.0 + ivory * (vec3(0.29, 0.52, 0.84) * layer + 0.13 * fade);
  diffuseColor.rgb = mix(dye, vec3(0.35, 0.241, 0.148), dust);
`

const finish = /* glsl */ `
  // Abrasion polishes raised leather but opens suede fibres in cuts.
  // Smooth blade edges get much less of the plate's variable roughness.
  float polish = 0.25 * fade - 0.23 * grain - 0.17 * rub + 0.12 * (wear.b - 0.31);
  float roughnessFactor = vFinish.x + woven * (0.09 * fade - 0.15 * yarn - 0.04)
    + hide * (polish + 0.21 * exposed - 0.017)
    + hard * ((1.0 - 0.86 * honed - 0.4 * lacquer) * (polish + 0.11 * layer) - 0.064 * enamel)
    + ivory * (0.016 - layer * (0.26 - 0.15 * honed)) + dust * 0.47 - chip * 0.13;
  roughnessFactor -= water * (woven * 0.27 + hide * 0.24 + hard * 0.135 * (1.0 - honed));
  // A bead breaks up an already smooth visor reflection.
  roughnessFactor = clamp(roughnessFactor + bead * (0.19 * glass - 0.11) - .13 * carving, 0.13, 1.0);
  float metalnessFactor = saturate(vFinish.y * (1.0 - ivory - 0.84 * enamel) + 0.57 * chip)
    * (1.0 - dust);
`

// The gradient of the projected height field is in view space. This avoids a
// stretched UV normal on moulded parts. Relief is in metres, like the patterns.
const relief = /* glsl */ `
  float height = (0.00046 * hide + 0.000163 * hard) * grain
               - (0.00024 * hard + 0.000156 * hide) * wear.g
               + 0.000085 * ivory * layer + (0.00034 - 0.00025 * glass) * bead;
  height *= 1.0 - 0.7 * honed;
  height += carving * .00056;
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 tx = cross(dy, normal), ty = cross(normal, dx);
  float det = dot(dx, tx);
  vec3 slope = tx * dFdx(height) + ty * dFdy(height);
  // Bound glints where a curved bevel turns edge-on. Three already widens
  // its specular lobe using the geometric normal gradients.
  slope *= sign(det) / max(abs(det), 1e-8);
  slope *= inversesqrt(1.0 + 16.0 * dot(slope, slope));
  vec2 weave = (fibre.rg * 2.0 - 1.0) * normalScale * woven * (1.0 - 0.37 * water);
  float grazing = pow2(1.0 - saturate(dot(normalize(vViewPosition), nonPerturbedNormal)));
  normal = normalize(tbn * vec3(weave, 1.0) - slope * (1.0 - 0.67 * grazing));
  // Raised fibres scatter a pale, broad rim. Water mats them flat.
  float nap = woven * grazing * (0.37 + 0.24 * yarn) * (1.0 - 0.77 * water);
  diffuseColor.rgb += nap * sqrt(max(diffuseColor.rgb, vec3(0.0)));
`

/** Pass the actor's material after createWear has cloned the wardrobe.
 * A temporary shadow material has no rain state. */
export function wetSuit(m: Material | Material[], wet: boolean): void {
  if (!Array.isArray(m) && m.userData.suitRain) m.userData.suitRain.value = wet ? 1 : 0
}

export function costumeMaterial() {
  const mat = new MeshStandardMaterial({
    ...surfaceMaps(), vertexColors: true, normalScale: new Vector2(0.61, 0.61), side: DoubleSide,
    roughness: 0.7, metalness: 0.12,
  })
  // Material.copy deep-copies userData. Wear invokes this hook with the
  // clone as receiver, keeping its arm, body and recompiled uniforms together.
  mat.userData.suitRain = { value: 0 }
  mat.onBeforeCompile = function (this: Material, shader) {
    shader.uniforms.suitRain = this.userData.suitRain
    shader.vertexShader = 'attribute vec4 finish;\nattribute float pattern;\n' + varying + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vFinish = finish;
        vPattern = pattern;
        vRestNormal = normal;
        vRestPosition = position;
        // Rolled borders compress the UVs at the centre of narrow strips.
        // Carry some weft spacing down the sleeve in the tailor's metres.
        vNormalMapUv.y += 1.32 * position.y * step(0.76, finish.x);
        #ifdef USE_SKINNING
          // Break mirrored wear on rigid pieces. Weighted cloth chains
          // and the continuous blade keep a single rest-space projection.
          if (finish.w >= 0.05 && finish.x < 0.76 && pattern < 7.5) {
            vRestPosition += 0.38 * fract(skinIndex.x * vec3(0.618, 0.754, 0.414) + finish.y);
          }
        #endif
      `)
    shader.fragmentShader = 'uniform float suitRain;\n' + varying + shader.fragmentShader
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + pigment)
      .replace('#include <roughnessmap_fragment>', finish)
      .replace('#include <metalnessmap_fragment>', '')
      .replace('#include <normal_fragment_maps>', relief)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        // Dim light from the probe inside creases, away from sharp lips.
        float cavity = (hide + hard) * pocket * (0.54 - 0.21 * water)
                     + woven * saturate(0.12 - yarn) * 0.76;
        reflectedLight.indirectDiffuse *= 1.0 - 0.61 * cavity;
        reflectedLight.indirectSpecular *= 1.0 - cavity;
        // Tint reflections from the live sky probe through the smoked coating.
        reflectedLight.indirectSpecular *= 1.0 + glass * vec3(0.7, 1.42, 2.26)
          + ivory * vec3(0.18, 0.38, 0.53) * (grazing + 0.38);
      `)
  }
  return mat
}
