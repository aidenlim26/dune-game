import * as THREE from 'three'
import type { Army } from '../shared.ts'
import { SUN_DIR } from '../world/index.ts'
import { colours, joint, sleeve } from './figure.ts'

const palette = (key: keyof typeof colours) => colours[key].map(value => new THREE.Color(value))
export const companies = { guard: 1, heavy: 2, captain: 3 }
export function selectCompany(material: THREE.ShaderMaterial, army?: Army) {
  material.uniforms.company.value = army ? companies[army] : 0
  if (army) material.uniforms.armour.value = palette(army)
}

export const display = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Only the desert uses the extra layer of suspended sand. The shore and
  // foundry already account for the entire column of air in the vertex pass.
  if (company < ${companies.heavy}) {
    #include <fog_fragment>
  }
`

export function uniforms() {
  return {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    sun: { value: SUN_DIR },
    clock: { value: 0 },
  }
}

export function warriorMaterial(bones: THREE.DataTexture) {
  return new THREE.ShaderMaterial({
    name: 'Distant veils and blades',
    side: THREE.DoubleSide, fog: true,
    uniforms: {
      ...uniforms(), poses: { value: bones }, company: { value: 0 },
      armour: { value: palette('guard') }, teal: { value: palette('teal') }, blue: { value: palette('blue') },
    },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform sampler2D poses;
      uniform vec3 sun;
      uniform float clock;
      uniform int company;
      uniform vec3 armour[10], teal[10], blue[10];
      attribute vec3 night, boneDye, rig, pigment;
      attribute vec4 anchor, facing, cloth, state;
      varying vec3 light;
      varying float coverage;

      // Reuse the rig while changing the silhouette. The lighter ranks have
      // no cape. The Court wears flared neck lames and gilt arm protection.
      vec3 equip(inout vec3 p) {
        int part = int(pigment.x);
        int bone = int(rig.x);
        bool head = bone == ${joint.head};
        bool shoulder = (bone == ${joint.left + sleeve} || bone == ${joint.right + sleeve}) && part == 1;
        bool cape = pigment.z > 0.;
        bool sword = bone == ${joint.blade} && part >= 8;
        vec3 dye;
        if (facing.z < 0.5) {
          dye = state.z > 0.5 ? teal[part] : blue[part];
          if (part == 4 && head && state.z > 0.5) dye = vec3(0.46,0.30,0.16);
          if (cape && abs(-p.y + (state.z - 0.5)*1.12*p.x - 0.29) < 0.065)
            dye = vec3(0.78,0.56,0.27);
          if (sword) p.z += 0.076*p.y*p.y;
        } else {
          dye = armour[part];
          if (company < 3 && cape) p = vec3(0.,0.30,0.);
          if (company == 1) {
            if (head && p.y > 0.18 && abs(p.x) < 0.021 && p.z < -0.04) dye = armour[6];
            if (sword) p.z -= 0.075*p.y*p.y;
          } else if (company == ${companies.heavy}) {
            // Broad, squared shoulders and a deep visor cut a distinct black
            // profile even when the white sky washes out the colour cues.
            if (head) {
              p.xz *= p.y > 0.18 ? 1.24 : 1.12;
              if (part == 5) p.z -= 0.024;
            }
            if (shoulder) {
              p.xz *= p.y < 0.33 ? 1.40 : 1.16;
              if (p.y < 0.221) dye = armour[6];
            }
            if (sword) { p.z *= 1.73; p.x *= 1.35; }
          } else {
            if (head) {
              if (part != 5) dye = armour[1];
              if (p.y > 0.038 && p.y < 0.089) { p.xz *= 1.55; dye = armour[2]; }
              if (p.y > 0.176 && p.y < 0.198) { p.xz *= 1.36; dye = armour[2]; }
              if (p.y > 0.245 && p.z < 0. && abs(p.x) > 0.044 && abs(p.x) < 0.06) {
                p.xy *= vec2(2.7,1.39);
                dye = armour[2];
              }
            }
            if (shoulder || part == 7) {
              p.xz *= 1.19;
              if (p.y < 0.22) dye = shoulder ? armour[2] : armour[1];
              else if (shoulder) dye = armour[4];
            }
            if (part == 1 && bone == ${joint.body} && p.y > 0.31 && p.y < 0.34) dye = armour[2];
          }
        }
        return dye * pigment.y;
      }
      void main() {
        int joint = int(rig.x) * 3;
        vec4 a = texelFetch(poses, ivec2(joint, gl_InstanceID), 0);
        vec4 b = texelFetch(poses, ivec2(joint + 1, gl_InstanceID), 0);
        vec4 c = texelFetch(poses, ivec2(joint + 2, gl_InstanceID), 0);
        mat3 frame = transpose(mat3(a.xyz, b.xyz, c.xyz));
        mat3 heading = mat3(-facing.y,0.,facing.x, 0.,1.,0., -facing.x,0.,-facing.y);
        vec3 p = position;
        float v = rig.z;
        coverage = state.x > 0. ? 1. : state.y;
        vec3 colour = mix(night, boneDye, facing.z);
        if (company != 0) {
          colour = equip(p);
          if (company < 3 && facing.z > 0.5) v = 0.;
        }
        if (v > 0.) {
          float trail = v * v;
          float wave = sin(6.8 * clock + cloth.x - v * 6. + p.x * 4.2);
          p.y += v * (1. - cloth.y) + trail * (0.113 + cloth.z * 0.35 + wave * 0.08);
          p.z += trail * (0.18 * cloth.y + 0.35 * cloth.z + wave * 0.077);
          p.x += trail * 0.077 * wave;
        } else if (v < 0.) {
          float flutter = sin(8.1 * clock + v * 7. + cloth.x);
          p.z *= 0.22 + 0.63 * cloth.y;
          p.y -= v * (0.165 * flutter + 0.21 * cloth.z);
          p.x += v * 0.12 * flutter;
        }
        if (v != 0.) p.z = mix(p.z,0.115,state.x);
        vec3 world = anchor.xyz + anchor.w * heading * (frame * p + vec3(a.w, b.w, c.w));
        // Retire fallen figures below the sand under the moving dust sheet.
        world.y -= state.x * (1.-state.y) * 0.76;
        float drift = v < 0. ? 0.47 : 0.24;
        if (company == ${companies.captain} && v != 0.) {
          // The sea wind picks up the free end and trails the soaked hem.
          drift *= 1.45 + 0.31*sin(2.2*clock + 0.19*anchor.z);
          world.y -= 0.075*v*v*(1.-state.x);
        }
        world.x -= drift * v * v * (1. - state.x);
        vec3 n = normalize(heading * frame * normal);
        vec3 ray = world - cameraPosition;
        float distanceToEye = max(0.1, length(ray));
        vec3 view = ray / distanceToEye;
        float edge = max(0., dot(sun, view));
        float backlight = edge * edge * edge * edge * edge;
        float facingSun = max(0., dot(n, sun));
        float rim = 1. - clamp(abs(dot(n, view)), 0., 1.);
        colour *= facing.w;
        float glint = pow(max(0., dot(reflect(-sun,n), -view)), 12.);
        float depth = max(distanceToEye - 6., 0.);
        float groundLight = 0.53 + 0.47 * smoothstep(0.,0.73,world.y-anchor.y);
        if (company == ${companies.heavy}) {
          // Pale cloth and dark metal reflect differently in the foundry.
          // Keep the entire batch neutral, including the fighting glints.
          float value = dot(colour, vec3(0.26,0.68,0.06));
          if (facing.z < 0.5 && (v != 0. || int(rig.x) == ${joint.head})) value *= 1.86;
          float skylight = 0.17 + 0.22*max(n.y,0.) + 0.80*facingSun;
          float edgeLight = rim*rim*rim*(0.009 + 0.055*backlight + 0.04*max(n.y,0.));
          float metal = rig.y * (1.21*glint + 0.32*cloth.w);
          float ash = 0.18*smoothstep(18.,66.,distanceToEye);
          float surface = (value*skylight + edgeLight + metal)*groundLight;
          light = vec3(mix(surface, 0.45 + 0.13*backlight, ash));
        } else if (company == ${companies.captain}) {
          // Cool overcast sky, a wet edge on the plates, and a low sea mist.
          vec3 skylight = vec3(0.20,0.22,0.28)*(0.76 + 0.30*n.y) + vec3(0.53,0.58,0.64)*facingSun;
          float wet = rim*rim*rim*(0.006 + 0.026*max(n.y,0.)) + rig.y*(1.05*glint + 0.24*cloth.w);
          vec3 result = (colour*skylight + vec3(0.59,0.79,1.)*wet)*groundLight;
          float spray = 0.32*smoothstep(19.,64.,distanceToEye);
          vec3 sky = vec3(0.086,0.132,0.17)*(1. + 0.15*backlight);
          light = mix(result, sky, spray);
        } else {
          vec3 key = vec3(1.33,1.09,0.82) * facingSun;
          vec3 bounce = vec3(0.24,0.235,0.24) * (0.84 + n.y * 0.26);
          vec3 result = colour * (bounce + key)
            + vec3(1.0,0.73,0.4) * (0.13 * rim * rim * backlight + rig.y * (1.14 * glint + cloth.w * 0.42));
          float air = 1. - exp(-0.0069 * depth);
          vec3 sky = vec3(0.85,0.49,0.25) + vec3(0.67,0.42,0.22) * backlight;
          light = mix(result, sky, air);
        }
        // New reserves enter behind their rank's billow. Give the figure a
        // solid silhouette under the mist before restoring its plate contrast.
        if (company >= ${companies.heavy} && coverage < 1.) {
          vec3 mist = company == ${companies.heavy} ? vec3(0.26) : vec3(0.067,0.10,0.13);
          light = mix(mist,light,smoothstep(0.13,1.,coverage));
          coverage = smoothstep(0.,0.19,coverage);
        }
        vec4 mvPosition = viewMatrix * vec4(world, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      uniform int company;
      varying vec3 light;
      varying float coverage;
      void main() {
        // Keep depth testing for the soldiers behind a thinning dust curtain.
        if (coverage < 0.999 && fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(0.06711,0.00584)))) > coverage) discard;
        gl_FragColor = vec4(light, 1.);
        ${display}
      }
    `,
  })
}
