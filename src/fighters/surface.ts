import { DoubleSide, MeshStandardMaterial, Vector2 } from 'three'
import { surfaceMaps } from './textiles'

const varying = /* glsl */ `
varying vec4 vFinish;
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

  // Project wear in the unposed joint space. A case's UVs pinch to a point
  // at either end, so only cloth reads the tailor's UVs for surface relief.
  vec3 w = vRestNormal * vRestNormal;
  w *= w;
  w /= max(dot(w, vec3(1.0)), 0.00001);
  vec3 p = vRestPosition * 2.83;
  vec4 wear = w.x * texture2D(map, p.yz)
            + w.y * texture2D(map, p.xz)
            + w.z * texture2D(map, p.xy);
  vec2 grainUV = vec2(vRestPosition.z * 6.0 + 0.33, vRestPosition.y * 1.2);
  vec4 fibre = texture2D(normalMap, mix(vNormalMapUv, grainUV, ivory));
  float fade = wear.r - 0.51;
  float grain = wear.a - 0.55;
  float yarn = fibre.b - 0.5;
  float layer = fibre.a - 0.5;
  float edge = smoothstep(0.055, 0.43, vFinish.z);
  float crown = saturate(vRestNormal.y * 0.85 + 0.14);
  float rub = edge * (0.28 + 0.72 * wear.b);
  float exposed = saturate(wear.g * (0.63 + edge) + edge * smoothstep(0.53, 0.81, wear.b) * 0.65);
  float chip = hard * exposed;

  // Fade the upper side and the raised yarn, leave a darker backing in folds.
  vec3 dye = diffuseColor.rgb;
  dye *= 1.0 + (0.52 * woven + 0.41 * hide + 0.36 * hard) * fade - 0.12 * enamel;
  dye *= 1.0 + woven * (0.78 * yarn + 0.12 * crown + 0.18 * rub - 0.04);
  dye *= 1.0 + grain * (0.38 * hide + 0.146 * hard);
  dye = mix(dye, vec3(0.61, 0.45, 0.27), woven * (0.018 + 0.077 * crown) * wear.r);

  // Scuffed leather shows pale fibres. On painted plate a chip exposes the
  // dark backing, whereas a scratch in bare metal catches bright metal.
  dye = mix(dye, vec3(0.255, 0.147, 0.076), hide * (0.26 * rub + 0.48 * exposed));
  vec3 substrate = mix(vec3(0.46, 0.36, 0.24), vec3(0.114, 0.086, 0.059), enamel);
  dye = mix(dye, substrate, chip * 0.87);
  dye *= 1.0 + ivory * (vec3(0.29, 0.52, 0.84) * layer + 0.13 * fade);

  // Powder accumulates low on the legs and on upward-facing ridges. Deposits
  // cover the reflective layer as well as changing its colour.
  float dust = (0.012 + 0.32 * pow2(vFinish.w) + 0.027 * crown)
             * (0.13 + 0.73 * wear.b * (0.85 - grain)) * (woven + hide + hard);
  diffuseColor.rgb = mix(dye, vec3(0.38, 0.232, 0.115), dust);
`

const finish = /* glsl */ `
  float roughnessFactor = vFinish.x + woven * (0.09 * fade - 0.08 * yarn)
    + (hard + hide) * (0.16 * fade - 0.23 * grain - 0.14 * rub)
    + ivory * (0.016 - layer * 0.26) + dust * 0.42 - chip * 0.15;
  roughnessFactor = clamp(roughnessFactor, 0.13, 1.0);
  float metalnessFactor = (vFinish.y * (1.0 - ivory - 0.84 * enamel) + 0.57 * chip)
    * (1.0 - dust);
  metalnessFactor = saturate(metalnessFactor);
`

// The gradient of the projected height field is in view space. This avoids a
// stretched UV normal on moulded parts. Relief is in metres, like the patterns.
const relief = /* glsl */ `
  float height = (0.00022 * hide + 0.000124 * hard) * grain
               - (0.00019 * hard + 0.000092 * hide) * wear.g
               + 0.000085 * ivory * layer;
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 tx = cross(dy, normal), ty = cross(normal, dx);
  float det = dot(dx, tx);
  vec3 slope = tx * dFdx(height) + ty * dFdy(height);
  vec2 weave = (fibre.rg * 2.0 - 1.0) * normalScale * woven;
  float grazing = pow2(1.0 - saturate(dot(normalize(vViewPosition), nonPerturbedNormal)));
  normal = normalize(tbn * vec3(weave, 1.0) - slope * (1.0 - 0.6 * grazing) * sign(det) / max(abs(det), 1e-8));
  diffuseColor.rgb *= 1.0 + woven * grazing * (0.49 + 0.32 * yarn);
`

export function costumeMaterial() {
  const mat = new MeshStandardMaterial({
    ...surfaceMaps(), vertexColors: true, normalScale: new Vector2(0.53, 0.53), side: DoubleSide,
    roughness: 0.7, metalness: 0.12,
  })
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec4 finish;\n' + varying + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vFinish = finish;
        vRestNormal = normal;
        vRestPosition = position;
      `)
    shader.fragmentShader = varying + shader.fragmentShader
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + pigment)
      .replace('#include <roughnessmap_fragment>', finish)
      .replace('#include <metalnessmap_fragment>', '')
      .replace('#include <normal_fragment_maps>', relief)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        // Tint reflections from the live sky probe through the smoked coating.
        reflectedLight.indirectSpecular *= 1.0 + glass * vec3(0.7, 1.42, 2.26)
          + ivory * vec3(0.18, 0.38, 0.53) * (grazing + 0.38);
      `)
  }
  return mat
}
