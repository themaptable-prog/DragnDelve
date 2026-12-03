'use strict';

// Experimental layouts used only by the Level Lab.
const LAB_STYLES=[
  {signature:'Guardrooms flanking rectangular courtyards',returns:'Guardroom return',shift:[0,0,-4,-4,4,4],
    floors:['Split gatehouse','Paired watch galleries','Deep cell wings','Broad banquet hall','Staggered throne approach'],
    sizes:[[8,5],[9,4],[7,6],[11,5],[8,7]]},
  {signature:'Narrow causeways between isolated chambers',returns:'Outer causeway',shift:[0,5,5,-5,-5,0],
    floors:['Stepped landings','Offset crypt islands','Long burial pier','Central crossing','Basin-edge approach'],
    sizes:[[6,5],[8,4],[5,7],[9,5],[7,7]]},
  {signature:'Cloister passages around open courts',returns:'Cloister walk',shift:[0,0,4,4,-4,-4],
    floors:['Broken cloister','Twin courts','Long bell aisle','Split chapel aisles','Branching root chambers'],
    sizes:[[8,5],[9,6],[7,7],[10,5],[10,6]]},
  {signature:'Parallel service galleries with cross-passages',returns:'Service gallery',shift:[-5,-5,-5,5,5,5],
    floors:['Offset coal chutes','Paired mould halls','Vent cross-passages','Central crucible','Narrow kiln approach'],
    sizes:[[6,5],[9,4],[7,6],[11,6],[6,7]]},
  {signature:'Irregular caverns connected by narrow rock throats',returns:'Outer cavern passage',shift:[0,-5,-3,3,5,1],
    floors:['Staggered shelves','Split cavern','Long echo chamber','Deep hoard spur','Expanding final cavern'],
    sizes:[[8,6],[10,5],[7,8],[10,7],[11,8]]}
];
const LAB_ROLES=['Short standard','Standard','Long standard','Second-longest','Final'];
const LAB_LOOP_COUNTS={off:0,occasional:1,frequent:3};

function floorBudgets(dungeon,seed,pin) {
  const rng=seedRoll((seed^Math.imul(dungeon+1,0x7c1598a3))>>>0);
  const runner=pin>=0&&pin<4?pin:Math.floor(rng()*4);
  const standard=[0,1,2,3].filter(level=>level!==runner);
  for(let i=standard.length-1;i>0;i--) {
    const j=Math.floor(rng()*(i+1));
    [standard[i],standard[j]]=[standard[j],standard[i]];
  }
  const order=[...standard,runner,4],targets=[20,22,24,26,30];
  return Array.from({length:5},(_,floor)=>{
    const rank=order.indexOf(floor),rooms=targets[rank]+5*dungeon;
    return {rank,rooms,route:32*(rooms-8)+16};
  });
}

function shortestTiles(map,from,blocked=[],goal=null,trace=false) {
  const {width,height,tiles}=map,area=tiles.length;
  const start=from.y*width+from.x, target=goal?goal.y*width+goal.x:-1;
  const steps=new Int32Array(area),queue=new Int32Array(area);
  const prev=trace?new Int32Array(area):null;
  const barriers=new Uint8Array(area);
  for(const shape of blocked) for(let y=shape.y/TILE;y<(shape.y+shape.h)/TILE;y++) {
    barriers.fill(1,y*width+shape.x/TILE,y*width+(shape.x+shape.w)/TILE);
  }
  if(!tiles[start]||barriers[start]) return {steps,length:-1,path:[],count:0};
  let tail=1;
  steps[start]=1;queue[0]=start;
  function visit(next,current) {
    if(!tiles[next]||barriers[next]||steps[next]) return;
    steps[next]=steps[current]+1;
    if(prev) prev[next]=current;
    queue[tail++]=next;
  }
  for(let head=0;head<tail;head++) {
    const current=queue[head],x=current%width;
    if(current===target) break;
    if(x>0) visit(current-1,current);
    if(x<width-1) visit(current+1,current);
    if(current>=width) visit(current-width,current);
    if(current<width*(height-1)) visit(current+width,current);
  }
  const path=[];
  if(prev&&steps[target]) {
    for(let at=target;at!==start;at=prev[at]) path.push({x:at%width,y:Math.floor(at/width)});
    path.push(from);path.reverse();
  }
  return {steps,length:steps[target]?steps[target]-1:-1,path,count:tail};
}

function validateLabLayout(map) {
  const {rooms,objects,gems,lab}=map;
  const {start,exit,locks,links,branches,mainCount,budget,bosses}=lab;
  const count=map.tiles.reduce((sum,tile)=>sum+(tile?1:0),0);
  const open=shortestTiles(map,start);
  const tile=point=>Math.floor(point.y/TILE)*map.width+Math.floor(point.x/TILE);
  const main=shortestTiles(map,start,[],exit,true);
  const checks=[];
  const check=(label,ok,detail)=>checks.push({label,ok,detail});
  check('Room and corridor targets',rooms.length===budget.rooms&&links.length===budget.corridors,
    rooms.length+'/'+budget.rooms+' rooms · '+links.length+'/'+budget.corridors+' corridors');
  check('Connected floor',open.count===count,open.count.toLocaleString()+'/'+count.toLocaleString()+' walkable tiles reachable');
  check('Required route length',main.length===budget.route,main.length+' / '+budget.route+' walkable tiles');
  const long=branches.filter(branch=>branch.kind==='long'),returns=branches.filter(branch=>branch.kind==='loop');
  for(const branch of branches) {
    const origin=rooms[branch.room];
    const end=rooms[branch.destination];
    if(branch.kind!=='loop') branch.length=shortestTiles(map,{x:origin.mx,y:origin.my},[],{x:end.mx,y:end.my}).length;
  }
  check('Branch budgets',long.length===2&&long.every(branch=>branch.length>=25&&branch.length<=45)&&returns.length===budget.loops,
    long.map(branch=>branch.length+' tiles').join(' and ')+' long dead ends · '+returns.length+'/'+budget.loops+' returns');
  let bypasses=0,unreachable=0;
  for(let i=0;i<locks.length;i++) {
    const lock=locks[i],room=rooms[lock.after];
    const closed=shortestTiles(map,start,[lock.bounds]);
    if(closed.steps[room.my*map.width+room.mx]) bypasses++;
    const progression=shortestTiles(map,start,locks.slice(i).map(entry=>entry.bounds));
    if(!progression.steps[tile(lock.requirement)]) unreachable++;
  }
  check('Mandatory locks',bypasses===0&&unreachable===0,
    locks.length+' gates and doors · '+bypasses+' bypasses · '+unreachable+' unreachable unlock requirements');
  const goals=[...gems,...objects.filter(object=>object.type==='exit')];
  check('Exit and gems',goals.every(goal=>open.steps[tile(goal)]>0),gems.length+' exit gems');
  const checkpoints=objects.filter(object=>object.type==='checkpoint');
  const approaches=bosses.map(id=>{
    const room=rooms[id];
    const before=checkpoints.filter(point=>point.i<id).sort((a,b)=>b.i-a.i)[0];
    const blocked=locks.filter(lock=>lock.after>before.i).map(lock=>lock.bounds);
    const route=shortestTiles(map,{x:before.mx,y:before.my},blocked,{x:room.mx,y:room.my+2},true);
    return {room:id,checkpoint:before.i,sections:id-before.i,length:route.length,path:route.path,
      boss:id===mainCount-1&&map.level===4};
  });
  check('Boss checkpoints',approaches.every(entry=>entry.sections<=3&&entry.length>=0),
    approaches.map(entry=>(entry.boss?'Boss':'Mini-boss')+' · '+entry.sections+' sections / '+entry.length+' tiles').join(' · '));
  return {checks,approaches,path:main.path,routeLength:main.length};
}

function generateStyledLayout(base,variant) {
  const {dungeon,level,seed,pin,loops}=base,style=LAB_STYLES[dungeon];
  const {rank,rooms:roomTarget,route}=floorBudgets(dungeon,seed,pin)[level];
  const loopCount=LAB_LOOP_COUNTS[loops],mainCount=roomTarget-7;
  const budget={rooms:roomTarget,corridors:roomTarget-1+loopCount,route,loops:loopCount};
  const effective=variantSeed(seed,variant,0x561a22d1);
  const rng=seedRoll((effective^Math.imul(dungeon*5+level+1,0x9e3779b1))>>>0);
  const width=128,midX=width/2,side=()=>rng()<.5?-1:1;
  const mirror=side(),radius=[2,1,2,2,1][dungeon],last=mainCount-1;
  const mini=level===4?Math.floor(last/2):last;
  const bosses=level===4?[mini,last]:[mini];
  const marks=[Math.floor(last*[.30,.38,.45,.53,.66][level]),Math.floor(last*.66)];
  const theme=DUNGEONS[dungeon], [name,,,,stageNames]=theme.levels[level];
  const dimensions=style.sizes[level];
  const checkpointRooms=new Set([0]);
  const locks=[
    {after:Math.floor(last*.24),kind:'key'},
    {after:Math.floor(last*.75),kind:'switch'}
  ];
  if(level===4) locks.push({after:mini+1,kind:'guardian'});
  locks.sort((a,b)=>a.after-b.after);
  for(let i=6;i<last-1;i+=6) if(!bosses.includes(i)) checkpointRooms.add(i);
  for(const boss of bosses) {
    const lastLock=locks.findLast(lock=>lock.after<boss)?.after||0;
    checkpointRooms.add(Math.max(lastLock,boss-2));
  }

  const rooms=Array.from({length:mainCount},(_,i)=>{
    const special=marks.indexOf(i), landmark=special===0||special===1&&level===1;
    const offset=style.shift[(i+level)%style.shift.length];
    const approach=i>last-3&&level===4?(i%2?4:-4):0;
    const mx=midX+mirror*(offset+approach+(i%3===0?0:Math.round(rng()*4)-2));
    const stage=Math.min(3,Math.floor(i*3/mainCount)+1);
    const rx=bosses.includes(i)?10:landmark?dimensions[0]:dungeon===1?5:6+Math.floor(rng()*2);
    const ry=bosses.includes(i)?7:landmark?dimensions[1]:dungeon===4?5:4+Math.floor(rng()*2);
    return {i,mx,my:18+24*i,rx,ry,stage,landmark,landmarkName:landmark?style.floors[level]:null};
  });
  // Leave the scheduled checkpoints and landmark courts as ordinary physical rooms.
  const roomPoint=room=>({x:room.mx,y:room.my});
  const xy=(x,y)=>({x,y});
  const manhattan=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  const roomIndex=n=>rooms[n];
  function stroke(points,thickness,add) {
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i];
      for(let y=Math.min(a.y,b.y)-thickness;y<=Math.max(a.y,b.y)+thickness;y++) {
        for(let x=Math.min(a.x,b.x)-thickness;x<=Math.max(a.x,b.x)+thickness;x++) add(x,y);
      }
    }
  }
  function chamber(room,add) {
    const {mx,my,rx,ry,landmark}=room;
    for(let dy=-ry;dy<=ry;dy++) for(let dx=-rx;dx<=rx;dx++) {
      // The open court faces the outside wall. A clear aisle follows the main route.
      if(dungeon===2&&landmark&&dx*mirror>=3&&Math.abs(dy)<ry-2) continue;
      if(dungeon===4&&Math.abs(dx)>3&&Math.abs(dy)>2) {
        const skew=.014*(dx*mirror+dy*(level%2===0?1:-1));
        const outline=Math.abs(dx)/rx+Math.abs(dy)/ry+skew;
        if(outline>1.68) continue;
      }
      add(mx+dx,my+dy);
    }
    if(dungeon===0&&landmark) for(const wing of [-1,1]) {
      const start=level===1?1:-ry+1;
      for(let dy=start;dy<=start+(level===3?5:3);dy++) {
        for(let dx=rx;dx<=rx+(level===0?4:3);dx++) add(mx+wing*dx,my+dy);
      }
    }
  }
  let map,links;
  function carveSpine() {
    const height=rooms[last].my+19,tiles=new Uint8Array(width*height);
    map={dungeon,level,progress:dungeon*5+level,theme,name,stages:stageNames.split('|'),width,height,tiles,
      floor:(x,y)=>x>=0&&x<width&&y>=0&&y<height?tiles[y*width+x]:0,seed:effective,
      rooms,objects:[],gates:[],doors:[],gems:[],anchors:[],branches:[],objectives:['key','gate','gem']};
    links=[];
    for(let i=0;i<mainCount;i++) {
      const room=rooms[i];
      Object.assign(room,center(room.mx,room.my));
      chamber(room,(x,y)=>{tiles[y*width+x]=room.stage;});
      if(!i) continue;
      const prev=rooms[i-1],middle=Math.floor((room.my+prev.my)/2);
      const path=[roomPoint(prev),xy(prev.mx,middle),xy(room.mx,middle),roomPoint(room)];
      room.approach={middle,radius};
      stroke(path,radius,(x,y)=>{tiles[y*width+x]=room.stage;});
      links.push({from:i-1,to:i,kind:'main',path});
    }
  }
  function ends() {
    return {start:roomPoint(rooms[0]),exit:xy(rooms[last].mx,rooms[last].my+rooms[last].ry-2)};
  }
  carveSpine();
  const original=ends();
  const extra=route-shortestTiles(map,original.start,[],original.exit).length;
  // Spread the required-route distance across the floor, then measure the carved tiles.
  for(let i=1;i<mainCount;i++) rooms[i].my+=Math.round(i*extra/last);
  carveSpine();
  const {start,exit}=ends();
  const keykeepers={};
  for(const entry of locks) {
    const room=rooms[entry.after],prev=rooms[entry.after-1];
    const bounds={x:(room.mx-radius)*TILE,y:(room.my-room.ry-2)*TILE,w:(2*radius+1)*TILE,h:TILE};
    const at=center(room.mx,room.my-room.ry-2),id='lock'+room.i,key='iron'+room.i;
    entry.bounds=bounds;
    if(entry.kind==='guardian') {
      map.gates.push({...bounds});
      entry.requirement=center(rooms[mini].mx,rooms[mini].my+2);
    } else {
      map.doors.push({...bounds,id,key,guard:null,room:room.i});
      map.objects.push({...at,id,key,type:'door',name:entry.kind==='key'?'Iron door':'Rune gate',stage:room.stage});
      if(entry.kind==='key') {
        const x=prev.mx-2,y=prev.my+1;
        keykeepers[room.i]={x,y,key,watch:at};entry.requirement=center(x,y);
      } else {
        entry.requirement=center(prev.mx+2,prev.my);
        map.objects.push({...entry.requirement,id:'switch'+room.i,type:'switch',name:'Gate switch',door:id,stage:prev.stage});
      }
    }
  }
  for(const i of [...checkpointRooms].sort((a,b)=>a-b)) {
    map.objects.push({...rooms[i],id:'camp'+i,type:'checkpoint',name:'Waystone'});
  }
  if(map.progress) map.objects.push({...center(start.x-4,start.y-2),id:'back',type:'back',name:'Return to previous level',stage:1});
  map.objects.push({...center(exit.x,exit.y),id:'exit',type:'exit',name:'Open the next passage',stage:3});
  if(level===4) for(const [kind,sign] of [['heal',-1],['haste',1]]) {
    map.anchors.push({...center(rooms[last].mx+sign*6,rooms[last].my+sign*3),kind});
  }
  for(let i=1;i<=3;i++) {
    const at=rooms[Math.floor(last*i/4)];
    map.gems.push({...center(at.mx+2,at.my+1),id:'gem'+i,room:at.i});
  }

  const branchTiles={},used=new Set(),preferred=side();
  function tryBranch(kind,from,direction,rejoin=null) {
    const a=roomIndex(from),b=rejoin===null?null:roomIndex(rejoin),origin=roomPoint(a);
    const endX=kind==='loop'?midX+direction*(dungeon===2?35:40):kind==='long'?a.mx+direction*(26+level%3):a.mx+direction*18;
    const bend=kind==='long'?(dungeon===3?15:8+(dungeon+level)%3)*(a.i%2?1:-1):0;
    const endY=b?Math.round((a.my+b.my)/2):a.my+bend;
    const end=xy(endX,endY), newRooms=[];
    const first=rooms.length;
    const laneX=kind==='long'?a.mx+direction*15:endX;
    const entryRoom=kind==='long'?xy(laneX,a.my):end;
    function sideRoom(point,rx,ry) {
      const room={i:first+newRooms.length,mx:point.x,my:point.y,rx,ry,stage:a.stage,
        approach:{middle:point.y,radius:1},...center(point.x,point.y)};
      newRooms.push(room);return room;
    }
    if(kind==='long') sideRoom(entryRoom,4,3);
    const galleryWidth=[6,4,5,7,6][dungeon];
    const destination=sideRoom(end,kind==='long'?6:kind==='loop'?galleryWidth:5,kind==='long'?4:3);
    const path1=kind==='long'?[origin,entryRoom]:b?
      [origin,xy(endX,a.my),end]:[origin,end];
    const paths=[{from,to:kind==='long'?first:destination.i,kind,path:path1}];
    if(kind==='long') paths.push({from:first,to:destination.i,kind,path:[entryRoom,xy(laneX,endY),end]});
    if(b) {
      let path=[end,xy(endX,b.my),roomPoint(b)];
      if(dungeon===2) path=[end,xy(endX,b.my-5),xy(endX+direction*7,b.my-5),xy(endX+direction*7,b.my),roomPoint(b)];
      if(dungeon===4) path=[end,xy(endX,endY+5),xy(endX+direction*4,endY+5),xy(endX+direction*4,b.my),roomPoint(b)];
      paths.push({from:destination.i,to:b.i,kind,path});
    }
    const cells=new Set();
    const include=(x,y)=>cells.add(y*width+x);
    for(const room of newRooms) {
      if(room.mx-room.rx<2||room.mx+room.rx>=width-2||room.my-room.ry<2||room.my+room.ry>=map.height-2) return false;
      chamber(room,include);
    }
    for(const link of paths) stroke(link.path,1,include);
    const endpoints=b?[a,b]:[a];
    for(const index of cells) {
      const x=index%width,y=Math.floor(index/width);
      if(x<2||x>=width-2||y<2||y>=map.height-2) return false;
      if(endpoints.some(room=>Math.abs(x-room.mx)<=room.rx+4&&Math.abs(y-room.my)<=4)) continue;
      if(map.floor(x,y)||map.floor(x-1,y)||map.floor(x+1,y)||map.floor(x,y-1)||map.floor(x,y+1)) return false;
    }
    const carved=[];
    for(const index of cells) if(!map.tiles[index]) {map.tiles[index]=a.stage;carved.push(index);}
    if(b&&shortestTiles(map,start,[],exit).length!==route) {
      carved.forEach(index=>{map.tiles[index]=0;});return false;
    }
    const grade=kind==='long'?4:kind==='loop'?2:1+Math.floor(rng()*2);
    const distance=paths.reduce((sum,link)=>sum+link.path.slice(1).reduce((n,p,i)=>n+manhattan(p,link.path[i]),0),0);
    rooms.push(...newRooms);links.push(...paths);used.add(from);
    map.branches.push({room:from,from:center(origin.x,origin.y),to:center(endX,endY),grade,kind,destination:destination.i,rejoin,length:distance});
    branchTiles[from]={x:endX,y:endY,side:direction};
    return true;
  }
  function pickBranches(kind,count) {
    const choices=[];
    for(let i=1;i<last;i++) {
      if(bosses.includes(i)) continue;
      if(kind!=='loop') choices.push({from:i,rejoin:null,order:rng()});
      else for(const span of [2,3,1]) {
        const end=i+span;
        if(end>=last||bosses.some(boss=>boss>=i&&boss<=end)||locks.some(lock=>lock.after>i&&lock.after<=end)) continue;
        choices.push({from:i,rejoin:end,order:rng()+(span===1?2:span===3?.12:0)});
      }
    }
    if(kind==='long') {
      const focus=level===2?marks[0]:marks[1];
      choices.forEach(choice=>{if(Math.abs(choice.from-focus)<=1) choice.order-=.8;});
    }
    choices.sort((a,b)=>a.order-b.order);
    let placed=0;
    for(const {from,rejoin} of choices) {
      if(placed===count) break;
      if(used.has(from)) continue;
      const direction=preferred*(placed%2===0?1:-1);
      if(tryBranch(kind,from,direction,rejoin)||tryBranch(kind,from,-direction,rejoin)) placed++;
    }
  }
  pickBranches('loop',loopCount);
  pickBranches('long',2);
  pickBranches('short',roomTarget-rooms.length);
  const roomMix={};
  for(const room of rooms.slice(0,mainCount)) if(!checkpointRooms.has(room.i)&&!bosses.includes(room.i)) roomMix[room.i]=1+Math.floor(rng()*4);
  map.layout={branchTiles,guardianRooms:bosses,keykeepers,roomMix,salt:effective%100003+dungeon*113+level*53};
  map.lab={style:style.signature,motif:style.floors[level],returnName:style.returns,rank,budget,mainCount,bosses,
    branches:map.branches,links,locks,start,exit};
  map.lab.report=validateLabLayout(map);
  return map;
}


const $=id=>document.getElementById(id);
const stageNames=['Layout','Furnishings','Monsters','Discoveries'];
const generators=[
  null,
  (map,variant)=>DungeonGenerator.furnishings(map,variant),
  (map,variant)=>DungeonGenerator.population(map,readDensity(),variant),
  (map,variant)=>DungeonGenerator.discoveries(map,variant)
];
const stageSummaries=[
  map=>map.lab?map.rooms.length+' rooms · '+map.lab.links.length+' corridors':map.rooms.length+' rooms · '+map.branches.length+' branches',
  map=>map.objects.filter(o=>o.type==='chest').length+' chests · '+map.props.length+' props',
  map=>map.enemies.filter(e=>!e.disabled).length+' monsters · '+map.density+'× density',
  map=>map.secrets.length+' secrets · '+map.traps.length+' traps · '+map.encounters.length+' encounters'
];
const palettes={
  route:'#667a80',start:'#99e2b7',end:'#f5cc80',checkpoint:'#87d6e0',door:'#dbaa78',gate:'#dba9f2',switch:'#f0a6e0',
  gem:'#76dbff',guardian:'#ff947e',key:'#ffe2a0',shop:'#c8b0ef',chest:'#f2c581',torch:'#d3a76f',prop:'#86a3a8',
  mainRoute:'#b5c6e8',longRoute:'#f6cb83',loopRoute:'#c0a6e6',bossRoute:'#89dfd4',shortRoute:'#91a5a6',
  enemy:'#e68176',elite:'#ffaf9b',chart:'#e4cfaf',secret:'#8fd3a7',trap:'#e296cc',trial:'#c6acff'
};
const snapshots=[];
const canvas=$('map'),ctx=canvas.getContext('2d');
const camera={scale:1,x:0,y:0,width:0,height:0,rotated:matchMedia("(min-width: 691px)").matches,fit:true};
let active=0,marked=null,markers=[],pointer=null;
let staticMap=null,comparisonKey='',comparisonMaps=[];
const overlays={main:true,long:true,loop:true,checkpoint:true};
const bossTemplates=new Map();

function layoutFor(base,variant) {
  return base.mode==='styled'?generateStyledLayout(base,variant):DungeonGenerator.layout(base,variant);
}

function finishLabStage(map,index) {
  if(!map.lab) return;
  const inside=item=>map.floor(Math.floor(item.x/TILE),Math.floor(item.y/TILE));
  if(index===1) {
    map.torches=map.torches.filter(inside);
    map.props=map.props.filter(inside);
  } else if(index===2) {
    for(const enemy of map.enemies) if(!inside(enemy)) enemy.disabled=true;
    if(map.level===4) {
      const bossRoom=map.lab.mainCount-1,id=map.rooms[bossRoom].guardian;
      if(!bossTemplates.has(map.dungeon)) {
        const layout=DungeonGenerator.layout({dungeon:map.dungeon,level:4,seed:0});
        const template=DungeonGenerator.population(DungeonGenerator.furnishings(layout),1).enemies.find(enemy=>enemy.rank===5);
        bossTemplates.set(map.dungeon,template);
      }
      const boss=map.enemies[id],{x,y}=boss;
      Object.assign(boss,bossTemplates.get(map.dungeon),{id,x,y,room:bossRoom});
      for(const anchor of map.anchors) anchor.guardian=id;
    }
  } else if(index===3) map.lab.report=validateLabLayout(map);
}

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
function rebuildLayout(variant=0,base=null) {
  const requested=$('seed').valueAsNumber;
  const seed=Number.isFinite(requested)?clamp(Math.trunc(requested),0,4294967295):0;
  base ||= variant?snapshots[0].base:{dungeon:+$('dungeon').value,level:+$('level').value,seed,
    mode:$('layoutMode').value,loops:$('loops').value,pin:+$('runner').value};
  $('dungeon').value=base.dungeon;
  refreshFloorOptions();
  $('level').value=base.level;
  $('seed').value=base.seed;
  $('layoutMode').value=base.mode;$('loops').value=base.loops;$('runner').value=base.pin;
  updateLayoutSettings();
  const map=layoutFor(base,variant);
  snapshots.splice(0,snapshots.length,{map,variant,base});
  showStage(0,true);
  renderComparison();
  $('notice').textContent='Layout generated. Seed '+map.seed+'.';
}
function generateStage(index) {
  if(index===0) {rebuildLayout(snapshots[0].variant+1);return;}
  if(!snapshots[index-1]) return;
  const variant=snapshots[index]?snapshots[index].variant+1:0;
  const map=generators[index](snapshots[index-1].map,variant);
  finishLabStage(map,index);
  snapshots.splice(index,snapshots.length-index,{map,variant});
  showStage(index);
  $('notice').textContent=stageNames[index]+' generated. '+stageSummaries[index](map)+'.';
}
function showStage(index,fit=false) {
  active=index;marked=null;
  const {map,variant}=snapshots[index];
  $('floorName').textContent=map.name;
  $('floorMeta').textContent=stageNames[index]+' · '+map.width+' × '+map.height+' tiles · Seed '+map.seed+
    (variant?' · Variant '+variant:'')+(map.lab?' · '+LAB_ROLES[map.lab.rank]:' · Original');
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
  renderDiagnostics(map);
  inspect(null);
  if(fit) fitMap();
  else paint();
}
function renderDiagnostics(map) {
  $('overlays').hidden=$('layoutReview').hidden=!map.lab;
  if(!map.lab) return;
  const {style,motif,report}=map.lab,passed=report.checks.filter(check=>check.ok).length;
  $('layoutSignature').textContent=motif+' · '+style;
  $('diagnosticStatus').textContent=passed===report.checks.length?'All checks passed':(report.checks.length-passed)+' checks failed';
  $('diagnosticStatus').dataset.error=passed!==report.checks.length;
  $('diagList').replaceChildren(...report.checks.map(({label,ok,detail})=>{
    const li=document.createElement('li'),heading=document.createElement('b');
    li.dataset.error=!ok;heading.textContent=(ok?'✓ ':'! ')+label;
    li.append(heading,detail);
    return li;
  }));
}

function renderComparison() {
  const host=$('floorComparison');
  if(host.hidden) return;
  const {base,map}=snapshots[0];
  const cacheKey=JSON.stringify({...base,level:null});
  if(comparisonKey!==cacheKey) {
    comparisonKey=cacheKey;
    comparisonMaps=Array.from({length:5},(_,level)=>layoutFor({...base,level},0));
  }
  const maps=comparisonMaps.map((other,index)=>index===base.level?map:other);
  const grid=document.createElement('div'),status=document.createElement('p');
  grid.className='comparison-grid';status.className='compare-status';
  for(const floor of maps) {
    const card=document.createElement('button'),label=document.createElement('b'),role=document.createElement('em');
    const mini=document.createElement('canvas'),rooms=document.createElement('small'),corridors=document.createElement('small');
    const length=document.createElement('small');
    card.type='button';card.className='floor-card';
    card.setAttribute('aria-current',floor.level===base.level);
    label.textContent=(floor.level+1)+' · '+floor.name;
    role.textContent=floor.lab?LAB_ROLES[floor.lab.rank]:'Original';
    const {lab}=floor;
    rooms.textContent='Rooms '+(lab?floor.rooms.length+' / '+lab.budget.rooms:floor.rooms.length+floor.branches.length);
    corridors.textContent='Corridors '+(lab?lab.links.length+' / '+lab.budget.corridors:floor.rooms.length-1+floor.branches.length);
    length.title='Walkable entrance-to-exit distance with mandatory gates open. Optional detours are excluded.';
    length.textContent='Required route '+(lab?lab.report.routeLength:
      shortestTiles(floor,{x:floor.rooms[0].mx,y:floor.rooms[0].my},[],{
        x:floor.rooms.at(-1).mx,y:floor.rooms.at(-1).my+floor.rooms.at(-1).ry-2}).length)+' tiles';
    mini.width=148;mini.height=232;mini.setAttribute('aria-hidden','true');
    const miniature=mini.getContext('2d'),bitmap=buildFloorImage(floor);
    const scale=Math.min(140/floor.width,224/floor.height),w=floor.width*scale,h=floor.height*scale;
    miniature.imageSmoothingEnabled=false;miniature.drawImage(bitmap,(148-w)/2,4,w,h);
    card.append(label,role,mini,rooms,corridors,length);
    card.onclick=()=>{
      if(floor.level===base.level) return;
      rebuildLayout(0,{...base,level:floor.level});
      $('floorName').scrollIntoView({block:'nearest'});
    };
    grid.append(card);
  }
  if(map.lab) {
    const sorted=maps.slice().sort((a,b)=>b.lab.report.routeLength-a.lab.report.routeLength);
    const correct=sorted[0].level===4&&sorted[1].lab.rank===3&&sorted.every(item=>item.lab.report.checks.every(check=>check.ok));
    status.textContent=correct?'Final and second-longest floors verified by walkable distance.':
      'One or more floors missed a target. Open a floor to see its diagnostics.';
  } else status.textContent='Choose Dungeon style to compare against room, corridor, and pacing targets.';
  host.replaceChildren(grid,status);
}

function drawRoute(points,color,dash,weight,offset=0) {
  if(!points.length) return;
  ctx.save();ctx.lineWidth=weight;ctx.setLineDash(dash);ctx.strokeStyle=color;
  ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
  points.forEach((tile,i)=>{
    const [x,y]=point(tile.x+.5,tile.y+.5);
    if(i===0) ctx.moveTo(x+offset,y+offset);else ctx.lineTo(x+offset,y+offset);
  });
  ctx.stroke();ctx.restore();
}

function drawLabRoutes(lab) {
  if(overlays.main) drawRoute(lab.report.path,palettes.mainRoute,[],2);
  for(const link of lab.links) {
    if(link.kind==='long'&&overlays.long) drawRoute(link.path,palettes.longRoute,[5,4],2);
    if(link.kind==='loop'&&overlays.loop) drawRoute(link.path,palettes.loopRoute,[3,3],2);
  }
  if(overlays.checkpoint) for(const approach of lab.report.approaches) drawRoute(approach.path,palettes.bossRoute,[4,3],2,3);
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
  for(const room of map.rooms) {
    const label='Room '+(room.i+1),size=(2*room.rx+1)+' × '+(2*room.ry+1)+' tiles';
    add(room,'route',label,(room.landmarkName?room.landmarkName+' · ':'')+map.stages[room.stage-1]+' · '+size,'room',2);
  }
  for(const branch of map.branches) {
    if(!map.lab) {
      add(branch.to,'route','Branch off room '+(branch.room+1),'Branch grade '+branch.grade,'diamond',3);
      continue;
    }
    const group=branch.kind==='long'?'longRoute':branch.kind==='loop'?'loopRoute':'shortRoute';
    const type=branch.kind==='long'?'Long dead end':branch.kind==='loop'?map.lab.returnName:'Short dead end';
    const detail='Room '+(branch.room+1)+' → '+(branch.destination+1)+
      (branch.rejoin===null?'':' → '+(branch.rejoin+1)+' (rejoins main route)')+' · '+branch.length+' walkable tiles';
    add(branch.to,group,type,detail,'diamond',5);
    items.at(-1).paths=map.lab.links.filter(link=>link.kind===branch.kind&&
      (link.from===branch.room||link.to===branch.destination||link.from===branch.destination));
  }
  if(map.lab) for(const approach of map.lab.report.approaches) {
    const room=map.rooms[approach.room];
    add(center(room.mx+2,room.my+2),'bossRoute',approach.boss?'Boss checkpoint route':'Mini-boss checkpoint route',
      'Checkpoint in room '+(approach.checkpoint+1)+' · '+approach.sections+' sections · '+approach.length+' walkable tiles','diamond');
  }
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
    ['secret','Hidden room'],['trap','Trap room'],['trial','Side encounter'],['shortRoute','Short dead end']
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
  if(map.lab) drawLabRoutes(map.lab);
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
function findBranchAt(x,y) {
  let best=null,minimum=7;
  for(const marker of markers.filter(item=>item.paths)) for(const {path} of marker.paths) {
    for(let i=1;i<path.length;i++) {
      const a=point(path[i-1].x+.5,path[i-1].y+.5),b=point(path[i].x+.5,path[i].y+.5);
      const dx=b[0]-a[0],dy=b[1]-a[1];
      const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1);
      const distance=Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t);
      if(distance<minimum) {minimum=distance;best=marker;}
    }
  }
  return best;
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
    inspect(match||findBranchAt(x,y));paint();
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
function updateLayoutSettings() {
  const original=$('layoutMode').value==='original';
  $('styledSettings').hidden=original;
  $('seedHelp').textContent=original?'0 uses the original floor plan':'Same seed gives the same floor sizes';
}
$('layoutMode').onchange=()=>rebuildLayout();
$('loops').onchange=()=>rebuildLayout();
$('runner').onchange=()=>rebuildLayout();
$('overlays').onchange=event=>{
  const route=event.target.dataset.route;
  if(route) {overlays[route]=event.target.checked;paint();}
};
$('showComparison').onclick=()=>{
  const host=$('floorComparison');
  host.hidden=!host.hidden;
  $('showComparison').setAttribute('aria-expanded',!host.hidden);
  $('showComparison').textContent=host.hidden?'Compare five floors':'Hide comparison';
  renderComparison();
};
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
