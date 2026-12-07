'use strict';

const FLOOR_MECHANICS=new Map();
const mechanicKey=id=>'module.'+id;

function registerFloorMechanic(mechanic) {
  FLOOR_MECHANICS.set(mechanic.id,mechanic);
  const key=mechanicKey(mechanic.id);
  TUNING_FIELDS.set(key,[key,mechanic.label,1,0,1,1,'']);
}

function mechanicFixture(prop,base,state,opened) {
  if(!base||state.rematch) return null;
  for(const mechanic of FLOOR_MECHANICS.values()) {
    if(tuned(state.tuning,mechanicKey(mechanic.id))===0) continue;
    const fixture=mechanic.fixture?.(prop,base,opened);
    if(fixture) return {...fixture,mechanic:mechanic.id,propId:prop.id,x:prop.x,y:prop.y};
  }
  return null;
}

function mechanicFixtures(props,map,state,opened) {
  return props.flatMap(prop=>{
    const fixture=mechanicFixture(prop,map.props[prop.id],state,opened);
    return fixture?[fixture]:[];
  });
}
