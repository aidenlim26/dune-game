import {
  BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, PointLight, ShaderMaterial, TorusGeometry, type Material,
} from 'three'
import { FEEDS, GATE, HEART, PYLONS, RUNOUT, gateOpen, systems, walls } from '../combat/basin.ts'
import { smooth } from '../combat/geometry.ts'
import type { Harvest } from '../shared.ts'
import { Assembly } from './caravan.ts'

const dark = 0x211e1d, iron = 0x51463b, edge = 0x9b8067, panel = 0x796352, carbon = 0x27282b
const cream = 0xdfc69f, oxide = 0x983f22, ochre = 0xc07b30, glass = 0x20282a
const amber = 0xffb444, pale = 0xbfe8ff
const half = Math.PI / 2

function hull(metal: Material, lit: Material) {
  const body = new Assembly(), light = new Assembly(), inside = new Assembly()
  const root = new Group()
  for (const w of walls) {
    const x = (w.left + w.right)/2, z = (w.back + w.front)/2
    body.box(iron, x, 5.8, z, w.right - w.left, 11.8, w.front - w.back, .26)
  }
  body.box(dark, 0, 11.02, -28.4, 52, 2.8, 28.8, .53)
  body.box(panel, 0, 14.1, -28.6, 53.4, 5.2, 30, .97)
  body.box(iron, 0, 17.12, -29, 47.6, 1.29, 27.4, .42)
  body.box(dark, 0, 18.04, -27, 33.2, 1.1, 19.5, .4)
  body.box(panel, 0, 19.27, -24, 20.4, 2.47, 13.8, .6)
  body.box(glass, 0, 20.71, -23, 15.8, 1.51, 11.15, .34)
  body.box(edge, 0, 21.58, -23, 17.5, .57, 12.95, .22)
  for (let i=-7;i<=7;i++) {
    body.box(iron, i*1.03, 20.77, -17.39, .09, 1.33, .26)
    light.box(amber, i*1.03, 20.37, -17.23, .78, .06, .11)
  }
  for (let i=-9;i<=9;i++) {
    body.box(iron, i*2.68, 14.2, -13.52, 2.48, 3.94, .72, .09)
    body.box(i%5 === 0 ? oxide : panel, i*2.68, 14.2, -13.08, 2.21, 3.72, .24)
    for (const y of [12.6,15.8]) body.box(edge, i*2.68, y, -12.93, 2.03, .09, .11)
    if (Math.abs(i) > 3) {
      for (let n=0;n<7;n++) body.box(carbon, i*2.68, 13+n*.36, -12.91, 1.97, .19, .17)
    }
    body.box(dark, i*2.68, 17.4, -15.9, .09, 1.7, .09)
    light.box(i%4 ? amber : pale, i*2.68, 11.38, -13.9, .48, .15, .33)
  }
  for (const y of [17.62,18.12]) body.drum(iron,0,y,-15.9,.046,48,0,half)
  for (const side of [-1,1]) {
    const x = side*19.6
    // The forward bogies protrude above the sand. Keep the service passage
    // exactly as wide as the collision hull between the two inner towers.
    body.box(carbon,x,4.91,-16.65,10.9,10.95,1.97,.51)
    for (let i=0;i<17;i++) {
      const y = .28+i*.554
      body.box(i%2 ? iron : 0x413b36,x,y,-15.59,10.24,.459,.72,.08)
      for (const d of [-1,1]) {
        body.box(dark,x+d*2.72,y,-15.17,4.49,.237,.17)
        body.box(0x685748,x+d*2.72,y+.08,-15.07,4.5,.089,.14)
        body.drum(edge,x+d*.31,y,-15.15,.083,.14,half)
      }
    }
    body.box(panel,x,10.46,-15.41,11.8,1.67,3.06,.27)
    for (const j of [-1,1]) {
      body.box(ochre,x+j*5,10.48,-13.86,.54,1.39,.13,0,-.31)
      light.box(amber,x+j*4.43,10.88,-13.8,.46,.16,.19)
    }
    for (let k=0;k<6;k++) {
      const z = -18.4-k*4.18
      body.drum(dark,side*25.75,3.44,z,2.1,.83,0,half)
      body.drum(edge,side*26.13,3.44,z,1.58,.59,0,half)
      body.drum(iron,side*26.43,3.44,z,1.23,.5,0,half)
      body.box(panel,side*26.34,8.6,z,.82,4.8,4,.26)
      for (let j=0;j<8;j++) body.box(dark,side*26.83,7.2+j*.41,z,.18,.23,3.23)
      body.box(oxide,side*26.51,13.8,z,.51,4.4,.56)
      light.box(amber,side*26.84,10.4,z,.16,.23,1.12)
    }
    for (const y of [.42,.98,5.88]) body.drum(iron,side*26.24,y,-29,.24,25,half)
    for (let k=0;k<3;k++) {
      const px = side*(13.7+k*3.12)
      body.drum(iron,px,18.9,-30,1.38,4.7,0,0,1.28)
      for (const y of [17.6,18.4,20.7]) body.drum(edge,px,y,-30,1.415,.188)
      body.drum(dark,px,21.23,-30,1.27,.11)
      for (let j=0;j<4;j++) body.drum(carbon,px,21.32+j*.224,-30,1.32,.12)
    }
    for (const i of [0,1]) {
      const px = (9.46+side*1.05+i*2.3)*side
      body.drum(iron,px,20.35,-25,.127,10+2.7*i)
      body.drum(dark,px,23,-25,.237,2.18)
      light.drum(amber,px,25.43+i*1.35,-25,.138,.22)
    }
    body.box(panel,10.95*side,5.98,-16,6.3,8.64,.77,.16)
    body.box(iron,11.84*side,1.89,-15.58,4.95,.41,.75,.081)
    for (let i=0;i<9;i++) body.box(ochre,(9.88+i*.49)*side,1.9,-15.16,.23,.36,.09,0,.45*side)
    body.box(oxide,9.97*side,5.12,-15.54,1.11,10.18,.23)
    body.box(carbon,8.53*side,5.1,-15.72,1.18,10.66,1.45,.23)
    for (let k=0;k<9;k++) {
      body.box(ochre,8.53*side,.75+k*1.12,-14.94,.73,.326,.095,0,-side*.59)
    }
    body.drum(iron,side*12.95,7.61,-14.24,.573,4.71,half)
    for (const y of [2.2,4.2,6.2,8.2]) {
      body.box(iron,side*10.99,y,-15.43,1.89,.37,.57)
      body.box(cream,side*10.99,y,-15.104,1.5,.126,.14)
    }
    // Deep ribs, plumbing, warning lights and service grilles inside the bay.
    for (let k=0;k<7;k++) {
      const z = GATE - .42 - k*2.78
      body.box(carbon,7.82*side,4.96,z,.76,10,.51,.14)
      body.box(edge,7.42*side,5,z,.12,9.74,.24)
      body.box(panel,6.55*side,8.2,z,.56,4,.53,0,.76*side)
      body.box(dark,7.788*side,3.48,z-1.34,.181,3.01,1.81)
      for (let j=0;j<10;j++) body.box(0x76695d,7.662*side,2.27+j*.267,z-1.34,.136,.091,1.62)
      body.box(iron,6.96*side,6.16,z,.81,.46,.72)
      light.box(pale,6.8*side,5.9,z,.82,.093,.61)
      light.box(amber,7.32*side,1.14,z,.16,1.56,.24)
      inside.box(ochre,side*6.45,.026,z,.12,.044,2.53)
      inside.box(cream,side*6.14,.024,z,.06,.038,1.94)
    }
    for (const y of [.47,.82,5.46]) body.drum(oxide,7.32*side,y,-25,.14,18,half)
    body.box(carbon,4.06*side,4.62,-33.88,7.4,9.6,.6)
    for (let j=0;j<6;j++) {
      const px = (2.41+j*.84)*side
      body.drum(j%2 ? iron : panel,px,4.6,-33.25,.262,9.31)
      for (const y of [1,2,6,8]) body.drum(dark,px,y,-33.25,.313,.12)
    }
    for (let i=0;i<4;i++) {
      body.box(iron,side*4,3.71+i*1.25,-32.27,6.84,.32,.49)
      light.box(amber,side*4,3.71+i*1.25,-31.98,4.66,.06,.076)
    }
  }
  for (let i=0;i<7;i++) {
    const z = -16.4-i*2.78
    body.box(iron,0,9.37,z,15.4,.47,.52)
    for (const x of [-4,0,4]) light.box(pale,x,9.08,z,2.27,.09,.31)
    for (const x of [-2.6,-2.2,2.2,2.6]) body.drum(iron,x,8.74,-25,.134,18,half)
  }
  body.box(dark,0,10.36,-15,16.6,2.22,2.8,.23)
  for (let j=-6;j<=6;j++) {
    body.box(ochre,j*1.05,10.69,-13.56,.46,1.1,.171,0,-.51)
    light.box(pale,j*.92,9.73,-13.59,.76,.148,.11)
  }
  body.box(dark,0,14.19,-12.71,11.13,2.86,.65,.2)
  for (let j=-4;j<=4;j++) {
    body.box(iron,j*1.14,14.16,-12.22,.965,2.41,.43,.062)
    light.box(amber,j*1.14,14.2,-11.97,.2,1.749,.22)
  }
  // Recessed guide rails at sand level leave the central lane burrowable.
  for (const side of [-1,1]) {
    for (const x of [2.32, 3.86]) {
      inside.box(iron, side*x, .007, -25, .145, .015, 17.55)
      inside.box(edge, side*x, .019, -25, .042, .017, 17.55)
    }
    for (let j=0; j<18; j++) {
      const z = -16.68 - j*.956
      inside.box(carbon, side*5.78, .012, z, .46, .023, .775)
      for (let i=0;i<5;i++) inside.box(iron, side*5.78, .029, z-.315+i*.15, .44, .016, .065)
    }
    for (let j=0;j<5;j++) {
      inside.box(ochre, side*(1.2 + j*.29), .023, -27.88, .13, .02, .48)
      inside.box(ochre, side*(1.2 + j*.29), .023, -32.12, .13, .02, .48)
    }
  }
  root.add(body.bake(metal),light.bake(lit),inside.bake(metal))
  return root
}

// Recessed augers sit between the tracks and the service corridor. Stagger
// the cutters along the axle so the two drums sweep sand outwards.
function intake(metal: Material, side: number) {
  const drum = new Assembly()
  drum.drum(carbon, 0, 0, 0, .72, 4.67, 0, half)
  for (let j = -5; j <= 5; ++j) {
    const x = j * .412
    drum.drum(iron, x, 0, 0, .84, .195, 0, half)
    for (let i = 0; i < 7; ++i) {
      const a = i * 2 * Math.PI / 7 + side * j * .32
      drum.add(new BoxGeometry(.34, .22, .19), j % 4 ? edge : ochre, x, .86*Math.cos(a), .86*Math.sin(a), a+.34)
    }
  }
  const reel = drum.bake(metal)
  reel.position.set(side * 11.87, .57, -15.81)
  return reel
}

function shutter(metal: Material) {
  const door = new Assembly()
  for (let i=0;i<11;i++) {
    door.box(i%2 ? panel : iron,0,.471+i*.869,-15.92,15.81,.852,.643,.073)
    for (const side of [-1,1]) {
      door.box(oxide,side*(2.39+i*.29),.49+i*.869,-15.56,.8,.85,.09,0,-.32*side)
    }
  }
  door.box(dark,0,.42,-15.63,15.81,.77,.96)
  return door.bake(metal)
}

function conduit(metal: Material, x: number, z: number) {
  const assembly = new Assembly()
  assembly.drum(dark, 0, 1.35, 0, .33, 2.65)
  for (const y of [.19, .44, 2.13, 2.4, 3.02]) {
    assembly.drum(iron, 0, y, 0, .57, .24)
    assembly.drum(ochre, 0, y + .15, 0, .51, .06)
  }
  for (let i = 0; i < 9; ++i) {
    const a = 2 * Math.PI * i / 9
    assembly.drum(carbon, .48 * Math.cos(a), 1.31, .48 * Math.sin(a), .03, 1.7)
  }
  for (const dz of [-.31, 0, .31]) {
    assembly.drum(oxide, 0, 5.86, dz, .125, 6.22)
    for (const y of [3.8, 4.7, 6.2, 7.9]) assembly.drum(iron, 0, y, dz, .156, .1)
  }
  const column = assembly.bake(metal)
  column.position.set(x, 0, z)
  const tube = new Mesh(new CylinderGeometry(.435, .435, 1.56, 28), new MeshBasicMaterial({ color: 0xffab22 }))
  tube.position.y = 1.32
  column.add(tube)
  return { column, tube }
}

function dynamo(metal: Material) {
  const mast = new Assembly()
  for (const [y,r,h] of [[.21,1.23,.42],[.52,1.16,.31],[1.51,.832,1.99],[3,1.13,1],[5.4,.874,4.3],[8.32,1.2,1.432]]) {
    mast.drum(iron,0,y,0,r,h)
  }
  for (let j=0;j<24;j++) mast.drum(j%5 ? edge : dark,0,3.56+j*.209,0,1.048,.112)
  for (const y of [.61,.77,1.96,2.11,2.3]) mast.drum(carbon,0,y,0,1.23,.116)
  for (let i=0;i<12;i++) {
    const a = Math.PI*i/6
    mast.drum(oxide,1.12*Math.cos(a),1.44,1.12*Math.sin(a),.048,1.08)
    mast.drum(ochre,1.04*Math.cos(a),5.75,1.04*Math.sin(a),.064,5.94)
  }
  const cage = mast.bake(metal)
  const rod = new Mesh(new CylinderGeometry(.97,.97,1.31,32),new MeshBasicMaterial({color: 0xff9123}))
  rod.position.y = 1.36
  cage.position.z = HEART.z
  cage.add(rod)
  return { cage, rod }
}

function barrier() {
  const skin = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { time:{value:0}, fade:{value:1}, locus:{value:0} },
    vertexShader: 'varying vec2 at; void main(){at=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `
      varying vec2 at; uniform float time,fade,locus;
      void main(){
        vec2 center = at-vec2(locus,-2.);
        float wave=length(center);
        float d=length(at/vec2(32.,17.));
        vec2 tile = at * 1.21;
        vec2 s=vec2(1.,1.732);
        vec2 a=mod(tile,s)-s*.5, b=mod(tile+s*.5,s)-s*.5;
        vec2 cell=abs(dot(a,a)<dot(b,b)?a:b);
        float hex=1.-smoothstep(.012,.039,.5-max(dot(cell,vec2(.5,.866)),cell.x));
        float rim=1.-smoothstep(.0,.07,abs(d-.971));
        float pulse=pow(max(0.,cos(1.85*wave-time*2.3)),9.);
        float split=wave-(1.-fade)*55.;
        float edge=(1.-step(.9999,fade))*(1.-smoothstep(.0,2.4,abs(split)));
        float alpha=(.047+hex*.105+rim*.55+pulse*.093+edge*.88)*smoothstep(-.2,.4,split);
        gl_FragColor=vec4(mix(vec3(.33,.79,1.),vec3(.98,.97,.9),edge),alpha*(1.-smoothstep(.97,1.,d)));
      }
    `,
  })
  const film = new Mesh(new PlaneGeometry(65,35),skin)
  film.position.set(0,10.5,-12.88)
  return film
}

function emitter(metal: Material) {
  const frame = new Assembly()
  for (const [r, w] of [[2.67,.238],[2.32,.1],[1.67,.21],[1,.27]]) {
    frame.add(new TorusGeometry(r,w,8,48),r>2?iron:ochre,0,0,0)
  }
  for (let i=0;i<12;i++) frame.add(new BoxGeometry(.167,5.46,.21),carbon,0,0,-.11,0,Math.PI*i/12)
  const casing = frame.bake(metal)
  const light = new MeshBasicMaterial({color: 0xff8a26})
  for (const r of [2.52,1.39]) casing.add(new Mesh(new TorusGeometry(r,.078,7,48),light))
  const bull = new Mesh(new CylinderGeometry(.76,.76,.56,24),light)
  bull.rotation.x = half
  casing.add(bull)
  const lamp = new PointLight(0xff9954,21,5)
  lamp.position.z = 1.6
  casing.add(lamp)
  return { casing, lamp, light }
}

export function extractor(metal: MeshStandardMaterial) {
  const lit = new MeshBasicMaterial({vertexColors: true})
  const shell = hull(metal,lit)
  const mills = [-1, 1].map(side => intake(metal, side))
  shell.add(...mills)
  const gate = shutter(metal)
  const veil = barrier()
  const { cage, rod } = dynamo(metal)
  const feeds = FEEDS.map(({ x, z }) => conduit(metal, x, z))
  shell.add(...feeds.map(f => f.column))
  const well = new PointLight(0xff8234,36,9,1.7)
  well.position.set(0,2.83,HEART.z+1.81)
  const doorLamp = new PointLight(0xffbe77,57,15,1.55)
  doorLamp.position.set(0,6.4,-18.3)
  const system = systems.map(key=>{
    const node = emitter(metal)
    const { x, y, z } = PYLONS[key]
    node.casing.position.set(x,y,z)
    shell.add(node.casing)
    return node
  })
  shell.add(veil,gate,well,doorLamp,cage)
  const dim = new Color(0x341c0a), hot = new Color(0xff9d44)
  return {
    shell,
    draw(h: Harvest, t: number, collapse: number, reduced: boolean) {
      const stop = h.phase === 'escape'
      // Preserve angular continuity when the core trips.
      const runningTime = stop ? t - collapse - (RUNOUT - h.remaining) : t
      for (const drum of mills) drum.rotation.x = runningTime * 1.31
      gate.position.y = 10.48*gateOpen(h,t)
      const since = t-h.brokenAt
      veil.visible = !h.disabled || since < .93
      veil.material.uniforms.time.value = t
      veil.material.uniforms.fade.value = h.disabled ? 1-smooth(since/.93) : 1
      veil.material.uniforms.locus.value = h.disabled ? PYLONS[h.disabled].x : 0
      for (const [i,node] of system.entries()) {
        node.light.color.copy(h.disabled ? dim : hot)
        node.lamp.intensity = h.disabled ? 0 : 19 + 7*Math.sin(5*t)
        node.casing.rotation.z = t * (i ? .56 : -.56)
        node.casing.visible = systems[i] !== h.disabled
      }
      const alarm = h.phase === 'escape'
      feeds.forEach(({ tube }, i) => {
        tube.visible = !h.openedBy && !h.feeds.includes(i)
        tube.material.color.setRGB(2, .34 + .18 * Math.sin(5 * t), .022)
      })
      rod.material.color.setHex(alarm ? 0x3b2619 : h.openedBy ? 0xffab2b : 0x487daf)
      well.color.setHex(alarm ? 0xff3623 : h.openedBy ? 0xff9034 : 0x6fb8ff)
      well.intensity = alarm ? 66+(reduced ? 0 : 38*Math.sin(t*7)) : 41 + 4*Math.cos(t*6)
      doorLamp.color.setHex(alarm ? 0xff341c : 0xffd290)
      doorLamp.intensity = alarm ? 94+(reduced ? 0 : 57*Math.cos(t*7)) : 54
      shell.position.y = -11.4*smooth((collapse-.25)/2.95)
      shell.rotation.z = -.1*smooth(collapse/3.21)
    },
  }
}
