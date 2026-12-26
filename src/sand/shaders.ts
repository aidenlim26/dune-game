import {
  CustomBlending, DstColorFactor, OneFactor, OneMinusSrcAlphaFactor, ZeroFactor,
} from 'three'
import type { ShaderMaterialParameters } from 'three'

const record = /* glsl */`
  uniform float seconds;
  attribute vec4 origin; // world XZ, start time, duration
  attribute vec4 motion;
  attribute vec4 detail;
  const vec3 sun = vec3(0.43, 0.265, -0.863);
`

const display = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

// Modulate the actual sand underneath, preserving its shadows and wind ripples.
// RGB lifts sun-facing slopes, alpha darkens hollows. Leave canvas alpha alone.
export const impressions: ShaderMaterialParameters = {
  blending: CustomBlending,
  blendSrc: DstColorFactor,
  blendDst: OneMinusSrcAlphaFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
  polygonOffset: true,
  polygonOffsetUnits: -2,
  polygonOffsetFactor: -0.35,
  toneMapped: false,
  vertexShader: /* glsl */`
    ${record}
    varying vec2 st, tile, light, grainUV;
    varying float weight;
    void main() {
      vec2 right = vec2(motion.x, -motion.y);
      vec2 front = vec2(-motion.y, -motion.x);
      vec2 xz = origin.xy + right * position.x * motion.z + front * position.y * motion.w;
      vec3 world = vec3(xz.x, 0.0015, xz.y);
      float age = (seconds - origin.z) / origin.w;
      weight = detail.z * step(0., age) * (1. - smoothstep(0.34, 1., age));
      weight *= 1. - smoothstep(11., 21., distance(world, cameraPosition));
      tile = vec2(mod(detail.x, 2.), floor(detail.x / 2.));
      st = position.xy * vec2(detail.y, 1.);
      light = vec2(dot(sun.xz, right) * detail.y, dot(sun.xz, front));
      grainUV = xz * 0.74 + detail.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D stamps, field;
    varying vec2 st, tile, light, grainUV;
    varying float weight;
    void main() {
      vec4 noise = texture2D(field, grainUV);
      vec2 p = st + (noise.rg - 0.5) * mix(0.043, 0.091, step(0.5, tile.y));
      vec2 uv = (tile + clamp(p * 0.5 + 0.5, 0.025, 0.975)) * 0.5;
      vec4 surface = texture2D(stamps, uv);
      float slope = dot((surface.rg - 0.502) * 2., light);
      float mixIn = weight * (0.66 + 0.68 * noise.b) * (1. - smoothstep(0.8, 1., max(abs(st.x),abs(st.y))));
      float cut = surface.b * (0.45 + 0.23 * noise.a) + max(-slope, 0.) * 0.44;
      float lip = max(slope, 0.) * (0.9 + 0.5 * noise.a) * min(1., surface.a * 4.);
      gl_FragColor = vec4(vec3(1.,0.84,0.62) * lip, min(0.76,cut)) * mixIn;
    }
  `,
}

// Analytic flight is independent of camera motion, render rate and hitstop.
// Sand loses lateral momentum to drag. The coarse fraction hops once on landing.
const flight = /* glsl */`
  const float gravity = 9.81;
  vec3 arc(float t, float drag, float rebound, out vec3 velocity) {
    float air = 2. * motion.y / gravity;
    float after = max(t - air, 0.);
    float loft = after > 0. ? after * (motion.y * rebound - 0.5 * gravity * after)
                            : t * (motion.y - 0.5 * gravity * t);
    float travel = min(air, t) + 0.31 * after;
    float friction = 1. / (1. + drag * travel);
    vec2 xz = origin.xy + motion.xz * (travel * friction) - vec2(0.075 * travel * travel, 0.);
    vec2 speed = motion.xz * friction * friction * (after > 0. ? 0.31 : 1.);
    float rise = after > 0. ? motion.y * rebound - gravity * after : motion.y - gravity * t;
    velocity = vec3(speed.x, rise, speed.y);
    return vec3(xz.x, max(0.,loft) + 0.009, xz.y);
  }

  vec2 screenSpeed(vec3 eye, vec3 velocity) {
    vec3 v = mat3(viewMatrix) * velocity;
    return v.xy + v.z * eye.xy / max(0.1, -eye.z);
  }
  // Leave a window down the sightline when the camera passes through the burst.
  float clearView(vec3 eye) {
    float depth = -eye.z;
    float centre = 1. - smoothstep(0.04, 0.39, length(eye.xy) / max(depth,0.01));
    return smoothstep(0.21, 0.92, depth) * (1. - 0.72 * centre * (1. - smoothstep(1.5, 3.6, depth)));
  }
`

export const grains: ShaderMaterialParameters = {
  vertexShader: /* glsl */`
    ${record}
    ${flight}
    varying vec2 st;
    varying vec4 tint;
    varying vec2 key;
    varying float seed;
    void main() {
      float t = max(0., seconds - origin.z);
      vec3 velocity;
      vec3 world = arc(t, detail.w, detail.z, velocity);
      vec3 eye = (viewMatrix * vec4(world, 1.)).xyz;
      if (eye.z >= -0.21 || t == 0.) {
        gl_Position = vec4(2., 2., 2., 1.);
        return;
      }
      vec2 speed = screenSpeed(eye, velocity);
      float rate = length(speed);
      vec2 along = rate > 0.001 ? speed / rate : vec2(0., 1.);
      vec2 across = vec2(along.y, -along.x);
      float radius = max(motion.w, -eye.z * 0.00088);
      float streak = min(0.0025 * rate, radius * 4.2);
      vec2 offset = across * (position.x * radius) + along * (position.y * (radius + streak));
      vec2 light = (mat3(viewMatrix) * sun).xy;
      key = vec2(dot(across, light), dot(along, light));
      st = position.xy;
      float facing = max(0., dot(normalize(world - cameraPosition),sun));
      seed = detail.x;
      float sparkle = smoothstep(0.955, 1., seed) * (0.26 + facing) * (0.53 + 0.47 * sin(t * 18. + seed * 453.));
      float fade = 1. - smoothstep(0.87,1., t / origin.w);
      float opacity = detail.y * clearView(eye) * fade * motion.w / (radius + streak * 0.12);
      vec3 sand = mix(vec3(0.088,0.047,0.025), vec3(0.9,0.44,0.155), detail.x * detail.x);
      sand += vec3(0.17,0.093,0.043) * facing * facing + vec3(2.1,1.4,0.65) * sparkle;
      tint = vec4(sand, opacity);
      gl_Position = projectionMatrix * vec4(eye.xy + offset, eye.z, 1.);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D field;
    varying vec2 st, key;
    varying float seed;
    varying vec4 tint;
    void main() {
      vec4 chips = texture2D(field, seed * vec2(1., 39.) + st * 0.076);
      vec2 p = st + 0.72 * (chips.gb - 0.5);
      float coverage = 1. - smoothstep(0.28, 0.98, dot(p,p) + 0.4 * (chips.a - 0.5));
      coverage *= 1. - smoothstep(0.68, 1., max(abs(st.x),abs(st.y)));
      float light = 0.56 + 1.14 * max(0., dot(p,key) + chips.b - 0.17);
      gl_FragColor = vec4(tint.rgb * light, tint.a * coverage);
      ${display}
    }
  `,
}

// Fine billows entrain air and drift downwind. Denser, short-lived packets
// tear apart along the same parabolic fans as their individual grains.
export const plumes: ShaderMaterialParameters = {
  vertexShader: /* glsl */`
    ${record}
    ${flight}
    varying vec2 st, light;
    varying vec4 pattern;
    varying vec3 volume;
    void main() {
      float t = max(0., seconds - origin.z);
      float age = t / origin.w;
      float seed = detail.x;
      float packet = detail.z;
      vec3 velocity;
      vec3 world;
      if (packet > 0.5) {
        world = arc(t, detail.w, 0., velocity);
      } else {
        float travel = (1. - exp(-detail.w * t)) / detail.w;
        vec3 drift = vec3(-0.98, -0.045, 0.08);
        world = vec3(origin.x, 0.026, origin.y) + motion.xyz * travel + drift * (t - travel);
        velocity = motion.xyz;
      }
      vec3 eye = (viewMatrix * vec4(world, 1.)).xyz;
      if (eye.z >= -0.21 || t == 0.) {
        gl_Position = vec4(2., 2., 2., 1.);
        return;
      }
      vec2 speed = screenSpeed(eye, velocity);
      float rate = length(speed);
      float turn = (seed - 0.5) * (2.85 + age * 1.53);
      vec2 along = packet > 0.5 && rate > 0.01 ? speed / rate : vec2(sin(turn), cos(turn));
      vec2 across = vec2(along.y, -along.x);
      float size = motion.w * mix(0.22 + 0.97 * sqrt(age), 0.56 + 0.66 * age, packet);
      float stretch = packet * min(0.068, 0.7 * t + 0.01) * min(10., rate) * (1. - 0.45 * age);
      vec2 offset = across * (position.x * size) + along * (position.y * (size + stretch));
      vec2 key = (mat3(viewMatrix) * sun).xy;
      light = vec2(dot(across, key), dot(along, key));
      st = position.xy;
      float back = max(0., dot(normalize(world - cameraPosition), sun));
      float fade = smoothstep(0., 0.027, t) * (1. - smoothstep(0.09, 1., age));
      pattern = vec4(age, seed, packet, detail.y * fade * clearView(eye));
      volume = vec3(world.y + dot(viewMatrix[1].xy, offset), back * back * back, motion.w);
      gl_Position = projectionMatrix * vec4(eye.xy + offset, eye.z, 1.);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D field;
    varying vec2 st, light;
    varying vec4 pattern;
    varying vec3 volume;
    void main() {
      float age = pattern.x, seed = pattern.y, packet = pattern.z;
      vec2 uv = st * mix(vec2(0.17, 0.22), vec2(0.28, 0.16), packet) + vec2(seed, seed * 7.31);
      vec4 curl = texture2D(field, uv + age * vec2(0.03, 0.072));
      vec4 grit = texture2D(field, uv * 1.82 + 0.18 * curl.gr - 0.047 * age);
      vec2 p = st + (curl.rg - 0.5) * 0.46;
      float edge = 1. - smoothstep(0.57, 1., dot(st,st));
      float body = max(0., 1. - dot(p,p));
      float cloud = body * (0.25 + curl.r * 1.03 + 0.76 * (grit.g - 0.5));
      cloud *= 1. + packet * (0.55 + 0.9 * (grit.a - 0.5));
      float breakUp = mix(1., smoothstep(0.12 + 0.44 * age, 0.69,
        0.44 * curl.g + 0.32 * grit.b + 0.24 * grit.a), packet);
      float above = smoothstep(-0.005, min(volume.z * 0.24, 0.12), volume.x);
      float opacity = clamp(cloud * edge * above * pattern.w * breakUp, 0., 0.92);
      float key = dot(light, p) * 0.83 + (curl.g + grit.r - 1.) * 0.93 + 0.34 * (seed - 0.5);
      float sunlit = smoothstep(-0.32,0.79, key + 0.28 * (1. - body) + volume.y * 0.18);
      vec3 umber = mix(vec3(0.22,0.101,0.038), vec3(0.052,0.023,0.011), packet);
      vec3 ochre = vec3(1.16,0.613,0.225) + vec3(0.87,0.48,0.22) * volume.y;
      vec3 colour = mix(umber, ochre, sunlit * (1. - 0.34 * packet));
      colour *= 0.57 + 0.52 * smoothstep(0.,0.67,volume.x) + (grit.b - 0.5) * (0.39 + packet * 0.68);
      gl_FragColor = vec4(colour, opacity);
      ${display}
    }
  `,
}
