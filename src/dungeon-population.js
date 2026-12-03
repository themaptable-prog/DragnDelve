'use strict';

function populateDungeon(map,density,variant=0) {
  const {dungeon,level,progress,theme,layout,rooms,doors,gates,anchors,branches,props}=map;
  const {guardianRooms,keykeepers,branchTiles,roomMix,salt}=layout;
  const mini=theme.levels[level][5];
  const hash=dungeonHash(variantSeed(salt,variant,0x65ca8923));
  const enemies=[];
  let roomIndex=0;
  function addEnemy(index, x, y, rank, extra={}) {
    const type = theme.roster[index % theme.roster.length];
    const entry = ENEMY_TYPES[type];
    const named = rank === 4 ? mini : rank === 5 ? theme.boss : theme.nouns[index % theme.roster.length];
    const attacks = [...entry.attacks];
    const additions = [index % 2 ? 'ward' : 'cleave', index % 2 ? 'cleave' : 'ward', 'bolt','charge','nova','volley','rain'];
    for (const add of additions) {
      if (attacks.length >= rank) break;
      if (!attacks.includes(add)) attacks.push(add);
    }
    if (rank === 4) attacks.splice(0, attacks.length, 'cleave', dungeon % 2 ? 'pool' : 'ward', 'volley', dungeon > 2 ? 'charge' : 'nova');
    if (rank === 5) attacks.splice(0, attacks.length, ...theme.bossAttacks);
    const hp = rank === 5 ? (dungeon===4?18000:1250+dungeon*640) : rank === 4 ? 325 + progress * 24 : Math.round(entry.hp * (1 + progress * 0.057) * [0,1,1.7,2.45][rank]);
    enemies.push({...center(x,y), id:enemies.length, hp, maxHp:hp, speed:entry.speed * (rank >= 4 ? 1.05 : 1),
      name:named, shape:rank === 5 ? theme.shape : entry.shape, rank, attacks, eyes:entry.eyes,
      armor:(entry.armor || 0) + (rank >= 4 ? 0.10 : 0),
      damage:(rank >= 4 ? 24 + rank * 2 : entry.damage) * (1 + progress * 0.042), radius:[0,15,19,23,33,theme.shape === 'dragon' ? 53 : 41][rank],
      room:roomIndex,species:type,...extra
    });
    return enemies.length - 1;
  }
  for(const room of rooms) {
    const {i,mx:x,my:y}=room;
    roomIndex=i;
    if(guardianRooms.includes(i)) room.guardian=addEnemy(4,x,y+2,level===4&&i===15?5:4);
    else if(Object.hasOwn(roomMix,i)) {
      const mix=variant?1+hash(i+125)%4:roomMix[i];
      const count = 4 + ((mix + hash(i + 7)) % 4);
      const slots = [[-3,-2],[2,-2],[-2,1],[3,2],[0,3],[0,-3],[-4,2]];
      for (let e = 0; e < count; e++) {
        const [dx,dy] = slots[(e+(variant?hash(i+43)%slots.length:0))%slots.length];
        const rank = e === 0 && mix >= 3 ? ((i + progress) % 4 === 0 ? 3 : 2) : 1;
        addEnemy(mix+e+i, x+dx, y+dy, rank);
      }
    }
    const branch=branches.find(entry=>entry.room===i);
    if(branch?.grade>=3) {
      const {x:bx,y:by}=branchTiles[i];
      for(let n=0;n<branch.grade+2;n++) addEnemy(i+n+1+(variant?hash(i)%5:0),bx+n%3-1,by+Math.floor(n/3)-1,n===0?3:1);
    }
  }
  const originalEnemies=enemies.length;
  for(const room of rooms) {
    roomIndex=room.i;
    const keeper=keykeepers[room.i];
    if(keeper) {
      const door=doors.find(entry=>entry.room===roomIndex);
      door.guard=addEnemy((roomIndex+1)%5,keeper.x,keeper.y,2,{key:keeper.key,reinforcement:true,watch:keeper.watch});
    }
    if (room.i && room.i!==14 && room.guardian===undefined && room.i!==5 && room.i!==10 && (progress<5 || room.i%3===1)) {
      const {middle,radius}=room.approach;
      if (!doors.some(d=>d.room===room.i)) {
        const approach=Math.max(middle+radius,room.my-room.ry-3);
        addEnemy(room.i+level,room.mx,approach,1,{reinforcement:true});
        if (progress<2 && (room.i<5 || room.i%3===1)) addEnemy(room.i+level+1,room.mx+Math.min(radius,1),approach+1,1,{reinforcement:true});
      }
    }
  }
  const guardians = rooms.filter(room => room.guardian !== undefined).map(room => room.guardian);
  for(const anchor of anchors) anchor.guardian=rooms.at(-1).guardian;
  for (const gate of gates) gate.guardian = guardians[0];
  const baseline=enemies.length;
  if (density<1) {
    const optional=enemies.filter(e=>e.rank<4&&!e.key).sort((a,b)=>hash(a.id+131)-hash(b.id+131));
    for (const enemy of optional.slice(Math.round(optional.length*density))) enemy.disabled=true;
  }
  if (density>1) {
    const packs=[];
    for (const room of rooms) {
      if ([0,5,10,14].includes(room.i)||room.guardian!==undefined) continue;
      const slots=[];
      for (let dy=-room.ry+1;dy<room.ry;dy++) for (let dx=-room.rx+1;dx<room.rx;dx++) {
        const x=room.mx+dx,y=room.my+dy,spot=center(x,y);
        if (enemies.some(e=>distance(e,spot)<60)||props.some(p=>FIXTURE[p.type].solid&&distance(p,spot)<48)||
            doors.some(d=>spot.x>=d.x&&spot.x<d.x+d.w&&Math.abs(spot.y-d.y)<TILE*2)) continue;
        slots.push({x,y,order:hash(x*409+y)});
      }
      slots.sort((a,b)=>a.order-b.order);
      const spaced=[];
      for (const p of slots) if (spaced.every(s=>Math.hypot(s.x-p.x,s.y-p.y)>1.1)) spaced.push(p);
      if (spaced.length) packs.push({room:room.i,spaced,slots});
    }
    const goal=baseline+Math.round((density-1)*(baseline-guardians.length-doors.length));
    for (let wave=0;enemies.length<goal&&packs.some(p=>p.spaced[wave]);wave++) {
      for (const pack of packs) {
        const slot=pack.spaced[wave];
        if (!slot||enemies.length>=goal) continue;
        roomIndex=pack.room;
        addEnemy((pack.room+wave+level)%5,slot.x,slot.y,wave>2&&(pack.room+wave)%5===0?2:1,{densityExtra:true});
      }
    }
    // Keep the v1.2 positions and IDs, then add closer formations beyond the old density range.
    const offsets=[[.27,.25],[-.25,-.27],[.28,-.23],[-.27,.28]];
    for (const [layer,[dx,dy]] of offsets.entries()) {
      if (enemies.length>=goal) break;
      for (let wave=0;enemies.length<goal&&packs.some(p=>p.slots[wave]);wave++) {
        for (const pack of packs) {
          const slot=pack.slots[wave];
          if (!slot||enemies.length>=goal) continue;
          const x=slot.x+dx,y=slot.y+dy,spot=center(x,y);
          if (props.some(p=>FIXTURE[p.type].solid&&distance(p,spot)<FIXTURE[p.type].radius+17)) continue;
          roomIndex=pack.room;
          addEnemy((pack.room+wave+layer+level)%5,x,y,(wave+pack.room)%9===0?2:1,{densityExtra:true});
        }
      }
    }
  }
  return Object.assign(map,{enemies,guardians,originalEnemies,density,baseline});
}
