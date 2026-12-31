import * as T from './lib-three.module.js'

export const presets=[
 {name:'自然光',icon:'sun',day:105,lamps:64,kelvin:5100,exposure:100},
 {name:'课堂',icon:'lamp-ceiling',day:64,lamps:105,kelvin:4400,exposure:105},
 {name:'黄昏',icon:'sunset',day:48,lamps:65,kelvin:3150,exposure:97},
 {name:'夜间',icon:'moon',day:3,lamps:87,kelvin:3700,exposure:88}
]
export const settings=({day,lamps,kelvin,exposure}=presets[0])=>({day,lamps,kelvin,exposure})
export const lightRanges={day:['窗外日光',0,150,1,'%'],lamps:['室内灯光',0,150,1,'%'],kelvin:['色温',2700,6500,100,' K'],exposure:['曝光',45,160,1,'%']}
export const validLight=s=>s&&Object.entries(lightRanges).every(([k,[,a,b]])=>Number.isFinite(s[k])&&s[k]>=a&&s[k]<=b)

export class Lighting{
 constructor(model){
   this.m=model
   this.top=[]
   for(let i=0;i<4;i++){
     const lamp=new T.PointLight(0xffffff,0,7.3,1.8)
     model.scene.add(lamp);this.top.push(lamp)
   }
   this.levels=new T.Vector3()
   this.exterior=new T.Color()
   this.warm=new T.Color()

   this.lastZone=''
   if(model.renderer){
    model.renderer.toneMapping=T.NeutralToneMapping
    model.renderer.toneMappingExposure=1
   }
 }
 finish(material){
   const lights=this
   material.onBeforeCompile=shader=>{
     shader.uniforms.roomLevels={value:lights.levels}
     shader.uniforms.outsideTint={value:lights.exterior}
     shader.uniforms.insideTint={value:lights.warm}
     shader.vertexShader='varying vec3 roomPosition;\n'+shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nroomPosition = (modelMatrix * vec4(transformed,1.)).xyz;')
     shader.fragmentShader='varying vec3 roomPosition;uniform vec3 roomLevels, outsideTint, insideTint;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
       vec3 rp=roomPosition;
       float edge=4.2-abs(mod(rp.x+4.2,8.4)-4.2);
       float heightFromFloor=abs(rp.z);
       float endWall=abs(7.27-rp.y);
       float pane=abs(rp.y+5.58);
       float roomEdge=min(min(edge+.035,endWall),pane);
       float softCorner=1.-.24*exp(-6.5*roomEdge)*exp(-1.2*heightFromFloor);
       float distanceToGlass=max(0.,rp.y+5.58);
       float sunlight=roomLevels.x;
       float strips=roomLevels.y;
       float dusk=roomLevels.z;
       float sx=rp.x+.38*distanceToGlass;
       float reach=1.-smoothstep(2.5,5.1,distanceToGlass+1.28*rp.z);
       float beam=smoothstep(.018,.085,abs(mod(sx+.6,1.2)-.6))*smoothstep(.008,.11,abs(pane+1.68*rp.z-2.1));
       float daylight=.49*exp(-.32*distanceToGlass)+(.12+.55*dusk)*reach*beam;
       float gridX=abs(mod(rp.x+.0,1.88)-.94);
       float gridY=abs(mod(rp.y-1.64,1.81)-.905);
       float ceilingPool=exp(-1.6*(gridX*gridX+gridY*gridY));
       float fringe=exp(-abs(2.78-rp.z)*2.25);
       float spot=exp(-1.4*gridX*gridX)*exp(-1.55*abs(2.-rp.z))*exp(-1.7*roomEdge);
       vec3 bounce=outsideTint*daylight*sunlight + insideTint*strips*(.09*ceilingPool+.23*ceilingPool*fringe+.21*spot);
       outgoingLight=(outgoingLight+diffuseColor.rgb*bounce)*softCorner;
       #include <opaque_fragment>`)
   }
   return material
 }
 set(l){
   const m=this.m, day=l.day/100, led=l.lamps/100,walk=m.mode==='walk',plan=m.mode==='plan'
   const evening=Math.max(0,Math.min(1,(4200-l.kelvin)/1100)) * Math.min(1,day*3)
   this.levels.set(day,led,evening)
   this.exterior.set(0xe0efff).lerp(new T.Color(0xffbc82),evening)
   this.warm.set(0xffc387).lerp(new T.Color(0xeff6ff),(l.kelvin-2700)/3800)
   const indoor=this.warm
   m.skyLight.intensity=.16+day*.78+led*(walk?1.15:1.08)
   m.skyLight.color.copy(this.exterior).lerp(indoor,led/(led+day+.001))
   m.skyLight.groundColor.copy(indoor).lerp(new T.Color(0xece5db),.48)
   m.key.intensity=day*(walk?1.4:1.66)+led*.56
   m.key.color.copy(this.exterior).lerp(indoor,.21)
   m.fill.color.copy(indoor)
   m.fill.intensity=(walk?.30:.43)*(day+led)
   const mid=m.zone==='all'?0:Math.round(m.focus.x/8.4)*8.4
   const pos=plan?[1.6,-1.7,21]:[3.7,-7.2,14.8-evening*8]
   m.key.position.set(mid+pos[0],pos[1],pos[2]);m.key.target.position.set(mid,0,0)
   if(walk)m.scene.background=new T.Color(0x1a2844).lerp(this.exterior,Math.min(1,day))
   const mat=m.materials
   mat.lamp.color.copy(indoor).multiplyScalar(.16+led*7)
   mat['01b'].color.set(0x20345f).lerp(this.exterior,Math.min(1,day*1.26)).multiplyScalar(.42+day*1.2)
   mat['02r'].color.setScalar(.28+.59*led+.32*day)
   mat['01f'].color.setScalar(.37+.89*led+.13*day)
   if(m.renderer)m.renderer.toneMappingExposure=l.exposure/100*1.08
   this.lastZone=''
   this.position()
   m.request(true)
 }
 position(){
   const m=this.m,walk=m.mode==='walk'
   const x=walk?m.walkPos.x:m.focus.x
   const cx=x<-21.05?-25.7:Math.min(25.2,Math.round(x/8.4)*8.4)
   const k=String(cx)+'/'+m.mode
   if(k===this.lastZone)return
   this.lastZone=k
   const led=this.levels.y
   this.top.forEach((light,i)=>{
     light.position.set(cx+(i%2?1.88:-1.88),i<2?4.21:-2.6,2.28)
     light.color.copy(this.warm)
     light.intensity=(m.zone==='all'&&!walk?0:walk?2.85:1.95)*led
   })
 }
}

// Depth-based ambient occlusion and a small halo from bright surfaces.
export class InteriorPass{
 constructor(){
   this.scene=new T.Scene()
   this.cam=new T.OrthographicCamera(-1,1,1,-1,0,1)
   this.rt=new T.WebGLRenderTarget(1,1,{samples:2,depthTexture:new T.DepthTexture(1,1),type:T.UnsignedByteType})
   const uniform=this.u={frame:{value:this.rt.texture},zBuf:{value:this.rt.depthTexture},inv:{value:new T.Matrix4()},pix:{value:new T.Vector2()},freq:{value:1},gain:{value:1}}
   this.mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:uniform,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
     uniform sampler2D frame,zBuf;
     uniform mat4 inv;
     uniform vec2 pix;
     uniform float freq,gain;
     varying vec2 v;
     vec3 positionAt(vec2 uv){
       float depth=texture2D(zBuf,uv).x;
       vec4 p=inv*vec4(uv*2.-1.,depth*2.-1.,1.);
       return p.xyz/p.w;
     }
     void main(){
       vec4 src=texture2D(frame,v);
       vec3 p=positionAt(v);
       vec3 n=normalize(cross(dFdx(p),dFdy(p))+vec3(0.,0.,.000000001));
       float occlusion=0.;
       vec3 glow=vec3(0.);
       float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
       float radius=clamp(freq/(.02-p.z),4.,65.);
       for(int i=0;i<20;i++){
         float t=float(i)+jitter;
         float angle=t*2.39996;
         vec2 dir=vec2(cos(angle),sin(angle));
         vec2 uv=v+dir*pix*(1.5+radius*t*.05);
         vec3 delta=positionAt(uv)-p;
         float d=length(delta);
         occlusion+=max(0.,dot(n,delta)-.0025)/max(.001,d)*(1.-smoothstep(.05,.55,d));
         vec3 c=texture2D(frame,v+dir*pix*(t*.96+.2)).rgb;
         glow+=max(c-vec3(.95),vec3(0.));
       }
       src.rgb=src.rgb*max(.44,1.-occlusion*.112)+glow*.15;
       src.rgb*=1.-.24*dot(v-.5,v-.5);
       gl_FragColor=vec4(src.rgb*gain,src.a);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`})
   this.scene.add(new T.Mesh(new T.PlaneGeometry(2,2),this.mat))
 }
 render(m){
   const r=m.renderer,sz=r.getDrawingBufferSize(new T.Vector2())
   this.rt.setSize(sz.x,sz.y)
   this.u.inv.value.copy(m.cam.projectionMatrixInverse)
   this.u.pix.value.set(1/sz.x,1/sz.y)
   this.u.freq.value=sz.y*.177*m.cam.projectionMatrix.elements[5]
   r.setRenderTarget(this.rt);r.render(m.scene,m.cam)
   r.setRenderTarget(null);r.render(this.scene,this.cam)
 }
}
