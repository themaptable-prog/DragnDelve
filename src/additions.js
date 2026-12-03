'use strict';

const EXTRA_ACTIONS=5;
const ITEM_ACTION_ICONS={rend:'◒',dash:'➟',quake:'▣',salvo:'➶',nova:'✦',ward:'◇',mend:'✚',renew:'✧',cleanse:'✛'};
function needsItemAim(id) {
  return ['rend','dash','quake','salvo'].includes(id);
}
function equipmentActions(hero) {
  const moves=hero.kit.moves;
  return [...new Set(Object.keys(GEAR_SLOTS).map(slot=>GEAR[hero.kit.icons[slot]]?.[9]).filter(id=>moves.includes(id)))].slice(0,EXTRA_ACTIONS);
}
function previewEquipment(item,equipped,hero,slot) {
  if(item.tier<=0||!gearSlot(item,slot,hero)||slot==='offhand'&&!offhandFits(equipped.weapon,item,hero)) return null;
  const next=Object.fromEntries(Object.entries(equipped).filter(([,old])=>old&&old.id!==item.id));
  next[slot]=item;
  if(slot==='weapon'&&!offhandFits(item,next.offhand,hero)) delete next.offhand;
  const totals=entries=>{
    const sum={damage:0,range:0,rate:0,armor:0,speed:0,resist:0};
    for(const entry of Object.values(entries).filter(Boolean)) {
      const stats=gearMetrics(entry,hero);
      for(const key of Object.keys(sum)) sum[key]+=stats[key]||0;
    }
    return sum;
  };
  return {before:totals(equipped),after:totals(next),lost:Object.entries(equipped)
    .filter(([,old])=>old&&old.id!==item.id&&!Object.values(next).some(entry=>entry.id===old.id)).map(([,old])=>gearName(old))};
}
function tierRows(hero,slot,tuning) {
  const mode=HEROES[hero.kind].skills[slot].mode;
  const utility=['shield','chant','disrupt','barrier'].includes(mode);
  const stagePerks={
    guard:['Longer protection and stronger knockback','Guard Sweep also disrupts enemies'],
    barrier:['Wall lasts longer','Wall lasts longer'],
    hail:['Hail lasts longer','Hail lasts longer'],
    fireball:['Fire leaves burning embers','Embers last longer'],
    arrows:['','Three arrows per shot'],
    disrupt:['Disruption lasts longer','Interrupts attacks in progress'],
    sweep:['Wider sweep and stronger knockback','Wider sweep and stronger knockback'],
    square:['Smash now knocks enemies back','An echo strikes beyond the smash']
  };
  return Array.from({length:SKILL_TIERS},(_,index)=>{
    const tier=index+1, upgrades=hero.upgrades.slice();
    upgrades[slot]=tier;
    const stats=skillStats({...hero,upgrades},slot,tuning);
    const generic=tier===3?'Increase range and attack footprint':
      tier===9&&!utility?'Add a short staggering strike':
      tier===18?'Heal 3.5% max HP on cast':
      tier===21?'Briefly block incoming hits':
      tier===15?(utility?(stats.duration?'Extend channel duration':''):'Add a piercing strike') :
      tier===9&&utility?'':tierEffects(tier).slice(tierEffects(tier-1).length).join(', ');
    const stage=tier%8===0&&!(tier===24&&mode==='arrows')?stagePerks[mode]?.[Math.min(1,tier/8-1)]:'';
    return {tier,stats,perk:[generic,stage].filter(Boolean).join(' · '),
      price:upgradePrice(HEROES[hero.kind].skills[slot],tier-1,tuning)};
  });
}
function rematchCount(data,dungeon) {
  return Math.max(0,Number.isSafeInteger(data.rematches?.[dungeon])?data.rematches[dungeon]:0);
}
function rematchUnlocked(data,dungeon) {
  return !!data&&Number.isInteger(dungeon)&&dungeon>=0&&dungeon<5&&
    (data.furthest>dungeon||dungeon===4&&data.complete||data.bosses?.includes(dungeon));
}
