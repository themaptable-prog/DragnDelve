'use strict';

const GEAR_SLOTS = {weapon:'Weapon',offhand:'Off hand',armor:'Armour',head:'Headwear',feet:'Footwear'};
const GEAR = {
  sword:['Short sword','weapon','Arc',[0,3],8,12,.05,0,0,'rend','#a5c9d9'],
  dagger:['Twin knife','weapon','Line',[1,0],5,4,.12,0,.018,'dash','#b4bdcf'],
  axe:['Battle axe','two','Arc',[0],18,25,-.09,.025,0,'quake','#bca683'],
  greatsword:['Great sword','two','Square',[0],19,36,-.10,.035,0,'rend','#d4bb81'],
  bow:['Longbow','two','Line',[1],12,55,.02,0,.014,'salvo','#bd9362'],
  staff:['Ash staff','two','Area',[2,3],13,38,.035,.012,0,'nova','#8ca9ef'],
  hammer:['Great hammer','two','Square',[3,0],20,22,-.105,.04,0,'quake','#e1bc84'],
  shield:['Kite shield','offhand','Guard',[0,3],0,0,0,.16,-.015,'ward','#8fb9c2'],
  book:['Spellbook','offhand','Area',[2],6,22,.035,.022,0,'nova','#9787eb'],
  wand:['Yew wand','offhand','Line',[2,1],7,32,.06,0,0,'salvo','#b6acf0'],
  symbol:['Sun symbol','offhand','Ward',[3],2,13,.025,.055,0,'mend','#efcd75'],
  chain:['Chain armour','armor','Guard',[0,3],0,0,0,.20,-.018,null,'#adbebf'],
  brigand:['Brigandine','armor','Guard',[0,1],2,0,0,.16,.01,null,'#b17b59'],
  robe:['Runewoven robe','armor','Ward',[2,3],3,9,.025,.12,.01,'renew','#9b93dc'],
  helm:['Iron helm','head','Guard',[0],0,0,0,.105,0,null,'#a0afc6'],
  hood:['Wayfarer hood','head','Ward',[1,2],1,6,.025,.075,.013,null,'#7cc294'],
  crown:['Sun circlet','head','Ward',[3,2],1,8,.018,.085,0,null,'#ecca7b'],
  boots:['Trail boots','feet','Step',[1,2],0,0,.018,.047,.062,'dash','#be986a'],
  greaves:['Iron greaves','feet','Guard',[0,3],0,0,0,.085,.023,null,'#a6acba']
};
const RUNE_TYPES={
  crescent:['Crescent rune','arc','#f8ae74'],
  seal:['Seal rune','square','#e6c186'],
  needle:['Needle rune','line','#92ddf3'],
  bloom:['Bloom rune','area','#a99bff']
};
const ITEM_MOVES={
  rend:['Rending Arc',6,'A wide cut that pushes enemies back.'],
  dash:['Slipstep',8,'Dash through open space, then briefly guard.'],
  quake:['Ground Break',10,'A heavy square impact with a short slow.'],
  salvo:['Piercing Volley',7,'Three piercing lines fan out in front.'],
  nova:['Runic Burst',9,'An expanding blast around the bearer.'],
  ward:['Bulwark',11,'Protect yourself and nearby allies.'],
  mend:['Mend',12,'Restore health to nearby allies.'],
  renew:['Renewal',14,'Restore health and boost regeneration for six seconds.']
};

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

const GEAR_FILTERS={
  weapon:['Weapons','sword'], offhand:['Off-hand gear','shield'], armor:['Armour','chain'],
  head:['Headwear','helm'], feet:['Footwear','boots'], rune:['Runes','bloom'], broken:['Broken','dagger']
};
function gearGroup(item) {
  if(item.tier<0) return 'broken';
  const slot=GEAR[item.type]?.[1];
  return slot==='two'?'weapon':slot||'rune';
}
function toggleGearFilter(enabled,group) {
  if(!Object.hasOwn(GEAR_FILTERS,group)) return enabled;
  return enabled.includes(group)?enabled.filter(id=>id!==group):[...enabled,group];
}
function gearSlot(item,desired,hero) {
  const type=item?.type,slot=GEAR[type]?.[1];
  if (slot==='two') return desired==='weapon'?'weapon':null;
  if (hero===3&&type==='shield'||hero===2&&['wand','book'].includes(type)) {
    return ['weapon','offhand'].includes(desired)?desired:null;
  }
  if (slot==='weapon') return ['weapon','offhand'].includes(desired)?desired:null;
  return slot===desired?desired:null;
}
function offhandFits(primary,secondary,hero) {
  return GEAR[primary?.type]?.[1]!=='two'||hero===3&&primary.type==='hammer'&&secondary?.type==='shield';
}
function quickEquipSlot(item,equipped,hero) {
  const options=Object.keys(GEAR_SLOTS).filter(slot=>gearSlot(item,slot,hero)&&
    (slot!=='offhand'||offhandFits(equipped.weapon,item,hero)));
  return options.find(slot=>equipped[slot]?.id===item.id)||
    options.find(slot=>!equipped[slot])||options[0];
}
function wearingHero(inventory,id) {
  return inventory.equipped.findIndex(kit=>Object.values(kit).includes(id));
}
function gearName(item) {
  const name=GEAR[item.type]?.[0]||RUNE_TYPES[item.type]?.[0]||'Item';
  return item.tier<0?'Broken '+name:name;
}
function gearMetrics(item,hero) {
  const entry=GEAR[item?.type];
  if (!entry||item.tier<1) return {damage:0,range:0,rate:0,armor:0,speed:0};
  const quality=(.60+item.tier*.105+(item.enhance||0)*.10)*(entry[3].includes(hero)?1.16:1);
  return {damage:entry[4]*quality,range:entry[5]*quality,rate:entry[6]*quality,armor:entry[7]*quality,speed:entry[8]*quality};
}
function kitMetrics(inventory,hero) {
  const kit=inventory.equipped[hero], byId=new Map(inventory.items.map(item=>[item.id,item]));
  const result={damage:0,range:0,rate:0,armor:0,speed:0,runes:[],moves:[],icons:{}};
  for (const [slot,id] of Object.entries(kit)) {
    const item=byId.get(id);
    if(!item||!GEAR[item.type]) continue;
    const metrics=gearMetrics(item,hero);
    for(const key of Object.keys(metrics)) result[key]+=metrics[key];
    result.icons[slot]=item.type;
    const move=GEAR[item.type][9];
    if(move&&!result.moves.includes(move)) result.moves.push(move);
    if(item.rune&&RUNE_TYPES[item.rune.type]) result.runes.push(item.rune);
  }
  return result;
}
function itemCost(item) {
  const n=(item.enhance||0)+1;
  return {xp:Math.ceil((12+item.tier*4)*n),coins:(9+item.tier*4)*n,material:Object.keys(GEAR).indexOf(item.type)%5,parts:n+Math.ceil(item.tier/4)};
}
function itemSale(item) {
  return item.tier<0?{coins:0,material:Math.abs(Object.keys(GEAR).indexOf(item.type))%5,parts:2-item.tier}:
    {coins:6+item.tier*6+(item.enhance||0)*3,material:RUNE_TYPES[item.type]?4:Object.keys(GEAR).indexOf(item.type)%5,parts:1+Math.floor(item.tier/5)};
}
function armorSoak(rating) {
  return Math.min(.86,Math.max(0,rating)/(.46+Math.max(0,rating)));
}
const ICON_PIXELS={
  sword:['......11','.....111','....111.','...111..','.1.11...','..11....','.111....','11..1...'],
  dagger:['......11','.....111','....11..','...11...','..11....','.1111...','111.....','.1......'],
  axe:['....1111','..111111','...11111','....111.','...11...','..11....','.11.....','11......'],
  greatsword:['.....111','....1111','...1111.','..1111..','.1111...','1111....','.11.1...','11......'],
  bow:['..1111..','.11..11.','11....11','11.....1','11.....1','11....11','.11..11.','..1111..'],
  staff:['.....11.','....1111','....111.','...11...','...1....','..11....','.11.....','11......'],
  hammer:['...1111.','..111111','..111111','...1111.','...11...','..11....','.11.....','11......'],
  shield:['.111111.','11111111','11111111','11111111','.111111.','.111111.','..1111..','...11...'],
  book:['.111111.','11111111','11.11.11','11111111','11111111','11.11.11','11111111','.111111.'],
  wand:['......1.','.....111','.....11.','....11..','...11...','..11....','.11.....','11......'],
  symbol:['...11...','..1111..','.11..11.','11....11','.11..11.','..1111..','...11...','..1111..'],
  armor:['.11..11.','11111111','11111111','.111111.','.111111.','.111111.','.111111.','.111111.'],
  head:['..1111..','.111111.','11111111','11111111','11....11','11111111','.11..11.','........'],
  feet:['.11..11.','.11..11.','.11..11.','.11..11.','111.111.','11111111','11111111','........'],
  rune:['...11...','..1111..','.11..11.','11.11.11','11.11.11','.11..11.','..1111..','...11...']
};
function gearPixels(type,plot) {
  const entry=GEAR[type],rune=RUNE_TYPES[type];
  if (!entry&&!rune) return;
  const shape=ICON_PIXELS[type]||ICON_PIXELS[entry?.[1]]||ICON_PIXELS.rune;
  const color=entry?.[10]||rune[2];
  shape.forEach((row,y)=>[...row].forEach((pixel,x)=>{if(pixel==='1') plot(x,y,(x+y)%5===0?'#f8eccb':color);}));
}
function gearIcon(type) {
  let pixels='';
  gearPixels(type,(x,y,color)=>{pixels+='<rect x="'+x+'" y="'+y+'" width="1" height="1" fill="'+color+'"/>';});
  return '<svg aria-hidden="true" class="gear-icon" viewBox="-1 -1 10 10" shape-rendering="crispEdges">'+pixels+'</svg>';
}
function inventoryPage(inventory,query) {
  const hero=clamp(Number.isInteger(query.hero)?query.hero:0,0,3);
  const filters=Array.isArray(query.filters)?query.filters.slice(0,7).filter(k=>Object.hasOwn(GEAR_FILTERS,k)):Object.keys(GEAR_FILTERS);
  const search=typeof query.search==='string'?query.search.slice(0,75).toLowerCase().trim():'';
  const sort=query.sort;
  const items=inventory.items.filter(item=>filters.includes(gearGroup(item))&&(!search||gearName(item).toLowerCase().includes(search)));
  if(sort==='tier') items.sort((a,b)=>b.tier-a.tier||b.id-a.id);
  else if(sort==='name') items.sort((a,b)=>gearName(a).localeCompare(gearName(b))||b.tier-a.tier);
  else if(sort==='affinity') items.sort((a,b)=>Number(!!GEAR[b.type]?.[3].includes(hero))-Number(!!GEAR[a.type]?.[3].includes(hero))||b.tier-a.tier);
  else items.sort((a,b)=>b.id-a.id);
  const size=30, pages=Math.max(1,Math.ceil(items.length/size));
  const page=clamp(Number.isInteger(query.page)?query.page:0,0,pages-1);
  const equipped=Object.fromEntries(Object.entries(inventory.equipped[hero]).map(([slot,id])=>[slot,inventory.items.find(item=>item.id===id)]));
  const gear=inventory.items.find(item=>item.id===query.gear), rune=inventory.items.find(item=>item.id===query.rune);
  const shown=items.slice(page*size,(page+1)*size);
  const worn={};
  for(const item of [...shown,gear,rune].filter(Boolean)) worn[item.id]=wearingHero(inventory,item.id);
  return {hero,items:shown,page,pages,total:items.length,equipped,gear,rune,worn};
}
