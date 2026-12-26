import * as THREE from 'three'
import { SUN_DIR } from '../world/index.ts'

export const display = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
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
    uniforms: { ...uniforms(), poses: { value: bones } },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform sampler2D poses;
      uniform vec3 sun;
      uniform float clock;
      attribute vec3 night, boneDye, rig;
      attribute vec4 anchor, facing, cloth;
      varying vec3 light;
      void main() {
        int joint = int(rig.x) * 3;
        vec4 a = texelFetch(poses, ivec2(joint, gl_InstanceID), 0);
        vec4 b = texelFetch(poses, ivec2(joint + 1, gl_InstanceID), 0);
        vec4 c = texelFetch(poses, ivec2(joint + 2, gl_InstanceID), 0);
        mat3 frame = transpose(mat3(a.xyz, b.xyz, c.xyz));
        mat3 heading = mat3(-facing.y,0.,facing.x, 0.,1.,0., -facing.x,0.,-facing.y);
        vec3 p = position;
        float v = rig.z;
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
        vec3 world = anchor.xyz + anchor.w * heading * (frame * p + vec3(a.w, b.w, c.w));
        world.x -= (v < 0. ? 0.47 : 0.24) * v * v;
        vec3 n = normalize(heading * frame * normal);
        vec3 ray = world - cameraPosition;
        float distanceToEye = max(0.1, length(ray));
        vec3 view = ray / distanceToEye;
        float edge = max(0., dot(sun, view));
        float backlight = edge * edge * edge * edge * edge;
        float facingSun = max(0., dot(n, sun));
        float rim = 1. - clamp(abs(dot(n, view)), 0., 1.);
        vec3 colour = mix(night, boneDye, facing.z) * facing.w;
        vec3 key = vec3(1.33,1.09,0.82) * facingSun;
        vec3 bounce = vec3(0.24,0.235,0.24) * (0.84 + n.y * 0.26);
        float glint = pow(max(0., dot(reflect(-sun,n), -view)), 12.);
        vec3 result = colour * (bounce + key)
          + vec3(1.0,0.73,0.4) * (0.13 * rim * rim * backlight + rig.y * (1.14 * glint + cloth.w * 0.42));
        // Warm forward scattering keeps the near-black hoods below the
        // contrast of playable actors. Three's scene fog supplies the far fade.
        float air = 1. - exp(-0.0069 * max(distanceToEye - 6., 0.));
        vec3 sky = vec3(0.85,0.49,0.25) + vec3(0.67,0.42,0.22) * backlight;
        light = mix(result, sky, air);
        vec4 mvPosition = viewMatrix * vec4(world, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      varying vec3 light;
      void main() {
        gl_FragColor = vec4(light, 1.);
        ${display}
      }
    `,
  })
}
