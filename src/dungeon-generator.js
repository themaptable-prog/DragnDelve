'use strict';

// Each stage consumes a snapshot of the previous one. Only the game build uses the
// in-place implementation, since it does not need to retain the intermediate layers.
const DungeonGenerator=(()=>{
  function copyMap(previous) {
    const {floor,...data}=previous;
    const copy=structuredClone(data);
    const {tiles,width,height}=copy;
    copy.floor=(x,y)=>x>=0&&y>=0&&x<width&&y<height?tiles[y*width+x]:0;
    return copy;
  }

  return Object.freeze({
    layout:generateDungeonLayout,
    furnishings:(map,variant=0)=>furnishDungeon(copyMap(map),variant),
    population:(map,density=DEFAULT_MONSTER_DENSITY,variant=0)=>populateDungeon(copyMap(map),density,variant),
    discoveries:(map,variant=0)=>addDungeonDiscoveries(copyMap(map),variant),
    build({dungeon,level,seed=0,density=DEFAULT_MONSTER_DENSITY}) {
      const map=generateDungeonLayout({dungeon,level,seed});
      furnishDungeon(map);
      populateDungeon(map,density);
      addDungeonDiscoveries(map);
      delete map.layout;
      return map;
    }
  });
})();
