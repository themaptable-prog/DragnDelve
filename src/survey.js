'use strict';

const SURVEY_REACH=145;
function surveyRoutes(map) {
  const parts=[], near=new Map();
  const addLine=(from,to,secret=null)=>{
    const length=distance(from,to);
    if(length<1) return;
    const count=Math.ceil(length/32);
    for(let i=0;i<count;i++) {
      const at=f=>({x:from.x+(to.x-from.x)*f,y:from.y+(to.y-from.y)*f});
      const a=at(i/count), b=at((i+1)/count), mid=at((i+.5)/count), index=parts.length;
      parts.push({a,b,mid,secret});
      const key=Math.floor(mid.x/192)+':'+Math.floor(mid.y/192);
      if(!near.has(key)) near.set(key,[]);
      near.get(key).push(index);
    }
  };
  for(let i=1;i<map.rooms.length;i++) {
    const a=map.rooms[i-1],b=map.rooms[i],y=(b.approach.middle+.5)*TILE;
    const route=[a,{x:a.x,y},{x:b.x,y},b];
    for(let j=1;j<route.length;j++) addLine(route[j-1],route[j]);
  }
  for(const branch of map.branches) {
    addLine(map.rooms[branch.room],branch.from);addLine(branch.from,branch.to);
  }
  for(const door of map.secrets) {
    addLine({x:door.x-door.side*TILE*2,y:door.y},door,door.id);
    addLine(door,door.to,door.id);
  }
  return {parts,near};
}
function surveyRead(value,length) {
  return Uint8Array.from({length},(_,i)=>parseInt(value?.[i]||'0',16)||0);
}
function surveyWrite(bits) {
  return Array.from(bits,bit=>bit.toString(16)).join('').replace(/0+$/,'');
}
function surveyVisit(routes,bits,hero,opened,clear) {
  const x=Math.floor(hero.x/192),y=Math.floor(hero.y/192), bit=1<<hero.kind;
  for(let row=y-1;row<=y+1;row++) for(let col=x-1;col<=x+1;col++) {
    for(const i of routes.near.get(col+':'+row)||[]) {
      const part=routes.parts[i];
      if(!(bits[i]&bit)&&(!part.secret||opened.has(part.secret))&&distance(hero,part.mid)<=SURVEY_REACH&&clear(hero,part.mid)) bits[i]|=bit;
    }
  }
}
