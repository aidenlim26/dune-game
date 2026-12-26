import {
  CustomBlending, DstColorFactor, OneFactor, OneMinusSrcAlphaFactor, ZeroFactor,
} from 'three'
import type { ShaderMaterialParameters } from 'three'

export const terrain = { guard: 0, heavy: 1, captain: 2 }
export const stoneFraction = 0.27

const material = /* glsl */`
  uniform int substrate;
  const int ASH = ${terrain.heavy};
  const int SHORE = ${terrain.captain};
  const float stoneFraction = ${stoneFraction};
`

const record = /* glsl */`
  ${material}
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
    varying vec4 reflection;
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
      if (substrate == SHORE) {
        vec3 h = normalize(normalize(cameraPosition - world) + sun);
        reflection = vec4(dot(h.xz, right) * detail.y, dot(h.xz, front), h.y, seconds - origin.z);
      }
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }
  `,
  fragmentShader: /* glsl */`
    ${material}
    uniform sampler2D stamps, field;
    varying vec2 st, tile, light, grainUV;
    varying vec4 reflection;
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
      if (substrate == ASH) {
        // The sole scours through the pale layer to dark clinker. Abraded
        // powder stays on both lips, including the one turned from the sun.
        float tread = 1. - step(0.5, tile.x + tile.y);
        float compacted = smoothstep(0.05, 0.58, surface.b);
        float powder = surface.a * (1. - smoothstep(0.07, 0.36, surface.b));
        float dust = lip * (1.39 - 0.83 * compacted) + powder * (0.36 + 0.57 * noise.g);
        float shade = cut * 1.19 + compacted * (0.13 + 0.33 * tread);
        gl_FragColor = vec4(vec3(dust), min(0.88, shade)) * min(1., mixIn * (1. + 0.23 * tread));
      } else if (substrate == SHORE) {
        // Wet sand dilates under a load. The pale margin floods back in
        // from the edge, leaving an inky bed and a view-dependent wet lip.
        float dry = 1. - smoothstep(0.12, 0.71, reflection.w + 0.31 * (noise.r - 0.5));
        vec3 n = normalize(vec3((surface.rg - 0.502) * 1.32, 1.));
        float flash = pow(clamp(dot(n, reflection.xyz), 0., 1.), 54.);
        float margin = max(0., surface.a - surface.b * 1.29);
        float sheen = (0.41 + noise.g) * (lip + margin * (0.42 + 0.71 * dry));
        sheen += (1. - dry) * flash * surface.a * 1.82;
        if (tile.y > 0.5 && tile.x < 0.5) {
          // The two long sides of a submerged wake throw outward ripples.
          float bank = abs(p.x) - 0.41 - 0.64 * reflection.w;
          float crest = 1. - smoothstep(0.013, 0.092, abs(bank));
          sheen += crest * dry * (0.39 + 1.68 * noise.g);
        }
        gl_FragColor = vec4(vec3(0.78,0.94,1.) * sheen, min(0.76, cut * (1.24 - 0.55 * dry))) * mixIn;
      } else {
        gl_FragColor = vec4(vec3(1.,0.84,0.62) * lip, min(0.76,cut)) * mixIn;
      }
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
    vec2 drift = vec2(-0.075, 0.);
    if (substrate == ASH) drift = vec2(-0.56, 0.11) * drag;
    if (substrate == SHORE) drift = vec2(-0.77, 0.16) * drag;
    vec2 xz = origin.xy + motion.xz * (travel * friction) + drift * (travel * travel);
    vec2 speed = motion.xz * friction * friction;
    if (substrate == ASH || substrate == SHORE) speed += 2. * drift * travel;
    if (after > 0.) speed *= 0.31;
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
      bool drop = substrate == SHORE && detail.x >= stoneFraction;
      float streak = drop ? min(0.0053 * rate, radius * 6.1) : min(0.0025 * rate, radius * 4.2);
      vec2 offset = across * (position.x * radius) + along * (position.y * (radius + streak));
      vec2 light = (mat3(viewMatrix) * sun).xy;
      key = vec2(dot(across, light), dot(along, light));
      st = position.xy;
      float facing = max(0., dot(normalize(world - cameraPosition),sun));
      seed = detail.x;
      float sparkle = smoothstep(0.955, 1., seed) * (0.26 + facing) * (0.53 + 0.47 * sin(t * 18. + seed * 453.));
      float fade = 1. - smoothstep(0.87,1., t / origin.w);
      float opacity = detail.y * clearView(eye) * fade * motion.w / (radius + streak * 0.12);
      vec3 sand;
      if (substrate == ASH) {
        sand = vec3(0.015 + 0.82 * seed * seed + 0.14 * facing + 0.38 * sparkle);
      } else if (drop) {
        sand = vec3(0.48,0.66,0.76) * (0.38 + seed * 0.45 + facing * facing) + 1.28 * sparkle;
        opacity *= 0.76;
      } else if (substrate == SHORE) {
        sand = vec3(0.011,0.017,0.023) + seed * seed * 0.51 + 0.039 * facing;
      } else {
        sand = mix(vec3(0.088,0.047,0.025), vec3(0.9,0.44,0.155), detail.x * detail.x);
        sand += vec3(0.17,0.093,0.043) * facing * facing + vec3(2.1,1.4,0.65) * sparkle;
      }
      tint = vec4(sand, opacity);
      gl_Position = projectionMatrix * vec4(eye.xy + offset, eye.z, 1.);
    }
  `,
  fragmentShader: /* glsl */`
    ${material}
    uniform sampler2D field;
    varying vec2 st, key;
    varying float seed;
    varying vec4 tint;
    void main() {
      if (substrate == SHORE && seed >= stoneFraction) {
        // A bright, rounded leading edge and the opposite refracted
        // highlight surround a translucent core.
        vec2 p = st * vec2(1. - 0.23 * st.y, 1.);
        float r = dot(p,p);
        float coverage = 1. - smoothstep(0.36, 0.94, r);
        float spec = smoothstep(0.19, 0.63, abs(dot(p,key)) + 0.29 * r);
        gl_FragColor = vec4(tint.rgb * (0.65 + 1.83 * spec), tint.a * coverage);
      } else {
        vec4 chips = texture2D(field, seed * vec2(1., 39.) + st * 0.076);
        vec2 p = st + 0.72 * (chips.gb - 0.5);
        float coverage = 1. - smoothstep(0.28, 0.98, dot(p,p) + 0.4 * (chips.a - 0.5));
        coverage *= 1. - smoothstep(0.68, 1., max(abs(st.x),abs(st.y)));
        float light = 0.56 + 1.14 * max(0., dot(p,key) + chips.b - 0.17);
        gl_FragColor = vec4(tint.rgb * light, tint.a * coverage);
      }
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
      if (packet > 1.5) {
        // Use the existing octagon as a flat, expanding patch. The noise
        // coordinates are fixed to the ground as the wave moves over it.
        float radius = motion.w * (0.24 + 0.76 * sqrt(age));
        vec2 xz = origin.xy + vec2(position.x, -position.y) * radius;
        vec3 world = vec3(xz.x, 0.004, xz.y);
        vec3 eye = (viewMatrix * vec4(world, 1.)).xyz;
        st = position.xy;
        light = vec2(sun.x, -sun.z);
        float fade = smoothstep(0., 0.032, t) * (1. - smoothstep(0.05, 1., age));
        pattern = vec4(age, seed, packet, detail.y * fade * clearView(eye));
        volume = vec3(xz * 0.46 + seed, max(0., dot(normalize(world - cameraPosition), sun)));
        gl_Position = projectionMatrix * vec4(eye, 1.);
        return;
      }
      vec3 velocity;
      vec3 world;
      if (packet > 0.5) {
        world = arc(t, detail.w, 0., velocity);
      } else {
        float travel = (1. - exp(-detail.w * t)) / detail.w;
        vec3 drift = vec3(-0.98, -0.045, 0.08);
        if (substrate == ASH) drift = vec3(-1.53 - 0.49 * seed, 0.067, 0.31);
        if (substrate == SHORE) drift = vec3(-2.76, -0.43, 0.55);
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
      if (substrate == SHORE) {
        size *= 0.81;
        stretch *= 1.23;
      }
      vec2 offset = across * (position.x * size) + along * (position.y * (size + stretch));
      if (substrate == ASH && packet < 0.5) {
        vec2 wind = (mat3(viewMatrix) * vec3(-1., 0., 0.2)).xy;
        offset += wind * dot(wind, offset) * (0.16 + 0.54 * age);
      }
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
    ${material}
    uniform sampler2D field;
    varying vec2 st, light;
    varying vec4 pattern;
    varying vec3 volume;

    vec4 ripple(float age) {
      vec4 n = texture2D(field, volume.xy);
      float r = length(st) + 0.085 * (n.r - 0.5);
      float aa = max(0.036, 0.85 * fwidth(r));
      float crest = 1. - smoothstep(0., aa, abs(r - 0.86));
      float wake = 1. - smoothstep(0., aa, abs(r - 0.68 + 0.17 * age));
      float arcs = smoothstep(0.33, 0.72, n.g + 0.65 * (n.b - 0.5) + 0.22 * (n.r - 0.5));
      float glint = 0.45 + 0.84 * abs(dot(st, light)) + 0.49 * volume.z;
      float alpha = (crest + 0.39 * wake) * arcs * pattern.w * (0.027 / aa);
      return vec4(vec3(0.41,0.58,0.68) * glint, alpha);
    }

    // A fast film tears into scalloped rims and then breaks into fingers.
    // Bias the noise along the jet so the holes lengthen as the film thins.
    vec4 sheet(vec4 curl, vec4 grit, float age, float mask, float sunlit) {
      float lip = 0.53 - 0.57 * st.x * st.x + dot(curl.rg - 0.5, vec2(0.42,0.23))
                  + 0.21 * (grit.r - 0.5) - st.y;
      float edge = 1. - smoothstep(0.012, 0.136, abs(lip));
      float film = smoothstep(-0.07, 0.05, lip) * smoothstep(-0.97, 0.04, st.y);
      float mass = 0.54 * curl.g + 0.46 * grit.r + 0.24 * (grit.b - 0.5) - 0.45 * age;
      float skin = smoothstep(0.09, 0.34, mass);
      float rim = 1. - smoothstep(0.012, 0.096, abs(mass - 0.27));
      float shine = (edge * skin + film * rim) * (0.16 + 0.64 * sunlit + 0.25 * volume.y);
      float alpha = mask * ((0.23 * film + 0.37 * edge) * skin + 0.43 * film * rim);
      vec3 water = mix(vec3(0.026,0.046,0.059), vec3(0.18,0.29,0.36), sunlit);
      return vec4(water + vec3(0.86,0.97,1.) * shine, alpha);
    }

    void main() {
      float age = pattern.x, seed = pattern.y, packet = pattern.z;
      if (packet > 1.5) {
        gl_FragColor = ripple(age);
        ${display}
        return;
      }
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
      if (substrate == SHORE && packet > 0.5) {
        gl_FragColor = sheet(curl, grit, age, edge * above * pattern.w, sunlit);
      } else {
        vec3 colour;
        if (substrate == ASH) {
          float shadow = mix(0.15, 0.013, packet);
          float silver = 0.89 + 0.58 * volume.y;
          colour = vec3(mix(shadow, silver, sunlit * (1. - 0.48 * packet)));
        } else if (substrate == SHORE) {
          colour = mix(vec3(0.092,0.151,0.19), vec3(0.62,0.79,0.86) + 0.49 * volume.y, sunlit);
        } else {
          vec3 umber = mix(vec3(0.22,0.101,0.038), vec3(0.052,0.023,0.011), packet);
          vec3 ochre = vec3(1.16,0.613,0.225) + vec3(0.87,0.48,0.22) * volume.y;
          colour = mix(umber, ochre, sunlit * (1. - 0.34 * packet));
        }
        colour *= 0.57 + 0.52 * smoothstep(0.,0.67,volume.x) + (grit.b - 0.5) * (0.39 + packet * 0.68);
        gl_FragColor = vec4(colour, opacity);
      }
      ${display}
    }
  `,
}
