import * as T from 'three'
import { Assembly, weatheredMetal } from '../play/caravan.ts'
import { BACK, FRONT, GATE, HALL, REAR, THRONE, TOWER, WIDTH } from '../command.ts'
import { sequence } from './field.ts'

const graphite = 0x343330, bronze = 0x897254, brass = 0xd8ad67, iron = 0x4a4946
const night = 0x161512, stone = 0x72624d, garnet = 0x61180c, daylight = 0xffe3aa
const half = Math.PI / 2
const sides = [-1, 1]

function exterior(frame: Assembly, lights: Assembly) {
  const random = sequence(122)
  const axis = (FRONT + REAR) / 2
  // Retaining walls surround a continuous nave. Successive ledges project
  // from the foundation and become a steep fluted spire above the parapet.
  for (const sign of sides) {
    frame.box(iron, sign * (HALL+WIDTH) / 2, 5.5, axis, WIDTH-HALL,11, FRONT-REAR)
    frame.box(graphite, sign * (GATE+HALL)/2, 6.5, FRONT-4, HALL-GATE,13,8)
    for (let i = 0; i < 12; ++i) {
      const x = sign * (GATE + 1.5 + i * 2.66)
      frame.box(i%4 ? iron : stone,x,2.84,FRONT+.09,2.49,5.86,.4)
      frame.box(graphite,x,2.4,FRONT+.32,2.17,3.4,.15)
      for (let k=0; k<8; k++) frame.box(bronze,x,.96+k*.402,FRONT+.4,2.1,.085,.084)
    }
    for (let i=0; i<17; i++) {
      const y=.48+i*.855
      const edge=WIDTH-i*.57
      const depth=Math.max(.8,7-i*.32)
      const x=sign*(edge+GATE)/2
      frame.box(i%4 ? iron : graphite,x,y,FRONT-depth/2,edge-GATE,.737,depth+.79)
      frame.box(i%4 ? 0x837a68 : 0xd8bc8d,x,y+.28,FRONT+.456,edge-GATE,.095,.21)
      for (let k=0; k<7; k++) {
        const mx=sign*(GATE+(k+.5)*(edge-GATE)/7)
        frame.box(0x272827,mx,y,FRONT+.412,.062,.64,.11)
        if (random() < .32) lights.box(daylight,mx+.72,y+.07,FRONT+.45,.38,.079,.063)
      }
    }
    // Reinforcing ribs separate the central passage from the lower fans.
    for (let j=0; j<5; j++) {
      const x=sign*(GATE+.54+j*.61)
      frame.box(j%2 ? bronze : graphite,x,7.22,FRONT+.36,.546,14.6,1.19)
      frame.box(j%2 ? brass : iron,x,7.22,FRONT+1,.073,14.3,.108)
    }
    for (let k=0; k<22; k++) {
      const z=REAR+1.5+k*3.35
      frame.box(k%4 ? graphite : bronze,sign*WIDTH,5.25,z,.82,10.59,3.2)
      frame.box(iron,sign*(WIDTH+.48),4.43,z,.25,8.81,2.8)
    }
    for (let i=0; i<4; i++) {
      const z=FRONT-1-i*2
      frame.box(iron,sign*(GATE+.17),6.55,z,.61,13.42,.81)
      lights.box(daylight,sign*(GATE-.146),7,z,.05,11,.111)
    }
  }
  frame.box(iron,0,7,(REAR+BACK)/2,2*HALL,14,BACK-REAR)
  for (let i=-13; i<=13; i++) {
    const x=3.31*i
    const h=10.61+3.21*(1-Math.abs(i)/13)
    frame.box(i%5 ? graphite : stone,x,h/2,REAR,3.09,h,.67)
    frame.box(night,x,h/2,REAR-.34,2.54,h-2,.17)
    for(let j=0;j<12;j++) {
      frame.box(iron,x,1.62+j*.636,REAR-.466,2.55,.43,.14)
    }
    frame.box(i%3 ? bronze : brass,x,h-.8,REAR-.44,2.97,.11,.19)
  }
  frame.box(night,0,14.21,FRONT-4,2*GATE+1,3.1,8.44,.16)
  for (let i=0; i<19; i++) {
    const x=i-9
    frame.box(iron,x,14.01,FRONT+.23,.85,2.76,.62)
    lights.box(daylight,x,13.8,FRONT+.55,.091,1.63,.066)
  }
  for (let i=0; i<25; i++) {
    const y=11.31+i*.766
    const w=WIDTH-i*1.52, d=36-i*1.03, cz=axis+i*.41
    const skin=i%5 ? 0x5b5c56 : 0x918675
    if (i<6) {
      for (const sign of sides) frame.box(skin,sign*(w+HALL)*.5,y,cz,w-HALL,.78,d*2)
      frame.box(iron,0,y,BACK-2,2*HALL,.78,4)
    } else {
      frame.box(graphite,0,y,cz,w*2,.784,d*2)
      frame.box(skin,0,y+.13,cz,w*2+1.55,.477,d*2+1.64)
      frame.box(i%4 ? 0x9d957f : brass,0,y+.33,cz,w*2+1.6,.08,d*2+1.77)
    }
    for (const sign of sides) {
      for (let j=0; j<7; j++) {
        const x=sign*((j+.5)/7)*w
        if (i<6 && Math.abs(x)<HALL) continue
        frame.box(iron,x,y,cz+d+.82,.16,.72,.24)
        if (random()>.69) lights.box(daylight,x+.21,y+.09,cz+d+.9,.38,.13,.09)
      }
      frame.box(iron,sign*(w+.35),y,cz,.42,.769,d*2)
    }
  }
  for (let k=-2; k<=2; k++) {
    const x=k*3.65
    frame.add(new T.BoxGeometry(1.1,16.2,1.79),k%2 ? 0x73818a : graphite,x,23.35,-30.28,-.681)
    frame.add(new T.BoxGeometry(.104,16.24,1.79),brass,x+.122,23.35,-30.13,-.681)
  }
  // Bright segmented specular lips along the stair breaks and raised glyphs
  // on the forward bracing make a distant silhouette legible at ground level.
  for(const sign of sides) {
    for(let row=0; row<12; row++) {
      const x=sign*(40.46-row*1.47)
      frame.box(graphite,x,.68+row*1.09,FRONT+.42,2.06,1.53,.62,0,-sign*.46)
      frame.box(0xb9afa1,x,.89+row*1.09,FRONT+.748,1.76,.19,.18,0,-sign*.46)
    }
    for(let j=0;j<6;j++) {
      const x=sign*(3.95+1.01*j)
      doorTrim(frame,x,j)
    }
  }
  frame.box(iron,0,29.7,TOWER.z,17.54,2,17,.39)
  for (let j=0;j<3;j++) {
    frame.drum(j%2 ? graphite : bronze,0,30.8+j*.36,TOWER.z,8.44-j*.37,.35)
  }
}

function doorTrim(frame: Assembly, x:number, j:number) {
  frame.box(0x898377,x,14.47,FRONT+.716,.298,2.17-j*.19,.174)
}

function banners(frame: Assembly, x: number, z: number) {
  frame.box(garnet, x,9.51,z,3.64,11.53,.114)
  for (const sign of sides) {
    frame.box(0x40130e,x+1.54*sign,9.51,z+.076,.243,11.54,.077)
    frame.box(brass,x+1.511*sign,9.5,z+.152,.036,11.4,.04)
    for (let j=0; j<3; j++) {
      frame.box(brass,x+.68*sign,11-j*.52,z+.104,1.39,.206,.088,0,sign*.63)
    }
  }
  frame.box(brass,x,9.41,z+.115,.168,4.71,.09)
  frame.box(brass,x,12.11,z+.132,.489,.489,.095,0,.785)
  frame.box(brass,x,4.11,z+.088,3.66,.054,.077)
  frame.box(bronze,x,15.24,z,3.89,.203,.24)
}

function chamber(frame: Assembly, lamps: Assembly) {
  const cz = THRONE.z - 2.92
  // Clipped piers and setback light wells keep the hall floor open. Aim the
  // shafts down the dais while leaving the silhouettes dark against them.
  for (const side of sides) {
    for (let k=0; k<8; k++) {
      const z=-30.82-7.01*k
      frame.box(0x1b1b18,side*(HALL-.08),7.84,z,.21,16.2,6.93)
      lamps.box(daylight,side*(HALL-.28),9.11,z,.17,10.76,.883)
      for (let j=-3;j<=3;j++) {
        frame.box(night,side*(HALL-.46),9.07,z+j*.646,.28,12.69,.118)
      }
      frame.box(0x251e18,side*(HALL-.44),1.47,z,.87,3,7)
      frame.box(0x7e6c54,side*(HALL-1.5),8.46,z+3,.944,14.97,1.12,0,side*.179)
      frame.box(0x252421,side*(HALL-1.72),8.46,z+3.31,.518,15.3,.813,0,side*.179)
      frame.box(brass,side*(HALL-1.78),8.52,z+3.76,.086,15.24,.077,0,side*.179)
      frame.box(iron,side*14.28,14.26,z+3,16.72,.89,1.02,0,-side*.165)
      lamps.box(daylight,side*14.26,13.75,z+3,16.71,.065,.26,0,-side*.165)
      if (k>0 && k%2) banners(frame,side*20.8,z+3.85)
    }
    for (let k=0;k<8;k++) {
      const x=side*(4.6+2.61*k)
      frame.box(graphite,x,7.83,BACK+.43,2.45,15.71,.79)
      lamps.box(daylight,x,9.21,BACK+.98,.226,11.15,.267)
      frame.box(bronze,x+.71,7.93,BACK+1.13,.097,15.7,.34)
    }
    banners(frame,side*8.29,BACK+1.82)
    for (let k=0; k<5; k++) frame.box(iron,side*(4+k*1.14),14.37,-55,.56,.6,54)
    // Flush inlaid bands, no raised geometry where soldiers cross the aisle.
    for (const x of [3.68,3.94,4.19,9.2,17.9]) frame.box(brass,side*x,.025,-54,.066,.014,51)
    for (let j=0; j<23; j++) {
      const z=-28-j*2.32
      frame.box(0x252421,side*14,.022,z,19.44,.009,.028)
      frame.box(bronze,side*4.11,.035,z,.234,.012,.234,0,.786)
    }
    frame.box(0x5a4c40,side*1.91,1.06,cz,.56,2.19,.78,.093)
    frame.box(brass,side*1.91,2.26,cz,.638,.16,.826,.039)
    for (let i=0;i<7;i++) {
      frame.box(i%2 ? bronze : brass,side*(.33+i*.3),2.89,cz-.72,.247,5.32-i*.3,.43,0,-side*.168)
    }
  }
  for (let j=0;j<9;j++) frame.box(graphite,0,15.59,-28-j*6.69,45,1.43,.88)
  frame.box(0x241c16,0,7.7,BACK+.18,8.9,15.8,.44)
  frame.box(night,0,.43,cz,3.7,.86,2.31,.07)
  frame.box(garnet,0,.92,cz,3.45,.24,1.87,.089)
  frame.box(0x2b2720,0,2.32,cz-.87,3.79,3.91,.65,.119)
  for (let i=0;i<46;i++) {
    const a=2*Math.PI*i/46
    const r=5.4
    frame.box(i%2 ? brass : bronze,Math.sin(a)*r,8.21+Math.cos(a)*r,BACK+1.54,
      .188,i%2 ? 2.64 : 1.57,.39,0,-a)
  }
  lamps.drum(daylight,0,8.21,BACK+1,4.77,.583,half)
  frame.drum(bronze,0,8.21,BACK+1.47,3.92,.408,half)
  for (let i=0;i<6;i++) {
    frame.add(new T.TorusGeometry(3.84-i*.29,.077,6,64),i%2 ? brass : graphite,0,8.21,BACK+1.87)
  }
}

function lightShafts() {
  const vertices: number[] = []
  for (const sign of sides) {
    for (const z of [-37.83, -51.85, -65.87, -79.89]) {
      const start = [23.51*sign, 14,-.22+z]
      const finish = [23.51*sign, 14,.22+z]
      const low = [-7.23*sign, .22, z-1.86]
      const high = [-7.23*sign,.22, z+3.73]
      vertices.push(...start,...finish,...low,...finish,...high,...low)
    }
  }
  const geo = new T.BufferGeometry()
  const weights:number[]=[]
  for(let j=0;j<8;j++) weights.push(0,1,1,1,0,0,1,1,1,0,0,0)
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(weights,2))
  const mat = new T.ShaderMaterial({
    blending:T.AdditiveBlending,side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      void main(){
        float width=abs(coord.x-.5);
        float a=pow(1.-smoothstep(.035,.5,width),1.6)*coord.y*coord.y;
        gl_FragColor=vec4(1.,.62,.23,.32*a);
      }`,
  })
  return new T.Mesh(geo, mat)
}

function stoneFloor(metal: T.MeshStandardMaterial) {
  const mat=metal.clone()
  mat.color.setHex(0x302a26)
  mat.vertexColors=false
  mat.roughness=.63
  mat.metalness=.14
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 floorUV;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloorUV=position.xy;')
    s.fragmentShader='varying vec2 floorUV;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 tile=abs(fract(floorUV*vec2(.22,.31))-.5);
      float gap=1.-.37*smoothstep(.49,.5,max(tile.x,tile.y));
      float edge=1.-smoothstep(14.,24.,abs(floorUV.x));
      float shaft=pow(abs(cos((floorUV.y+floorUV.x*.43)*.28)),12.);
      float source=pow(max(0.,cos((floorUV.y+.8)*.17)),7.);
      float glint=pow(max(0.,cos((floorUV.x-floorUV.y*.49)*.75)),28.);
      float mirror=exp(-.115*abs(floorUV.x))*exp(-.064*abs(floorUV.y-22.));
      outgoingLight=gap*(outgoingLight*(.128+.28*edge)+vec3(.43,.281,.157)*(shaft*edge*.37+mirror*.74+source*glint*.59));
      #include <opaque_fragment>`)
  }
  const geo=new T.PlaneGeometry(HALL*2,56)
  const uv=geo.getAttribute('uv')
  for(let i=0; i<uv.count; i++) uv.setXY(i,uv.getX(i)*10,uv.getY(i)*12)
  const floor=new T.Mesh(geo,mat)
  floor.position.set(0,.014,-56)
  floor.rotation.x=-half
  floor.receiveShadow=true
  return floor
}

export function palace(metal: T.MeshStandardMaterial) {
  const root=new T.Group()
  const frame=new Assembly(), lamps=new Assembly(), door=new Assembly(), inside=new Assembly()
  exterior(frame,lamps)
  chamber(inside,lamps)
  const structure=frame.bake(metal)
  const trim=weatheredMetal()
  trim.color.setHex(0xb0a08a)
  trim.roughness=.547
  trim.metalness=.47
  const inner=inside.bake(trim)
  const bright=lamps.bake(new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(2.8,2.47,1.87)}))
  bright.castShadow=bright.receiveShadow=false
  for(let i=-10;i<=10;i++){
    const x=i*1.032
    door.box(i%2 ? iron : graphite,x,6.44,FRONT,1.038,12.88,.57)
    door.box(i%3 ? bronze : brass,x,6.44,FRONT+.306,.053,12.78,.077)
    door.box(night,x,10.53,FRONT+.38,.644,1.95,.183)
  }
  const gate=door.bake(metal)
  const sunWell=new T.PointLight(0xffc578,245,31,1.73)
  sunWell.position.set(-.4,8.83,-71)
  const rim=new T.PointLight(0xffcd89,151,39,1.74)
  rim.position.set(4.5,11,-43)
  root.add(structure,inner,bright,gate,stoneFloor(trim),lightShafts(),sunWell,rim)
  return {root,gate}
}
