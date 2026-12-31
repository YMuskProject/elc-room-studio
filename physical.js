import * as T from './lib-three.module.js'
import {WebGLPathTracer,GradientEquirectTexture,FullScreenQuad} from './lib-tracer.js'
const V=T.Vector3
function build(m){
 const scene=new T.Scene(),walk=m.mode==='walk',camera=m.cam.clone()
 camera.updateMatrixWorld()
 const center=walk?m.walkPos:m.focus
 const day=m.light.day/100,led=m.light.lamps/100
 const sky=m.lighting.exterior.clone(),inc=m.lighting.warm.clone()
 const env=new GradientEquirectTexture(64)
 env.topColor.copy(sky);env.bottomColor.set(0xe7d9ca);env.update()
 scene.background=new T.Color(0xf3f5f8)
 scene.environment=env;scene.environmentIntensity=walk?.12+day*.5:.39+day*.5+led*.26
 const cache=new Map(),geos=new Map()
 function physical(ref,k){
   if(cache.has(ref))return cache.get(ref)
   const ma=new T.MeshPhysicalMaterial({
     side:T.DoubleSide,map:ref.map,color:ref.color,roughness:ref.roughness??.5,metalness:ref.metalness||0,
     vertexColors:ref.vertexColors,ior:1.48
   })
   if(k==='plastic'||k==='lacquer'){ma.roughness=.36}
   if(k==='glass'){
      ma.color.set(0xf5fbff);ma.roughness=.035;ma.transmission=1;ma.thickness=0;ma.ior=1.47
      ma.transparent=false;ma.opacity=1;ma.metalness=0
   }
   if(k==='lamp'){
     ma.emissive.copy(inc).multiplyScalar(led*2.6)
     ma.color.set(0xf5f6ef)
   }
   if(k==='01b'||k==='02r'||k==='hall'||k==='01f'||k==='02b'){
      ma.emissive.copy(ref.color).multiplyScalar(k==='01b'?1.45:k==='hall'?.48:.57)
      ma.emissiveMap=ref.map;ma.color.setScalar(.55)
   }
   if(k?.startsWith('ex_')){ma.emissive.copy(ref.color).multiplyScalar(k.startsWith('ex_paper')||k==='ex_net'?.14:1.05);ma.emissiveMap=ref.map;ma.color.setScalar(.62);ma.roughness=.29}
   if(k==='fiber'){ma.emissive.setRGB(.36,.5,.9);ma.roughness=.2}
   if(k==='timber')ma.color.multiplyScalar(1.46)
   if(k==='screen'){ma.roughness=.13}
   cache.set(ref,ma)
   return ma
 }
 m.scene.updateMatrixWorld(true)
 m.scene.traverseVisible(obj=>{
    if(!obj.isMesh||obj.material.isShadowMaterial||obj.material.transparent&&obj.userData.kind!=='glass')return
    if(obj.material.depthTest===false)return
    const bounds=new T.Box3().setFromObject(obj)
    if((walk||m.zone!=='all')&&(bounds.max.x<center.x-12.7||bounds.min.x>center.x+12.7))return
    const k=obj.userData.kind
    const ref=obj.userData.original||obj.material
    let geo=geos.get(obj.geometry)
    if(!geo){
      geo=obj.geometry.clone()
      for(const name of ['normal','color']){
        const a=geo.getAttribute(name)
        if(!a||a.array instanceof Float32Array)continue
        const dst=new T.Float32BufferAttribute(new Float32Array(a.count*3),3)
        for(let j=0;j<a.count;j++)dst.setXYZ(j,a.getX(j),a.getY(j),a.getZ(j))
        geo.setAttribute(name,dst)
      }
      geos.set(obj.geometry,geo)
    }
    const mesh=new T.Mesh(geo,physical(ref,k))
    obj.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale)
    scene.add(mesh)
 })
 function panel(x,y,z,w,h,color,power,target){
   if(power<.001)return
   const light=new T.RectAreaLight(color,power,w,h)
   light.position.set(x,y,z)
   if(target)light.lookAt(...target)
   scene.add(light)
 }
 const x=Math.min(25.2,Math.max(-25.65,8.4*Math.round(center.x/8.4)))
 if(walk){
   const hall=Math.abs(x)<2
   panel(x,-5.31,1.46,7.78,2.3,sky,4.3*day,[x,.5,1.28])
   panel(x,-3.5,2.48,5.8,2.35,inc,1.26*led)
   panel(x,.03,2.52,6.8,1.25,inc,1.21*led)
   panel(x,4.3,2.50,6.41,4.17,inc,2.05*led)
   if(hall)panel(x-3.98,4.32,1.4,3.9,1.85,new T.Color(0xe3ffcd),1.45*led,[x,4.32,1.4])
   if(x<-21)panel(-29.1,-2.5,2.32,2.1,2.4,inc,1.96*led)
 }else{
   panel(x-2,-6,10,11,8,sky,day*3.6)
   panel(x,4,7,10,8,inc,led*2.05)
   const sun=new T.DirectionalLight(sky,day*1.4)
   sun.position.set(x+4,-6,11);sun.target.position.set(x,.4,0)
   scene.add(sun,sun.target)
 }
 scene.updateMatrixWorld()
 return {scene,camera,free(){geos.forEach(g=>g.dispose());cache.forEach(ma=>ma.dispose());env.dispose()}}
}
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
// Edge-aware reconstruction using a material pass and a geometric normal pass.
function makeDenoiser(renderer,world,w,h){
 const a=new T.WebGLRenderTarget(w,h),b=new T.WebGLRenderTarget(w,h)
 const guidemat=new Map(),pairs=[]
 world.scene.traverse(o=>{
   if(!o.isMesh)return
   const mat=o.material
   pairs.push([o,mat,o.visible])
   if(mat.transmission){o.visible=false;return}
   if(!guidemat.has(mat))guidemat.set(mat,new T.MeshBasicMaterial({side:T.DoubleSide,map:mat.map,color:mat.color,vertexColors:mat.vertexColors}))
   o.material=guidemat.get(mat)
 })
 renderer.setRenderTarget(a);renderer.render(world.scene,world.camera)
 const normals=new T.MeshNormalMaterial({side:T.DoubleSide})
 world.scene.overrideMaterial=normals
 renderer.setRenderTarget(b);renderer.render(world.scene,world.camera)
 world.scene.overrideMaterial=null;renderer.setRenderTarget(null)
 for(const [o,mat,v] of pairs){o.material=mat;o.visible=v}
 guidemat.forEach(m=>m.dispose());normals.dispose()
 const mat=new T.ShaderMaterial({depthWrite:false,depthTest:false,uniforms:{rgb:{value:null},albedo:{value:a.texture},ng:{value:b.texture},samples:{value:1}},
 vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`varying vec2 st;
 uniform sampler2D rgb,albedo,ng;
 uniform float samples;
 vec3 low(vec3 c){return c/(.58+c);}
 void main(){
   vec2 texel=1./vec2(textureSize(rgb,0));
   vec3 alb=texture2D(albedo,st).rgb;
   vec3 n=texture2D(ng,st).rgb;
   vec3 orig=clamp(texture2D(rgb,st).rgb,vec3(0.),vec3(6.));
   vec3 base=low(orig)*2.;
   for(int i=0;i<4;i++){
     vec2 off=vec2(i<2?1.:-1.,i==1||i==3?-1.:1.);
     vec3 z=texture2D(rgb,st+off*texel).rgb;
     base+=low(z);
   }
   base/=6.;
   vec3 sum=vec3(0.);float w=0.;
   float sigma=mix(2.7,1.75,smoothstep(12.,120.,samples));
   float sharpen=mix(4.,24.,smoothstep(4.,96.,samples));
   for(int j=-4;j<=4;j++){
     for(int i=-4;i<=4;i++){
       vec2 d=vec2(float(i),float(j));
       if(dot(d,d)>18.)continue;
       vec2 uv=st+texel*d;
       vec3 ac=alb-texture2D(albedo,uv).rgb,nc=n-texture2D(ng,uv).rgb;
       vec3 val=clamp(texture2D(rgb,uv).rgb,vec3(0.),vec3(5.));
       vec3 v=low(val)-base;
       float weight=exp(-34.*dot(ac,ac)-22.*dot(nc,nc)-sharpen*dot(v,v)-dot(d,d)*.5/(sigma*sigma));
       sum+=sqrt(val)*weight;w+=weight;
     }
   }
   vec3 c=sum/max(w,.00001);c*=c;
   vec3 dx=abs(orig-c);
   c=mix(c,orig,.14*smoothstep(16.,110.,samples)*exp(-dot(dx,dx)*7.));
   gl_FragColor=vec4(c,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`})
 const quad=new FullScreenQuad(mat)
 return {draw(texture,count){
   mat.uniforms.rgb.value=texture;mat.uniforms.samples.value=count
   renderer.setRenderTarget(null);quad.render(renderer)
 },dispose(){a.dispose();b.dispose();mat.dispose();quad.dispose()}}
}

export async function trace(m,canvas,size,steps,job){
 const r=new T.WebGLRenderer({canvas,preserveDrawingBuffer:true,alpha:false,powerPreference:'high-performance'})
 let pt,denoise,world,failed=false
 try{
   if(!r.extensions.has('EXT_color_buffer_float')||!r.extensions.has('OES_texture_float_linear'))throw Error('浮点渲染不可用')
   r.debug.onShaderError=(gl,pr,vs,fs)=>{failed=true;console.error(gl.getShaderInfoLog(fs)?.slice(0,480),gl.getProgramInfoLog(pr)?.slice(0,360))}
   const scale=size/Math.max(m.width,m.height)
   r.setSize(Math.round(m.width*scale),Math.round(m.height*scale),false)
   r.toneMapping=T.ACESFilmicToneMapping
   r.toneMappingExposure=m.light.exposure/100*(m.mode==='walk'?1.12:.94)
   job.status('正在构建材质与空间…',0)
   await frame()
   if(job.cancel)return
   world=build(m)
   pt=new WebGLPathTracer(r)
   pt.bounces=5;pt.filterGlossyFactor=.45;pt.renderDelay=0;pt.fadeDuration=0
   pt.rasterizeScene=false;pt.renderToCanvas=false;pt.minSamples=1
   pt.textureSize.set(512,512)
   pt.tiles.set(size<820?2:3,size<820?2:3)
   pt.setScene(world.scene,world.camera)
   denoise=makeDenoiser(r,world,canvas.width,canvas.height)
   job.status('正在准备光线追踪…',0)
   let last=0
   while(!job.cancel&&pt.samples<steps){
     await frame()
     if(job.cancel)return
     pt.renderSample()
     if(failed||r.getContext().isContextLost())throw Error('光线追踪着色器不可用')
     if(pt.samples>=1&&Math.floor(pt.samples)>last){
       last=Math.floor(pt.samples)
       if(last<6||last%3===0||last===steps||job.stop)denoise.draw(pt.target.texture,last)
       job.status('已采样 '+last+' / '+steps,last/steps)
       if(job.stop)break
     }
   }
   if(!job.cancel)job.status('渲染完成 · '+canvas.width+' × '+canvas.height+' px',1)
 }finally{
   job.cleanup=()=>{
      try{pt?.dispose();denoise?.dispose();world?.free()}finally{r.dispose();r.forceContextLoss()}
   }
   if(job.cancel)job.cleanup()
 }
}
