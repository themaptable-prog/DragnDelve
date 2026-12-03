'use strict';

function addDungeonDiscoveries(map,variant=0) {
  const {rooms,objects,tiles,width,height,seed,progress}=map;
  const random=seedRoll(variantSeed((seed^Math.imul(progress+57,0x3458c21))>>>0,variant,0x3c778311));
  map.secrets=[];map.traps=[];
  if(random()<.53) {
    const room=rooms[[1,3,6,9][Math.floor(random()*4)]];
    objects.push({...center(room.mx+room.rx-1,room.my+1),id:'chart',type:'chart',name:'Wall map',stage:room.stage});
  }
  const pick=4+Math.floor(random()*10);
  for(let i=0;i<10;i++) {
    const room=rooms[2+(i+pick)%12];
    if(room.guardian!==undefined||[5,10].includes(room.i)) continue;
    for(const side of (random()<.5?[-1,1]:[1,-1])) {
      if(map.secrets.length) break;
      for(const dy of [0,2,-2]) {
        const y=room.my+dy, seam=room.mx+side*(room.rx+1);
        const start=side>0?seam:seam-7,finish=side>0?seam+7:seam;
        const edge=seam-side;
        if(start<=1||finish+1>=width||y<5||y+4>=height) continue;
        const clear=Array.from({length:7},(_,t)=>y+t-3).every(py=>{
          for(let px=start-(side<0?1:0);px<=finish+(side>0?1:0);px++) if(map.floor(px,py)) return false;
          return true;
        });
        if(!clear||!map.floor(edge,y)||!map.floor(edge,y+1)) continue;
        for(let py=y-2;py<=y+2;py++) for(let px=start;px<=finish;px++) {
          if(px===seam&&py!==y&&py!==y+1) continue;
          tiles[py*width+px]=room.stage;
        }
        const at=center(seam,y+.5),door={...at,id:'secret0',type:'secret',name:'Secret seam',stage:room.stage,
          x0:seam*TILE,y0:y*TILE,w:TILE,h:2*TILE,side,room:room.i};
        const prize=center(seam+side*5,y);
        map.secrets.push({...door,to:prize});
        objects.push(door,{...prize,id:'secret-cache0',type:'chest',name:'Hidden cache',stage:room.stage,grade:5});
        map.torches.push({...center(seam+side*6,y-1),type:'candle',stage:room.stage});
        break;
      }
    }
    if(map.secrets.length) break;
  }
  // Trap fights use a room perimeter separate from the route's gate and guardian network.
  if(random()<.70) {
    const eligible=rooms.filter(r=>[2,6,9,12,13].includes(r.i)&&r.guardian===undefined);
    const room=eligible[Math.floor(random()*eligible.length)];
    const rx=(room.rx-.25)*TILE,ry=(room.ry-.30)*TILE;
    const closed={id:'trap0',room:room.i,x:room.x,y:room.y,rx,ry,
      walls:[
        {x:room.x-rx,y:room.y-ry,w:2*rx,h:15},
        {x:room.x-rx,y:room.y+ry-15,w:2*rx,h:15},
        {x:room.x-rx,y:room.y-ry,w:15,h:2*ry},
        {x:room.x+rx-15,y:room.y-ry,w:15,h:2*ry}
      ]};
    closed.enemies=map.enemies.filter(e=>e.room===room.i&&e.rank<4&&!e.key&&!e.disabled&&insideTrap(closed,e,33)).map(e=>e.id);
    if(closed.enemies.length) map.traps.push(closed);
  }
  const curses=Object.keys(AFFLICTIONS);
  for(const enemy of map.enemies) if(!enemy.disabled&&enemy.rank>=2&&enemy.rank<5&&(enemy.id+progress*11)%7===0) {
    enemy.affliction=curses[(enemy.id*7+progress)%curses.length];
  }
  addBranchEncounters(map,random);
  return map;
}

function insideTrap(trap,point,margin=0) {
  return Math.abs(point.x-trap.x)<trap.rx-margin&&Math.abs(point.y-trap.y)<trap.ry-margin;
}

function addBranchEncounters(map,rng) {
  map.encounters=[];
  for(const branch of map.branches) {
    if(rng()>.57) continue;
    const origin=branch.to;
    const id='trial'+branch.room;
    const kind=Object.keys(ENCOUNTER_TYPES)[Math.floor(rng()*4)];
    const sign=branch.to.x>branch.from.x?1:-1;
    const start={x:origin.x-2*TILE*sign,y:origin.y};
    const end={x:origin.x+2*TILE*sign,y:origin.y};
    if(!map.floor(Math.floor(start.x/TILE),Math.floor(start.y/TILE))||!map.floor(Math.floor(end.x/TILE),Math.floor(end.y/TILE))) continue;
    const ids=map.enemies.filter(e=>e.room===branch.room&&!e.disabled&&!e.key&&Math.abs(e.x-origin.x)<180&&Math.abs(e.y-origin.y)<144)
      .sort((a,b)=>b.rank-a.rank).slice(0,6).map(e=>e.id);
    if((kind==='wards'||kind==='hunt')&&!ids.length) continue;
    if(kind==='hunt'&&!ids.some(id=>map.enemies[id].rank>=2)) continue;
    const trial={id,kind,room:branch.room,start,end,ids,stage:map.rooms[branch.room].stage};
    map.encounters.push(trial);
    map.objects.push({...start,id,type:'trial',name:ENCOUNTER_TYPES[kind][0],stage:trial.stage});
    if(kind==='timed') map.objects.push({...end,id:id+'-cache',trial:id,type:'trial-cache',name:'Race cache',stage:trial.stage});
    if(kind==='wards') {
      trial.pillars=[];
      for(const [i,dy] of [-1,1].entries()) {
        const at={x:origin.x+TILE*sign,y:origin.y+dy*TILE};
        const pill={...at,id:id+'-ward'+i,trial:id,type:'trial-ward',name:'Ward pillar',stage:trial.stage};
        if(map.floor(Math.floor(at.x/TILE),Math.floor(at.y/TILE))) {trial.pillars.push(pill.id);map.objects.push(pill);}
      }
    }
    if(kind==='wards'&&!trial.pillars.length) {map.encounters.pop();map.objects.pop();continue;}
    if(map.encounters.length>=3) break;
  }
}
