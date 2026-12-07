'use strict';

{
  const marker=id=>'mechanic:fountain:'+id;
  registerFloorMechanic({
    id:'fountains',label:'Fountain offerings',
    fixture(prop,base,opened) {
      if(base.type!=='fountain') return null;
      const id=marker(prop.id), used=opened.has(id);
      return {id,type:'fountain',name:'Fountain',prompt:'Offer 1 coin',
        details:used?'An offering has already been made.':'Interact to toss in one coin.',used};
    },
    use(world,player,hero,fixture) {
      const prop=world.props[fixture.propId];
      if(world.opened.has(fixture.id)) return;
      if(world.data.coins<1) {
        world.event('command',hero.x,hero.y,{player,text:'You need 1 coin for this fountain.'});
        return;
      }
      world.data.coins--;
      world.opened.add(fixture.id);
      const fountains=world.map.props.filter(entry=>entry.type==='fountain');
      const offered=fountains.filter(entry=>world.opened.has(marker(entry.id))).length;
      const progress=offered===fountains.length?'All fountains on this floor have an offering.':
        'Fountain offering received · '+offered+'/'+fountains.length;
      world.effect('coin-toss',hero,{x2:prop.x,y2:prop.y,color:'#ffdf91'},0.32);
      world.effect('ripple',prop,{radius:53,color:'#f3d98f',start:world.t+0.32},1.05);
      world.event('prop',prop.x,prop.y,{water:true,text:progress});
    }
  });
}
