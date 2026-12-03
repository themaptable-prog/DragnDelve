'use strict';

function seedRoll(seed) {
  let state=seed>>>0;
  return ()=>{
    state=(state+0x6d2b79f5)>>>0;
    let n=Math.imul(state^(state>>>15),state|1);
    n^=n+Math.imul(n^(n>>>7),n|61);
    return ((n^(n>>>14))>>>0)/4294967296;
  };
}
function floorPlan(seed) {
  const roll=seedRoll(seed), pick=n=>Math.floor(roll()*n);
  const square=roll()<0.045, columns=square?302:62+pick(12);
  const route=[Math.round(columns/2)], rows=[13];
  let current=route[0];
  for(let i=1;i<16;i++) {
    current=clamp(current+[-15,-10,-5,0,5,10,15][pick(7)]*(square?7:1),20,columns-20);
    route.push(current);
    rows.push(rows.at(-1)+(square?19:(roll()<.65?19+pick(4):23+pick(2))));
  }
  const branchSites=[1,2,3,4,6,7,9,11,12,13];
  for(let i=branchSites.length-1;i>0;i--) {
    const n=pick(i+1);
    [branchSites[i],branchSites[n]]=[branchSites[n],branchSites[i]];
  }
  const branches=Array(15).fill(0);
  for (const i of branchSites.slice(0,3+pick(3))) branches[i-1]=1+pick(4);
  const chance=roll(), count=chance<0.16?1:chance<0.76?2:3;
  const options=[['key'],['gate'],['gem'],['key','gate'],['key','gem'],['gate','gem'],['key','gate','gem']];
  const objectives=options.filter(set=>set.length===count)[pick(count===3?1:3)];
  return {route,rows,branches,encounters:Array.from({length:15},()=>1+pick(4)),columns,
    objectives,gems:objectives.includes('gem')?3+pick(8):0};
}

function variantSeed(seed,variant,salt) {
  if(!variant) return seed;
  return ((seed^Math.imul(variant,salt))>>>0)||1;
}

function dungeonHash(salt) {
  return n=>((Math.imul(n+salt,1103515245)^Math.imul(n+829,171779))>>>13)>>>0;
}

function generateDungeonLayout({dungeon,level,seed=0},variant=0) {
  seed=variantSeed(seed,variant,0x561a22d1);
  const theme = DUNGEONS[dungeon];
  const [name, route, sideRoutes, encounters, stages] = theme.levels[level];
  const plan=seed?floorPlan((seed+Math.imul(dungeon*5+level+1,0x9e3779b1))>>>0):null;
  const height=plan?plan.rows.at(-1)+14:387, width=plan?plan.columns:124;
  const tiles = new Uint8Array(width * height);
  const rooms=[], objects=[], gates=[], doors=[], branches=[], gems=[], anchors=[];
  const guardianRooms=[], keykeepers={}, branchTiles={}, roomMix={};
  const floor = (x,y) => x >= 0 && y >= 0 && x < width && y < height ? tiles[y * width + x] : 0;
  function carve(x, y, w, h, style) {
    for (let py = y; py < y + h; py++) {
      for (let px = x; px < x + w; px++) tiles[py * width + px] = style;
    }
  }
  function link(x1,y1,x2,y2,radius,style) {
    const middle = Math.floor((y1 + y2) / 2);
    carve(x1 - radius, y1, radius * 2 + 1, middle - y1 + 1, style);
    carve(Math.min(x1,x2) - radius, middle - radius, Math.abs(x2-x1) + radius * 2 + 1, radius * 2 + 1, style);
    carve(x2 - radius, middle, radius * 2 + 1, y2 - middle + 1, style);
    return middle;
  }
  const miniRoom = level === 4 ? 8 : 15;
  const salt = dungeon * 113 + level * 53+(seed%100003);
  const hash = dungeonHash(salt);
  const progress = dungeon * 5 + level;
  for (let i=0;i<16;i++) {
    const x=plan?plan.route[i]:23 + +route[i] * 12;
    const y=plan?plan.rows[i]:14 + i * 23 + (i % 3);
    const stage = i < 5 ? 1 : i < 10 ? 2 : 3;
    const final = i === 15 && level === 4;
    const bossRoom = i === miniRoom || final;
    const refuge = i === 0 || i === 5 || i === 10 || i === 14;
    const rx = bossRoom ? final ? 10 : 7 : 5 + hash(i) % 3;
    const ry = bossRoom ? final ? 9 : 6 : 4 + hash(i + 19) % 2;
    const room = {...center(x,y), mx:x,my:y,rx,ry,stage,i};
    const prev = rooms.at(-1);
    if (prev) {
      const radius = (i + dungeon + level) % 4 === 0 ? 1 : 2 + hash(i + 31) % 2;
      const middle = link(prev.mx,prev.my,x,y,radius,stage);
      room.approach={middle,radius};
      if (level === 4 && i === miniRoom + 1) {
        const start = Math.max(middle + radius + 1, y - ry - 2);
        gates.push({x:(x-radius)*TILE,y:start*TILE,w:(2*radius+1)*TILE,h:TILE});
      }
    }
    rooms.push(room);
    carve(x-rx,y-ry,2*rx+1,2*ry+1,stage);
    if(bossRoom) guardianRooms.push(i);
    if(!refuge&&!bossRoom) roomMix[i]=plan?plan.encounters[i-1]:+encounters[i-1];
    if (refuge) {
      objects.push({...room,id:'camp'+i,type:'checkpoint',name:'Waystone',stage});
      if (i === 0 && progress > 0) objects.push({...center(x-4,y-2),id:'back',type:'back',name:'Return to previous level',stage});
    }
    if(final) {
      anchors.push({...center(x-rx+2,y-ry+2),kind:'heal'});
      anchors.push({...center(x+rx-2,y+ry-2),kind:'haste'});
    }
    if (i === 15) {
      objects.push({...center(x,y+ry-2),id:'exit',type:'exit',name:progress === 24 ? 'Claim the dragon’s hoard' : 'Open the next passage',stage});
    }
    const branch=plan?plan.branches[i-1]:+sideRoutes[i-1];
    if (i===0||i===15||bossRoom||!branch) continue;
    const side=plan?(x>width-24?-1:x<24?1:(branch%2?1:-1)):(x>73||(x>41&&branch%2===0)?-1:1);
    const length=plan?10+branch:12+branch*2;
    const bx = x + side * length;
    const by = y + (i % 2 ? -3 : 3);
    const branchRadius = branch >= 3 ? 6 : 4;
    branches.push({room:i,from:center(x,by),to:center(bx,by),grade:branch});
    carve(Math.min(x,bx),by-1,Math.abs(x-bx)+1,3,stage);
    carve(bx-branchRadius,by-4,2*branchRadius+1,9,stage);
    branchTiles[i]={x:bx,y:by,side};
  }
  function lockedPassage(before,after) {
    const minY=before.my-10, maxY=after.my+10;
    const candidates=[];
    for (let y=before.my+5;y<after.my-4;y++) {
      let x=0;
      while (x<width) {
        if (!floor(x,y)) {x++;continue;}
        const left=x;
        while (floor(x,y)) x++;
        if (x-left>=3) candidates.push({left,right:x-1,row:y,width:x-left});
      }
    }
    candidates.sort((a,b)=>a.width-b.width||Math.abs(a.row-after.approach.middle)-Math.abs(b.row-after.approach.middle));
    for (const cut of candidates) {
      const seen=new Uint8Array((maxY-minY+1)*width);
      const queue=[before.mx+(before.my-minY)*width];
      seen[queue[0]]=1;
      const exit=after.mx+(after.my-minY)*width;
      for (let index=0;index<queue.length&&!seen[exit];index++) {
        const current=queue[index],cx=current%width,cy=Math.floor(current/width)+minY;
        for (const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0]]) {
          const x=cx+dx,y=cy+dy;
          if (y<minY||y>maxY||!floor(x,y)||y===cut.row&&x>=cut.left&&x<=cut.right) continue;
          const key=x+(y-minY)*width;
          if (seen[key]) continue;
          seen[key]=1;queue.push(key);
        }
      }
      if (seen[exit]) continue;
      const midpoint=Math.round((cut.left+cut.right)/2);
      for (const offset of [2,3,1,4]) {
        for (const x of [midpoint,midpoint-1,midpoint+1]) {
          const y=cut.row-offset;
          if (seen[x+(y-minY)*width]&&floor(x-1,y)&&floor(x+1,y)) return {...cut,guardX:x,guardY:y};
        }
      }
    }
    return null;
  }
  for(const room of rooms) {
    const objective=plan?(room.i===4&&plan.objectives.includes('key')?'key':room.i===11&&plan.objectives.includes('gate')?'gate':null):
      ([3,7,12].includes(room.i)&&(room.i!==7||(level+dungeon)%2===0)?'key':null);
    if (objective) {
      const passage=lockedPassage(rooms[room.i-1],room);
      if (passage) {
        const {left,row,guardX,guardY,width}=passage;
        const id='lock'+room.i;
        const key='iron'+room.i;
        const points=center(left+(width-1)/2,row);
        if(objective==='key') keykeepers[room.i]={x:guardX,y:guardY,key,watch:points};
        doors.push({id,key,guard:null,room:room.i,x:left*TILE,y:row*TILE,w:width*TILE,h:TILE});
        objects.push({...points,id,type:'door',name:objective==='key'?'Iron door':'Rune gate',key,stage:room.stage});
        if (objective==='gate') {
          const before=rooms[room.i-1];
          objects.push({...center(before.mx+2,before.my),id:'switch'+room.i,type:'switch',name:'Gate switch',door:id,stage:before.stage});
        }
      }
    }
  }
  if (plan?.gems) {
    const spots=[...branches.map(b=>({...b.to,room:b.room})),...rooms.filter(r=>![0,5,10,14,15].includes(r.i)).map(r=>({...center(r.mx+2,r.my-2),room:r.i}))];
    const shuffled=spots.slice().sort((a,b)=>hash(Math.round(a.x+a.y*33))-hash(Math.round(b.x+b.y*33)));
    for (const [i,spot] of shuffled.slice(0,plan.gems).entries()) gems.push({...spot,id:'gem'+i});
  }
  return {dungeon,level,progress,name,theme,stages:stages.split('|'),tiles,width,height,floor,rooms,objects,
    gates,doors,branches,gems,anchors,seed,objectives:plan?.objectives||['key'],
    layout:{guardianRooms,keykeepers,branchTiles,roomMix,salt}};
}
