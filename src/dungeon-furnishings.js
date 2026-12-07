'use strict';

function furnishDungeon(map,variant=0) {
  const {dungeon,level,rooms,branches,anchors,layout}=map;
  const {guardianRooms,branchTiles,salt}=layout;
  const hash=dungeonHash(variantSeed(salt,variant,0x4f93bd13));
  const rng=seedRoll(variantSeed(map.seed,variant,0x2fc75cb9));
  const fixturesByDungeon=[
    ['carpet','curtain','chair','table','fountain','urn'],
    ['pool','urn','chair','fountain','table','curtain'],
    ['carpet','fountain','curtain','table','chair','pool'],
    ['table','urn','pool','chair','curtain','carpet'],
    ['pool','curtain','urn','table','carpet','fountain']
  ];
  const placements=fixturesByDungeon[dungeon];
  const {objects:structure}=map;
  const objects=[], torches=[], props=[];
  for(const room of rooms) {
    const {i,mx:x,my:y,rx,ry,stage}=room,prev=rooms[i-1];
    const guardian=guardianRooms.includes(i),refuge=structure.some(obj=>obj.id==='camp'+i);
    if (prev&&Math.abs(x-prev.mx)>10) {
      const {middle,radius}=room.approach;
      for(const dx of [-1,1]) torches.push({...center(Math.round((2*x+prev.mx)/3),middle+dx*radius),type:'hanging',stage});
    }
    for (const side of [-1,1]) {
      const type=refuge?'candle':guardian?'brazier':'wall';
      torches.push({...center(x+side*(rx-1),y-ry+1),type,stage});
      torches.push({...center(x+side*(rx-1),y+ry-1),type,stage});
    }
    if(refuge) {
      objects.push(structure.find(obj=>obj.id==='camp'+i));
      objects.push({...center(x+rx-2,y-1),id:'shop'+i,type:'shop',name:'Runeforge',stage});
      if(i===0&&map.progress>0) objects.push(structure.find(obj=>obj.type==='back'));
    }
    if(i===15) objects.push(structure.find(obj=>obj.type==='exit'));
    const branch=branches.find(entry=>entry.room===i);
    if(branch) {
      const {x:bx,y:by,side}=branchTiles[i],grade=branch.grade;
      torches.push({...center(bx,by-3),type:grade>2?'hearth':'hanging',stage});
      const chest=variant?rng()<(grade===3?.45:.86):grade!==3;
      if(chest) {
        const chestGrade=variant?Math.min(5,Math.max(1,grade+Math.floor(rng()*3)-1)):grade;
        const dy=variant?Math.floor(rng()*5)-2:0;
        objects.push({...center(bx+side*2,by+dy),id:'chest'+i,type:'chest',name:chestGrade>=4?'Ironbound Chest':'Cache',stage,grade:chestGrade});
      }
    }
    const side=hash(room.i+63)%2?1:-1;
    const offsets=[
      [room.rx-2,room.ry-1],[-room.rx+2,-room.ry+2],[-room.rx+2,room.ry-2]
    ];
    for (let index=0;index<offsets.length;index++) {
      if (guardian&&index===2) continue;
      const [dx,dy]=offsets[index];
      const type=room.i===0 ? ['carpet','chair','fountain'][index] : placements[(room.i+level+room.stage*(index+1)+index+(variant?hash(i+index)%placements.length:0))%placements.length];
      const position=center(room.mx+dx*side,room.my+dy);
      if (FIXTURE[type].solid&&anchors.some(anchor=>distance(position,anchor)<98)) continue;
      props.push({...position,id:props.length,type,angle:type==='fountain'?0:index%2?PI/2:0,hp:FIXTURE[type].hp});
    }
    if (branch) {
      const type=placements[(room.i+level+2)%placements.length];
      props.push({x:branch.to.x+side*TILE,y:branch.to.y+2*TILE,id:props.length,type,angle:type==='fountain'?0:PI/2,hp:FIXTURE[type].hp});
    }
  }
  objects.push(...structure.filter(obj=>obj.type==='door'||obj.type==='switch'));
  return Object.assign(map,{objects,torches,props});
}
