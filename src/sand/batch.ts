import {
  DynamicDrawUsage, Float32BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, Mesh, ShaderMaterial,
} from 'three'
import type { Scene, ShaderMaterialParameters } from 'three'

const STRIDE = 12

/** One draw per layer. Records contain launch conditions, never frame-by-frame
 * transforms. Hold a dense prefix and only revisit it when a lifetime ends. */
export class SandBatch {
  private readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private readonly instances: InstancedInterleavedBuffer
  private readonly records: Float32Array
  private count = 0
  private oldest = 0
  private nextExpiry = Infinity
  private dirty = false

  constructor(scene: Scene, name: string, order: number, private readonly capacity: number,
    shader: ShaderMaterialParameters, round = false) {
    this.records = new Float32Array(capacity * STRIDE)
    this.instances = new InstancedInterleavedBuffer(this.records, STRIDE)
    this.instances.setUsage(DynamicDrawUsage)
    const geometry = new InstancedBufferGeometry()
    if (round) {
      // Circumscribe the circular density mask. Prune transparent corners
      // before rasterization on the large, overlapping cloud instances.
      const k = Math.SQRT2 - 1
      geometry.setAttribute('position', new Float32BufferAttribute([
        -k, -1, 0, k, -1, 0, 1, -k, 0, 1, k, 0,
        k, 1, 0, -k, 1, 0, -1, k, 0, -1, -k, 0,
      ], 3))
      geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7])
    } else {
      geometry.setAttribute('position', new Float32BufferAttribute([
        -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
      ], 3))
      geometry.setIndex([0, 1, 2, 0, 2, 3])
    }
    geometry.setAttribute('origin', new InterleavedBufferAttribute(this.instances, 4, 0))
    geometry.setAttribute('motion', new InterleavedBufferAttribute(this.instances, 4, 4))
    geometry.setAttribute('detail', new InterleavedBufferAttribute(this.instances, 4, 8))
    geometry.instanceCount = 0
    const material = new ShaderMaterial({ name, transparent: true, depthWrite: false, ...shader })
    this.mesh = new Mesh(geometry, material)
    this.mesh.name = name
    this.mesh.renderOrder = order
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }

  put(x: number, z: number, start: number, life: number,
    a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) {
    const full = this.count === this.capacity
    const slot = full ? this.oldest : this.count++
    if (full) this.oldest = (slot + 1) % this.capacity
    const r = this.records
    let i = slot * STRIDE
    r[i++] = x
    r[i++] = z
    r[i++] = start
    r[i++] = life
    r[i++] = a
    r[i++] = b
    r[i++] = c
    r[i++] = d
    r[i++] = e
    r[i++] = f
    r[i++] = g
    r[i] = h
    this.nextExpiry = Math.min(this.nextExpiry, r[slot * STRIDE + 2] + r[slot * STRIDE + 3])
    this.dirty = true
  }

  flush(now: number) {
    if (now >= this.nextExpiry) {
      const r = this.records
      let to = 0
      this.nextExpiry = Infinity
      for (let i = 0; i < this.count * STRIDE; i += STRIDE) {
        const end = r[i + 2] + r[i + 3]
        if (end <= now) continue
        if (to !== i) {
          for (let j = 0; j < STRIDE; ++j) r[to + j] = r[i + j]
          this.dirty = true
        }
        to += STRIDE
        this.nextExpiry = Math.min(this.nextExpiry, end)
      }
      this.count = to / STRIDE
      this.oldest = 0
    }
    if (this.dirty && this.count) {
      this.instances.clearUpdateRanges()
      this.instances.addUpdateRange(0, this.count * STRIDE)
      this.instances.needsUpdate = true
    }
    this.dirty = false
    this.mesh.geometry.instanceCount = this.count
    // The stage renders a zero-time warm-up before the title. Let Three
    // compile these materials there with zero instances and zero draw calls.
    if (now > 0 || this.count > 0) this.mesh.visible = this.count > 0
  }

  reset() {
    this.oldest = this.count = 0
    this.nextExpiry = Infinity
    this.flush(0)
    this.mesh.visible = false
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
