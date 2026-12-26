import * as THREE from 'three'
import { RADIUS } from '../shared.ts'
import { groundGeometry, ramp } from './field.ts'
import { output, shadowFragment, shadowVertex } from './materials.ts'
import { air, cloud, coastX, coastZ, type TideUniforms } from './tide-air.ts'

// The army and actor feet use the same sampled floor in every biome. The
// shingle drops away only on the far side of every background formation.
function beach() {
  const g = groundGeometry()
  const p = g.getAttribute('position')
  const coast = new Float32Array(p.count)
  const ix = g.getIndex()!
  const faces: number[] = []
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    const v = x*coastX+z*coastZ
    const grade = ramp(55,63,v)
    p.setY(i,p.getY(i)*(1-grade)-grade*5)
    coast[i] = Math.hypot(x,z)
  }
  // Keep the full near fan. Once behind the ridge or under the swell, the
  // remaining desert geometry would only add invisible triangles.
  for (let j=0; j<ix.count; j+=3) {
    const a = ix.getX(j), b = ix.getX(j+1), c = ix.getX(j+2)
    if (coast[a] > 84 && coast[b] > 84 && coast[c] > 84) continue
    if (p.getY(a) < -4 && p.getY(b) < -4 && p.getY(c) < -4) continue
    faces.push(a,b,c)
  }
  g.setIndex(faces)
  g.computeVertexNormals()
  const n = g.getAttribute('normal')
  for (let i=0; i<p.count; i++) if (coast[i] <= RADIUS+.01) n.setXYZ(i,0,1,0)
  return g
}

export function strand(uniforms: TideUniforms, profile: THREE.DataTexture) {
  const material = new THREE.ShaderMaterial({
    name: 'Magnetite sand · rain pools',
    lights: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...uniforms,
      skyline: { value: profile }, fighters: { value: null } },
    vertexShader: /* glsl */`
      ${shadowVertex}
      varying vec3 pos, surface;
      varying vec4 projected;
      void main() {
        vec4 worldPosition = modelMatrix*vec4(position,1.);
        vec4 mvPosition = viewMatrix*worldPosition;
        vec3 transformedNormal = normalMatrix*normal;
        surface=normal;
        pos=worldPosition.xyz;
        gl_Position=projectionMatrix*mvPosition;
        projected=gl_Position;
        #include <shadowmap_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      ${shadowFragment}
      ${air}
      ${cloud}
      uniform sampler2D skyline;
      uniform sampler2D fighters;
      varying vec4 projected;
      varying vec3 pos, surface;

      // Two independently seeded layers overlap. Every drop changes location
      // after the last outgoing ring fades, including on a paused camera.
      vec3 ripple(vec2 p, float clock) {
        vec2 cell=floor(p);
        vec3 rng=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
        rng+=dot(rng,rng.yzx+33.33);
        float tick=clock+fract((rng.x+rng.y)*rng.z);
        vec2 center=.5+.346*(fract(rng.xy*(rng.yz+floor(tick)*.147))-.5);
        vec2 offset=fract(p)-center;
        float d=length(offset), age=fract(tick);
        float front=d-.306*age;
        float pulse=smoothstep(-.113,-.033,front)*(1.-smoothstep(-.012,.026,front));
        float envelope=pulse*(1.-age)*smoothstep(.0,.032,d);
        float crest=sin(86.*front);
        return vec3(offset/(d+.0001)*crest,max(0.,crest))*envelope;
      }
      vec2 outline(vec2 dir) {
        return texture2D(skyline,vec2(.5+atan(dir.x,-dir.y)*.159154943,.5)).rg*vec2(1.7,255.);
      }
      vec3 reflection(vec3 ray, float rough) {
        float horizontal=max(length(ray.xz),.001);
        vec2 dir=ray.xz/horizontal;
        vec2 rim=outline(dir);
        // Correct the reflected bearing for the finite distance to the rock.
        vec2 sideways=pos.xz-dir*dot(pos.xz,dir);
        vec2 virtualRay=dir*max(56.,rim.y)+sideways;
        rim=outline(virtualRay);
        float v=ray.y/horizontal;
        float slope=rim.x*max(1.,rim.y)/max(1.,rim.y-dot(dir,pos.xz));
        float sky=smoothstep(slope-rough,slope+rough,v);
        vec3 basalt=vec3(.037,.059,.079)+cloudLight(ray)*clamp(rim.y*.0018,.055,.39);
        return mix(basalt,storm(ray,true),sky);
      }
      void main() {
        vec3 delta=cameraPosition-pos;
        float d=max(.01,length(delta));
        vec3 V=delta/d;
        vec2 xz=pos.xz;
        vec2 st=vec2(dot(xz,along),dot(xz,offshore));
        vec4 swale=texture2D(weather,st*vec2(.049,.107)+.375);
        vec2 shore=st+vec2(.67,.34)*(swale.ar-.5);
        vec4 mineral=texture2D(weather,shore*vec2(.18,.52));
        vec4 gravel=texture2D(noiseTex,st*.583);
        vec4 sand=texture2D(weather,st*.893);
        float close=1.-smoothstep(4.,21.,d);
        float fleck=(sand.b-.5)*close;
        float trough=swale.r+.36*(mineral.r-.5)+.198*(gravel.a-.5)+.031*fleck;
        float pool=smoothstep(.497,.563,trough)*(1.-smoothstep(.05,.26,pos.y));
        float slick=smoothstep(.408,.559,trough)*(.86+.14*pool);
        slick=mix(slick,.33+.66*(trough-.5),smoothstep(12.,27.,d));
        vec2 grain=vec2(gravel.r-.5,gravel.a-.5)+.79*(sand.gb-.5);
        float furrow=sin(34.*st.y+8.9*mineral.a+24.*swale.r)*close;
        vec2 rippleSand=grain*(.19+.14*close)+offshore*furrow*.009;
        vec2 wind=texture2D(weather,shore*vec2(.12,.33)+vec2(.031,-.042)*t).gr-.5;
        vec3 rings=vec3(0.);
        if (fidelity>.5 && close>0. && slick>.09) {
          rings=ripple(xz*1.52,t*1.83);
          if (fidelity>1.5) rings+=ripple(vec2(-xz.y,xz.x)*2.34+.63,t*2.18+8.74);
          rings*=close*smoothstep(.14,.88,pool);
        }
        vec2 slope=mix(rippleSand,wind*.086+grain*.04,pool)+.051*rings.xy;
        vec3 N=normalize(surface+vec3(slope.x,0.,slope.y));
        vec3 R=reflect(-V,N);
        // Cloud bounce and the reflected skylight survive a fighter's shadow.
        // Only the narrow sun lobe loses most of its energy in the penumbra.
        float shadow=getShadowMask();
        float ndv=clamp(dot(N,V),0.,1.);
        float fresnel=.035+.84*pow(1.-ndv,4.);
        float grainLight=clamp(.89+.77*(mineral.g-.5)+1.19*fleck+.66*(gravel.a-.5)+.069*furrow,.18,1.5);
        vec3 bed=mix(vec3(.038,.041,.043),vec3(.006,.008,.01),slick)*grainLight;
        float rippleLine=texture2D(weather,shore*vec2(.034,.185)).g;
        bed*=.87+1.36*(rippleLine-.386);
        bed*=.51+.34*shadow*max(0.,dot(N,sun))*2.;
        vec3 sky=reflection(R,mix(.088,.011,pool));
        float ndh=max(0.,dot(normalize(V+sun),N));
        float spec=pow(ndh,mix(64.,490.,pool));
        float catchLight=.005+slick*.024+pool*.032+fresnel*mix(.032,.64,pool);
        vec3 light=sky*catchLight*mix(.59+.09*pool,1.,shadow);
        // The actor pass mirrors each moving joint across the level floor.
        // Perspective division here keeps the reflected foot under the boot.
        if (fidelity>1.5 && slick>.1 && d<19. && pos.y<.01) {
          vec2 uv=.5+.5*projected.xy/projected.w;
          uv+=slope*vec2(.063,.125)+.0013*vec2(1.,sin(st.y*36.+t));
          vec2 blur=vec2(.00085,.0027)*(1.+.9*(1.-pool));
          vec4 actor=.48*texture2D(fighters,uv)+.26*texture2D(fighters,uv+blur)
            +.26*texture2D(fighters,uv-blur);
          float presence=(.21*slick+.66*pool)*(1.-smoothstep(12.,19.,d));
          light=light*(1.-presence*actor.a)+presence*actor.rgb*(.042+.26*fresnel);
        }
        light+=spec*vec3(.287,.29,.274)*(.19+.81*slick)*mix(.19,1.,shadow);
        light+=vec3(.082,.109,.13)*rings.z*(.62+.38*pool);
        light+=vec3(.0018,.0024,.003)*pool;
        vec3 col=bed+light;
        gl_FragColor=vec4(veil(col,pos),1.);
        ${output}
      }
    `,
  })
  const ground = new THREE.Mesh(beach(),material)
  ground.name = 'Enfeil · flooded strand'
  ground.receiveShadow = true
  return ground
}
