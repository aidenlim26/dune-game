import * as THREE from 'three'
import { sequence } from './field.ts'
import { type FoundryAir, air } from './foundry-surfaces.ts'
import { flues } from './foundry-city.ts'
import { output } from './materials.ts'

export function eclipse(uniforms:FoundryAir) {
  const mat = new THREE.ShaderMaterial({
    name:'Whiteout over the quench',
    side:THREE.BackSide, depthWrite:false, uniforms,
    vertexShader: /* glsl */`
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec3 ray;
      void main() {
        vec3 dir = normalize(ray);
        float h = max(0.,dir.y);
        // The dark image of the star hangs below its light in the ash.
        // Keep its azimuth fixed in the world, even when the camera rolls.
        vec3 disc = normalize(vec3(sun.x,sun.y*.713,sun.z));
        // Compensate the lens stretch near a wide frame's upper corner.
        vec3 v = mat3(viewMatrix)*dir;
        vec3 centre = mat3(viewMatrix)*disc;
        float angle = length(dir-disc);
        float projected = length(v.xy*(centre.z/min(v.z,-.001))-centre.xy);
        float r = mix(projected,angle,smoothstep(.055,.12,angle));
        float spread = max(dot(dir,disc),0.);
        vec2 plane = dir.xz / (.22+h);
        vec4 ice = texture2D(noiseTex, plane * vec2(.139,.472) + vec2(.0007*t,.0));
        vec2 wind = plane*vec2(.254,.857) + vec2(.0011*t, .126*ice.g);
        vec4 veil = texture2D(noiseTex,wind+.091*ice.rg);
        float cirrus = .51*ice.g + .19*ice.a + .30*veil.r;
        if (level > .5) {
          cirrus += .24*(texture2D(noiseTex,wind*1.92+.12*veil.gr).r-.5);
        }
        float cloud = smoothstep(.28,.76,cirrus)*smoothstep(.025,.32,h);
        float sky = .39 + 1.15*exp(-2.25*h) + .23*spread;
        sky += 1.04*cloud + .43*pow(spread,8.);
        // The ash swallows light along the limb but leaves a silver edge.
        sky *= 1.-.63*exp(-29.*max(r-.043,0.));
        float edge = max(.00067,.57*fwidth(r));
        float eclipse = smoothstep(.0425-edge,.0425+edge,r);
        // A narrow white corona above the inky edge.
        sky += 1.65 * exp(-500.*abs(r-.0432));
        sky = mix(.0012 + .0021*ice.g,sky,eclipse);
        gl_FragColor = vec4(vec3(sky),1.);
        ${output}
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2,2,2),mat)
  mesh.name = 'Black sun'
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return mesh
}

/** A ribbon rises vertically from each flue before the crosswind catches
 * it. Flow moves along the strip as it widens. No particle simulation. */
export function exhaust(uniforms:FoundryAir) {
  const xyz:number[] = [], attrs:number[] = [], faces:number[] = []
  const n = 25
  for (const [x,z,base,r,h] of flues) {
    if (!h) continue
    const first = xyz.length/3
    const seed = (x+z)*.143
    for (let i=0; i<=n; i++) {
      const v=i/n
      const bend = h*v*v*(.64+.17*Math.sin(seed))
      for (const u of [-1,1]) {
        xyz.push(x-bend, base+v*h-.27, z+.41*bend)
        attrs.push(u,v,seed,r*.94 + v*h*.48)
      }
      if (i<n) {
        const k=first+i*2
        faces.push(k,k+1,k+2,k+2,k+1,k+3)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
  g.setAttribute('trail',new THREE.Float32BufferAttribute(attrs,4))
  g.setIndex(faces)
  const mat = new THREE.ShaderMaterial({
    name:'Soot and steam',
    transparent:true, depthWrite:false, uniforms,
    vertexShader: /* glsl */`
      uniform float t;
      attribute vec4 trail;
      varying vec3 pos, coord;
      void main() {
        coord = trail.xyz;
        float v = coord.y;
        float phase = coord.z;
        vec3 right = normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
        float curl = .87*sin(phase+v*16.-t*.69) + .38*cos(phase+v*27.-t*1.5);
        pos = position + right*(trail.x*trail.w + curl*v);
        gl_Position = projectionMatrix * viewMatrix * vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec3 pos, coord;
      void main() {
        vec2 uv = coord.xy;
        float phase = coord.z;
        vec2 p = uv * vec2(.157,.74) + vec2(.014,-.054)*t + phase;
        vec4 broad = texture2D(noiseTex,p);
        vec4 rolls = texture2D(noiseTex,2.13*p + .19*broad.gr + vec2(.0,.016)*t);
        float detail = .5;
        if (level > .5) detail = texture2D(noiseTex,p*5.1 + .21*rolls.gr + t*.017).r;
        float soot = .43*broad.r + .16*broad.g + .23*rolls.r + .18*detail;
        float x = uv.x + (.98*(broad.g-.5)+.65*(rolls.r-.5))*smoothstep(0.,.21,uv.y);
        float body = soot + .27*(1.-smoothstep(.02,.29,uv.y)) - .55*abs(x);
        float alpha = smoothstep(.068,.47,body)*(1.-smoothstep(.29,1.,uv.y));
        alpha *= 1.-smoothstep(.71,1.,abs(uv.x));
        float shade = .005 + .072*(1.-soot) + .43*pow(1.-alpha,2.);
        gl_FragColor = vec4(vec3(aerosol(shade,pos)),.95*alpha);
        ${output}
      }
    `,
  })
  const mesh = new THREE.Mesh(g,mat)
  mesh.name = 'Flue gas'
  mesh.frustumCulled = false
  return mesh
}

/** Short translucent ash banks between the troops and the works. The use
 * of camera-facing planes avoids an extra full-frame fog pass. */
export function ashBanks(uniforms:FoundryAir) {
  const random = sequence(45)
  const xyz:number[] = [], attrs:number[] = [], faces:number[] = []
  for (let i=0; i<38; i++) {
    const a = i*2.39996
    const r = 42+random()*24
    const y = 3+random()*3
    const width=12+random()*17, height=2.7+random()*3
    for (let j=0; j<4; j++) {
      xyz.push(r*Math.sin(a),y,r*Math.cos(a))
      attrs.push(j%2 ? width : -width,j<2 ? -height : height,i*.37)
    }
    const k = 4*i
    faces.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
  g.setAttribute('veil',new THREE.Float32BufferAttribute(attrs,3))
  g.setIndex(faces)
  const mat = new THREE.ShaderMaterial({
    name:'Low ash',
    uniforms, transparent:true, depthWrite:false,
    vertexShader: /* glsl */`
      attribute vec3 veil;
      varying vec3 pos, coords;
      void main() {
        coords = vec3(sign(veil.xy),veil.z);
        vec3 right = normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
        pos = position + right*veil.x + vec3(0.,veil.y,0.);
        gl_Position = projectionMatrix * viewMatrix * vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec3 pos, coords;
      void main() {
        float edge = max(0.,1.-dot(coords.xy,coords.xy));
        vec2 samplePoint = (pos.xz + t*vec2(.83,-.34))*.025 + coords.z;
        samplePoint.y += pos.y*.031;
        vec4 n = texture2D(noiseTex,samplePoint);
        float ash = smoothstep(.26,.77,n.r*.48+n.g*.52);
        float grey = .85+.41*max(dot(normalize(pos-cameraPosition),sun),0.);
        gl_FragColor = vec4(vec3(grey),edge*edge*ash*.24);
        ${output}
      }
    `,
  })
  const mesh = new THREE.Mesh(g,mat)
  mesh.name = 'Ash banks'
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  return mesh
}
