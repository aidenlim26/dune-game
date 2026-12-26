import type { Camera, Group, Scene, WebGLRenderer } from 'three'
import type { WorldQuality } from './keylight.ts'

export interface Biome {
  root: Group
  sun: number
  sunPower: number
  sky: number
  bounce: number
  skyPower: number
  fog: number
  density: number
  env: number
  exposure: number
  update(dt: number, camera: Camera): void
  reflect?(renderer: WebGLRenderer, scene: Scene, camera: Camera): void
  setQuality(quality: WorldQuality): void
  dispose?(): void
}
