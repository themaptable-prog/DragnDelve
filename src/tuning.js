'use strict';

const QUICK_TUNING = ['enemy.count','enemy.health','enemy.damage'];
const TUNING_GROUPS = [
  ['Encounters',[
    ['enemy.count','Monster count',DEFAULT_MONSTER_DENSITY,0.60,2,0.05,'×'],
    ['enemy.health','Monster health',2.5,0.40,3,0.05,'×'],
    ['enemy.damage','Monster damage',2.5,0.40,3,0.05,'×'],
    ['enemy.speed','Monster movement',1,0.4,2,0.05,'×'],
    ['enemy.awake','Activation distance',555,250,1100,5,' px'],
    ['enemy.sight','Detection distance',292,120,650,1,' px'],
    ['enemy.bossSight','Guardian detection distance',414,180,800,1,' px'],
    ['enemy.alert','Alert memory',3.2,0.6,15,0.1,' s'],
    ['enemy.patrol','Patrol speed',0.53,0.10,1.2,0.01,'×'],
    ['enemy.miniHealth','Mini-boss health',1,0.25,3,0.05,'×'],
    ['enemy.bossHealth','Dungeon boss health',1,0.25,3,0.05,'×'],
    ['enemy.bossDamage','Guardian damage',1,0.25,3,0.05,'×'],
    ['enemy.Easy','Easy damage scaling',0.9,0.25,2.5,0.01,'×'],
    ['enemy.Medium','Medium damage scaling',1,0.25,2.5,0.01,'×'],
    ['enemy.Hard','Hard damage scaling',1.24,0.25,2.5,0.01,'×']
  ]],
  ['Party and recovery',[
    ['party.speed','Movement speed',HERO_SPEED,70,300,1,' px/s'],
    ['party.formation','Formation spacing',1,0.5,1.7,0.05,'×'],
    ['party.tether','Companion drag radius',PARTY_LIMIT,100,390,1,' px'],
    ['party.reach','Interaction distance',INTERACT_RANGE,70,240,1,' px'],
    ['party.cpuDamage','CPU ally damage',0.76,0.1,2,0.01,'×'],
    ['party.stun','Easy recovery time',10,1,25,0.25,' s'],
    ['party.revive','Medium revive time',10,1,25,0.25,' s'],
    ['party.regenDelay','Health regen delay',3.4,0.25,15,0.05,' s'],
    ['party.regen','Health regen rate',1,0,4,0.05,'×'],
    ['party.stunHealth','Easy recovery health',0.35,0.05,1,0.01,'×'],
    ['party.reviveHealth','Medium revive health',0.45,0.05,1,0.01,'×'],
    ['party.campHealth','Waystone revival health',0.75,0.05,1,0.01,'×']
  ]],
  ['Abilities and combat',[
    ['cast.power','Ability power',1,0.25,3,0.05,'×'],
    ['cast.range','Ability range and area',1,0.5,1.8,0.05,'×'],
    ['cast.cooldown','Ability cooldowns',1,0.25,3,0.05,'×'],
    ['cast.duration','Channel duration',1,0.4,3,0.05,'×'],
    ['cast.interval','Channel damage interval',1,0.5,2.5,0.05,'×'],
    ['cast.lock','Global cast delay',0.31,0.05,1,0.01,' s'],
    ['cast.guard','Guard Sweep window',1.02,0.25,4,0.01,' s'],
    ['cast.reaction','Reactive damage window',0.18,0.05,0.50,0.01,' s'],
    ['cast.chantSpeed','Healing Chant cast speed',1.52,1,3,0.01,'×'],
    ['cast.chantDamage','Healing Chant damage',1.4,1,3,0.01,'×'],
    ['cast.rankGrowth','Upgrade and tier growth',1,0,1.5,0.05,'×'],
    ['cast.knock','Knockback distance',1,0,2,0.05,'×'],
    ['cast.warn','Enemy wind-up time',1,0.35,2.5,0.05,'×'],
    ['cast.enemyCooldown','Enemy attack cooldowns',1,0.35,3,0.05,'×']
  ]],
  ['Loot, experience and shops',[
    ['loot.xp','Monster XP',1,0,4,0.05,'×'],
    ['loot.chainTime','XP chain window',30,5,90,1,' s'],
    ['loot.chainStep','Chain bonus per kill',0.032,0,0.15,0.001,'×'],
    ['loot.chainCap','Maximum chain bonus',0.65,0,2,0.01,'×'],
    ['loot.coins','Coin drops',1,0,4,0.05,'×'],
    ['loot.parts','Material drops',1,0,4,0.05,'×'],
    ['loot.attract','Loot attraction distance',122,60,250,1,' px'],
    ['loot.pool','Loot pooling distance',24,8,45,1,' px'],
    ['loot.collect','Loot pickup distance',31,15,90,1,' px'],
    ['loot.exchange','Shop coin prices',1,0.25,4,0.05,'×'],
    ['loot.upgradeXP','Upgrade XP cost',1,0.25,4,0.05,'×'],
    ['loot.upgradeParts','Upgrade material cost',1,0.25,4,0.05,'×']
  ]],
  ['Boss recovery',[
    ['boss.heal','Health restored at an anchor',0.075,0.01,0.30,0.005,'×'],
    ['boss.healDelay','Healing anchor cooldown',31,8,90,1,' s'],
    ['boss.hasteDelay','Haste anchor cooldown',21,5,75,1,' s'],
    ['boss.seek','Anchor decision interval',6,1,20,0.25,' s'],
    ['boss.run','Anchor approach speed',1.32,0.50,2.5,0.01,'×']
  ]],
  ['Lighting and furniture',[
    ['env.heroLight','Hero light radius',1,0.55,1.75,0.05,'×'],
    ['env.torchRange','Torch ignition distance',1,0.5,2,0.05,'×'],
    ['env.lightPower','Light intensity',1,0.5,1.65,0.05,'×'],
    ['env.fixtureDamage','Furniture damage received',1,0,3,0.05,'×'],
    ['env.slide','Furniture slide distance',1,0,2,0.05,'×']
  ]],
  ['Touch gestures · this device',[
    ['touch.tapGap','Double-tap window',235,130,450,5,' ms'],
    ['touch.hold','Hold delay',205,110,450,5,' ms'],
    ['touch.slop','Drag threshold',10,4,24,1,' px'],
    ['touch.walk','Drag for full movement',47,22,110,1,' px'],
    ['touch.aim','Aim sensitivity',1.85,0.6,3.5,0.05,'×'],
    ['touch.picker','Hero picker throw',23,12,55,1,' px'],
    ['touch.reach','Tap target radius',TOUCH_REACH,24,100,1,' px']
  ]]
];

const statLabels={hp:'Health', armor:'Armor', defense:'Dodge chance', rate:'Cast speed', damage:'Damage', speed:'Movement speed',
  range:'Range',width:'Area width',power:'Power',cd:'Cooldown',duration:'Channel duration',interval:'Channel interval',
  angle:'Arc angle',wind:'Wind-up time',dash:'Dash length',radius:'Impact radius',linger:'Effect duration'};
function statSlider(id, label, prop, value, suffix='') {
  let bottom,top,step,unit='';
  if (['armor','defense'].includes(prop)) [bottom,top,step]=[0,0.85,0.01];
  else if (['cd','duration','interval','wind','linger'].includes(prop)) {
    [bottom,top,step,unit]=[Math.max(0.05,value*0.25),value*3,0.01,' s'];
  } else if (prop==='angle') [bottom,top,step,unit]=[0.12,Math.min(3.13,value*3),0.01,' rad'];
  else if (value>=9) {
    [bottom,top,step]=[Math.max(1,Math.round(value*0.35)),Math.round(value*2.5),1];
    if (['range','width','radius','dash','speed'].includes(prop)) unit=prop==='speed'?' px/s':' px';
  } else [bottom,top,step]=[Math.max(0.02,value*0.2),value*3,0.01];
  return [id,label+(suffix?' · '+suffix:''),value,+bottom.toFixed(2),+top.toFixed(2),step,unit];
}

for (const [kind,hero] of HEROES.entries()) {
  const fields=['hp','armor','defense','rate','damage'].map(k=>statSlider('hero.'+kind+'.'+k,statLabels[k],k,hero[k]));
  hero.skills.forEach((skill,slot)=>{
    for (const prop of ['power','range','width','cd','duration','interval']) {
      if (skill[prop]!==undefined) fields.push(statSlider('skill.'+kind+'.'+slot+'.'+prop,skill.name,prop,skill[prop],statLabels[prop]));
    }
  });
  TUNING_GROUPS.push([hero.name,fields]);
}

const monsterNames={skulk:'Rats',swarm:'Bats',knight:'Knights',hex:'Hex casters',slinger:'Archers',ooze:'Oozes',
  wisp:'Wisps',lurker:'Spiders',husk:'Husks',shield:'Shield bearers',drake:'Drakes',ember:'Embers'};
for (const [name,entry] of Object.entries(ENEMY_TYPES)) {
  const fields=['hp','speed','damage','armor'].map(k=>statSlider('species.'+name+'.'+k,statLabels[k],k,entry[k]??0));
  TUNING_GROUPS.push([monsterNames[name],fields]);
}

for (const [name,entry] of Object.entries(ENEMY_ATTACKS)) {
  const fields=Object.entries(entry).filter(([,v])=>typeof v==='number')
    .map(([k,v])=>statSlider('attack.'+name+'.'+k,statLabels[k],k,v));
  TUNING_GROUPS.push([entry.label,fields]);
}

const TUNING_FIELDS = new Map(TUNING_GROUPS.flatMap(([,fields])=>fields.map(field=>{
  const [key,label,initial,min,max,step,unit]=field;
  return [key,[key,label,initial,min,+(max*5).toFixed(4),step,unit]];
})));
function tuned(tuning,id) {
  return tuning?.[id] ?? TUNING_FIELDS.get(id)[2];
}
function sanitizeTuning(profile) {
  const clean={};
  if (!profile || typeof profile!=='object' || Array.isArray(profile)) return clean;
  for (const [key,value] of Object.entries(profile)) {
    const field=TUNING_FIELDS.get(key);
    if (!field || !Number.isFinite(value)) continue;
    const [, ,initial,min,max,step]=field;
    const adjusted=clamp(+(Math.round(value/step)*step).toFixed(4),min,max);
    if (Math.abs(adjusted-initial)>0.00005) clean[key]=adjusted;
  }
  return clean;
}
function tunedHero(tuning,kind,stat) {
  return tuned(tuning,'hero.'+kind+'.'+stat);
}
function tunedAttack(tuning,key) {
  const base=ENEMY_ATTACKS[key];
  if (!tuning || !Object.keys(tuning).some(id=>id.startsWith('attack.'+key+'.'))) return base;
  return Object.fromEntries(Object.entries(base).map(([prop,value])=>
    [prop,typeof value==='number'?tuned(tuning,'attack.'+key+'.'+prop):value]));
}
