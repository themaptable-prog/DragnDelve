'use strict';

const $=id=>document.getElementById(id);
const stageNames=['Layout','Furnishings','Monsters','Discoveries'];
const generators=[
  null,
  (map,variant)=>DungeonGenerator.furnishings(map,variant),
  (map,variant)=>DungeonGenerator.population(map,readDensity(),variant),
  (map,variant)=>DungeonGenerator.discoveries(map,variant)
];
const stageSummaries=[
  map=>map.rooms.length+' rooms · '+map.branches.length+' branches',
  map=>map.objects.filter(o=>o.type==='chest').length+' chests · '+map.props.length+' props',
  map=>map.enemies.filter(e=>!e.disabled).length+' monsters · '+map.density+'× density',
  map=>map.secrets.length+' secrets · '+map.traps.length+' traps · '+map.encounters.length+' encounters'
];
const palettes={
  route:'#667a80',start:'#99e2b7',end:'#f5cc80',checkpoint:'#87d6e0',door:'#dbaa78',gate:'#dba9f2',switch:'#f0a6e0',
  gem:'#76dbff',guardian:'#ff947e',key:'#ffe2a0',shop:'#c8b0ef',chest:'#f2c581',torch:'#d3a76f',prop:'#86a3a8',
  enemy:'#e68176',elite:'#ffaf9b',chart:'#e4cfaf',secret:'#8fd3a7',trap:'#e296cc',trial:'#c6acff'
};
const snapshots=[];
const canvas=$('map'),ctx=canvas.getContext('2d');
const camera={scale:1,x:0,y:0,width:0,height:0,rotated:matchMedia("(min-width: 691px)").matches,fit:true};
let active=0,marked=null,markers=[],pointer=null;
let staticMap=null;

function options(select,labels) {
  select.replaceChildren(...labels.map((label,index)=>new Option(label,index)));
}
function refreshFloorOptions() {
  const index=+$('level').value;
  options($('level'),DUNGEONS[+$('dungeon').value].levels.map(([name],level)=>(level+1)+' · '+name));
  $('level').value=index;
}
function readDensity() {
  return Number($('density').value);
}
function rebuildLayout(variant=0,base=snapshots[0]?.base) {
  const requested=$('seed').valueAsNumber;
  const seed=Number.isFinite(requested)?clamp(Math.trunc(requested),0,4294967295):0;
  if(!variant) base={dungeon:+$('dungeon').value,level:+$('level').value,seed};
  $('dungeon').value=base.dungeon;
  refreshFloorOptions();
  $('level').value=base.level;
  $('seed').value=base.seed;
  const map=DungeonGenerator.layout(base,variant);
  snapshots.splice(0,snapshots.length,{map,variant,base});
  showStage(0,true);
  $('notice').textContent='Layout generated. Seed '+map.seed+'.';
}
function generateStage(index) {
  if(index===0) {rebuildLayout(snapshots[0].variant+1);return;}
  if(!snapshots[index-1]) return;
  const variant=snapshots[index]?snapshots[index].variant+1:0;
  const map=generators[index](snapshots[index-1].map,variant);
  snapshots.splice(index,snapshots.length-index,{map,variant});
  showStage(index);
  $('notice').textContent=stageNames[index]+' generated. '+stageSummaries[index](map)+'.';
}
function showStage(index,fit=false) {
  active=index;marked=null;
  const {map,variant}=snapshots[index];
  $('floorName').textContent=map.name;
  $('floorMeta').textContent=stageNames[index]+' · '+map.width+' × '+map.height+' tiles · Seed '+map.seed+
    (variant?' · Variant '+variant:'');
  for(const [i,row] of Array.from($('stages').children).entries()) {
    const [view,run]=row.children, snapshot=snapshots[i];
    view.disabled=!snapshot;
    view.setAttribute('aria-pressed',i===index);
    view.querySelector('small').textContent=snapshot?stageSummaries[i](snapshot.map)+(snapshot.variant?' · V'+snapshot.variant:''):'Waiting for '+stageNames[i-1].toLowerCase();
    run.disabled=i>0&&!snapshots[i-1];
    run.textContent=snapshot?'Reroll':'Generate';
    run.setAttribute('aria-label',run.textContent+' '+stageNames[i].toLowerCase());
  }
  staticMap=buildFloorImage(map);
  markers=mapMarkers(map);
  renderLegend(map);
  inspect(null);
  if(fit) fitMap();
  else paint();
}
function buildFloorImage(map) {
  const bitmap=document.createElement('canvas');
  bitmap.width=map.width;bitmap.height=map.height;
  const g=bitmap.getContext('2d');
  const palette=['#12161d','#566773','#607260','#6f6355'];
  for(let y=0;y<map.height;y++) {
    let x=0;
    while(x<map.width) {
      const style=map.floor(x,y);
      const start=x++;
      while(x<map.width&&map.floor(x,y)===style) x++;
      if(style) {g.fillStyle=palette[style];g.fillRect(start,y,x-start,1);}
    }
  }
  return bitmap;
}
function mapMarkers(map) {
  const items=[];
  const add=(entry,group,label,detail,shape='circle',size=4)=>items.push({
    x:entry.x/TILE,y:entry.y/TILE,group,label,detail,shape,size
  });
  for(const room of map.rooms) add(room,'route','Room '+(room.i+1),map.stages[room.stage-1]+' · '+(2*room.rx+1)+' × '+(2*room.ry+1)+' tiles','room',2);
  for(const branch of map.branches) add(branch.to,'route','Branch off room '+(branch.room+1),'Branch grade '+branch.grade,'diamond',3);
  for(const gem of map.gems) add(gem,'gem','Exit gem','Required for the level exit','diamond');
  for(const gate of map.gates) add({x:gate.x+gate.w/2,y:gate.y+gate.h/2},'gate','Guardian gate','Opens when the earlier guardian is defeated','gate');
  for(const [room,keeper] of Object.entries(map.layout.keykeepers)) {
    if(!map.enemies) add(center(keeper.x,keeper.y),'key','Keykeeper position','Required for the door to room '+(+room+1),'diamond',3);
  }
  for(const index of map.layout.guardianRooms) {
    const {mx,my}=map.rooms[index];
    if(!map.enemies) add(center(mx,my+2),'guardian','Guardian position','Required fight in room '+(index+1),'square',4);
  }
  for(const obj of map.objects) {
    switch(obj.type) {
      case 'checkpoint': add(obj,obj.id==='camp0'?'start':'checkpoint',obj.id==='camp0'?'Start · Waystone':obj.name,obj.id==='camp0'?'Party entrance':'Checkpoint in room '+(obj.i+1),'square',5);break;
      case 'exit': add(obj,'end','Exit',obj.name,'square',5);break;
      case 'back': add(obj,'start',obj.name,'Return passage','diamond',3);break;
      case 'door': add(obj,obj.name==='Rune gate'?'gate':'door',obj.name,obj.name==='Rune gate'?'Find the matching switch':obj.key,'gate');break;
      case 'switch': add(obj,'switch',obj.name,'Opens '+obj.door,'diamond');break;
      case 'shop': add(obj,'shop',obj.name,'Shop','square');break;
      case 'chest': add(obj,'chest',obj.name,'Treasure grade '+obj.grade,'square');break;
      case 'chart': add(obj,'chart',obj.name,'Reveals the floor map','square');break;
      case 'secret': add(obj,'secret',obj.name,'Enter the hidden chamber here','diamond');break;
      case 'trial': add(obj,'trial',obj.name,'Optional side encounter','diamond');break;
      case 'trial-ward':
      case 'trial-cache': add(obj,'trial',obj.name,'Part of '+obj.trial,'square',3);break;
    }
  }
  for(const torch of map.torches||[]) add(torch,'torch',torch.type,'Light fixture','circle',2);
  for(const prop of map.props||[]) add(prop,'prop',prop.type,FIXTURE[prop.type].solid?'Solid fixture':'Decoration','square',2);
  for(const enemy of map.enemies||[]) {
    if(enemy.disabled) continue;
    const group=enemy.key?'key':enemy.rank>=4?'guardian':enemy.rank>=2?'elite':'enemy';
    add(enemy,group,enemy.name,'ID '+enemy.id+' · Rank '+enemy.rank+
      (enemy.key?' · '+enemy.key:'')+(enemy.affliction?' · '+AFFLICTIONS[enemy.affliction].label:''),enemy.key?'diamond':enemy.rank>=4?'square':'circle',enemy.rank===1?1.5:4);
  }
  for(const trap of map.traps||[]) add(trap,'trap','Trap room','Room '+(trap.room+1)+' · '+trap.enemies.length+' enemies','trap',5);
  return items.sort((a,b)=>a.size-b.size);
}
function renderLegend(map) {
  const groups=[
    ['start','Entrance'],['end','Exit'],['checkpoint','Checkpoint'],['route','Rooms & branches'],['door','Iron door'],['gate','Gate'],
    ['switch','Switch'],['gem','Gem'],['guardian',map.enemies?'Guardian':'Guardian site'],['key',map.enemies?'Keykeeper':'Keykeeper site'],
    ['chest','Chest'],['shop','Shop'],['torch','Light'],['prop','Prop'],['enemy','Monster'],['elite','Elite'],['chart','Wall map'],
    ['secret','Hidden room'],['trap','Trap room'],['trial','Side encounter']
  ];
  $('legend').replaceChildren(...groups.filter(([id])=>markers.some(mark=>mark.group===id)).map(([id,label])=>{
    const span=document.createElement('span'),swatch=document.createElement('i');
    swatch.style.setProperty('--marker',palettes[id]);
    span.append(swatch,label);
    return span;
  }));
}
function mapBounds() {
  return camera.rotated?[staticMap.height,staticMap.width]:[staticMap.width,staticMap.height];
}
function point(x,y) {
  return camera.rotated?[camera.x+y*camera.scale,camera.y+(staticMap.width-x)*camera.scale]:
    [camera.x+x*camera.scale,camera.y+y*camera.scale];
}
function fitMap() {
  if(!staticMap) return;
  const [w,h]=mapBounds();
  camera.fit=true;
  camera.scale=Math.max(.1,Math.min((camera.width-24)/w,(camera.height-24)/h));
  camera.x=(camera.width-w*camera.scale)/2;camera.y=(camera.height-h*camera.scale)/2;
  paint();
}
function paint() {
  if(!staticMap||!camera.width) return;
  ctx.clearRect(0,0,camera.width,camera.height);
  ctx.save();
  ctx.translate(camera.x,camera.y);
  ctx.scale(camera.scale,camera.scale);
  if(camera.rotated) {ctx.translate(0,staticMap.width);ctx.rotate(-Math.PI/2);}
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(staticMap,0,0);
  ctx.restore();
  const {map}=snapshots[active];
  for(const trap of map.traps||[]) {
    ctx.fillStyle='#ed92c638';
    for(const edge of trap.walls) {
      const a=point(edge.x/TILE,edge.y/TILE),b=point((edge.x+edge.w)/TILE,(edge.y+edge.h)/TILE);
      ctx.fillRect(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(1,Math.abs(a[0]-b[0])),Math.max(1,Math.abs(a[1]-b[1])));
    }
  }
  for(const item of markers) drawMarker(item);
}
function drawMarker(item) {
  const [x,y]=point(item.x,item.y),size=item.size;
  if(x<-20||x>camera.width+20||y<-20||y>camera.height+20) return;
  ctx.fillStyle=palettes[item.group];ctx.strokeStyle=ctx.fillStyle;
  if(item.shape==='square') ctx.fillRect(x-size,y-size,2*size,2*size);
  else if(item.shape==='circle'||item.shape==='room') {
    ctx.beginPath();ctx.arc(x,y,size,0,2*Math.PI);ctx.fill();
    if(item.shape==='room'&&camera.scale>2.1) {
      ctx.font='10px ui-monospace,monospace';ctx.fillStyle='#f0e4d0';ctx.fillText(item.label.slice(5),x+5,y-4);
    }
  } else if(item.shape==='gate') {
    const length=widthForGate(item),w=camera.rotated?3:length,h=camera.rotated?length:3;
    ctx.fillRect(x-w/2,y-h/2,w,h);
  } else {
    ctx.beginPath();ctx.moveTo(x,y-size);ctx.lineTo(x+size,y);ctx.lineTo(x,y+size);ctx.lineTo(x-size,y);ctx.closePath();
    if(item.shape==='trap') ctx.stroke();else ctx.fill();
  }
  if(item===marked) {
    ctx.strokeStyle='#fff5df';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(x,y,size+5,0,2*Math.PI);ctx.stroke();
  }
}
function widthForGate(item) {
  const map=snapshots[active].map;
  const gate=[...map.doors,...map.gates].find(entry=>Math.abs((entry.x+entry.w/2)/TILE-item.x)<.01&&
    Math.abs((entry.y+entry.h/2)/TILE-item.y)<.01);
  return Math.max(7,(gate?.w||3*TILE)/TILE*camera.scale);
}
function inspect(item) {
  marked=item;
  $('featureName').textContent=item?.label||'Inspect the map';
  $('featureDetail').textContent=item?item.detail+' · Tile '+Math.floor(item.x)+', '+Math.floor(item.y):'Tap a room or marker to see its details.';
}
function zoom(factor,x=camera.width/2,y=camera.height/2) {
  const next=clamp(camera.scale*factor,.25,26),change=next/camera.scale;
  camera.x=x-(x-camera.x)*change;camera.y=y-(y-camera.y)*change;camera.scale=next;camera.fit=false;
  paint();
}
function position(event) {
  const rect=canvas.getBoundingClientRect();
  return [event.clientX-rect.left,event.clientY-rect.top];
}
canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0||pointer) return;
  const [x,y]=position(event);
  pointer={id:event.pointerId,x,y,fromX:x,fromY:y,moved:false};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove',event=>{
  if(pointer?.id!==event.pointerId) return;
  const [x,y]=position(event);
  pointer.moved ||= Math.hypot(x-pointer.fromX,y-pointer.fromY)>4;
  if(pointer.moved) {
    camera.x+=x-pointer.x;camera.y+=y-pointer.y;camera.fit=false;
    canvas.classList.add('dragging');paint();
  }
  pointer.x=x;pointer.y=y;
});
canvas.addEventListener('pointerup',event=>{
  if(pointer?.id!==event.pointerId) return;
  if(!pointer.moved) {
    const [x,y]=position(event);
    let match=null,distance=14;
    for(const item of markers) {
      const [px,py]=point(item.x,item.y),d=Math.hypot(px-x,py-y);
      if(d<=distance) {match=item;distance=d;}
    }
    inspect(match);paint();
  }
  pointer=null;canvas.classList.remove('dragging');
});
canvas.addEventListener('pointercancel',()=>{pointer=null;canvas.classList.remove('dragging');});
canvas.addEventListener('wheel',event=>{
  event.preventDefault();zoom(Math.exp(-event.deltaY*.002),...position(event));
},{passive:false});
canvas.addEventListener('keydown',event=>{
  const shifts={ArrowUp:[0,36],ArrowDown:[0,-36],ArrowLeft:[36,0],ArrowRight:[-36,0]};
  const shift=shifts[event.key];
  if(!shift) return;
  event.preventDefault();camera.x+=shift[0];camera.y+=shift[1];camera.fit=false;paint();
});
const resize=new ResizeObserver(()=>{
  const {width,height}=canvas.getBoundingClientRect(), pixelRatio=Math.min(2,devicePixelRatio||1);
  camera.width=width;camera.height=height;
  canvas.width=Math.round(width*pixelRatio);canvas.height=Math.round(height*pixelRatio);
  ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
  if(camera.fit) fitMap();else paint();
});
resize.observe($('mapWrap'));
$('plus').onclick=()=>zoom(1.4);
$('minus').onclick=()=>zoom(1/1.4);
$('fit').onclick=fitMap;
$('rotate').setAttribute('aria-pressed',camera.rotated);
$('rotate').onclick=()=>{
  camera.rotated=!camera.rotated;
  $('rotate').setAttribute('aria-pressed',camera.rotated);
  fitMap();
};
$('dungeon').onchange=refreshFloorOptions;
$('newLayout').onclick=()=>rebuildLayout();
$('shuffle').onclick=()=>{
  $('seed').value=crypto.getRandomValues(new Uint32Array(1))[0]||1;
  rebuildLayout();
};
$('density').oninput=()=>{$('densityValue').textContent=readDensity()+'×';};
for(const [index,name] of stageNames.entries()) {
  const row=document.createElement('li'),view=document.createElement('button'),run=document.createElement('button');
  view.className='stage-view';
  view.innerHTML='<i aria-hidden="true"></i><span>'+name+'<small></small></span>';
  view.onclick=()=>showStage(index);run.onclick=()=>generateStage(index);
  row.append(view,run);$('stages').append(row);
}
$('density').value=DEFAULT_MONSTER_DENSITY;
$('densityValue').textContent=DEFAULT_MONSTER_DENSITY+'×';
options($('dungeon'),DUNGEONS.map(theme=>theme.name));
refreshFloorOptions();
rebuildLayout();
