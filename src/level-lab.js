'use strict';

// Experimental layouts used only by the Level Lab.
const LAB_STYLES=[
  {signature:'Guardrooms flanking rectangular courtyards',returns:'Guardroom return',
    floors:['Split gatehouse','Paired watch galleries','Deep cell wings','Broad banquet hall','Staggered throne approach'],
    sizes:[[8,5],[9,4],[7,6],[11,5],[8,7]]},
  {signature:'Narrow causeways between isolated chambers',returns:'Outer causeway',
    floors:['Stepped landings','Offset crypt islands','Long burial pier','Central crossing','Basin-edge approach'],
    sizes:[[6,5],[8,4],[5,7],[9,5],[7,7]]},
  {signature:'Cloister passages around open courts',returns:'Cloister walk',
    floors:['Broken cloister','Twin courts','Long bell aisle','Split chapel aisles','Branching root chambers'],
    sizes:[[8,5],[9,6],[7,7],[10,5],[10,6]]},
  {signature:'Parallel service galleries with cross-passages',returns:'Service gallery',
    floors:['Offset coal chutes','Paired mould halls','Vent cross-passages','Central crucible','Narrow kiln approach'],
    sizes:[[6,5],[9,4],[7,6],[11,6],[6,7]]},
  {signature:'Irregular caverns connected by narrow rock throats',returns:'Outer cavern passage',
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
    return {rank,rooms};
  });
}

function shortestTiles(map,from,blocked=[],goal=null,trace=false) {
  const {width,height,tiles}=map,area=tiles.length;
  const start=from.y*width+from.x, target=goal?goal.y*width+goal.x:-1;
  const steps=new Int32Array(area),queue=new Int32Array(area);
  const prev=trace?new Int32Array(area):null;
  const barriers=new Uint8Array(area);
  for(const shape of blocked) {
    if(shape.cells) {for(const index of shape.cells) barriers[index]=1;continue;}
    for(let y=shape.y/TILE;y<(shape.y+shape.h)/TILE;y++) {
      barriers.fill(1,y*width+shape.x/TILE,y*width+(shape.x+shape.w)/TILE);
    }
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
  const networkLength=links.reduce((sum,link)=>sum+link.length,0);
  const extra=networkLength-links.filter(link=>link.kind==='main').reduce((sum,link)=>sum+link.length,0);
  const percent=Math.round(extra/networkLength*100);
  const terminal=links.filter(link=>link.from===mainCount-1||link.to===mainCount-1);
  check('One exit approach',main.length>=0&&terminal.length===1&&terminal[0].kind==='main'&&objects.filter(o=>o.type==='exit').length===1,
    main.length+' walkable tiles entrance to exit');
  check('Route length allocation',networkLength===budget.network,networkLength+' corridor tiles · '+percent+'% on side routes');
  const deadEnds=branches.filter(branch=>branch.kind!=='loop'&&!links.some(link=>link.from===branch.destination));
  const returns=branches.filter(branch=>branch.kind==='loop');
  const lengths=deadEnds.map(branch=>branch.depth);
  check('Dead ends and returns',lengths.length>0&&returns.length===budget.loops,
    lengths.length+' dead ends'+(lengths.length?' · '+Math.min(...lengths)+'–'+Math.max(...lengths)+' tiles':'')+
      ' · '+returns.length+'/'+budget.loops+' returns');
  const vector={x:exit.x-start.x,y:exit.y-start.y};
  const bearing=(Math.round(Math.atan2(vector.y,vector.x)*4/Math.PI)+8)%8;
  check('Heading and turns',bearing===lab.heading&&lab.corners.length===budget.turns,
    LAB_HEADINGS[bearing]+' · '+lab.corners.length+' turns · '+lab.forks.length+' forks');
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
  return {checks,approaches,path:main.path,routeLength:main.length,networkLength,sidePercent:percent};
}

const LAB_HEADINGS=['East','South-east','South','South-west','West','North-west','North','North-east'];
const LAB_PROFILES={
  varied:{label:'Varied'},
  direct:{label:'Main route',main:.77},
  balanced:{label:'Balanced',main:.59},
  deep:{label:'Long dead ends',main:.37},
  network:{label:'Branch network',main:.29}
};
const GRID_DIRECTIONS=[[1,0],[0,1],[-1,0],[0,-1]];
const gridKey=({x,y})=>x+','+y;
const tileDistance=(a,b)=>Math.abs(b.x-a.x)+Math.abs(b.y-a.y);
const addPoint=(point,delta)=>({x:point.x+delta[0],y:point.y+delta[1]});
const pathDistance=path=>path.slice(1).reduce((sum,point,i)=>sum+tileDistance(path[i],point),0);

function shuffled(list,rng) {
  const result=list.slice();
  for(let i=result.length-1;i>0;i--) {
    const j=Math.floor(rng()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}

function buildMainRoute(count,turns,rng) {
  const steps=count-1;
  // The coordinates are initially east-facing. Rotation is chosen independently.
  for(let attempt=0;attempt<135;attempt++) {
    const fallback=attempt===134;
    const cuts=fallback?Array.from({length:turns},(_,i)=>steps-turns+i):
      shuffled(Array.from({length:steps-1},(_,i)=>i+1),rng).slice(0,turns).sort((a,b)=>a-b);
    const points=[{x:0,y:0}],visited=new Set(['0,0']),corners=[];
    let dir=0,segment=0,valid=true;
    for(let i=0;i<steps;i++) {
      if(i===cuts[segment]) {
        corners.push(i);segment++;
        dir=fallback?(segment%2===0?0:segment%4===1?1:3):(dir+(rng()<.5?1:3))%4;
      }
      const next=addPoint(points.at(-1),GRID_DIRECTIONS[dir]),key=gridKey(next);
      if(visited.has(key)) {valid=false;break;}
      visited.add(key);points.push(next);
    }
    const end=points.at(-1);
    if(valid&&end.x>0&&Math.abs(end.y)<end.x*.40) return {points,corners};
  }
  throw Error('Could not plan the main route');
}

function generateStyledLayout(base,variant) {
  const {dungeon,level,seed,pin,loops}=base,style=LAB_STYLES[dungeon];
  const {rank,rooms:roomTarget}=floorBudgets(dungeon,seed,pin)[level];
  const loopTarget=LAB_LOOP_COUNTS[loops];
  const effective=variantSeed(seed,variant,0x561a22d1);
  const rng=seedRoll((effective^Math.imul(dungeon*5+level+1,0x9e3779b1))>>>0);
  const heading=Number.isInteger(base.heading)&&base.heading>=0?base.heading:Math.floor(rng()*8);
  const profile=Object.hasOwn(LAB_PROFILES,base.profile)&&base.profile!=='varied'?base.profile:
    ['direct','balanced','deep','network'][Math.floor(rng()*4)];
  const explicitTurns=Number.isInteger(base.turns)&&base.turns>=0?base.turns:null;
  const fraction=LAB_PROFILES[profile].main+(rng()-.5)*.14;
  const minimum=level===4?8+loopTarget:loopTarget===3?9:7;
  const mainCount=clamp(Math.round(roomTarget*fraction),Math.max(minimum,explicitTurns!==null?explicitTurns+2:0),roomTarget-2*loopTarget-2);
  const turns=explicitTurns??Math.floor(rng()*(Math.min(10,mainCount-2)+1));
  const last=mainCount-1,mini=level===4?Math.floor(last/2):last,bosses=level===4?[mini,last]:[mini];
  const lockSpecs=[{after:Math.max(1,Math.floor(last*.24)),kind:'key'},{after:Math.max(2,Math.floor(last*.75)),kind:'switch'}];
  if(level===4) {
    lockSpecs.push({after:mini+1,kind:'guardian'});
    if(lockSpecs[1].after===mini+1) lockSpecs[1].after++;
  }
  lockSpecs.sort((a,b)=>a.after-b.after);
  const checkpoints=new Set([0]);
  for(let i=5;i<last-1;i+=5) if(!bosses.includes(i)) checkpoints.add(i);
  for(const boss of bosses) {
    const safe=lockSpecs.findLast(lock=>lock.after<boss)?.after||0;
    checkpoints.add(Math.max(safe,boss-2));
  }

  function topology() {
    const {points,corners}=buildMainRoute(mainCount,turns,rng);
    const nodes=points.slice(),used=new Set(points.map(gridKey)),edges=[],branches=[];
    const pointOf=i=>nodes[i];
    const closedBetween=(a,b)=>lockSpecs.some(lock=>lock.after>a&&lock.after<=b);
    function addNode(point) {
      used.add(gridKey(point));nodes.push(point);return nodes.length-1;
    }
    function connect(from,to,kind,extra={}) {
      const id=edges.length;edges.push({id,from,to,kind,...extra});return id;
    }
    function attach(root,added,kind,edgeIds,rejoin=null) {
      branches.push({room:root,destination:added.at(-1),kind,edgeIds,rejoin,
        grade:kind==='loop'?2:kind==='long'?4:1+Math.floor(rng()*2)});
    }
    for(let i=1;i<mainCount;i++) connect(i-1,i,'main');

    const candidates=[];
    for(let i=0;i<last-1;i++) {
      const a=pointOf(i),b=pointOf(i+1),dx=b.x-a.x,dy=b.y-a.y;
      if(corners.includes(i+1)&&!closedBetween(i,i+2)&&!bosses.includes(i)&&!bosses.includes(i+1)&&!bosses.includes(i+2)) {
        const c=pointOf(i+2),cross={x:a.x+c.x-b.x,y:a.y+c.y-b.y};
        candidates.push({i,end:i+2,via:[cross],order:rng()-.38});
      }
      if(!closedBetween(i,i+1)&&!bosses.includes(i)&&!bosses.includes(i+1)) for(const sign of [-1,1]) {
        const offset=[dy*sign,-dx*sign];
        candidates.push({i,end:i+1,via:[addPoint(a,offset),addPoint(b,offset)],order:rng()});
      }
    }
    candidates.sort((a,b)=>a.order-b.order);
    const returns=[],taken=new Set(used);
    function chooseReturns(index) {
      if(returns.length===loopTarget) return true;
      for(let i=index;i<candidates.length;i++) {
        const candidate=candidates[i],keys=candidate.via.map(gridKey);
        if(keys.some(key=>taken.has(key))) continue;
        returns.push(candidate);keys.forEach(key=>taken.add(key));
        if(chooseReturns(i+1)) return true;
        returns.pop();keys.forEach(key=>taken.delete(key));
      }
      return false;
    }
    if(!chooseReturns(0)) return null;
    for(const {i,end,via} of returns) {
      const ids=via.map(addNode),line=[i,...ids,end];
      const edgeIds=line.slice(1).map((id,n)=>connect(line[n],id,'loop'));
      attach(i,ids,'loop',edgeIds,end);
    }

    const parallel=[];
    for(let i=1;i<last;i++) {
      if(bosses.includes(i)||closedBetween(i,i+1)) continue;
      const a=pointOf(i),b=pointOf(i+1),dx=b.x-a.x,dy=b.y-a.y;
      for(const sign of [-1,1]) {
        const side=[dy*sign,-dx*sign],point=addPoint(b,side);
        // Reserve this square for a pair of separate openings on the same side.
        if(!used.has(gridKey(point))&&!used.has(gridKey(addPoint(a,side)))) {
          parallel.push({i,point,direction:[dx,dy],side,order:rng()-(corners.includes(i)?.24:0)});
        }
      }
    }
    parallel.sort((a,b)=>a.order-b.order);
    const reserve=parallel[0];
    const remaining=roomTarget-nodes.length;
    const largest=profile==='network'?Math.ceil(remaining*.60):profile==='deep'?Math.ceil(remaining*(.76+rng()*.20)):
      Math.max(2,Math.round(remaining*(.27+rng()*.22)));
    const usedRoots=new Set();
    function grow(root,wanted,aligned=null) {
      const ids=[],edgeIds=[];
      const available=Math.min(wanted,roomTarget-nodes.length);
      let current=root;
      let direction=null;
      if(aligned&&available>0) {
        const id=addNode(aligned.point);
        edgeIds.push(connect(root,id,'long',{parallel:{direction:aligned.direction,side:aligned.side}}));
        direction=aligned.direction;
        ids.push(id);current=id;
      }
      for(let n=ids.length;n<available;n++) {
        const cells=shuffled(GRID_DIRECTIONS,rng);
        const options=cells.map(delta=>({delta,next:addPoint(pointOf(current),delta),
          weight:rng()+(direction&&delta[0]===direction[0]&&delta[1]===direction[1]?.30:0)}))
          .filter(({next})=>!used.has(gridKey(next))).sort((a,b)=>b.weight-a.weight);
        if(!options.length) break;
        direction=options[0].delta;
        const id=addNode(options[0].next);
        edgeIds.push(connect(current,id,'short'));
        ids.push(id);current=id;
      }
      if(!ids.length) return false;
      const kind=ids.length>=2||aligned?'long':'short';
      for(const edgeId of edgeIds) edges[edgeId].kind=kind;
      attach(root,ids,kind,edgeIds);usedRoots.add(root);
      return true;
    }
    if(reserve&&remaining>0) grow(reserve.i,largest,reserve);
    else {
      const roots=shuffled(corners.concat(Array.from({length:last},(_,i)=>i)),rng);
      for(const root of roots) if(!bosses.includes(root)&&grow(root,largest)) break;
    }
    while(nodes.length<roomTarget) {
      const left=roomTarget-nodes.length;
      const subtree=profile==='network'||profile==='deep'&&rng()<.66;
      const roots=shuffled(nodes.map((_,i)=>i).filter(i=>!bosses.includes(i)),rng);
      roots.sort((a,b)=>{
        const score=i=>((subtree&&i>=mainCount)||(profile==='direct'&&corners.includes(i))?-2:0)+(usedRoots.has(i)?1:0);
        return score(a)-score(b);
      });
      const wanted=Math.min(left,profile==='direct'?1+Math.floor(rng()*3):2+Math.floor(rng()*Math.max(2,left*.57)));
      if(!roots.some(root=>grow(root,wanted))) return null;
    }
    return {nodes,edges,branches,corners};
  }

  let lastCandidate=null;
  for(let attempt=0;attempt<32;attempt++) {
    const layout=topology();
    if(!layout) continue;
    const {nodes,edges,branches,corners}=layout;
    const map=carveLabNetwork({dungeon,level,effective,heading,profile,mainCount,rank,roomTarget,loopTarget,turns,
      nodes,edges,branches,corners,bosses,mini,last,checkpoints,lockSpecs:lockSpecs.map(lock=>({...lock})),rng});
    map.lab.report=validateLabLayout(map);
    if(map.lab.report.checks.every(check=>check.ok)) return map;
    lastCandidate=map;
  }
  if(lastCandidate) return lastCandidate;
  throw Error('Could not place the requested branches for this seed');
}

function carveLabNetwork(plan) {
  const {dungeon,level,effective,heading,profile,mainCount,rank,roomTarget,loopTarget,turns,nodes,edges,branches,
    corners,bosses,mini,last,checkpoints,lockSpecs,rng}=plan;
  const style=LAB_STYLES[dungeon],theme=DUNGEONS[dungeon], [name,,,,stages]=theme.levels[level];
  // Diagonal axes take two tile steps per logical tile. Halve the spacing on these grids.
  const axes=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
  const diagonal=Boolean(heading%2),step=diagonal?16:32, [ax,ay]=axes[heading];
  const convert=(x,y)=>({x:ax*x-ay*y,y:ay*x+ax*y});
  const positions=nodes.map(({x,y})=>convert(x*step,y*step));
  const margin=29,loX=Math.min(...positions.map(p=>p.x))-margin,loY=Math.min(...positions.map(p=>p.y))-margin;
  const width=Math.max(...positions.map(p=>p.x))-loX+margin+1,height=Math.max(...positions.map(p=>p.y))-loY+margin+1;
  const tiles=new Uint8Array(width*height);
  const floor=(x,y)=>x>=0&&x<width&&y>=0&&y<height?tiles[y*width+x]:0;
  const project=(x,y)=>{
    const world=convert(x,y);return {x:world.x-loX,y:world.y-loY};
  };
  const pointOf=i=>({x:nodes[i].x*step,y:nodes[i].y*step});
  function projectedCells(x,y,add) {
    const point=project(x,y);
    add(point.x,point.y);
    if(diagonal) for(const [dx,dy] of GRID_DIRECTIONS) add(point.x+dx,point.y+dy);
  }
  function write(x,y,stage) {
    projectedCells(x,y,(px,py)=>{tiles[py*width+px]=stage;});
  }
  const firstLandmark=Math.round(last*[.24,.34,.46,.52,.63][level]);
  const sizes=style.sizes[level];
  const sourceFor=new Map(edges.filter(edge=>edge.kind!=='main'&&edge.to>=mainCount).map(edge=>[edge.to,edge.from]));
  function mainOrigin(i) {
    while(i>=mainCount) i=sourceFor.get(i);
    return i;
  }
  const dimensions=[];
  const rooms=nodes.map((_,i)=>{
    const root=mainOrigin(i),stage=Math.min(3,Math.floor(root*3/mainCount)+1);
    const anchor=bosses.includes(i),landmark=i===firstLandmark||level===1&&i===Math.min(last-1,firstLandmark+2);
    const space=pointOf(i),p=project(space.x,space.y);
    const baseX=anchor?10:landmark?sizes[0]:i>=mainCount?5:dungeon===1?5:6+Math.floor(rng()*2);
    const baseY=anchor?8:landmark?sizes[1]:i>=mainCount?4:4+Math.floor(rng()*2);
    const xRadius=diagonal?Math.round(baseX*.68):baseX,yRadius=diagonal?Math.round(baseY*.72):baseY;
    dimensions.push([xRadius,yRadius]);
    for(let dy=-yRadius;dy<=yRadius;dy++) for(let dx=-xRadius;dx<=xRadius;dx++) {
      if(landmark&&dungeon===2&&dx>=3&&Math.abs(dy)<yRadius-1&&Math.abs(dy)>1) continue;
      if(dungeon===4&&Math.abs(dx)>2&&Math.abs(dy)>2&&
          Math.abs(dx)/xRadius+Math.abs(dy)/yRadius+.021*(dx+dy*(level%2?1:-1))>1.66) continue;
      const wing=dungeon===0&&landmark&&Math.abs(dy+1)<=1?Math.min(3,Math.floor(step/2)-xRadius-1):0;
      write(space.x+dx,space.y+dy,stage);
      if(wing>0&&Math.abs(dx)===xRadius) for(let n=1;n<=wing;n++) write(space.x+dx+Math.sign(dx)*n,space.y+dy,stage);
    }
    const safe=diagonal?Math.max(3,Math.min(xRadius,yRadius)):0;
    const rx=diagonal?safe:heading%4===2?yRadius:xRadius,ry=diagonal?safe:heading%4===2?xRadius:yRadius;
    return {i,mx:p.x,my:p.y,rx,ry,stage,...center(p.x,p.y),landmarkName:landmark?style.floors[level]:null,
      approach:{middle:p.y-ry-2,radius:1}};
  });
  const spineRadius=dungeon===1||dungeon===4?1:2;
  const corridorRadius=edge=>edge.kind==='main'?spineRadius:edge.kind==='loop'&&dungeon===3?2:1;
  const links=edges.map(edge=>{
    const a=pointOf(edge.from),b=pointOf(edge.to),radius=corridorRadius(edge),stage=rooms[edge.from].stage;
    let points=[a,b];
    if(edge.parallel) {
      const {direction,side}=edge.parallel, [dx,dy]=direction,[sx,sy]=side;
      const along=Math.floor(step*.61),offset=6;
      const lane=(n,m)=>({x:a.x+dx*n+sx*m,y:a.y+dy*n+sy*m});
      const wall=dimensions[edge.from][dx===0?1:0];
      // Both exits leave the widened room through the same wall.
      for(let n=0;n<=wall;n++) for(let m=0;m<=offset+radius;m++) {
        const spot=lane(n,m);write(spot.x,spot.y,stage);
      }
      points=[a,lane(0,offset),lane(along,offset),lane(along,step),b];
    }
    for(let i=1;i<points.length;i++) {
      const u=points[i-1],v=points[i];
      for(let y=Math.min(u.y,v.y)-radius;y<=Math.max(u.y,v.y)+radius;y++) {
        for(let x=Math.min(u.x,v.x)-radius;x<=Math.max(u.x,v.x)+radius;x++) write(x,y,stage);
      }
    }
    return {...edge,path:points.map(({x,y})=>project(x,y)),length:(diagonal?2:1)*pathDistance(points)};
  });

  const objects=[],doors=[],gates=[],gems=[],anchors=[],keykeepers={},branchTiles={},roomMix={};
  const start=positions[0],end=positions[last],origin={x:start.x-loX,y:start.y-loY},exit={x:end.x-loX,y:end.y-loY};
  for(const i of [...checkpoints].sort((a,b)=>a-b)) objects.push({...rooms[i],id:'camp'+i,type:'checkpoint',name:'Waystone'});
  if(dungeon||level) objects.push({...center(origin.x-2,origin.y-1),id:'back',type:'back',name:'Return to previous level',stage:1});
  objects.push({...center(exit.x,exit.y),id:'exit',type:'exit',name:'Open the next passage',stage:3});
  for(const entry of lockSpecs) {
    const {after,kind}=entry,room=rooms[after],prev=rooms[after-1],a=pointOf(after-1),b=pointOf(after);
    const dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y),mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
    const cells=new Set(),stroke=[];
    for(let offset=-spineRadius-1;offset<=spineRadius+1;offset++) {
      const x=mx+offset*dy,y=my-offset*dx;
      stroke.push(project(x,y));
      projectedCells(x,y,(px,py)=>cells.add(py*width+px));
    }
    const xs=stroke.map(p=>p.x),ys=stroke.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys);
    const bounds={x:x*TILE,y:y*TILE,w:(Math.max(...xs)-x+1)*TILE,h:(Math.max(...ys)-y+1)*TILE};
    const world=project(mx,my),at=center(world.x,world.y),id='lock'+after,key='iron'+after;
    const barrier={...bounds,cells:[...cells],stroke};
    entry.bounds=barrier;
    if(kind==='guardian') {
      gates.push(barrier);
      entry.requirement=center(rooms[mini].mx,rooms[mini].my+2);
    } else {
      doors.push({...barrier,id,key,guard:null,room:after});
      objects.push({...at,id,key,type:'door',name:kind==='key'?'Iron door':'Rune gate',stage:room.stage,stroke});
      entry.requirement=center(prev.mx+(kind==='key'?-2:2),prev.my+1);
      if(kind==='key') keykeepers[room.i]={x:prev.mx-2,y:prev.my+1,key,watch:at};
      else objects.push({...entry.requirement,id:'switch'+after,type:'switch',name:'Gate switch',door:id,stage:prev.stage});
    }
  }
  for(let i=1;i<=3;i++) {
    const room=rooms[Math.floor(last*i/4)];
    gems.push({...center(room.mx+2,room.my),id:'gem'+i,room:room.i});
  }
  if(level===4) for(const [kind,sign] of [['heal',-1],['haste',1]]) {
    anchors.push({...center(exit.x+sign*3,exit.y+sign*2),kind});
  }
  for(const room of rooms) if(!checkpoints.has(room.i)&&!bosses.includes(room.i)) roomMix[room.i]=1+Math.floor(rng()*4);

  const parents=new Map(links.filter(link=>link.to>=mainCount).map(link=>[link.to,link]));
  const stamped=branches.map(branch=>{
    const a=rooms[branch.room],b=rooms[branch.destination];
    const length=branch.edgeIds.reduce((n,id)=>n+links[id].length,0);
    let root=branch.room,depth=length;
    while(root>=mainCount) {
      const parent=parents.get(root);depth+=parent.length;root=parent.from;
    }
    return {...branch,from:{x:a.x,y:a.y},to:{x:b.x,y:b.y},length,depth,mainJunction:root};
  });
  const compatible=stamped.filter((branch,i)=>stamped.findIndex(other=>other.room===branch.room)===i);
  for(const branch of compatible) {
    const endRoom=rooms[branch.destination];
    branchTiles[branch.room]={x:endRoom.mx,y:endRoom.my,side:branch.to.x>=branch.from.x?1:-1};
  }
  const exits=new Map();
  for(const link of links) {
    const group=exits.get(link.from)||[];
    group.push(link);exits.set(link.from,group);
  }
  const forks=[...exits].filter(([,items])=>items.length>1).map(([room,items])=>
    ({room,paths:items.length,parallel:items.some(item=>item.parallel),turn:corners.includes(room)}));
  const turnJoins=corners.filter(room=>links.some(edge=>edge.kind==='loop'&&(edge.to===room||edge.from===room)));
  const budget={rooms:roomTarget,corridors:roomTarget-1+loopTarget,loops:loopTarget,turns,
    network:32*(roomTarget-1+loopTarget)+32*links.filter(link=>link.parallel).length};
  const lab={style:style.signature,motif:style.floors[level],returnName:style.returns,rank,budget,mainCount,bosses,
    branches:stamped,links,locks:lockSpecs,start:origin,exit,heading,profile,corners,turnJoins,forks};
  return {dungeon,level,progress:dungeon*5+level,theme,name,stages:stages.split('|'),width,height,tiles,floor,seed:effective,
    rooms,objects,doors,gates,gems,anchors,branches:compatible,objectives:['key','gate','gem'],lab,
    layout:{branchTiles,guardianRooms:bosses,keykeepers,roomMix,salt:effective%100003+dungeon*113+level*53}};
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
  fork:'#f7e6b3',mainRoute:'#b5c6e8',longRoute:'#f6cb83',loopRoute:'#c0a6e6',bossRoute:'#89dfd4',shortRoute:'#91a5a6',
  enemy:'#e68176',elite:'#ffaf9b',chart:'#e4cfaf',secret:'#8fd3a7',trap:'#e296cc',trial:'#c6acff'
};
const snapshots=[];
const canvas=$('map'),ctx=canvas.getContext('2d');
const camera={scale:1,x:0,y:0,width:0,height:0,rotated:false,fit:true};
let active=0,marked=null,markers=[],pointer=null;
let staticMap=null,comparisonKey='',comparisonMaps=[];
const overlays={main:true,long:true,loop:true,checkpoint:true,fork:true};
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
      if(!bossTemplates.has(map.dungeon)) {
        const layout=DungeonGenerator.layout({dungeon:map.dungeon,level:4,seed:0});
        const enemies=DungeonGenerator.population(DungeonGenerator.furnishings(layout),1).enemies;
        bossTemplates.set(map.dungeon,enemies.filter(enemy=>enemy.rank>=4).sort((a,b)=>a.rank-b.rank));
      }
      for(const [index,room] of map.lab.bosses.entries()) {
        const id=map.rooms[room].guardian,guardian=map.enemies[id],{x,y}=guardian;
        Object.assign(guardian,bossTemplates.get(map.dungeon)[index],{id,x,y,room});
        if(guardian.rank===5) for(const anchor of map.anchors) anchor.guardian=id;
      }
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
    mode:$('layoutMode').value,loops:$('loops').value,pin:+$('runner').value,
    heading:+$('heading').value,turns:+$('turns').value,profile:$('routeProfile').value};
  $('dungeon').value=base.dungeon;
  refreshFloorOptions();
  $('level').value=base.level;
  $('seed').value=base.seed;
  $('layoutMode').value=base.mode;$('loops').value=base.loops;$('runner').value=base.pin;
  $('heading').value=base.heading;$('turns').value=base.turns;$('routeProfile').value=base.profile;
  updateLayoutSettings();
  let map;
  try {map=layoutFor(base,variant);}
  catch(error) {
    $('floorMeta').textContent=error.message;
    $('notice').textContent=error.message;return;
  }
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
  const {heading,profile}=map.lab;
  $('layoutSignature').textContent=motif+' · '+style+' · '+LAB_HEADINGS[heading]+' · '+LAB_PROFILES[profile].label;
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
    const length=document.createElement('small'),network=document.createElement('small');
    card.type='button';card.className='floor-card';
    card.setAttribute('aria-current',floor.level===base.level);
    label.textContent=(floor.level+1)+' · '+floor.name;
    role.textContent=floor.lab?LAB_ROLES[floor.lab.rank]:'Original';
    const {lab}=floor;
    rooms.textContent='Rooms '+(lab?floor.rooms.length+' / '+lab.budget.rooms:floor.rooms.length+floor.branches.length);
    corridors.textContent='Corridors '+(lab?lab.links.length+' / '+lab.budget.corridors:floor.rooms.length-1+floor.branches.length);
    length.title='Walkable entrance-to-exit distance with mandatory gates open.';
    if(lab) network.textContent='All corridors '+lab.report.networkLength+' tiles · '+lab.report.sidePercent+'% on side routes';
    length.textContent='Required route '+(lab?lab.report.routeLength:
      shortestTiles(floor,{x:floor.rooms[0].mx,y:floor.rooms[0].my},[],{
        x:floor.rooms.at(-1).mx,y:floor.rooms.at(-1).my+floor.rooms.at(-1).ry-2}).length)+' tiles';
    mini.width=148;mini.height=232;mini.setAttribute('aria-hidden','true');
    const miniature=mini.getContext('2d'),bitmap=buildFloorImage(floor);
    const scale=Math.min(140/floor.width,224/floor.height),w=floor.width*scale,h=floor.height*scale;
    miniature.imageSmoothingEnabled=false;miniature.drawImage(bitmap,(148-w)/2,4,w,h);
    card.append(label,role,mini,rooms,corridors,length);
    if(lab) card.append(network);
    card.onclick=()=>{
      if(floor.level===base.level) return;
      rebuildLayout(0,{...base,level:floor.level});
      $('floorName').scrollIntoView({block:'nearest'});
    };
    grid.append(card);
  }
  if(map.lab) {
    const sorted=maps.slice().sort((a,b)=>b.lab.report.networkLength-a.lab.report.networkLength);
    const correct=sorted[0].level===4&&sorted[1].lab.rank===3&&sorted.every(item=>item.lab.report.checks.every(check=>check.ok));
    status.textContent=correct?'Final and second-longest floors verified by total corridor length.':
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
    if(link.kind==='short'&&overlays.long) drawRoute(link.path,palettes.shortRoute,[3,4],1.4);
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
  for(const branch of map.lab?.branches||map.branches) {
    if(!map.lab) {
      add(branch.to,'route','Branch off room '+(branch.room+1),'Branch grade '+branch.grade,'diamond',3);
      continue;
    }
    const group=branch.kind==='long'?'longRoute':branch.kind==='loop'?'loopRoute':'shortRoute';
    const deadEnd=!map.lab.links.some(link=>link.from===branch.destination);
    const type=branch.kind==='loop'?map.lab.returnName:branch.kind==='long'?(deadEnd?'Long dead end':'Long side route'):
      deadEnd?'Short dead end':'Side route';
    const detail='Room '+(branch.room+1)+' → '+(branch.destination+1)+
      (branch.rejoin===null?'':' → '+(branch.rejoin+1)+' (rejoins main route)')+' · '+branch.length+' corridor tiles'+
      (branch.room===branch.mainJunction?'':' · '+branch.depth+' tiles from main junction '+(branch.mainJunction+1));
    add(branch.to,group,type,detail,'diamond',5);
    items.at(-1).paths=branch.edgeIds.map(id=>map.lab.links[id]);
  }
  if(map.lab) for(const roomId of new Set([...map.lab.corners,...map.lab.forks.map(fork=>fork.room)])) {
    const room=map.rooms[roomId],fork=map.lab.forks.find(entry=>entry.room===roomId);
    const turn=map.lab.corners.includes(roomId),joins=map.lab.turnJoins.includes(roomId);
    const label=fork?(turn?'Turn and fork':'Fork'):'Major turn';
    add(room,'fork',label,'Room '+(roomId+1)+(fork?' · '+fork.paths+' onward paths':'')+
      (fork?.parallel?' · Two paths share a heading':'')+(joins?' · Side route meets main path':''),'ring',5);
  }
  if(map.lab) for(const approach of map.lab.report.approaches) {
    const room=map.rooms[approach.room];
    add(center(room.mx+2,room.my+2),'bossRoute',approach.boss?'Boss checkpoint route':'Mini-boss checkpoint route',
      'Checkpoint in room '+(approach.checkpoint+1)+' · '+approach.sections+' sections · '+approach.length+' walkable tiles','diamond');
  }
  for(const gem of map.gems) add(gem,'gem','Exit gem','Required for the level exit','diamond');
  for(const gate of map.gates) {
    add({x:gate.x+gate.w/2,y:gate.y+gate.h/2},'gate','Guardian gate','Opens when the earlier guardian is defeated','gate');
    items.at(-1).stroke=gate.stroke;
  }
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
      case 'door':
        add(obj,obj.name==='Rune gate'?'gate':'door',obj.name,obj.name==='Rune gate'?'Find the matching switch':obj.key,'gate');
        items.at(-1).stroke=obj.stroke;break;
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
    ['secret','Hidden room'],['trap','Trap room'],['trial','Side encounter'],['shortRoute','Short dead end'],['fork','Turn or fork']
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
  for(const item of markers) if(markerVisible(item)) drawMarker(item);
}
function markerVisible(item) {return item.group!=='fork'||overlays.fork;}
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
  } else if(item.shape==='ring') {
    ctx.beginPath();ctx.arc(x,y,size,0,2*Math.PI);ctx.stroke();
  } else if(item.shape==='gate'&&item.stroke) {
    drawRoute(item.stroke,palettes[item.group],[],3);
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
  const next=clamp(camera.scale*factor,.06,26),change=next/camera.scale;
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
      if(markerVisible(item)&&d<=distance) {match=item;distance=d;}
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
for(const id of ['routeProfile','heading','turns']) $(id).onchange=()=>rebuildLayout();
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
$('heading').append(new Option('Random compass direction',-1),...LAB_HEADINGS.map((heading,i)=>new Option(heading,i)));
$('turns').append(new Option('Varied by seed',-1),...Array.from({length:11},(_,i)=>new Option(i,i)));
options($('dungeon'),DUNGEONS.map(theme=>theme.name));
refreshFloorOptions();
rebuildLayout();
