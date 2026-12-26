import * as THREE from 'three'
import { SUN_DIR } from './field.ts'

// A fixed sun allows an inexpensive horizon sweep, done only on load. The red
// channel records the height of the shadow cast by distant structures. Green
// records proximity to the ground contact patches of rocks and flag bases.
export const MAP_WIDTH = 192
const size = 768
const scale = size / MAP_WIDTH

/** Orthographically rasterise the highest surface over each square of sand. */
function footprint(surface: Float32Array, mesh: THREE.Mesh) {
  const positions = mesh.geometry.getAttribute('position')
  const faces = mesh.geometry.getIndex()
  if (!faces) return
  const local = new Float32Array(positions.count * 3)
  for (let i=0; i<positions.count; i++) {
    local[3*i] = positions.getX(i)*scale + (size-1)*0.5
    local[3*i+1] = positions.getZ(i)*scale + (size-1)*0.5
    local[3*i+2] = positions.getY(i)
  }
  for (let i=0; i<faces.count; i+=3) {
    const a=faces.getX(i)*3, b=faces.getX(i+1)*3, c=faces.getX(i+2)*3
    const x=local[a], z=local[a+1], y=local[a+2]
    const dx=local[b]-x, dz=local[b+1]-z, dy=local[b+2]-y
    const ex=local[c]-x, ez=local[c+1]-z, ey=local[c+2]-y
    const area = dx*ez-dz*ex
    if (area >= -0.0001) continue
    const left=Math.max(0,Math.ceil(x+Math.min(0,dx,ex)))
    const right=Math.min(size-1,Math.floor(x+Math.max(0,dx,ex)))
    const top=Math.max(0,Math.ceil(z+Math.min(0,dz,ez)))
    const bottom=Math.min(size-1,Math.floor(z+Math.max(0,dz,ez)))
    for (let v=top;v<=bottom;v++) {
      for (let u=left;u<=right;u++) {
        const detA=((u-x)*ez-(v-z)*ex)/area
        const detB=((v-z)*dx-(u-x)*dz)/area
        if (detA<0 || detB<0 || detA+detB>1) continue
        const idx=v*size+u
        surface[idx]=Math.max(surface[idx],y+detA*dy+detB*ey)
      }
    }
  }
}

function blurRows(input: Uint8Array, output: Uint8Array) {
  for (let row=0;row<size;row++) {
    let sum=0
    for (let x=-4;x<size;x++) {
      const i=row*size+x
      if (x+4<size) sum+=input[i+4]
      if (x>=5) sum-=input[i-5]
      if (x>=0) output[x*size+row]=sum/9
    }
  }
}

export function lightField(distant: THREE.Mesh[], nearby: THREE.Mesh[]) {
  const ceiling = new Float32Array(size * size).fill(-2)
  for (const mesh of distant) footprint(ceiling,mesh)
  const contact = ceiling.slice()
  for (const mesh of nearby) footprint(contact,mesh)
  const coarse = new Uint8Array(contact.length)
  for (let i=0;i<contact.length;i++) coarse[i] = contact[i]>-1 ? 255 : 0
  const blur = new Uint8Array(coarse.length)
  blurRows(coarse,blur)
  blurRows(blur,coarse)
  const slide = SUN_DIR.x / -SUN_DIR.z
  const descent = SUN_DIR.y / -SUN_DIR.z / scale
  const map = new Uint8Array(size*size*2)
  for (let j=1;j<size;j++) {
    for (let i=0;i<size-1;i++) {
      const here=j*size+i, prior=here-size
      const horizon = ceiling[prior]*(1-slide)+ceiling[prior+1]*slide - descent
      ceiling[here] = Math.max(ceiling[here],horizon)
      map[here*2] = Math.min(255,4*(ceiling[here]+2))
      map[here*2+1] = coarse[here]
    }
  }
  const texture = new THREE.DataTexture(map, size, size, THREE.RGFormat)
  texture.name = 'Height of sun shadow and ground occlusion'
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export const occlusion = /* glsl */`
  uniform sampler2D lightingMap;
  vec2 shadeTerrain(vec3 point) {
    vec2 uv=point.xz/${MAP_WIDTH.toFixed(1)}+0.5;
    vec2 horizon=texture2D(lightingMap,uv).rg;
    float interior=1.-smoothstep(0.42,0.5,max(abs(uv.x-0.5),abs(uv.y-0.5)));
    float shadow=smoothstep(0.0,1.5,horizon.r*63.75-2. - point.y);
    return vec2(shadow,horizon.g)*interior;
  }
`
