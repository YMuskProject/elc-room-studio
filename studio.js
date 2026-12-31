import {presets,settings,lightRanges,validLight} from './light.js'
import {Model,zones,ids,box,inside,zoneAt,clamp} from './engine.js?v=41'
import {icon} from './icons.js'
const $=id=>document.getElementById(id),all=q=>Array.from(document.querySelectorAll(q)),press=(el,val)=>el.setAttribute('aria-pressed',String(val))
all('[data-i]').forEach(i=>i.outerHTML=icon(i.dataset.i,+i.dataset.size||18))
let selected=[],hover=null,tool='select',snap=false,gesture=null,history=[],future=[],filter='',messageTimeout,planName='',lastSaved=false
const model=new Model($('view')), rad=Math.PI/180
const prefix='elc-space-v1-',mobile=()=>matchMedia('(max-width:900px)').matches
const toast=msg=>{clearTimeout(messageTimeout);$('toast').textContent=msg;$('toast').hidden=false;messageTimeout=setTimeout(()=>$('toast').hidden=true,2700)}
const loadLocal=(k,def)=>{try{return JSON.parse(localStorage.getItem(prefix+k))??def}catch{return def}}
function persist(k,v){try{localStorage.setItem(prefix+k,JSON.stringify(v));return true}catch{toast('无法写入浏览器存储，请导出布局文件');return false}}
const snapshot=()=>({
 items:Object.fromEntries(model.movers.map(o=>[o.id,o.p.slice()])),
 added:Object.fromEntries(model.movers.filter(o=>o.base).map(o=>[o.id,[o.base,o.set||'',o.init.slice()]])),
 tray:tray.slice(),light:settings(model.light)
})
const rounded=a=>a.map(n=>+n.toFixed(5))
const pose=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)&&inside(a[0],a[1])&&Math.abs(a[2])<1000
const initial=()=>({items:Object.fromEntries(Array.from(model.templates,([id,o])=>[id,o.p])),added:{},tray:[],light:settings()})
function normalize(data){
 if(!data||typeof data!=='object')return null
 if(!data.items){
   if(!Array.from(model.templates.keys()).every(k=>pose(data[k])))return null
   data={items:data,added:{},tray:[],light:settings()}
 }
 const {items,added,light}=data
 if(!items||!added||Array.isArray(items)||typeof items!=='object'||typeof added!=='object'||Array.isArray(added)||!validLight(light))return null
 const ids=Object.keys(items)
 if(ids.length>750||Object.keys(added).length>750)return null
 for(const id of ids){
   if(!pose(items[id])||(!model.templates.has(id)&&!Object.hasOwn(added,id)))return null
 }
 for(const [id,t] of Object.entries(added)){
   if(!/^new-[a-z0-9-]{1,64}$/.test(id)||!Object.hasOwn(items,id)||!Array.isArray(t)||!model.templates.has(t[0])||typeof t[1]!=='string'||!/^([a-z0-9-]{0,70})$/.test(t[1])||!pose(t[2]))return null
 }
 const saved=data.tray??[]
 if(!Array.isArray(saved)||saved.length>750)return null
 const used=new Set(ids),groups=[]
 for(const part of saved){
   if(!part?.items||!part.added||!Object.keys(part.items).length)return null
   const group=normalize({items:part.items,added:part.added,light,tray:[]})
   if(!group)return null
   for(const k of Object.keys(part.items)){
     if(used.has(k))return null
     used.add(k)
   }
   if(used.size>750)return null
   groups.push({items:part.items,added:part.added})
 }
 return {items,added,light:settings(light),tray:groups}
}
function status(){
 renderTray()
 $('undo').disabled=!history.length;$('redo').disabled=!future.length
 const count=model.movers.filter(o=>o.node.visible).length
 $('saveState').textContent=(model.mode==='walk'?'全馆 ':'')+count+' 件可移动'+(lastSaved?' · 已存本机':'')
}
function storeDraft(){
 lastSaved=persist('draft',snapshot());status();updateNav()
}
function apply(data){
 tray=(data.tray||[]).slice()
 model.remove(model.movers.filter(o=>!Object.hasOwn(data.items,o.id)||o.base&&JSON.stringify(data.added[o.id])!==JSON.stringify([o.base,o.set||'',o.init])))
 const present=new Set(model.movers.map(o=>o.id))
 for(const id of Object.keys(data.items)){
    if(present.has(id))continue
    if(model.templates.has(id))model.make(structuredClone(model.templates.get(id)))
    else model.spawn(id,...data.added[id])
 }
 for(const o of model.movers){o.p=data.items[o.id].slice();model.apply(o)}
 model.adjust(data.light);syncLighting();model.refresh()
}
function commit(before){
 const same=JSON.stringify(before)===JSON.stringify(snapshot())
 if(!same){history.push(before);if(history.length>80)history.shift();future=[];storeDraft()}
 model.refresh()
 updateSelection(selected.filter(o=>o.node.visible))
 if(!$('drawer').hidden)listItems()
}

function undo(way=false){
 const from=way?future:history,to=way?history:future
 if(!from.length||gesture)return
 to.push(snapshot());apply(from.pop());updateSelection(selected.filter(o=>o.node.visible));storeDraft()
 if(!$('drawer').hidden)listItems()
}
function updateNav(){
 const total=model.movers.length
 $('total').textContent=total+' 件'
 for(const id of ids){
   const n=model.movers.filter(it=>it.z===id).length
   $('count-'+id).textContent=n+' 件家具'
 }
 all('[data-zone]').forEach(b=>press(b,b.dataset.zone===model.zone))
}
const tour=[["r", "前厅互动球", [0, 0.566, 1.5], [0, -3.5, 1.198], 18], ["y", "双屏耳机站", [17.46, -1.222, 1.534], [16.79, -2.98, 1.26], 26], ["p", "转角沉浸投影", [-6.668, 2.488, 1.518], [-10.01, 6.522, 1.261], 19], ["b", "教育主题折屏", [-17.811, 1.083, 1.435], [-18.454, -1.56, 1.199], 17], ["b", "悬吊亚克力图表", [-15.879, -1.944, 1.52], [-17.72, -5.24, 1.275], 18], ["p", "创新体验台", [-6.132, -2.351, 1.566], [-4.504, -3.599, 1.178], 17], ["r", "入口图文展墙", [-0.788, 5.964, 1.56], [-3.661, 4.545, 1.234], 19], ["g", "人文展架", [9.485, -1.939, 1.546], [8.031, -5.15, 1.245], 22], ["y", "思维模型墙", [17.763, 3.361, 1.552], [20.877, 4.778, 1.299], 20], ["o", "创客作品墙", [26.138, -1.002, 1.562], [26.983, -5.162, 1.103], 21], ["y", "样机展示柜", [16.07, -3.499, 1.528], [16.963, -5.269, 1.327], 20], ["o", "荣誉展台", [26.333, -2.19, 1.583], [29.216, -3.46, 1.234], 21], ["r", "品牌市场转角屏", [1.42, -2.564, 1.497], [3.681, -3.806, 1.241], 16], ["r", "窗前斜屏与折边", [1.722, -3.93, 1.512], [-0.508, -5.182, 1.185], 20], ["r", "商业计划转角屏", [-1.47, -2.425, 1.487], [-3.737, -3.719, 1.286], 16]]
function visitExhibit(i){
 const [zone,title,pt,target,lens]=tour[i]
 document.body.classList.remove('menu')
 go(zone,'walk')
 if(model.ctx)return
 const [x,y,z]=pt,dx=target[0]-x,dy=target[1]-y
 model.walkPos.set(x,y,z)
 model.bearing=Math.atan2(-dx,dy)
 model.tilt=Math.atan2(target[2]-z,Math.hypot(dx,dy))
 model.zoom=model.width<model.height?.79:Math.min(1.6,69/(Math.atan(10.8/lens)*360/Math.PI))
 model.needsProbe=true; model.updateCamera(); model.request(true)
 $('tourSelect').value=String(i)
}
function initNav(){
 tour.forEach((v,i)=>$('tourSelect').add(new Option(String(i+1).padStart(2,'0')+'  '+v[1],i)))
 $('tourSelect').onchange=e=>{if(e.target.value!=='')visitExhibit(+e.target.value)}
 $('tourNext').onclick=()=>visitExhibit($('tourSelect').value===''?0:(Number($('tourSelect').value)+1)%tour.length)
 $('tourOpen').onclick=()=>{
   document.body.classList.remove('menu')
   dialog('展陈导览','<div id="tourGrid">'+tour.map(([z,t],i)=>'<button data-tour="'+i+'"><b>'+String(i+1).padStart(2,'0')+'</b>'+t+'<span>'+zones[z].name+'</span></button>').join('')+'</div><p class="caption">屏幕、展墙和体验装置随建筑固定。展项画面为示意，进入后可拖动环视。</p>')
   all('[data-tour]').forEach(b=>b.onclick=()=>{hideDialog();visitExhibit(+b.dataset.tour)})
 }

 $('roomList').innerHTML=ids.map(id=>'<button data-zone="'+id+'"><img draggable="false" src="rooms-'+id+'.png" alt=""><div class="roominfo"><b>'+zones[id].name+'</b><span class="small" id="count-'+id+'"></span></div></button>').join('')
 all('[data-zone]').forEach(btn=>btn.onclick=()=>{document.body.classList.remove('menu');go(btn.dataset.zone,model.mode)})
 all('[data-mode]').forEach(btn=>btn.onclick=()=>go(model.zone,btn.dataset.mode))
 all('[data-tool]').forEach(btn=>btn.onclick=()=>setTool(btn.dataset.tool))
}
function go(zone,mode,keep=false){
 if(model.ctx&&mode!=='plan'){toast('此浏览器未启用 WebGL 2，已切换到俯视布置');mode='plan'}
 closePanels();clearHover()
 if(!keep)updateSelection([])
 $('tourSelect').value=''
 model.setView(zone,mode)
 if(keep)updateSelection(selected.filter(it=>it.node.visible))
 const walk=model.mode==='walk'
 $('eyeView').textContent=walk?'切换至 3D 视图':'查看室内灯光'
 $('stage').classList.toggle('walk',walk)
 $('zoneTitle').textContent=zones[zone].name
 all('[data-mode]').forEach(b=>press(b,b.dataset.mode===model.mode))
 $('walls').disabled=walk
 $('scale').textContent='100%'
 updateNav();status();setTool('select')
}
function setTool(t){
 tool=t
 all('[data-tool]').forEach(b=>press(b,b.dataset.tool===t))
 model.el.style.cursor=t==='pan'?'grab':t==='multi'?'crosshair':'default'
 hints()
}
const touch=()=>matchMedia('(pointer:coarse)').matches||innerWidth<700
function hints(){
 let lines
 if(tool==='multi')lines=[['square-dashed','点选多件或框选'],['move','拖动已选家具']]
 else if(model.mode==='walk')lines=touch()?[['footprints','点地面前进'],['move','滑动环视']]:[['footprints','WASD 移动'],['mouse-left','拖动环视'],['mouse-pointer-click','点击地面前往']]
 else if(tool==='pan')lines=[['hand','拖动平移画面'],['mouse',touch()?'双指缩放':'滚轮缩放']]
 else lines=touch()?[['hand','拖动家具'],['orbit',model.mode==='plan'?'拖动平移':'滑动旋转'],['maximize','双指缩放']]:[['mouse-pointer-2','拖动家具'],['mouse-left',model.mode==='plan'?'空白处平移':'空白处旋转'],['mouse','滚轮缩放']]
 $('hint').innerHTML=lines.map(([ic,tx])=>'<span>'+icon(ic,15)+tx+'</span>').join('<i class="divider"></i>')
}
function clearHover(){hover=null;$('tip').hidden=true;if(model.movers)model.paint(selected)}
function updateSelection(arr){
 if(arr.length)closeTray()
 selected=Array.from(new Set(arr));clearHover()
 const h=$('hud');h.hidden=!selected.length
 if(!selected.length)return
 const item=selected[0],single=selected.length===1
 function btn(id,ic,name,label=''){return '<button id="'+id+'" title="'+name+'" aria-label="'+name+'">'+icon(ic,17)+(label?'<span>'+label+'</span>':'')+'</button>'}
 const canGroup=single&&item.set
 h.innerHTML='<b>'+(single?item.n:'已选 '+selected.length+' 件')+'</b>'+(single?'<small class="caption">'+Math.round(item.size[0]*100)+' × '+Math.round(item.size[1]*100)+' cm</small>':'')+
 '<i class="divider"></i>'+btn('ccw','rotate-ccw','向左转 15°')+btn('cw','rotate-cw','向右转 15°')+
 (canGroup?btn('group','group','选择整张拼桌','整桌'):'')+
 btn('send','door-open','移动到其他区域','移至')+btn('duplicate','copy','复制家具','复制')+btn('origin','refresh-cw','所选家具归位','归位')+btn('remove','boxes','收进道具栏','收起')+'<i class="divider"></i>'+btn('deselect','x','取消选择')
 $('ccw').onclick=()=>rotate(15);$('cw').onclick=()=>rotate(-15)
 if(canGroup)$('group').onclick=()=>{const arr=model.movers.filter(o=>o.set===item.set);if(arr.some(o=>!o.node.visible))go('all','plan');updateSelection(arr)}
 $('duplicate').onclick=()=>addFurniture(selected,true);$('remove').onclick=removeFurniture
 $('send').onclick=transfer
 $('origin').onclick=()=>{const before=snapshot();for(const it of selected){it.p=[...it.init];model.apply(it)}commit(before);toast('已将所选家具放回初始位置')}
 $('deselect').onclick=()=>updateSelection([])
}
function centroid(items=selected){
 const sum=[0,0];for(const it of items){sum[0]+=it.p[0];sum[1]+=it.p[1]}
 return sum.map(v=>v/items.length)
}
function place(arr,poses,lock=true){
 const [a,b,c,d]=box(model.zone)
 for(const [x,y] of poses)if(!inside(x,y)||lock&&model.mode!=='walk'&&model.zone!=='all'&&(zoneAt(x)!==model.zone||y<c||y>d))return false
 arr.forEach((it,i)=>{it.p=rounded(poses[i]);model.apply(it)})
 model.request(true);return true
}
function rotate(deg){
 if(!selected.length)return
 const before=snapshot(),[x,y]=centroid(),a=deg*rad,u=Math.cos(a),v=Math.sin(a)
 const good=place(selected,selected.map(({p:[xx,yy,t]})=>[x+(xx-x)*u-(yy-y)*v,y+(xx-x)*v+(yy-y)*u,(t+a)%(Math.PI*2)]))
 if(good)commit(before);else toast('靠近边界，请先向内移动')
}
function translate(dx,dy){
 const before=snapshot()
 if(place(selected,selected.map(({p:[x,y,t]})=>[x+dx,y+dy,t])))commit(before)
}
function transfer(){
 if(!selected.length)return
 const here=selected[0].z
 dialog('移动到其他区域','<p>将所选 '+selected.length+' 件家具保持相对位置，一起移到指定区域。</p><form><label for="destination">目标空间</label><select id="destination">'+ids.map(k=>'<option value="'+k+'" '+(k===here?'disabled':'')+'>'+zones[k].name+'</option>').join('')+'</select><p id="failure"></p><div class="buttons"><button type="button" class="border" id="cancelSend">取消</button><button type="submit" class="primary">确认移动</button></div></form>')
 $('destination').value=ids.find(k=>k!==here)
 $('cancelSend').onclick=hideDialog
 $('dialogBody').querySelector('form').onsubmit=e=>{
   e.preventDefault()
   const dest=$('destination').value,[cx,cy]=centroid(),before=snapshot()
   const [a,b,c,d]=box(dest),mx=dest==='o'?25.2:(a+b)/2
   const occupied=model.movers.filter(it=>it.z===dest&&!selected.includes(it))
   const offsets=[]
   for(let j=-12;j<=12;j++)for(let i=-19;i<=19;i++)offsets.push([i*.28,j*.28])
   offsets.sort(([x,y],[u,v])=>x*x+y*y-u*u-v*v)
   for(const [dx,dy] of offsets){
     const poses=selected.map(({p:[x,y,t]})=>[x-cx+mx+dx,y-cy+.04+dy,t])
     if(poses.some(([x,y],i)=>{
       const pad=Math.max(...selected[i].size.slice(0,2))*.5
       return x<a+pad||x>b-pad||y<c+pad||y>d-pad||!inside(x,y)||occupied.some(o=>Math.hypot(o.p[0]-x,o.p[1]-y)<pad+Math.min(o.size[0],o.size[1])*.5)
     }))continue
     if(place(selected,poses,false)){
       hideDialog();go(dest,model.mode==='walk'?'space':model.mode,true);commit(before);toast('已移至'+zones[dest].name+'，可继续拖动微调');return
     }
   }
   $('failure').textContent='目标区域没有足够的空位，请减少所选数量。'
 }
}
function pointer(ev){
 const r=model.el.getBoundingClientRect();return [ev.clientX-r.left,ev.clientY-r.top]
}
let held=new Set(),fingers=new Map(),pinch=null
function pinchInfo(){
 const [[x,y],[u,v]]=Array.from(fingers.values())
 return [Math.hypot(x-u,y-v),(x+u)/2,(y+v)/2]
}
function start(ev){
 if(ev.button>2)return
 const pt=pointer(ev),[x,y]=pt
 model.el.focus({preventScroll:true});clearHover();model.el.setPointerCapture(ev.pointerId)
 fingers.set(ev.pointerId,pt)
 if(fingers.size>1){
    cancelDrag();pinch=pinchInfo();return
 }
 const pan=tool==='pan'||ev.button!==0||held.has('Space')
 closeTray();if(mobile()&&$('lighting').hidden)closePanels()
 const hit=pan?null:model.pick(x,y),multi=tool==='multi'||ev.shiftKey
 let type=pan?'pan':hit?'move':multi?'box':model.mode==='plan'?'pan':'orbit'
 let g=gesture={type,multi,x,y,px:x,py:y,id:ev.pointerId,hit,moved:false}
 if(hit){
    g.was=selected.includes(hit)
    if(!g.was)updateSelection(multi?[...selected,hit]:[hit])
    g.before=snapshot();g.start=model.ground(x,y);g.center=centroid()
    if(model.mode==='walk'&&(!g.start||g.start.distanceTo(model.eye.position)>16)){
       g.z=Math.min(1.12,hit.size[2]*.75);g.start=model.ground(x,y,g.z)
    }
 }
 if(type==='box')g.add=ev.shiftKey
}
function motion(ev){
 const [x,y]=pointer(ev)
 if(fingers.has(ev.pointerId))fingers.set(ev.pointerId,[x,y])
 if(pinch){
   if(fingers.size>=2){
    const p=pinchInfo()
    if(pinch[0]>3)model.magnify(p[0]/pinch[0],p[1],p[2])
    model.pan(pinch[1],pinch[2],p[1],p[2]);pinch=p
   }
   return
 }
 const g=gesture
 if(!g){
    if(ev.pointerType==='touch'||tool==='pan')return
    let h=model.pick(x,y)
    if(h!==hover){hover=h;model.paint(selected,h)}
    model.el.style.cursor=h?'grab':tool==='multi'?'crosshair':'default'
    const tip=$('tip');tip.hidden=!h||selected.includes(h)
    if(!tip.hidden){tip.textContent=h.n;tip.style.left=clamp(x+14,6,model.width-110)+'px';tip.style.top=Math.max(6,y-39)+'px'}
    return
 }
 if(g.id!==ev.pointerId)return
 if(!g.moved&&Math.hypot(x-g.x,y-g.y)<4)return
 g.moved=true;model.el.style.cursor='grabbing'
 if(g.type==='move'&&g.start){
    $('trayToggle').classList.toggle('dropping',trayDrop(ev))
    const now=model.ground(x,y,g.z||0)
    if(now){
     let dx=now.x-g.start.x,dy=now.y-g.start.y
     if(snap){dx=Math.round((g.center[0]+dx)*10)/10-g.center[0];dy=Math.round((g.center[1]+dy)*10)/10-g.center[1]}
     g.blocked=!place(selected,selected.map(o=>{const [u,v,t]=g.before.items[o.id];return [u+dx,v+dy,t]}))
     if(g.blocked)model.el.style.cursor='not-allowed'
    }
 }else if(g.type==='box'){
   const el=$('markBox');el.hidden=false
   Object.assign(el.style,{left:Math.min(g.x,x)+'px',top:Math.min(g.y,y)+'px',width:Math.abs(g.x-x)+'px',height:Math.abs(g.y-y)+'px'})
 }else if(g.type==='pan'&&model.mode!=='walk')model.pan(g.px,g.py,x,y)
 else if(g.type!=='move')model.orbit(x-g.px,y-g.py)
 g.px=x;g.py=y
}
function release(ev){
 fingers.delete(ev.pointerId)
 if(pinch){if(!fingers.size)pinch=null;return}
 const g=gesture;if(!g||ev.pointerId!==g.id)return
 gesture=null;setTool(tool)
 $('trayToggle').classList.remove('dropping')
 if(g.type==='move'&&g.moved&&trayDrop(ev)){apply(g.before);removeFurniture();return}
 if(g.type==='move'){
    if(g.moved){commit(g.before);if(g.blocked)toast('已到区域边界，可用「移至」跨区搬移')}
    else if(g.was&&g.multi)updateSelection(selected.filter(it=>it!==g.hit))
    else if(g.was&&!g.multi)updateSelection([g.hit])
 }else if(g.type==='box'){
    $('markBox').hidden=true
    const list=model.movers.filter(it=>{
       const [x,y,z]=model.project(it.p[0],it.p[1],it.size[2]*.5)
       return it.node.visible&&z>=-1&&z<=1&&(x-g.x)*(x-g.px)<=0&&(y-g.y)*(y-g.py)<=0
    })
    updateSelection(g.add?selected.concat(list):list)
 }else if(!g.moved){
    updateSelection([])
    if(model.mode==='walk'){
      const p=model.ground(g.x,g.y)
      if(p&&inside(p.x,p.y)){model.walkPos.set(p.x,p.y,1.56);model.updateCamera()}
    }
 }
}
function cancelDrag(){
 $('trayToggle').classList.remove('dropping')
 if(gesture?.before)apply(gesture.before)
 gesture=null;$('markBox').hidden=true
}
function inputs(){
 const el=model.el
 el.addEventListener('pointerdown',start);el.addEventListener('pointermove',motion)
 el.addEventListener('pointerup',release)
 el.addEventListener('pointercancel',()=>{cancelDrag();fingers.clear();pinch=null})
 el.addEventListener('pointerleave',clearHover)
 el.oncontextmenu=e=>e.preventDefault()
 el.addEventListener('wheel',ev=>{ev.preventDefault();if(!gesture)model.magnify(Math.exp(clamp(-ev.deltaY*.0016,-.35,.35)),...pointer(ev))},{passive:false})
 window.addEventListener('blur',()=>{held.clear();cancelDrag();fingers.clear();pinch=null})
 window.addEventListener('keyup',e=>held.delete(e.code))
 window.addEventListener('keydown',e=>{
   if($('modal').open||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)&&e.target.type!=='range')return
   if(e.target.type==='range'&&e.key.startsWith('Arrow'))return
   const k=e.key.toLowerCase()
   if(k==='escape'){cancelDrag();updateSelection([]);closePanels();document.body.classList.remove('menu');return}
   if(gesture)return
   if(e.ctrlKey||e.metaKey){
      if(k==='d'&&selected.length){e.preventDefault();addFurniture(selected,true)}
      if(k==='z'||k==='y'){e.preventDefault();undo(e.shiftKey||k==='y')}
      if(k==='s'){e.preventDefault();saveDialog()}
      return
   }
   if((k==='delete'||k==='backspace')&&selected.length){e.preventDefault();removeFurniture()}
   if(k==='f')go(model.zone,model.mode,true)
   if(k==='r')rotate(e.shiftKey?15:-15)
   if(k==='v'||k==='m'||k==='h')setTool({v:'select',m:'multi',h:'pan'}[k])
   if(k===' '&&e.target===model.el)e.preventDefault()
   if(e.key.startsWith('Arrow')&&selected.length){
     e.preventDefault()
     const step=e.shiftKey?.25:snap?.1:.05
     const u=(k==='arrowright'?1:k==='arrowleft'?-1:0)*step,v=(k==='arrowup'?1:k==='arrowdown'?-1:0)*step
     const a=model.mode==='walk'?model.bearing:model.yaw
     translate(u*Math.cos(a)-v*Math.sin(a),u*Math.sin(a)+v*Math.cos(a))
   }
   held.add(e.code)
   if(model.mode==='walk'&&'wasd'.includes(k)&&!running){last=performance.now();running=true;requestAnimationFrame(walk)}
 })
 let running=false,last=0
 function walk(t){
    const dx=held.has('KeyD')-held.has('KeyA'),dy=held.has('KeyW')-held.has('KeyS')
    if((!dx&&!dy)||model.mode!=='walk'){running=false;return}
    const rate=clamp((t-last)*.003,0,.1);last=t
    model.step(dx*rate,dy*rate);requestAnimationFrame(walk)
 }
}

const types={chair:'座椅',desk:'桌台',storage:'柜架',decor:'陈设',reception:'前台'}
function closeDrawer(){$('drawer').hidden=true;press($('inventory'),false)}
function openDrawer(){
 closeTray()
 if(!$('drawer').hidden){closeDrawer();return}
 closePanels()
 $('drawer').hidden=false;press($('inventory'),true);filter='';$('word').value=''
 $('filters').innerHTML=['',...Object.keys(types)].filter(k=>!k||model.movers.some(o=>o.node.visible&&o.k===k)).map(k=>'<button data-k="'+k+'">'+(types[k]||'全部')+'</button>').join('')
 all('[data-k]').forEach(b=>b.onclick=()=>{filter=b.dataset.k;listItems()})
 listItems();if(!touch())$('word').focus()
}
function listItems(){
 const q=$('word').value.trim(),counts={}
 all('[data-k]').forEach(b=>press(b,b.dataset.k===filter))
 const items=$('items');items.replaceChildren()
 for(const it of model.movers){
    if(!it.node.visible)continue
    const count=counts[it.n]=(counts[it.n]||0)+1
    if(filter&&it.k!==filter||!((it.n+types[it.k]+zones[it.z].name+count+(it.k==='chair'?'椅子凳子板凳':'' )).includes(q)))continue
    const el=document.createElement('button')
    el.innerHTML=icon(({chair:'armchair',desk:'grid-2x2',decor:'package-open',reception:'circle-dot',storage:'box'})[it.k],16)+it.n+' '+String(count).padStart(2,'0')+'<span class="caption">'+zones[it.z].name+'</span>'
    press(el,selected.includes(it))
    el.onclick=()=>{
     const zone=it.z
     if(model.zone==='all'||model.mode==='walk')go(zone,model.mode==='plan'?'plan':'space')
     {model.focus.set(it.p[0],it.p[1],.55);model.zoom=Math.max(1.4,Math.min(2.4,model.zoom));model.updateCamera()}
     updateSelection([it]);closeDrawer()
    }
    el.onmouseenter=()=>model.paint(selected,it)
    el.onmouseleave=()=>model.paint(selected)
    items.append(el)
 }
 if(!items.children.length)items.innerHTML='<p class="small">当前区域没有匹配的家具</p>'
}
function dialog(title,body){
 held.clear();clearHover()
 $('dialogTitle').textContent=title;$('dialogBody').innerHTML=body
 if(!$('modal').open)$('modal').showModal()
}
function hideDialog(){$('modal').close()}
function question(title,body,label,cb){
 dialog(title,'<p></p><div class="buttons"><button class="border" id="cancel">取消</button><button class="primary" id="yes"></button></div>')
 $('dialogBody').querySelector('p').textContent=body;$('yes').textContent=label
 $('cancel').onclick=hideDialog;$('yes').onclick=()=>{hideDialog();cb()}
}
function saveDialog(){
 const plans=loadLocal('plans',[])
 dialog('保存方案','<form><label for="planName">方案名称</label><input id="planName" maxlength="45" required autocomplete="off"><p>包含全馆布置、道具栏和灯光。方案仅存于当前浏览器，不会改变其他访客的布局。请导出文件以备份或换设备。</p><div class="buttons"><button class="border" type="button" id="cancel">取消</button><button class="primary" type="submit">保存方案</button></div></form>')
 $('planName').value=planName||'布置方案 '+(plans.length+1)
 $('planName').select();$('cancel').onclick=hideDialog
 $('dialogBody').querySelector('form').onsubmit=e=>{
    e.preventDefault()
    const name=$('planName').value.trim();if(!name){$('planName').focus();return}
    function save(){
     const updated=[{name,date:Date.now(),state:snapshot()},...plans.filter(p=>p.name!==name)]
     if(persist('plans',updated)){planName=name;hideDialog();storeDraft();toast('已保存「'+name+'」')}
     else{hideDialog();download(name)}
    }
    if(plans.find(p=>p.name===name))question('更新已有方案','将覆盖「'+name+'」上一次保存的布局。','更新方案',save)
    else save()
 }
}
function download(name=''){
 const data={format:'ELC-layout-2',name:name||planName||'空间布局',...snapshot()}
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download='ELC_'+data.name.replace(/[^\w\u4e00-\u9fff-]/g,'_')+'.json'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function replaceLayout(data,name){
 data=normalize(data)
 if(!data){hideDialog();toast('此布局与当前空间不匹配');return}
 const before=snapshot()
 closePanels();apply(data);planName=name;updateSelection([]);commit(before);hideDialog();toast('已载入布局，可撤销')
}
function filesDialog(){
 const plans=loadLocal('plans',[])
 dialog('我的方案','<p>当前浏览器中的保存记录</p><div class="files"></div><p class="caption">方案仅保存在当前浏览器。导出 JSON 可在另一台设备导入，也可用新版 Blender 工程中的「导入网页方案.py」读取。</p><div class="buttons"><button id="upload" class="border">'+icon('file-up')+'导入布局</button><button id="download" class="primary">'+icon('file-down')+'导出当前布局</button></div>')
 const files=$('dialogBody').querySelector('.files')
 if(!plans.length)files.innerHTML='<div class="planrow"><p>还没有命名方案。点击「保存方案」保留当前布局。</p></div>'
 for(const p of plans){
   const el=document.createElement('div');el.className='planrow'
   el.innerHTML='<button title="载入方案"><b></b><small class="caption"></small></button><button class="ic" title="删除方案" aria-label="删除方案">'+icon('trash-2',17)+'</button>'
   el.querySelector('b').textContent=p.name;el.querySelector('small').textContent=new Date(p.date).toLocaleString('zh-CN')
   el.firstChild.onclick=()=>replaceLayout(p.state||p.items,p.name)
   el.lastChild.onclick=()=>question('删除方案','确定要从这台设备删除「'+p.name+'」吗？','删除',()=>{persist('plans',plans.filter(t=>t!==p));if(p.name===planName)planName='';filesDialog()})
   files.append(el)
 }
 $('upload').onclick=()=>$('importer').click()
 $('download').onclick=()=>{download();hideDialog()}
}
$('importer').onchange=async()=>{
 const f=$('importer').files[0];if(!f)return
 try{
   if(f.size>2e6)throw Error()
   const d=JSON.parse(await f.text())
   if(!['ELC-layout-1','ELC-layout-2'].includes(d.format))throw Error()
   replaceLayout(d.format==='ELC-layout-1'?d.items:d,typeof d.name==='string'?d.name.slice(0,45):'导入方案')
 }catch{hideDialog();toast('导入失败，请选择完整的 ELC 布局 JSON')}
 $('importer').value=''
}
let catalogue=[],catalogKind='',lightBefore=null
const token=()=>'new-'+crypto.randomUUID()
let tray=[]
const qty=entries=>entries.reduce((n,entry)=>n+Object.keys(entry.items).length,0)
function collect(entry){
 return Object.entries(entry.items).map(([id,p])=>{
   const extra=entry.added[id],base=extra?extra[0]:id
   const t=model.templates.get(base)
   return {...t,id,base,set:extra?extra[1]:t.set,z:zoneAt(p[0]),p}
 })
}
function trayDrop(e){
 const b=$('trayToggle').getBoundingClientRect()
 return e.clientX>=b.left-5&&e.clientX<=b.right+5&&e.clientY>=b.top-8&&e.clientY<=b.bottom+8
}
function closeTray(){
 $('tray').hidden=true;press($('trayToggle'),false)
}
function renderTray(){
 const n=qty(tray)
 $('trayN').textContent=n;$('trayN').hidden=!n
 $('trayCount').textContent=n?'共 '+n+' 件':''
 if($('tray').hidden)return
 const list=$('trayList');list.replaceChildren()
 $('putAway').hidden=!selected.length
 $('putAway').textContent='收起所选 '+selected.length+' 件'
 if(!n){
   list.innerHTML='<div class="emptyTray">'+icon('boxes',28)+'<div><b>暂存不需要的家具</b><p>选中家具点「收起」，或直接拖到下方道具栏。多件家具会保留相对位置。</p></div></div>'
   return
 }
 for(const [index,entry] of tray.entries()){
   const objs=collect(entry),o=objs[0],many=objs.length>1
   const flower=objs.length===6&&o.set&&objs.every(q=>q.set===o.set)
   const types=new Set(objs.map(q=>q.n))
   let name=flower?'六瓣拼桌 · 整桌':many?(types.size===1?o.n:'组合家具')+' × '+objs.length:o.n
   let photo=catalogue.findIndex(e=>e.ids.includes(o.base))
   if(o.n==='六瓣拼桌')photo=flower?1:11
   else if(photo<0)photo=catalogue.findIndex(e=>model.templates.get(e.ids[0]).parts[0][0]===o.parts[0][0])
   if(photo<0)photo=catalogue.findIndex(e=>model.templates.get(e.ids[0]).n===o.n)
   const el=document.createElement('article')
   const from=objs.some(q=>q.z!==o.z)?'多个区域':zones[o.z].name
   el.innerHTML='<div><img alt="" src="./catalog-'+Math.max(0,photo)+'.png"><section><b>'+name+'</b><small>'+from+'</small></section><button class="ic erase" aria-label="删除这组道具" title="从道具栏删除">'+icon('trash-2',16)+'</button></div><div><button class="primary here">放到当前区域</button><button class="border restore">放回原位</button></div>'
   el.querySelector('.here').onclick=()=>addFurniture(objs,false,index)
   el.querySelector('.restore').onclick=()=>restoreTray(index)
   el.querySelector('.erase').onclick=()=>question('从道具栏删除','将「'+name+'」从本方案的道具栏移除，可撤销。家具库仍保留同款。','删除',()=>{
     const before=snapshot();tray.splice(index,1);commit(before)
   })
   list.append(el)
 }
}
function openTray(){
 closePanels();$('toast').hidden=true
 $('tray').hidden=false;press($('trayToggle'),true);renderTray();$('trayList').scrollLeft=0
}
function restoreTray(index,poses=null,destination=null){
 const before=snapshot(),entry=tray[index],keys=Object.keys(entry.items)
 tray.splice(index,1)
 const state=snapshot()
 const src=keys.map(k=>zoneAt(entry.items[k][0]))
 const zone=destination||(new Set(src).size>1?'all':src[0])
 keys.forEach((k,i)=>{state.items[k]=poses?poses[i]:entry.items[k]})
 Object.assign(state.added,entry.added)
 apply(state)
 go(zone,model.mode==='walk'?'space':model.mode)
 const moved=model.movers.filter(o=>Object.hasOwn(entry.items,o.id))
 updateSelection(moved);commit(before)
 toast(poses?'已放入'+zones[zone].name+'，可继续拖动':'已恢复收起时的位置和朝向')
}
function removeFurniture(){
 if(!selected.length)return
 const before=snapshot(),items={},added={}
 for(const o of selected){
   items[o.id]=before.items[o.id]
   if(o.base)added[o.id]=before.added[o.id]
 }
 tray.unshift({items,added})
 model.remove(selected)
 updateSelection([]);commit(before);openTray()
}

function addFurniture(list,duplicate=false,index=null){
 if(!list.length)return
 if(index===null&&model.movers.length+qty(tray)+list.length>750){toast('当前布局最多容纳 750 件家具');return}
 const before=snapshot(),[cx,cy]=centroid(list)
 const which=model.zone==='all'||model.mode==='walk'?zoneAt(duplicate?cx:model.mode==='walk'?model.walkPos.x:model.focus.x):model.zone
 const [a,b,c,d]=box(which)
 const clampPos=(x,l,h)=>clamp(x,l+.15,h-.15)
 const ox=duplicate?cx:clampPos(model.mode==='walk'?model.walkPos.x-2.4*Math.sin(model.bearing):model.focus.x,a,b)
 const oy=duplicate?cy:clampPos(model.mode==='walk'?model.walkPos.y+2.4*Math.cos(model.bearing):model.focus.y,c,d)
 const occupied=model.movers.filter(o=>o.z===which)
 const samples=[]
 for(let i=-24;i<=24;i++)for(let j=-24;j<=24;j++)samples.push([i*.25,j*.25])
 samples.sort(([x,y],[a,b])=>x*x+y*y-a*a-b*b)
 let placements=null,alt=null
 for(const [dx,dy] of samples){
    const poses=list.map(o=>rounded([o.p[0]-cx+ox+dx,o.p[1]-cy+oy+dy,o.p[2]]))
    if(poses.some(([x,y,t],i)=>{
     const [w,h]=list[i].size,ex=(w*Math.abs(Math.cos(t))+h*Math.abs(Math.sin(t)))*.5,ey=(w*Math.abs(Math.sin(t))+h*Math.abs(Math.cos(t)))*.5
     return x<a+ex||x>b-ex||y<c+ey||y>d-ey||!inside(x,y)||!inside(x+ex,y+ey)||!inside(x-ex,y-ey)
    }))continue
    if(!alt&&(!duplicate||Math.hypot(dx,dy)>.5))alt=poses
    if(poses.every(([x,y,t],i)=>!occupied.some(o=>Math.hypot(o.p[0]-x,o.p[1]-y)<Math.max(...list[i].size.slice(0,2))*.5+Math.max(...o.size.slice(0,2))*.48+.02))){placements=poses;break}
 }
 if(!placements&&!alt){toast('此处空间不足，请换个区域');return}
 if(index!==null){restoreTray(index,placements||alt,which);return}
 const groups=new Map()
 const created=list.map((o,i)=>{
   const base=o.base||o.id
   if(o.set&&!groups.has(o.set))groups.set(o.set,token())
   return model.spawn(token(),base,groups.get(o.set)||'',(placements||alt)[i])
 })
 closePanels()
 if(model.zone==='all')go(which,model.mode)
 model.refresh()
 if(model.mode!=='walk'){
    const [x,y]=centroid(created),[u,v]=model.project(x,y,.63)
    if(u<64||v<105||u>model.width-70||v>model.height-120){model.focus.set(x,y,.72);model.updateCamera()}
 }
 updateSelection(created);commit(before)
 toast((duplicate?'已复制 ':'已添加 ')+created.length+' 件'+(placements?'，拖动可调整':'，请拖开重叠的家具'))
}
function closePanels(){
 closeTray()
 closeDrawer()
 for(const [div,button] of [['library','add'],['lighting','light']]){
   $(div).hidden=true;press($(button),false)
 }
}
function showPanel(div,btn){
 $('toast').hidden=true
 const show=$(div).hidden
 closePanels()
 if(show){$(div).hidden=false;press($(btn),true)}
 return show
}
function catalogCards(){
 $('products').replaceChildren()
 for(const [i,e] of catalogue.entries()){
   if(catalogKind&&e.kind!==catalogKind)continue
   const card=document.createElement('button')
   card.innerHTML='<img src="catalog-'+i+'.png" alt="" loading="lazy"><span>'+e.name+'</span>'+icon('plus',15)
   card.onclick=()=>addFurniture(e.ids.map(id=>model.templates.get(id)))
   $('products').append(card)
 }
 all('#categories button').forEach(btn=>press(btn,btn.dataset.kind===catalogKind))
}
function syncLighting(){
 if(!$('ranges').children.length)return
 const l=model.light
 for(const [k,[,,,step,unit]] of Object.entries(lightRanges)){
   const el=$('range-'+k)
   el.value=l[k];$('val-'+k).textContent=l[k]+unit
 }
 all('[data-style]').forEach(el=>press(el,Object.keys(lightRanges).every(k=>presets[el.dataset.style][k]===l[k])))
}
function finishLight(){
 if(lightBefore){const b=lightBefore;lightBefore=null;commit(b)}
}
function studioTools(){
 $('trayToggle').onclick=()=>$('tray').hidden?openTray():closeTray()
 $('closeTray').onclick=closeTray
 $('putAway').onclick=removeFurniture
 $('trayList').onwheel=e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX))$('trayList').scrollLeft+=e.deltaY}

 $('add').onclick=()=>{if(showPanel('library','add')){catalogKind='';catalogCards()}}
 $('light').onclick=()=>{if(model.ctx){toast('灯光渲染需要支持 WebGL 2 的浏览器');return}updateSelection([]);showPanel('lighting','light')}
 $('dismissLight').onclick=$('dismissLib').onclick=closePanels
 $('categories').innerHTML=['',...Object.keys(types)].map(k=>'<button data-kind="'+k+'">'+(types[k]||'全部')+'</button>').join('')
 all('#categories button').forEach(btn=>btn.onclick=()=>{catalogKind=btn.dataset.kind;catalogCards()})
 $('styles').innerHTML=presets.map((p,i)=>'<button data-style="'+i+'">'+icon(p.icon,18)+p.name+'</button>').join('')
 all('[data-style]').forEach(btn=>btn.onclick=()=>{
   const before=snapshot();model.adjust(presets[btn.dataset.style]);syncLighting();commit(before)
 })
 for(const [k,[label,min,max,step]] of Object.entries(lightRanges)){
    const row=document.createElement('label')
    row.innerHTML='<span>'+label+'<output id="val-'+k+'"></output></span><input id="range-'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" aria-label="'+label+'">'
    $('ranges').append(row)
    const el=row.querySelector('input')
    el.oninput=()=>{if(!lightBefore)lightBefore=snapshot();model.adjust({...model.light,[k]:+el.value});syncLighting()}
    el.onchange=el.onblur=finishLight
 }
 syncLighting()
 $('renderImage').onclick=async()=>{
   const btn=$('renderImage'),original=btn.innerHTML
   btn.disabled=true;btn.textContent='正在渲染…'
   clearHover();model.paint([])
   try{
     await new Promise(resolve=>requestAnimationFrame(resolve))
     const blob=await model.takePhoto()
     if(!blob)throw Error()
     const a=document.createElement('a')
     a.href=URL.createObjectURL(blob);a.download='ELC_'+zones[model.zone].name+'_'+(planName||'灯光效果')+'.png';a.click()
     setTimeout(()=>URL.revokeObjectURL(a.href),7000)
     toast('已生成无界面的 PNG 效果图')
   }catch(e){console.error(e);toast('当前设备未能导出，请关闭其他页面后重试')}
   finally{btn.disabled=false;btn.innerHTML=original;model.paint(selected)}
 }
 $('eyeView').onclick=()=>{go(model.zone,model.mode==='walk'?'space':'walk');if(!mobile())showPanel('lighting','light')}
}

function buttons(){
 $('closeModal').onclick=hideDialog
 $('modal').addEventListener('click',e=>{if(e.target===$('modal')&&e.clientX<$('modal').getBoundingClientRect().left)hideDialog()})
 $('help').onclick=()=>{
   document.body.classList.remove('menu')
   dialog('操作指南','<div id="guide">'+[
      ['plus','添加家具','点「添加」，选择款式放入当前区域'],
      ['boxes','收进道具栏','选中点收起、按 Delete 或拖入道具栏'],
      ['trash-2','放回或删除','在道具栏可放回原位、换区或删除'],
      ['sun','灯光渲染','调节预设、窗光、室内灯、色温和曝光'],
      ['sparkles','仿真渲染','选择漫游视角后，使用光线追踪出图'],
      ['mouse-pointer-2','移动家具','按住拖动，方向键微调'],
      ['rotate-cw','旋转家具','选中后按 R 或使用旋转按钮'],
      ['square-dashed','组合调整','点多选或 Shift 加选，再一起拖动'],
      ['door-open','跨区搬移','选择家具，点击「移至」'],
      ['orbit','调整视角','拖空白处旋转，右键拖动平移'],
      ['mouse','缩放与复位','滚轮或双指缩放，F 复位'],
      ['footprints','室内漫游','拖动画面环视，点地面或用 WASD'],
      ['undo-2','撤销与重做','⌘ / Ctrl + Z，按住 Shift 重做']
   ].map(([ic,title,msg])=>'<div>'+icon(ic,17)+title+'<span>'+msg+'</span></div>').join('')+'</div><p>可整桌选择六瓣拼桌，也可以单独移动每一瓣。开启吸附后，拖动按 10 厘米对齐。墙体按钮可降低隔墙，以便选取被挡住的家具。</p><p class="caption">空间根据 720 云全景与装修实拍估测，展陈为固定模型，家具可自由摆放，未强制避让墙体和其他物件。尺寸和通道请现场复核。</p>')
 }
 $('showRooms').onclick=()=>mobile()?document.body.classList.add('menu'):document.body.classList.remove('collapsed')
 $('hideRooms').onclick=()=>mobile()?document.body.classList.remove('menu'):document.body.classList.add('collapsed')
 $('cover').onclick=()=>document.body.classList.remove('menu')
 $('reset').onclick=()=>question('重置全馆布局','将恢复初始家具和灯光，移除新增物件并清空道具栏。已保存的命名方案不会被删除。','重置全馆',()=>{document.body.classList.remove('menu');replaceLayout(initial(),'');go(model.zone,model.mode);toast('已恢复全馆初始布局，可撤销')})
 $('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true)
 $('inventory').onclick=openDrawer;$('closeDrawer').onclick=closeDrawer;$('word').oninput=listItems
 $('save').onclick=saveDialog;$('files').onclick=filesDialog
 $('closer').onclick=()=>model.magnify(1.2);$('farther').onclick=()=>model.magnify(1/1.2)
 $('fit').onclick=$('scale').onclick=()=>go(model.zone,model.mode,true)
 $('snap').onclick=()=>{snap=!snap;press($('snap'),snap);toast(snap?'已开启 10 厘米吸附':'已关闭吸附')}
 $('walls').onclick=()=>{model.hiddenWalls=!model.hiddenWalls;model.lowWalls();model.request(true);press($('walls'),model.hiddenWalls);toast(model.hiddenWalls?'已降低墙体':'已恢复墙体')}
 $('full').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch{document.body.classList.toggle('collapsed');document.body.classList.toggle('wide');toast('已切换专注视图')}
 }
 document.onfullscreenchange=()=>{$('full').innerHTML=icon(document.fullscreenElement?'minimize':'maximize')}
}
async function init(){
  model.onView=(scale,yaw)=>{$('scale').textContent=Math.round(scale*100)+'%';$('dial').style.transform='rotate('+(-yaw)+'rad)'}
  ;[catalogue]=await Promise.all([fetch('./catalog-list.json').then(r=>r.json()),model.start()])
  initNav();buttons();inputs();studioTools()
  const saved=loadLocal('draft',null)
  if(normalize(saved)){apply(normalize(saved));lastSaved=true}
  window.addEventListener('hashchange',()=>{const i=Number(location.hash.split('#tour=')[1])-17;if(tour[i]&&!model.ctx)visitExhibit(i)})
  const entry=Number(location.hash.match(/^#tour=(\d+)$/)?.[1])-17
  if(tour[entry]&&!model.ctx)visitExhibit(entry);else go('b','space')
  $('load').hidden=true
  window.addEventListener('resize',hints)
}
init().catch(e=>{
 console.error(e);$('load').innerHTML='<strong>空间载入失败</strong><span>请检查网络连接后重新加载</span><button class="border" id="retry">重新加载</button>';$('retry').onclick=()=>location.reload()
})

function openPhysical(){
 closePanels();clearHover();updateSelection([])
 dialog('仿真渲染','<div id="traceWindow"><div id="traceView"></div><p id="traceMsg">按当前布置计算间接光、反射和软阴影。室内效果请先选「漫游」。</p><progress id="percent" value="0" max="1" hidden></progress><div class="traceButtons"><select aria-label="渲染质量" id="quality"><option value="640">预览 · 640 px</option><option value="1280">精细 · 1280 px</option><option value="1920">高清 · 1920 px</option></select><button class="primary" id="compute">'+icon('sparkles',16)+'开始渲染</button><button class="border" id="stopTrace" hidden>完成当前帧</button><button class="primary" id="getTrace" hidden>下载 PNG</button></div><small>由当前设备的显卡计算。采样越多，噪点越少。可提前结束并下载当前画面。</small></div>')
 const box=$('traceView'),msg=$('traceMsg'),compute=$('compute'),level=$('quality'),bar=$('percent'),done=$('stopTrace'),save=$('getTrace')
 let job
 function cleanup(){
   if(!job)return
   job.cancel=true
   if(job.cleanup)job.cleanup()
   job=null
 }
 $('modal').addEventListener('close',cleanup,{once:true})
 const paint=()=>{
   const c=document.createElement('canvas');c.width=model.el.width;c.height=model.el.height
   model.draw(true);const g=c.getContext('2d');g.fillStyle='#eef1f4';g.fillRect(0,0,c.width,c.height);g.drawImage(model.el,0,0)
   box.replaceChildren(c)
 }
 requestAnimationFrame(()=>{if(!job&&$('modal').open&&box.isConnected)paint()})
 compute.onclick=async()=>{
   cleanup()
   const canvas=document.createElement('canvas')
   const running=job={cancel:false,stop:false,status(s,v){
     if(running.cancel)return
     msg.textContent=s;bar.value=v
     if(v>0){box.replaceChildren(canvas);done.disabled=false}
   }}
   compute.hidden=level.hidden=save.hidden=true;done.hidden=bar.hidden=false;done.disabled=true
   running.status('正在加载渲染器…',0)
   try{
     const {trace}=await import('./physical.js')
     if(running.cancel)return
     await trace(model,canvas,+level.value,({640:32,1280:96,1920:192})[level.value],running)
     if(running.cancel)return
     save.hidden=false
     save.onclick=()=>canvas.toBlob(blob=>{
       if(!blob){toast('无法保存图片');return}
       const a=document.createElement('a');a.download='ELC_'+zones[model.zone].name+'_仿真.png';a.href=URL.createObjectURL(blob)
       a.click();setTimeout(()=>URL.revokeObjectURL(a.href),8000)
     },'image/png')
   }catch(e){
     if(running.cancel)return
     console.error(e)
     msg.textContent='当前设备无法完成光线追踪，请使用「导出当前视角 PNG」或切换支持浮点渲染的电脑。'
     bar.hidden=true;paint()
   }finally{
     if(!running.cancel){compute.hidden=level.hidden=false;done.hidden=true;compute.textContent='再次渲染'}
   }
 }
 done.onclick=()=>{if(job)job.stop=true}
}
$('physical').onclick=openPhysical
