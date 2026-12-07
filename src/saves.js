'use strict';

const GAME_VERSION='0.1.12';
const SAVE_PREFIX='expedition.';
const saveObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
const saveInt=(value,min,max,fallback=min)=>Number.isSafeInteger(value)&&value>=min&&value<=max?value:fallback;
const saveNumber=(value,min,max,fallback=min)=>Number.isFinite(value)&&value>=min&&value<=max?value:fallback;
const saveList=value=>Array.isArray(value)?value:[];
const safeStrings=value=>saveList(value).filter(item=>typeof item==='string');
const SAVE_LIMIT=Number.MAX_SAFE_INTEGER;

function cleanCheckpoint(raw) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)) return null;
  const dungeon=saveInt(raw.dungeon,0,4), level=saveInt(raw.level,0,4);
  const seed=saveInt(raw.seed,0,4294967295), stats=saveObject(raw.stats);
  const data={version:SAVE_VERSION,dungeon,level,seed,furthest:saveInt(raw.furthest,dungeon,4),complete:raw.complete===true,
    difficulty:ALLOWED_DIFFICULTIES.includes(raw.difficulty)?raw.difficulty:'Easy',
    checkpoint:['camp0','camp5','camp10','camp14'].includes(raw.checkpoint)?raw.checkpoint:'camp0',
    coins:saveInt(raw.coins,0,SAVE_LIMIT),xp:saveInt(raw.xp,0,SAVE_LIMIT),
    materials:Array.from({length:5},(_,i)=>saveInt(raw.materials?.[i],0,SAVE_LIMIT)),
    upgrades:HEROES.map((_,i)=>[0,1,2].map(slot=>saveInt(raw.upgrades?.[i]?.[slot],0,SKILL_TIERS))),
    ultimateRanks:HEROES.map((_,i)=>saveInt(raw.ultimateRanks?.[i],1,ULTIMATE_MAX)),
    stats:{kills:saveInt(stats.kills,0,SAVE_LIMIT),time:saveNumber(stats.time,0,SAVE_LIMIT),xpEarned:saveInt(stats.xpEarned,0,SAVE_LIMIT)},
    tuning:sanitizeTuning(raw.tuning),gearLocked:raw.gearLocked!==false,
    bosses:saveList(raw.bosses).filter(k=>Number.isInteger(k)&&k>=0&&k<5),rematches:{},realms:{}};
  if(Number.isInteger(raw.legacyFloor)&&raw.legacyFloor>=0&&raw.legacyFloor<25) data.legacyFloor=raw.legacyFloor;
  for(let floor=0;floor<25;floor++) {
    if(floor<5) data.rematches[floor]=saveInt(raw.rematches?.[floor],0,SAVE_LIMIT);
    const realm=saveObject(raw.realms?.[floor]);
    if(!Object.keys(realm).length) continue;
    const markers=value=>saveList(value).filter(i=>Number.isInteger(i)&&i>=0&&i<16);
    const changes=(value,fields)=>Object.fromEntries(Object.entries(saveObject(value)).flatMap(([id,entry])=>{
      if(!/^\d+$/.test(id)||!entry||typeof entry!=='object') return [];
      const patch=Object.fromEntries(fields.flatMap(key=>Number.isFinite(entry[key])?[[key,entry[key]]]:[]));
      if(!Number.isFinite(patch.x)||!Number.isFinite(patch.y)) {delete patch.x;delete patch.y;}
      return [[id,patch]];
    }));
    const entry={version:saveInt(realm.version,1,2,2),chart:realm.chart===true,
      explored:markers(realm.explored),opened:safeStrings(realm.opened),keys:safeStrings(realm.keys),
      discovered:safeStrings(realm.discovered),gems:saveList(realm.gems).filter(id=>typeof id==='string'||Number.isInteger(id)),
      survey:typeof realm.survey==='string'&&/^[0-9a-f]{1,3500}$/.test(realm.survey)?realm.survey:'',
      density:saveNumber(realm.density,0.01,100,10),
      enemies:changes(realm.enemies,['x','y','hp','maxHp']),props:changes(realm.props,['x','y','hp','angle']),
      loot:saveList(realm.loot).filter(d=>d&&Number.isFinite(d.x)&&Number.isFinite(d.y)&&Number.isInteger(d.kind)&&d.kind>=-3&&d.kind<5)
        .map(d=>({x:d.x,y:d.y,kind:d.kind,qty:saveInt(d.qty,1,SAVE_LIMIT),key:typeof d.key==='string'?d.key:undefined,
          ...(d.kind===-3?{item:d.item&&cleanSavedItem({...d.item,id:1}),recipient:d.recipient===null?null:saveInt(d.recipient,0,3,null)}:{})})).filter(d=>d.kind!==-3||d.item)};
    if(Number.isInteger(realm.seed)&&realm.seed>=0&&realm.seed<=4294967295) entry.seed=realm.seed;
    data.realms[floor]=entry;
  }
  if(raw.inventory&&typeof raw.inventory==='object') {
    const inventory=raw.inventory,lookup=new Map();
    for(const source of saveList(inventory.items)) {
      const item=cleanSavedItem(source);
      if(item) lookup.set(item.id,item);
    }
    const used=new Set();
    const equipped=HEROES.map((_,kind)=>{
      const row={};
      for(const slot of Object.keys(GEAR_SLOTS)) {
        const id=inventory.equipped?.[kind]?.[slot],item=lookup.get(id);
        if(!item||used.has(id)||!gearSlot(item,slot,kind)) continue;
        if(slot==='offhand'&&!offhandFits(lookup.get(row.weapon),item,kind)) continue;
        row[slot]=id;used.add(id);
      }
      return row;
    });
    data.inventory={items:[...lookup.values()],equipped,revision:saveInt(inventory.revision,0,SAVE_LIMIT),
      next:[...lookup.values()].reduce((n,item)=>Math.max(n,item.id,item.rune?.id||0),saveInt(inventory.next,0,SAVE_LIMIT))};
  }
  return data;
}

function cleanSavedItem(value) {
  if(!value||typeof value.type!=='string'||!Object.hasOwn(GEAR,value.type)&&!Object.hasOwn(RUNE_TYPES,value.type)) return null;
  const id=saveInt(value.id,1,SAVE_LIMIT,0);
  if(!id) return null;
  const item={id,type:value.type,tier:saveInt(value.tier,-3,30,1)||1,enhance:saveInt(value.enhance,0,10),
    hero:saveInt(value.hero,0,3),favorite:value.favorite===true};
  if(GEAR[item.type]&&value.rune&&Object.hasOwn(RUNE_TYPES,value.rune.type)) {
    const rune=cleanSavedItem(value.rune);
    if(rune) item.rune=rune;
  }
  return item;
}

function escapeMarkup(value) {
  return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

const PORTABLE_SAVE_FORMAT='dragndelve-save';
const PORTABLE_SAVE_VERSION=1;
const PORTABLE_SAVE_LIMIT=12*1024*1024;
function serializeSave(record) {
  const {name,version,updated,hero,coOp,checkpoint}=record;
  return JSON.stringify({format:PORTABLE_SAVE_FORMAT,schema:PORTABLE_SAVE_VERSION,
    name,version,updated,hero,coOp,checkpoint});
}
function parseSave(text) {
  const data=JSON.parse(text);
  if(data?.format!==PORTABLE_SAVE_FORMAT||data.schema!==PORTABLE_SAVE_VERSION||data.checkpoint?.version!==SAVE_VERSION) return null;
  const checkpoint=cleanCheckpoint(data.checkpoint);
  if(!checkpoint) return null;
  const version=typeof data.version==='string'&&/^v?\d+(\.\d+){1,2}$/.test(data.version)?data.version:GAME_VERSION;
  return {name:typeof data.name==='string'?data.name.trim().slice(0,60)||'Imported expedition':'Imported expedition',
    version,updated:Date.now(),hero:saveInt(data.hero,0,3),coOp:data.coOp===true,checkpoint};
}
function saveFileName(record) {
  const safe=record.name.replace(/[\\/:*?"<>|\p{C}]+/gu,'-').replace(/[. ]+$/g,'').trim();
  return (safe||'DragNDelve')+'.sav';
}
