import {
  Bone, BufferGeometry, Color, ConeGeometry, DataTexture, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, Skeleton, SkinnedMesh,
  TorusGeometry, Uint16BufferAttribute, Vector3,
} from 'three'
import { smooth } from '../combat/geometry.ts'
import { sequence } from '../world/field.ts'
import { Assembly } from './caravan.ts'

const half = Math.PI / 2
const count = 36, pitch = .862
const offset = (joint: number) => (joint - 5) * pitch

// Tile small creases and grit over the longer folds in the mesh. Generate
// once per raid kit, with mipmaps to avoid sparkles on the passing flanks.
function hide() {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  const random = sequence(514)
  const furrows = Array.from({ length: size }, () => random() ** 5)
  for (let y = 0; y < size; ++y) {
    const a = y * Math.PI * 2 / size
    for (let x = 0; x < size; ++x) {
      const b = x * Math.PI * 2 / size
      const seam = Math.floor(x + 1.7 * Math.sin(2*a + Math.sin(b*4)) + .63 * Math.sin(7*a))
      const crack = furrows[(seam + size) % size] * (1 + .56 * Math.sin(3*a + 15*b))
      const line = Math.cos(14*a + 3*Math.sin(b*9) + Math.sin(b*19))
      const tone = Math.max(23, 185 + 52*random() - crack*97 + line*13 - (random() < .04 ? 84 : 0))
      pixels.set([tone, tone, tone, 255], 4*(y*size+x))
    }
  }
  const tex = new DataTexture(pixels, size, size)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  tex.generateMipmaps = tex.needsUpdate = true
  return new MeshStandardMaterial({
    vertexColors: true, map: tex, bumpMap: tex, bumpScale: .045, roughness: .91,
  })
}

// Each section shares its last row with the next. Blend across adjacent bones
// so an outside bend stretches without opening a gap to the desert behind it.
function annuli() {
  const geo = new BufferGeometry(), random = sequence(593)
  const xyz: number[] = [], rgb: number[] = [], faces: number[] = [], uv: number[] = []
  const bones: number[] = [], weights: number[] = []
  const n = 88
  const profile = [[0,.933,.34],[.09,.994,.59],[.16,1.022,1.16],[.32,1,.93],
    [.53,.985,.76],[.76,.993,.86],[.89,1.006,.82],[.973,.966,.44]]
  const shade = new Color()
  for (let j = 0; j < count; j++) {
    for (const [t, r, light] of profile) {
      if (j === count - 1 && t) break
      const d = offset(j) + t * pitch
      for (let i = 0; i < n; ++i) {
        const a = i * Math.PI * 2 / n
        const radius = r + .012*Math.sin(9*a + d*.3) + .012*Math.cos(6*a + d*.24) + .009*random()
        const twist = .064*Math.cos(a*5 + d*.27) + .022*Math.cos(a*19)
        xyz.push(radius*Math.cos(a), radius*Math.sin(a), d + twist)
        shade.setHex(i%7 ? 0x896245 : 0x73503a).multiplyScalar(light*(.74+.54*random()))
        rgb.push(shade.r, shade.g, shade.b)
        uv.push(i * 6 / n, d * .47 + .06 * Math.sin(a*5))
        bones.push(j, Math.min(j+1, count-1), 0, 0)
        weights.push(1-t, t, 0, 0)
        const v = xyz.length / 3 - 1, q = v + (i === n-1 ? 1-n : 1)
        if (v >= n) faces.push(v-n,q-n,v, v,q-n,q)
      }
    }
  }
  geo.setAttribute('position', new Float32BufferAttribute(xyz,3))
  geo.setAttribute('color', new Float32BufferAttribute(rgb,3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv,2))
  geo.setAttribute('skinIndex', new Uint16BufferAttribute(bones,4))
  geo.setAttribute('skinWeight', new Float32BufferAttribute(weights,4))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  return geo
}

function maw() {
  const skin = new Assembly()
  skin.drum(0x1e100b,0,0,.23,.931,.36,half)
  for (let i=0;i<4;i++) {
    const r = 1-i*.149
    skin.add(new TorusGeometry(r,.092,9,64),i ? 0x44271e : 0x78523b,0,0,-.21+i*.084)
    for (let n=0;n<42;n++) {
      const a = (n+i*.63)*Math.PI/21
      const tooth = new ConeGeometry(.032,.234+.11*Math.sin(7*a)**2,5)
      tooth.rotateX(-.65).rotateZ(Math.PI+a)
      skin.add(tooth,i ? 0x825735 : 0xd6ac78,-Math.sin(a)*(r-.112),Math.cos(a)*(r-.112),-.266+i*.081)
    }
  }
  return skin.bake(new MeshStandardMaterial({vertexColors:true,roughness:.97}))
}

export function carapace() {
  return { geometry: annuli(), material: hide(), jaw: maw() }
}

export function worm(wing: boolean, kit = carapace()) {
  const group = new Group()
  const shell = new SkinnedMesh(kit.geometry, kit.material)
  shell.castShadow = shell.receiveShadow = true
  shell.frustumCulled = false
  const spine = Array.from({length: count}, (_,j) => {
    const bone = new Bone()
    bone.position.z = offset(j)
    shell.add(bone)
    return bone
  })
  shell.bind(new Skeleton(spine))
  const face = kit.jaw.clone()
  group.add(face, shell)
  const along = new Vector3(), ahead = new Vector3(), axis = new Vector3(0,0,1)
  function draw(time: number, scale: number, high: number, bend: number, slope?: (distance: number) => number) {
    const crest = high - scale
    const curve = (v: Vector3, d: number) => {
      const rise = (wing ? .83 : .38) * (Math.sin(time*3.5-d*.34) - Math.sin(time*3.5))
      // Settle the travelling wave behind the last rider on a five-seat mount.
      const dip = wing || slope ? 0 : .45 * smooth(-d/4)
      const ripple = smooth((Math.abs(d) - (slope ? 3.8 : 0))*.24)
      v.set(bend*d*d*.005, crest + (slope?.(d) ?? 0) + rise*ripple - Math.max(0,d-4)*.139 - dip, d)
    }
    for (const [j,bone] of spine.entries()) {
      const d = offset(j)
      curve(along,d)
      curve(ahead,d+.05)
      bone.position.copy(along)
      bone.quaternion.setFromUnitVectors(axis, ahead.sub(along).normalize())
      const r = scale*(1-.27*smooth(d/25))
      bone.scale.set(r,r,1)
      if (!j) {
        face.position.copy(along)
        face.quaternion.copy(bone.quaternion)
        face.scale.setScalar(scale)
      }
    }
  }
  return { group, draw }
}
