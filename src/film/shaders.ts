export const vertex = /* glsl */ `
  varying vec2 st;
  void main() {
    st = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const source = /* glsl */ `
  varying vec2 st;
  uniform sampler2D frame;
  uniform vec2 texel;

  float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }
`

// Each bilinear fetch covers four source pixels. Isolate glints before
// averaging, so one bright fleck in an otherwise dark tile still scatters.
export const highlights = /* glsl */ `
  ${source}
  float light(vec2 uv) {
    float excess = max(luma(texture2D(frame, uv).rgb) - 1.12, 0.0);
    return (excess / (1.0 + 0.14 * excess)) * (excess / (0.35 + excess));
  }
  void main() {
    vec2 d = texel * vec2(1.0, -1.0);
    float energy = light(st + texel) + light(st - texel) + light(st + d) + light(st - d);
    gl_FragColor = vec4(0.25 * energy, 0.0, 0.0, 1.0);
  }
`

// Separable bell with paired bilinear taps at quarter resolution.
export const scatter = /* glsl */ `
  varying vec2 st;
  uniform sampler2D radiance;
  uniform vec2 axis;

  float pair(float offset) {
    vec2 stepUV = axis * offset;
    return texture2D(radiance, st - stepUV).r + texture2D(radiance, st + stepUV).r;
  }
  void main() {
    float energy = texture2D(radiance, st).r * 0.16;
    energy += 0.264 * pair(1.44) + 0.125 * pair(3.36) + 0.031 * pair(5.29);
    gl_FragColor = vec4(energy, 0.0, 0.0, 1.0);
  }
`

const depth = /* glsl */ `
  uniform highp sampler2D depthMap;
  uniform vec2 inverseClip;
  uniform float sharpEnd;

  // Window depth interpolates reciprocal view distance for a perspective lens.
  float inverseZ(vec2 uv) {
    float d = texture2D(depthMap, uv).x;
    return (1.0 - d) * inverseClip.x + d * inverseClip.y;
  }
  float confusion(float invZ) {
    return max(1.0 - sharpEnd * invZ, 0.0);
  }
`

// Half-resolution far layer. Exclude a pixel around each 2x2 footprint
// because MSAA resolves mixed colours even where depth shows only sky.
export const farLayer = /* glsl */ `
  ${source}
  ${depth}
  void main() {
    vec2 center = gl_FragCoord.xy * 2.0 * texel;
    float nearest = 0.0;
    for (int y = -1; y <= 2; ++y) {
      for (int x = -1; x <= 2; ++x) {
        vec2 uv = center + (vec2(x, y) - 0.5) * texel;
        nearest = max(nearest, inverseZ(uv));
      }
    }
    float radius = confusion(nearest);
    gl_FragColor = vec4(texture2D(frame, center).rgb, 1.0) * radius;
  }
`

// A fixed sunflower disk avoids temporal noise as the title camera moves.
// Alpha carries the circle of confusion through both bilinear resamplings.
export const defocus = /* glsl */ `
  varying vec2 st;
  uniform sampler2D backgroundLayer;
  uniform vec2 aperture;

  void main() {
    vec4 center = texture2D(backgroundLayer, st);
    // Fill the excluded perimeter from nearby background samples. The final
    // full-resolution depth test keeps this fill off in-focus geometry.
    vec2 size = aperture * (center.a > 0.0 ? center.a : 1.0);
    vec2 ray = vec2(1.0, 0.0);
    const mat2 turn = mat2(-0.73736888, 0.67549029, -0.67549029, -0.73736888);
    vec4 disk = center;
    for (int i = 1; i < 25; ++i) {
      ray = turn * ray;
      disk += texture2D(backgroundLayer, st + ray * size * sqrt(float(i) * 0.04));
    }
    gl_FragColor = disk * 0.04;
  }
`

export const grades = { guard: 0, heavy: 1, captain: 2 } as const

export const finish = /* glsl */ `
  ${source}
  ${depth}
  uniform sampler2D glow;
  uniform sampler2D soft;
  uniform bool edgeAA;
  uniform float sharpness;
  uniform int filmGrade;

  // Estimate contrast in a compressed space so the sun and glints do
  // not pick the edge direction for the whole neighbourhood.
  float level(vec3 c) {
    float y = max(luma(c), 0.0);
    return y / (0.18 + y);
  }

  vec3 detail(vec3 c, float z) {
    if (!edgeAA && sharpness == 0.0) return c;
    vec2 d = vec2(texel.x, -texel.y);
    float nw = level(texture2D(frame, st - d).rgb);
    float se = level(texture2D(frame, st + d).rgb);
    float ne = level(texture2D(frame, st + texel).rgb);
    float sw = level(texture2D(frame, st - texel).rgb);
    float m = level(c);
    float lo = min(m, min(min(nw, ne), min(sw, se)));
    float hi = max(m, max(max(nw, ne), max(sw, se)));
    float span = hi - lo;
    float mean = (nw + ne + sw + se) * 0.25;

    // Without multisampling, smooth along high-contrast edges only.
    if (edgeAA && span > max(0.055, hi * 0.105)) {
      vec2 along = vec2((sw + se) - (nw + ne), (ne + se) - (nw + sw));
      float scale = min(abs(along.x), abs(along.y)) + max(0.016, 0.12 * mean);
      vec2 stepUV = clamp(along / scale, -6.0, 6.0) * texel * (1.0 / 6.0);
      vec3 inner = 0.5 * (texture2D(frame, st - stepUV).rgb + texture2D(frame, st + stepUV).rgb);
      vec3 outer = 0.5 * (texture2D(frame, st - 3.0 * stepUV).rgb + texture2D(frame, st + 3.0 * stepUV).rgb);
      vec3 line = 0.5 * (inner + outer);
      float value = level(line);
      return mix(c, (value < lo || value > hi) ? inner : line, 0.88);
    }

    if (sharpness == 0.0) return c;

    // Complete the ring with paired bilinear taps. Keep the response broad
    // enough for woven fabric without tracing an outline around each grain.
    vec2 x = vec2(1.5 * texel.x, 0.0);
    vec2 y = vec2(0.0, 1.5 * texel.y);
    float w = level(texture2D(frame, st - x).rgb);
    float e = level(texture2D(frame, st + x).rgb);
    float n = level(texture2D(frame, st + y).rgb);
    float s = level(texture2D(frame, st - y).rgb);
    lo = min(lo, min(min(w, e), min(n, s)));
    hi = max(hi, max(max(w, e), max(n, s)));
    span = hi - lo;
    float axial = (w + e + n + s) * 0.25;
    float delta = m - mix(mean, axial, 0.65);

    // Only push past a local extremum if both sides agree it is a ridge.
    // A step has a flat side, so neither bank gains a bright or dark line.
    vec4 a = vec4(nw, ne, w, n);
    vec4 b = vec4(se, sw, e, s);
    vec4 ridges = max((m - a) * (m - b), 0.0);
    float room = 0.4 * sqrt(dot(ridges, vec4(1.0)));
    delta = clamp(delta, lo - m - room, hi - m + room);

    // Single-pixel glints and alternating rows can blink as the lens moves.
    // If a whole set of neighbours disagrees with the centre, leave it alone.
    float isolated = max(abs(m - mean), abs(m - axial));
    float support = 1.0 - smoothstep(0.68, 0.96, isolated / max(span, 0.001));

    // Invert the slope of level() for a relative, hue-preserving RGB gain.
    // Let distant troops recede into the existing dust beyond the arena.
    float weight = smoothstep(0.004, 0.023, span) * (1.0 - smoothstep(0.09, 0.24, span));
    weight *= support * (1.0 - 0.72 * smoothstep(13.0, 42.0, z));
    float gain = clamp(0.75 * delta / max(m * (1.0 - m), 0.10), -0.16, 0.16);
    return c * (1.0 + sharpness * weight * gain);
  }

  vec3 desert(vec3 c, float air, float scatter) {
    float y = luma(c);
    // The sky and landscape already contain dust. Add just a trace to
    // distant geometry, leaving the sky, fighter and view model alone.
    c = mix(c, vec3(0.78, 0.50, 0.30), 0.028 * air * (1.0 - smoothstep(0.7, 1.5, y)));

    c += scatter * vec3(0.069, 0.033, 0.013);
    // Cool the shade a little and keep the warm midtones.
    c *= mix(vec3(0.95, 1.01, 1.09), vec3(1.008, 1.0, 0.985), smoothstep(0.035, 0.39, y));
    c += vec3(0.0026, 0.0032, 0.0042) * (1.0 - smoothstep(0.0, 0.10, y));
    return c;
  }

  vec3 infrared(vec3 c, float air, float scatter) {
    // RGB cannot recover infrared reflectance. Use the wardrobe's dyes
    // as cues: pale linen and blue weave print light, deep reds print dark.
    float silver = dot(c, vec3(0.39, 0.42, 0.19));
    silver += 0.24 * max(min(c.g, c.b) - c.r, 0.0);
    silver -= 0.34 * max(c.r - 2.0 * c.g, 0.0);

    // Keep folds in black iron, then steepen through middle grey into
    // pearl highlights. Cap the veil from bright sky along a dark silhouette.
    float density = mix(0.84, 1.26, smoothstep(0.045, 0.395, silver));
    silver = 0.0045 + silver * density;
    silver += air * 0.012 * (1.0 - smoothstep(0.0, 0.45, silver));
    silver += 0.045 * scatter / (1.0 + 0.65 * scatter);
    return vec3(silver);
  }

  vec3 coast(vec3 c, float air, float scatter) {
    float y = luma(c);
    // Key the colour of the diffuse pigment, so a cold sky reflection
    // across warm brass or lacquer can still go clean silver.
    float warm = smoothstep(0.065, 0.46, (c.r - max(c.g, c.b)) / (c.r + 0.018));
    float shade = 1.0 - smoothstep(0.04, 0.52, y);
    c.g -= 0.17 * max(c.g - max(c.r, c.b), 0.0);
    c = mix(vec3(y), c, mix(0.78, 1.0, warm));
    vec3 slate = mix(vec3(0.97, 1.0, 1.02), vec3(0.78, 0.95, 1.08), shade);
    c *= mix(slate, vec3(1.025, 1.0, 0.98), warm);
    c += vec3(0.0028, 0.0039, 0.0052) * (1.0 - smoothstep(0.0, 0.09, y));

    // Separate the rain-softened ridges from the fighters. Leave the
    // opening in the clouds and the bright crests of waves alone.
    c = mix(c, vec3(0.22, 0.30, 0.36), 0.046 * air * (1.0 - smoothstep(0.16, 0.65, y)));
    return c + vec3(0.032, 0.039, 0.045) * scatter / (1.0 + 0.34 * scatter);
  }

  vec3 grade(vec3 c, float z) {
    float air = smoothstep(13.0, 90.0, z) * (1.0 - smoothstep(180.0, 420.0, z));
    float scatter = texture2D(glow, st).r;
    if (filmGrade == ${grades.heavy}) c = infrared(c, air, scatter);
    else if (filmGrade == ${grades.captain}) c = coast(c, air, scatter);
    else c = desert(c, air, scatter);

    // Compress bright channels together. The broad opening over the
    // sea needs a slightly longer roll-off than isolated metal glints.
    float shoulder = filmGrade == ${grades.captain} ? 0.17 : 0.085;
    float peak = max(c.r, max(c.g, c.b));
    float top = max(peak - 1.0, 0.0);
    c *= (1.0 + top / (1.0 + shoulder * top)) / max(peak, 1.0);
    vec2 p = st * 2.0 - 1.0;
    float radial = dot(p, p);
    return c * (1.0 - 0.021 * radial * radial);
  }

  void main() {
    vec4 sampleColor = texture2D(frame, st);
    float invZ = inverseZ(st);
    float z = 1.0 / invZ;
    vec3 c = detail(sampleColor.rgb, z);
    if (sharpEnd > 0.0) {
      // A resolved colour can contain several coverage samples but resolved
      // depth reports just one. Retain coverage on the fighter's boundary.
      float horizontal = max(inverseZ(st - vec2(texel.x, 0.0)), inverseZ(st + vec2(texel.x, 0.0)));
      float vertical = max(inverseZ(st - vec2(0.0, texel.y)), inverseZ(st + vec2(0.0, texel.y)));
      float nearest = max(invZ, max(horizontal, vertical));
      vec4 layer = texture2D(soft, st);
      float amount = smoothstep(0.0, 0.22, confusion(nearest));
      c = mix(c, layer.rgb / max(layer.a, 0.0001), amount * step(0.0001, layer.a));
    }
    gl_FragColor = vec4(grade(max(c, 0.0), z), sampleColor.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef TONE_MAPPING
      // ACES matrix rounding can leave a one-code tint in neutral silver.
      if (filmGrade == ${grades.heavy}) gl_FragColor.rgb = gl_FragColor.ggg;
      // Stable, sub-code-value dither for long sky gradients.
      float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor.rgb += (noise - 0.5) / 255.0;
    #endif
  }
`
