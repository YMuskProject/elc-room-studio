import {Lighting,settings,InteriorPass} from './light.js'
import * as T from './lib-three.module.js'
export const zones={
 all:{name:'全馆总览',lo:-31.68,hi:33.1},
 v:{name:'小教室区',lo:-31.68,hi:-21.05},
 b:{name:'蓝色教室',lo:-21.05,hi:-12.6},
 p:{name:'紫色教室',lo:-12.6,hi:-4.2},
 r:{name:'接待大厅',lo:-4.2,hi:4.2},
 g:{name:'绿色教室',lo:4.2,hi:12.6},
 y:{name:'黄色教室',lo:12.6,hi:21},
 o:{name:'橙色工坊',lo:21,hi:33.1}
}
export const ids=Object.keys(zones).slice(1)
export const zoneAt=(x)=>ids.find(k=>x<zones[k].hi)||'o'
export const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const V=T.Vector3, TAU=Math.PI*2
const fixtures=['fixed','ceiling','facade']
const bounds={v:[-31.68,-21.05,-5.58,4.64],o:[21,33.1,-5.58,7.27]}
export function box(id){
 const z=zones[id];return bounds[id]||[z.lo,z.hi,-5.58,7.27]
}
export function inside(x,y){
 return y>=-5.58 && x>=-31.68 && x<=33.1 && (x<-21.05?y<=4.64&&(x>=-30.56||y<=-.86):x>29.45?y>=-1.42&&y<=1.65:y<=7.27)
}
async function fetchPart(name){
 for(let i=0;i<3;i++){
  try{
   const res=await fetch(name)
   if(!res.ok)throw Error(res.status)
   return await res.arrayBuffer()
  }catch(e){
   if(i===2)throw e
   await new Promise(r=>setTimeout(r,400*(i+1)))
  }
 }
}
async function getScene(){
 const chunks=await Promise.all(Array.from({length:7},(_,i)=>fetchPart('./scene2-'+i+'.bin?v=41')))
 return new Blob(chunks).arrayBuffer()
}
async function sceneData(){
 const [r,buf]=await Promise.all([fetch('./scene2.json?v=41').then(r=>r.json()),getScene()])
 const data=new Uint8Array(buf)
 const bytes=data[0]===31&&data[1]===139?await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():buf
 const raw=new DataView(bytes), u=new Uint8Array(bytes), signed=new Int8Array(bytes)
 const maps={}
 for(const [key,[offset,w,h]] of Object.entries(r.textures)){
   let rgba=new Uint8Array(w*h*4)
   for(let j=0,i=offset;j<rgba.length;j+=4){rgba[j]=u[i++];rgba[j+1]=u[i++];rgba[j+2]=u[i++];rgba[j+3]=255}
   const t=new T.DataTexture(rgba,w,h)
   t.colorSpace=T.SRGBColorSpace;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true
   maps[key]=t
 }
 const shapes=r.shapes.map(secs=>secs.map(sec=>{
   if(!sec)return null
   const [offset,count,kind,uv]=sec
   const p=new Float32Array(count*3),n=new Int8Array(count*3),c=new Uint8Array(count*3)
   for(let i=0,j=offset;i<count;i++,j+=12) for(let k=0;k<3;k++){
     p[3*i+k]=raw.getInt16(j+2*k,true)*.001
     n[3*i+k]=signed[j+6+k]
     c[3*i+k]=Math.round(255*(u[j+9+k]/255)**2.2)
   }
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.BufferAttribute(p,3))
   g.setAttribute('normal',new T.BufferAttribute(n,3,true))
   g.setAttribute('color',new T.BufferAttribute(c,3,true))
   g.computeBoundingBox();g.computeBoundingSphere()
   if(uv!=null){
     const arr=new Float32Array(count*2)
     for(let i=0;i<arr.length;i++)arr[i]=raw.getFloat32(uv+4*i,true)
     g.setAttribute('uv',new T.BufferAttribute(arr,2))
   }
   if(['timber','concrete','plaster'].includes(kind)){
     const coords=new Float32Array(2*count)
     for(let i=0;i<count;i++){
       const a=3*i,x=p[a],y=p[a+1],z=p[a+2],up=Math.abs(n[a+2])>88
       coords[i*2]=(Math.abs(n[a])>88?y:x)/2.6;coords[i*2+1]=(up?y:z)/.94
     }
     g.setAttribute('uv',new T.BufferAttribute(coords,2))
   }
   if(kind==='poster'){
     const v=new Float32Array(2*count),b=g.boundingBox
     for(let i=0;i<count;i++){
       v[2*i]=(b.max.y-p[3*i+1])/(b.max.y-b.min.y)
       v[2*i+1]=(p[3*i+2]-b.min.z)/(b.max.z-b.min.z)
     }
     g.setAttribute('uv',new T.BufferAttribute(v,2))
   }
   return {g,kind}
 }))
 return {shapes,items:r.items,maps}
}
function material(color,extra={}){return new T.MeshStandardMaterial({color,roughness:.78,side:T.DoubleSide,...extra})}
function texture(draw){
 const c=document.createElement('canvas');c.width=c.height=256;draw(c.getContext('2d'))
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t
}
function standingBanner(id){
 return new T.MeshBasicMaterial({side:T.DoubleSide,map:texture(g=>{
   const grad=g.createLinearGradient(0,0,60,260)
   grad.addColorStop(0,'#182778');grad.addColorStop(.72,'#4c3193');grad.addColorStop(1,'#bf2570')
   g.fillStyle=grad;g.fillRect(0,0,256,256)
   g.fillStyle='#f5f6ff';g.font='bold 20px sans-serif';g.fillText('ELC',16,29)
   g.font='bold 29px sans-serif';g.fillText(id?'探索与创造':'爱因斯坦学院',16,72)
   for(let i=0;i<5;i++){g.fillStyle='#ccd9ff';g.fillRect(18,93+i*9,190-i%3*20,2)}
   for(let i=0;i<8;i++){g.beginPath();g.strokeStyle='#ff9cdb';g.ellipse(168,216,122,27,i*.21,0,Math.PI*2);g.stroke()}
 })})
}
function texFloor(wood){
 const t=texture(g=>{
  g.fillStyle=wood?'#deb384':'#bcbdbd';g.fillRect(0,0,256,256)
  if(wood)for(let i=0;i<16;i++){
    g.fillStyle=['#e3b987','#dcb588','#dcae7d','#eabf8e'][i%4]
    g.fillRect(i*16,0,15.5,256)
    g.fillStyle='#ba805166';g.fillRect(i*16,((i+2)*73)%255,16,1)
    for(let j=0;j<20;j++){g.fillStyle='#9767310a';g.fillRect(i*16+Math.random()*15,Math.random()*256,1,60)}
  }else{
    g.strokeStyle='#b6b9bc';g.lineWidth=1.6;g.strokeRect(0,0,256,256)
    for(let j=0;j<12000;j++){g.fillStyle='rgba(52,71,93,.04)';g.fillRect(Math.random()*256,Math.random()*256,1,1)}
  }
 })
 t.wrapS=t.wrapT=T.RepeatWrapping;return t
}
const spot=texture(g=>{
 const grad=g.createRadialGradient(128,128,0,128,128,127)
 grad.addColorStop(0,'rgba(18,29,48,.8)');grad.addColorStop(.46,'rgba(26,40,55,.4)');grad.addColorStop(1,'rgba(47,56,80,0)')
 g.fillStyle=grad;g.fillRect(0,0,256,256)
})
const softShadow=new T.MeshBasicMaterial({map:spot,transparent:true,depthWrite:false,opacity:.29})
const softMesh=new T.PlaneGeometry(1,1)
const regular=material(0xffffff,{vertexColors:true}),clear=material(0xc4e6ff,{transparent:true,opacity:.14,depthWrite:false}),highlight=material(0x87baff,{vertexColors:true,emissive:0x215acd,emissiveIntensity:.48}),over=material(0xffffff,{vertexColors:true,emissive:0x365f9a,emissiveIntensity:.32})
const ringMat=new T.LineBasicMaterial({color:0x195cf9,depthTest:false,transparent:true,opacity:1})
const fillMat=new T.MeshBasicMaterial({color:0x236aff,transparent:true,opacity:.16,depthWrite:false})
function marker(w,h){
 let x=w/2+.085,y=h/2+.085,r=.09
 const shape=new T.Shape()
 shape.moveTo(x-r,y);shape.lineTo(-x+r,y);shape.quadraticCurveTo(-x,y,-x,y-r)
 shape.lineTo(-x,-y+r);shape.quadraticCurveTo(-x,-y,-x+r,-y)
 shape.lineTo(x-r,-y);shape.quadraticCurveTo(x,-y,x,-y+r)
 shape.lineTo(x,y-r);shape.quadraticCurveTo(x,y,x-r,y)
 const loop=new T.LineLoop(new T.BufferGeometry().setFromPoints(shape.getPoints(6)),ringMat)
 loop.renderOrder=5;loop.position.z=.018
 loop.add(new T.Mesh(new T.ShapeGeometry(shape),fillMat))
 return loop
}
export class Model{
 constructor(host){this.host=host;this.zone='b';this.mode='space';this.hiddenWalls=false;this.width=1;this.height=1;this.dirty=false;this.ray=new T.Raycaster();this.plane=new T.Plane(new V(0,0,1),0)}
 async start(){
  const {items,shapes,maps}=await sceneData()
  this.scene=new T.Scene()
  this.camera=new T.OrthographicCamera(-10,10,10,-10,.04,250)
  this.eye=new T.PerspectiveCamera(69,1,.034,110)
  this.eye.up.set(0,0,1);this.camera.up.set(0,0,1)
  const canvas=document.createElement('canvas')
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false})
  if(context){
    this.renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true})
    this.renderer.setPixelRatio(Math.min(2,window.devicePixelRatio))
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFShadowMap
    this.renderer.shadowMap.autoUpdate=false
  }else{
    this.ctx=canvas.getContext('2d');this.mode='plan'
  }
  this.host.append(canvas);this.el=canvas
  canvas.setAttribute('aria-label','三维空间布置画布');canvas.tabIndex=0
  const sky=this.skyLight=new T.HemisphereLight(0xf4f8ff,0xfff4ee,1.67);sky.position.set(0,0,1);this.scene.add(sky)
  const key=this.key=new T.DirectionalLight(0xfff6e8,1.94)
  key.shadow.mapSize.set(2048,2048);key.shadow.radius=3
  key.shadow.normalBias=.014;key.shadow.bias=-.00018
  key.castShadow=true
  const fill=this.fill=new T.DirectionalLight(0xddecff,.7);fill.position.set(-5,3,8)
  this.scene.add(key,key.target,fill)
  this.root=new T.Group();this.scene.add(this.root)
  this.lighting=new Lighting(this)
  this.light=settings()
  this.materials={
    fiber:new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),poster:standingBanner(false),poster2:standingBanner(true),solid:this.lighting.finish(regular),glass:clear,lamp:new T.MeshBasicMaterial({side:T.DoubleSide}),
    metal:material(0xffffff,{vertexColors:true,metalness:.32,roughness:.26}),
    screen:material(0xffffff,{vertexColors:true,roughness:.19,metalness:.2})
  }
  for(const [k,t] of Object.entries(maps))this.materials[k]=new T.MeshBasicMaterial({map:t,side:T.DoubleSide})
  this.surfaces=maps
  for(const k of ['parquet','vinyl']){
    const map=maps[k];map.wrapS=map.wrapT=T.MirroredRepeatWrapping;map.anisotropy=4;map.needsUpdate=true
  }
  const coat=(roughness,metalness=0,extra={})=>this.lighting.finish(material(0xffffff,{vertexColors:true,roughness,metalness,...extra}))
  Object.assign(this.materials,{
    metal:material(0xeef3fc,{vertexColors:true,roughness:.19,metalness:.8}),
    plastic:coat(.30,.045),lacquer:coat(.31,.018),
    timber:coat(.49,.01,{map:maps.parquet,color:0xfff7e9}),
    plaster:coat(.83),concrete:coat(.86,0,{map:maps.vinyl,color:0xf4f6fc}),
    screen:material(0x111924,{roughness:.18,metalness:.15,envMapIntensity:1.4}),
  })
  this.materials.glass.roughness=.09
  this.materials.glass.opacity=.16
  this.materials.glass.envMapIntensity=2.8
  this.needsProbe=true
  this.shapes=shapes;this.items=[];this.movers=[]
  this.templates=new Map(items.filter(i=>!fixtures.includes(i.k)).map(i=>[i.id,structuredClone(i)]))
  this.fixed=items.filter(it=>fixtures.includes(it.k))
  for(const it of items)this.make(it)
  this.slabs=[]
  const timber=maps.parquet,tile=maps.vinyl
  const floor=(id,x1,x2,y1,y2,col,kind)=>{
    const g=new T.Group(),w=x2-x1,d=y2-y1
    g.position.set((x1+x2)/2,(y1+y2)/2,0)
    const slab=new T.Mesh(new T.BoxGeometry(w,d,.28),material(0xb4bfca))
    slab.position.z=-.149;g.add(slab)
    let m=this.lighting.finish(material(col,{roughness:kind==='wood'?.32:kind?.52:.46}))
    if(kind){
     const tex=(kind==='wood'?timber:tile).clone();tex.repeat.set(w/(kind==='wood'?3.2:1.85),d/(kind==='wood'?1.18:.41));tex.needsUpdate=true;m.map=tex
     m.bumpMap=tex;m.bumpScale=kind==='wood'?.004:.002
     if(kind==='wood')m.color.set(0xfddcb0)
     else m.color.setRGB(1.15,1.12,1.09)
    }
    const mesh=new T.Mesh(new T.PlaneGeometry(w,d),m)
    mesh.receiveShadow=true;g.add(mesh)
    return {id,g}
  }
  const add=(...args)=>{const f=floor(...args);this.slabs.push(f);this.scene.add(f.g)}
  add('v',-31.68,-21.05,-5.58,-.86,0xffffff,'tile')
  add('v',-30.56,-21.05,-.86,4.64,0xffffff,'tile')
  for(const id of ids.slice(1)){
    const x=zones[id].lo,u=id==='o'?29.45:zones[id].hi
    if(id==='r')add(id,x,u,-5.58,7.27,0xffffff,'wood')
    else{
      add(id,x,u,-5.58,1.55,0xffffff,'tile')
      const colors={y:0xffcd63,p:0xe9cfe8,g:0x9bd66b,o:0xf79556}
      add(id,x,u,1.55,7.27,colors[id]||0xffffff,id==='b'?'tile':'')
    }
  }
  add('o',29.45,33.1,-1.42,1.65,0xffffff,'tile')
  this.baseShadow=new T.Mesh(new T.PlaneGeometry(160,100),new T.ShadowMaterial({opacity:.14}))
  this.baseShadow.position.z=-.318;this.baseShadow.receiveShadow=true;this.scene.add(this.baseShadow)
  this.setView('b',this.mode)
  this.resizer=new ResizeObserver(()=>this.resize());this.resizer.observe(this.host)
  this.resize()
 }
 make(it){
   const shapes=this.shapes
   const node=it.node=new T.Group()
   it.movable=!fixtures.includes(it.k)
   it.init=[...it.p];it.meshes=[]
   for(const [id,a] of it.parts){
    const matrix=new T.Matrix4().set(...a,0,0,0,1)
    shapes[id].forEach(({g:geom,kind})=>{
      const k=kind==='glass'
      if(!geom)return
      const m=new T.Mesh(geom,this.materials[kind==='poster'&&it.id.endsWith('001')?'poster2':kind])
      m.matrixAutoUpdate=false;m.matrix.copy(matrix);m.userData.it=it
      m.userData.original=m.material;m.userData.kind=kind
      m.castShadow=!k&&it.k!=='ceiling'&&it.k!=='facade'
      m.receiveShadow=!k
      node.add(m);if(!k)it.meshes.push(m)
    })
   }
   if(it.movable){
    const [w,h]=it.size
    const s=new T.Mesh(softMesh,softShadow);s.scale.set(w*1.7+.33,h*1.7+.33,1);s.position.z=.013;node.add(s)
    it.marker=marker(w,h);it.marker.visible=false;node.add(it.marker)
   }
   this.apply(it);this.root.add(node);this.items.push(it);if(it.movable)this.movers.push(it)
   return it
  }
 spawn(id,base,group,init){
   const item=structuredClone(this.templates.get(base))
   item.id=id;item.base=base;item.set=group;item.p=init.slice()
   return this.make(item)
 }
 remove(arr){
   const old=new Set(arr)
   this.items=this.items.filter(o=>!old.has(o))
   this.movers=this.movers.filter(o=>!old.has(o))
   for(const it of old){
     it.node.visible=false;this.root.remove(it.node)
     it.marker.traverse(n=>n.geometry?.dispose())
   }
 }
 adjust(s){this.needsProbe=true;this.light=settings(s);this.lighting.set(this.light)}
 reflect(){
   if(!this.renderer||!this.needsProbe)return
   this.needsProbe=false
   if(!this.probe){
      const target=new T.WebGLCubeRenderTarget(128,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
      this.probe=new T.CubeCamera(.09,95,target)
      this.pmrem=new T.PMREMGenerator(this.renderer)
   }
   const m=this,walk=m.mode==='walk'
   const pos=walk?m.walkPos:m.focus
   this.probe.position.set(pos.x,walk?pos.y:pos.y+.5,1.56)
   const bg=this.scene.background
   this.scene.background=new T.Color(0xcad9e9)
   this.scene.environment=null
   const saved=[]
   for(const it of this.movers)if(it.marker.visible){
     it.marker.visible=false;saved.push(it)
     it.meshes.forEach(mesh=>mesh.material=mesh.userData.original)
   }
   this.probe.update(this.renderer,this.scene)
   this.radiance=this.pmrem.fromCubemap(this.probe.renderTarget.texture,this.radiance)
   this.scene.environment=this.radiance.texture
   this.scene.environmentIntensity=walk?.29:.32
   this.scene.background=bg
   for(const it of saved){
     it.marker.visible=true;it.meshes.forEach(mesh=>mesh.material=highlight)
   }
 }
 draw(fine=false){
   if(this.ctx)return this.drawPlan()
   if(fine)this.reflect()
   if(this.mode==='walk'&&fine){
     if(!this.pass)this.pass=new InteriorPass()
     this.pass.render(this)
   }else this.renderer.render(this.scene,this.cam)
 }
 async takePhoto(){
   const r=this.renderer,el=this.el
   const out=document.createElement('canvas')
   const scale=Math.min(2560/Math.max(this.width,this.height),5)
   const oldRatio=r?.getPixelRatio()
   try{
     if(r){r.setPixelRatio(scale);r.setSize(this.width,this.height,false);this.draw(true)}
     out.width=el.width;out.height=el.height
     const g=out.getContext('2d');g.fillStyle='#f2f4f8';g.fillRect(0,0,out.width,out.height);g.drawImage(el,0,0)
   }finally{
     if(r){r.setPixelRatio(oldRatio);r.setSize(this.width,this.height,false);this.request()}
   }
   return await new Promise(resolve=>out.toBlob(resolve,'image/png'))
 }
 get cam(){return this.mode==='walk'?this.eye:this.camera}
 apply(it){
    const [x,y,t]=it.p;it.node.position.set(x,y,.003);it.node.rotation.z=t;it.node.updateMatrixWorld(true)
    if(it.movable)it.z=zoneAt(x)
 }
 paint(selection,hover=null){
   for(const it of this.movers){
    it.marker.visible=selection.includes(it)
    it.meshes.forEach(m=>m.material=it.marker.visible?highlight:it===hover?over:m.userData.original)
   }
   this.request()
 }
 setView(zone,mode){
   this.zone=zone;this.mode=this.ctx?'plan':mode
   const walk=this.mode==='walk'
   const [a,b,c,d]=box(zone)
   const mid=zone==='o'?25.84:(a+b)/2
   this.focus=new V(mid,(c+d)/2,.89)
   const portrait=this.host.clientWidth<this.host.clientHeight*.84
   this.yaw=this.mode==='plan'?0:portrait?(zone==='all'?1.53:.128):zone==='all'?.145:1.095
   this.pitch=this.mode==='plan'?Math.PI/2-.0001:portrait?1.095:zone==='all'?.929:.80
   this.zoom=1
   this.walkPos=new V(zone==='v'?-23.3:mid,zone==='r'?-1.9:.21,1.56)
   this.bearing=zone==='v'?Math.PI/2:zone==='all'?-Math.PI/2:0
   this.tilt=-.12
   this.key.target.position.set(mid,0,0);this.key.position.set(mid+5,-6,15)
   let size=zone==='all'?36:walk?13.2:12.5
   Object.assign(this.key.shadow.camera,{left:-size,right:size,top:size,bottom:-size,near:.05,far:65})
   this.key.shadow.camera.updateProjectionMatrix()
   this.scene.background=walk?new T.Color(0xdbebfc):null
   this.key.castShadow=true
   this.baseShadow.visible=mode==='space'
   if(mode==='plan')this.key.position.set(mid+1.8,-1.6,22)
   this.needsProbe=true;this.lighting.set(this.light);this.fit();this.refresh()
 }
 refresh(){
   this.needsProbe=true;
   const whole=this.zone==='all'||this.mode==='walk'
   const [a,b]=box(this.zone)
   for(const f of this.slabs)f.g.visible=whole||f.id===this.zone
   for(const it of this.items){
     const [x,y]=it.p
     let v=whole|| (it.movable?it.z===this.zone:x>=a-.036&&x<=b+.036)
     if(it.k==='ceiling'||it.k==='facade')v=this.mode==='walk'
     if(v&&it.k==='fixed'&&!whole&&it.n==='竹景玻璃灯箱'&&it.size[0]>1&&Math.abs(x-b)<.48)v=false
     it.node.visible=v
   }
   this.lowWalls();this.updateCamera();this.request(true)
 }
 lowWalls(){
   const full=this.zone==='all',walk=this.mode==='walk'
   const [a,b,c,d]=box(this.zone)
   const dx=Math.sin(this.yaw),dy=-Math.cos(this.yaw)
   const plan=this.mode==='plan'
   for(const it of this.fixed){
    if(!it.node.visible||it.k!=='fixed')continue
    const [x,y]=it.p
    const [w,h]=it.size
    const cut=this.hiddenWalls&&!walk
    let lower=cut
    if(!walk&&!plan&&!full){
      const east=dx>.22&&x>b-.64,west=dx<-.22&&x<a+.64
      if(((east||west)&&w<1.4)||(dy>.28&&y>d-.55&&h<1.15))lower=true
      if(this.zone==='v'&&x>-22.7&&dx>.2&&w<.44)lower=true
      if(this.zone==='o'&&x>28.8&&dx>.2&&w<.8)lower=true
      if(y>1.37&&y<1.7&&dy<-.12&&(it.n==='通高玻璃隔断'||it.n==='平开门'))lower=true
    }
    if(plan&&['门楣','门上横框','门上亮窗'].includes(it.n))lower=true
    const scale=lower?.042:1
    if(scale!==it.node.scale.z){it.node.scale.z=scale;this.request(true)}
   }
 }
 resize(){
    this.width=this.host.clientWidth;this.height=this.host.clientHeight
    if(!this.width||!this.height)return
    if(this.renderer)this.renderer.setSize(this.width,this.height,false)
    else{this.el.width=this.width*2;this.el.height=this.height*2;this.ctx.setTransform(2,0,0,2,0,0)}
    this.fit();this.updateCamera();this.request()
 }
 fit(){
    const [a,b,c,d]=box(this.zone),w=b-a,h=d-c
    const mobile=this.width<710,plan=this.mode==='plan',all=this.zone==='all'
    const sin=Math.abs(Math.sin(this.yaw)),cos=Math.abs(Math.cos(this.yaw))
    const fw=w*cos+h*sin,fh=(w*sin+h*cos)*Math.sin(this.pitch)+(plan?0:2.81)*Math.cos(this.pitch)
    const rightSpace=mobile?34:86
    this.unit=Math.min(Math.max(160,this.width-rightSpace-34)/fw,Math.max(165,this.height-(mobile?222:186))/fh)
    this.unit*=all?.98:.997
    this.shiftX=(mobile?-16:-12)
    this.shiftY=mobile?-9:-5
 }
 updateCamera(){
    const aspect=this.width/this.height
    if(this.mode==='walk'){
       this.lighting.position();this.eye.position.copy(this.walkPos)
       this.eye.fov=clamp(69/this.zoom,42,100);this.eye.aspect=aspect
       this.eye.lookAt(this.walkPos.clone().add(new V(-Math.sin(this.bearing)*Math.cos(this.tilt),Math.cos(this.bearing)*Math.cos(this.tilt),Math.sin(this.tilt))))
    }else{
       const px=1/(this.unit*this.zoom),w=this.width*px/2,h=this.height*px/2
       const cam=this.camera
       Object.assign(cam,{left:-w-this.shiftX*px,right:w-this.shiftX*px,top:h+this.shiftY*px,bottom:-h+this.shiftY*px})
       const ca=Math.cos(this.pitch)
       cam.position.set(ca*Math.sin(this.yaw),-ca*Math.cos(this.yaw),Math.sin(this.pitch)).multiplyScalar(85).add(this.focus)
       cam.lookAt(this.focus)
    }
    this.cam.updateProjectionMatrix();this.cam.updateMatrixWorld()
    this.onView?.(this.zoom,this.mode==='walk'?this.bearing:this.yaw)
    this.request()
 }
 request(shadows=false){
   if(shadows&&this.renderer)this.renderer.shadowMap.needsUpdate=true
   if(this.dirty)return
   this.dirty=true
   requestAnimationFrame(()=>{
     this.dirty=false;this.draw()
     clearTimeout(this.refine)
     if((this.mode==='walk'||this.needsProbe)&&this.renderer)this.refine=setTimeout(()=>{if(!this.dirty)this.draw(true)},180)
   })
 }
 project(x,y,z=0){
    const v=new V(x,y,z).project(this.cam)
    return [(v.x+1)*this.width/2,(1-v.y)*this.height/2,v.z]
 }
 pointer(x,y){
    this.ray.setFromCamera({x:x*2/this.width-1,y:1-y*2/this.height},this.cam)
    return this.ray
 }
 ground(x,y,z=0){
    this.plane.constant=-z
    return this.pointer(x,y).ray.intersectPlane(this.plane,new V())
 }
 pick(x,y){
   const ray=this.pointer(x,y)
   const targets=this.movers.filter(i=>i.node.visible).flatMap(it=>it.meshes)
   const hit=ray.intersectObjects(targets,false)[0]
   if(!hit){
     if(this.mode==='walk')return null
     const pt=this.ground(x,y)
     return this.movers.find(it=>{
       if(!it.node.visible)return false
       const p=it.node.worldToLocal(pt.clone())
       return Math.abs(p.x)<it.size[0]/2+.025&&Math.abs(p.y)<it.size[1]/2+.025
     })
   }
   if(this.mode==='walk'){
     const blocker=ray.intersectObjects(this.fixed.filter(i=>i.k==='fixed'&&i.node.visible).flatMap(i=>i.meshes),false)[0]
     if(blocker&&blocker.distance<hit.distance-.03)return null
   }
   return hit.object.userData.it
 }
 magnify(f,x=this.width/2,y=this.height/2){
    const before=this.ground(x,y)
    this.zoom=clamp(this.zoom*f,this.mode==='walk'?.77:.48,this.mode==='walk'?1.76:this.zone==='all'?18:5)
    this.updateCamera()
    if(this.mode!=='walk'&&before){this.focus.add(before.sub(this.ground(x,y)));this.updateCamera()}
 }
 pan(x,y,xx,yy){
    if(this.mode==='walk')return
    const diff=this.ground(x,y).sub(this.ground(xx,yy))
    this.focus.add(diff);this.updateCamera()
 }
 orbit(ax,ay){
    if(this.mode==='walk'){
      this.bearing+=ax*.006;this.tilt=clamp(this.tilt+ay*.004,-1.15,.96)
    }else if(this.mode==='space'){
      this.yaw-=ax*.008;this.pitch=clamp(this.pitch+ay*.007,.21,1.55);this.lowWalls()
    }
    this.updateCamera()
 }
 step(dx,dy){
    const a=this.bearing,p=this.walkPos
    let u=dx*Math.cos(a)-dy*Math.sin(a),v=dx*Math.sin(a)+dy*Math.cos(a)
    if(inside(p.x+u,p.y))p.x+=u
    if(inside(p.x,p.y+v))p.y+=v
    this.updateCamera()
 }
 drawPlan(){
   const g=this.ctx,u=this.unit*this.zoom
   g.clearRect(0,0,this.width,this.height)
   const [ox,oy]=this.project(0,0)
   g.save();g.translate(ox,oy);g.scale(u,-u)
   for(const {g:f} of this.slabs)if(f.visible){
      const {width:w,height:h}=f.children[0].geometry.parameters
      g.fillStyle=f.children[1].material.map?(Math.abs(f.position.x)<.1?'#ebc599':'#e2e6eb'):f.children[1].material.color.getStyle()
      g.fillRect(f.position.x-w/2,f.position.y-h/2,w,h)
   }
   for(const it of this.items)if(it.node.visible){
     const [x,y,t]=it.p,[w,h]=it.size
     g.save();g.translate(x,y);g.rotate(t)
     g.fillStyle=it.movable?it.marker.visible?'#79b2ff':it.k==='chair'?({v:'#af8681',b:'#3f9fe9',p:'#699edd',o:'#ee8044',g:'#6ca94f',y:'#ec7735'})[it.z]||'#649bde':it.k==='decor'?'#4e9865':it.k==='storage'?'#ceb598':'#fff':'#778698'
     g.strokeStyle=it.movable&&it.marker.visible?'#155bf7':'#5d6a80';g.lineWidth=(it.movable&&it.marker.visible?2:1)/u
     g.beginPath()
     if(it.k==='reception'||it.k==='decor')g.arc(0,0,w/2,0,TAU)
     else if(it.set){g.moveTo(-.06,-h/2);g.lineTo(.06,-h/2);g.lineTo(w/2,h/2);g.lineTo(-w/2,h/2);g.closePath()}
     else g.roundRect(-w/2,-h/2,w,h,it.k==='chair'?.12:.025)
     g.fill();g.stroke()
     if(it.k==='chair'){g.fillStyle='#273451aa';g.fillRect(-w*.37,-h*.41,w*.74,.07)}
     g.restore()
   }
   g.restore()
 }
}
