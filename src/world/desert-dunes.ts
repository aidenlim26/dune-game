import * as THREE from 'three'
import { ramp } from './field.ts'
import { air, output, type Palette } from './materials.ts'

type Crescent = readonly [x: number, z: number, height: number, halfSpan: number, yaw: number, sweep: number]

// The wind carries sand towards -X. Each line is the heart of a crescent,
// its height, half span, wind deflection (radians), and sweep of the horns.
// Shorter crests overlap the long ridges, with a saddle under the low sun.
const dunes: Crescent[] = [
  [53, -94, 19, 45, -.26, 31],
  [34, -84, 12, 32, .59, 21],
  [86, -103, 26, 69, .47, 38],
  [37, -156, 31, 80, .73, 51],
  [154, -195, 54, 132, .23, 83],
  [93, -259, 55, 163, .85, 69],
  [183, -56, 54, 127, .37, 89],
  [104, -4, 15, 39, .68, 26],
  [143, 37, 33, 86, -.47, 49],
  [227, 101, 62, 131, .6, 77],
  [71, 158, 36, 100, -.42, 63],
  [4, 105, 18, 59, -.67, 45],
  [-17, 86, 12.5, 32, .41, 21],
  [-49, 166, 35, 104, .84, 71],
  [23, 232, 58, 149, .78, 73],
  [-106, 38, 18, 50, .52, 32],
  [-177, 95, 46, 93, -.19, 59],
  [-184, -61, 48, 113, .37, 66],
]

const cols = 48

function crest(dune: Crescent, u: number) {
  const [x, z, height, span, yaw, sweep] = dune
  const nested = .43 + .57*ramp(20,48,height)
  const shoulder = nested * (Math.sin(6.5*u + x)*.085 + Math.sin(13*u + z)*.038)
  const peak = height * (1 - u*u) * (1 + shoulder)
  const horn = sweep * (u*u + .13*u + .095*Math.sin(5*u+z))
  const c = Math.cos(yaw), s = Math.sin(yaw)
  return { x: x - c*horn + s*u*span, z: z + s*horn + c*u*span, peak }
}

/** The upper edge of the same grid feeds the existing transparent dust
 * batch. The wind blows the spindrift across each ridge, lifting it into
 * the sun. These strips come after the low-quality draw range. */
export function crestDrift(points: number[], attributes: number[], indices: number[]) {
  for (const dune of dunes) {
    const start = points.length / 3
    for (let i = 0; i <= cols; i++) {
      const u = 2*i/cols - 1
      const { x, z, peak } = crest(dune,u)
      const bank = ramp(53,81,Math.hypot(x,z))
      const y = (peak+2.5)*bank - 2.5
      const lift = peak * (.091 + .035*Math.cos(8*u+x*.07))
      points.push(x,y-.27,z, x-lift*1.36,y+lift,z+lift*.38)
      attributes.push(u,0,dune[0],2, u,1,dune[0],2)
      if (i === cols) continue
      const a = start + i*2
      indices.push(a,a+1,a+2, a+1,a+3,a+2)
    }
  }
}

/** Two grids share the exact same crest but have separate normals. The steep
 * slip face ends sharply in the long, gently lit windward slope. */
function crescents() {
  const vertices: number[] = [], grades: number[] = [], indices: number[] = []
  const rows = 6
  for (const dune of dunes) {
    const c = Math.cos(dune[4]), s = Math.sin(dune[4])
    for (const side of [-1, 1]) {
      const start = vertices.length / 3
      for (let i = 0; i <= cols; i++) {
        const u = 2 * i / cols - 1
        const { x, z, peak } = crest(dune,u)
        const length = side === 1 ? 1.87 : 4.49
        for (let j = 0; j <= rows; j++) {
          const v = (j / rows) ** 1.5
          const reach = side * length * (peak + 2) * v
          const px = x - c*reach
          const pz = z + s*reach
          const grade = side === 1 ? v * (1.19 - .19*v) : v * (1.07 + .59*v - .66*v*v)
          // Bury every apron before the outermost skirmish line.
          const bank = ramp(53, 81, Math.hypot(px,pz))
          const py = (peak + 2.5) * (1-grade) * bank - 2.5
          vertices.push(px, py, pz)
          grades.push(side*v, u)
          if (i === cols || j === rows) continue
          const a = start + i * (rows + 1) + j
          const b = a + rows + 1
          if (side === 1) indices.push(a,a+1,b,b,a+1,b+1)
          else indices.push(a,b,a+1,b,b+1,a+1)
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(grades, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function duneField(p: Palette) {
  const material = new THREE.ShaderMaterial({
    name: 'Crescent sand and crest drift',
    uniforms: p.uniforms,
    vertexShader: /* glsl */`
      varying vec3 pos, surface;
      varying vec2 grade;
      void main() {
        pos = position;
        surface = normal;
        grade = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec3 pos, surface;
      varying vec2 grade;
      void main() {
        vec3 n = normalize(surface);
        vec3 v = normalize(pos-cameraPosition);
        vec4 drift = texture2D(noiseTex,pos.xz*vec2(.007,.021));
        float light = dot(n,sun);
        float lit = smoothstep(-.045,.16,light);
        // Streaks of moving grains follow gravity down each slip face.
        vec4 fans = texture2D(noiseTex,vec2(grade.y*2.31+.16*drift.g,grade.x*.28));
        float leeward = smoothstep(-.06,.05,grade.x);
        float flow = (.5-fans.r)*leeward;
        vec3 sand = vec3(.51,.214,.079) * (.78 + drift.r*.43 + .38*flow);
        sand *= 1. - .19*smoothstep(.05,.51,abs(grade.x));
        vec2 blocking = shadeTerrain(pos);
        vec3 key = vec3(2.08,1.61,1.13) * max(0.,light) * (1.-.76*blocking.x);
        vec3 bounce = vec3(.155,.159,.201) + vec3(.19,.13,.10) * lit;
        vec3 col = sand*(key + bounce)*(1.-.42*blocking.y);
        float back = pow(max(0.,dot(v,sun)),6.);
        float lip = abs(grade.x);
        float fringe = exp(-lip * 325.) * (1. - smoothstep(.65,1.,abs(grade.y)));
        fringe *= smoothstep(11.,18.,pos.y);
        float plume = texture2D(noiseTex,pos.xz*.019+vec2(.021*t,0.)).r;
        col += vec3(1.,.60,.22)*(.065 + .37*back)*fringe*plume;
        gl_FragColor = vec4(dustHaze(col,pos),1.);
        ${output}
      }
    `,
  })
  const field = new THREE.Mesh(crescents(), material)
  field.name = 'Crescent dune field'
  return field
}
