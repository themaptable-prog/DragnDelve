'use strict';

const HERO_SPEED = 157;
const PARTY_LIMIT = 205;
const INTERACT_RANGE = 132;
const TOUCH_REACH = 48;
const SAVE_VERSION = 1;
const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const angleDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const polar = (origin, angle, length) => ({x: origin.x + Math.cos(angle) * length, y: origin.y + Math.sin(angle) * length});
const MATERIALS = ['Metal', 'Cloth', 'Wood', 'Paper', 'Runes'];
const MATERIAL_COLORS = ['#a3d5de', '#eaa4bb', '#c88858', '#f6dfaa', '#c18aff'];
const ALLOWED_DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const HEROES = [
  {name:'Warrior', color:'#ef6555', light:'#ff9975', hp:176, armor:0.21, defense:0.12, rate:1, damage:1, skills:[
    {name:'Thrust', symbol:'➶', mode:'line', range:178, width:24, power:42, cd:0.7, stock:[0,3], text:'A penetrating strike through every enemy along the line.'},
    {name:'Guard Sweep', symbol:'◈', mode:'guard', range:142, power:16, cd:7.7, stock:[0,1], text:'Push enemies back and intercept recent and incoming hits near you.'},
    {name:'Smash', symbol:'▣', mode:'square', range:112, power:35, cd:3.5, stock:[0,2], text:'Strike a square immediately in front of you.'}
  ]},
  {name:'Ranger', color:'#83cb73', light:'#b1ec87', hp:116, armor:0.09, defense:0.19, rate:1.12, damage:1, skills:[
    {name:'Quick Shot', symbol:'➶', mode:'arrows', range:370, width:9, power:15, cd:0.85, duration:3.6, interval:0.27, stock:[2,1], text:'Hold after aiming to fire arrows at the first enemy in their path.'},
    {name:'Barrier', symbol:'▥', mode:'barrier', range:185, width:142, power:155, cd:9, stock:[2,0], text:'Place a wooden wall the party can attack through.'},
    {name:'Hail', symbol:'✢', mode:'hail', range:375, width:88, power:30, cd:5.6, stock:[2,3], text:'Rain arrows over a visible area.'}
  ]},
  {name:'Wizard', color:'#69a9ff', light:'#79bfff', hp:98, armor:0.07, defense:0.14, rate:0.94, damage:1.08, skills:[
    {name:'Fireball', symbol:'✹', mode:'fireball', range:370, width:79, power:28, cd:1.25, stock:[3,4], text:'Send a fireball to the point you aim at. It bursts on impact.'},
    {name:'Magic Shield', symbol:'◉', mode:'shield', range:242, power:0.36, cd:9, duration:6, interval:0.25, stock:[1,4], text:'Slow and weaken enemies inside the moving field.'},
    {name:'Force Stream', symbol:'≈', mode:'beam', range:390, width:25, power:20, cd:7.6, duration:4.2, interval:0.34, stock:[4,3], text:'Steer a continuous beam through all enemies in its path.'}
  ]},
  {name:'Priest', color:'#f2cb62', light:'#ffdf8a', hp:145, armor:0.16, defense:0.13, rate:0.96, damage:1, skills:[
    {name:'Hammer Sweep', symbol:'◔', mode:'sweep', range:110, power:31, cd:0.78, stock:[0,2], text:'Hit a wide arc and knock enemies back.'},
    {name:'Healing Chant', symbol:'✦', mode:'chant', range:235, power:7.5, cd:10.5, duration:5.8, interval:0.52, stock:[1,3], text:'Heal nearby heroes and raise their attack speed and damage.'},
    {name:'Disruption', symbol:'◎', mode:'disrupt', range:190, power:0.45, cd:8.5, stock:[4,1], text:'Weaken nearby enemies’ attack cadence, accuracy, and damage rolls.'}
  ]}
];

const ENEMY_ATTACKS = {
  bite:   {label:'Bite', type:'arc', range:56, angle:1.15, wind:0.30, cd:1.28, power:0.84},
  lunge:  {label:'Lunge', type:'arc', range:112, angle:0.62, wind:0.41, cd:1.63, power:1, dash:74},
  cleave: {label:'Cleave', type:'arc', range:90, angle:1.4, wind:0.54, cd:1.72, power:1.14},
  bolt:   {label:'Hex Bolt', type:'bolt', range:345, wind:0.59, cd:1.8, power:1, speed:235},
  arrow:  {label:'Bodkin', type:'bolt', range:375, wind:0.5, cd:1.58, power:0.89, speed:335},
  pool:   {label:'Blight Pool', type:'circle', range:215, radius:57, wind:0.75, cd:2.3, power:0.93, linger:2.3},
  slam:   {label:'Quake', type:'circle', range:106, radius:90, wind:0.8, cd:2.45, power:1.3},
  ward:   {label:'Ward', type:'ward', range:142, wind:0.36, cd:4.6, power:0.62},
  breath: {label:'Ember Breath', type:'arc', range:163, angle:0.62, wind:0.61, cd:2, power:1.2},
  spark:  {label:'Cinder', type:'circle', range:264, radius:45, wind:0.54, cd:1.75, power:1},
  volley: {label:'Fan of Shards', type:'volley', range:413, wind:0.66, cd:3.9, power:0.82, speed:255},
  charge: {label:'Charge', type:'arc', range:263, angle:0.43, wind:0.82, cd:4.8, power:1.47, dash:176},
  nova:   {label:'Rupture', type:'self', range:172, radius:165, wind:0.89, cd:5.1, power:1.36},
  inferno:{label:'Dragonfire', type:'arc', range:325, angle:0.82, wind:1.12, cd:5.8, power:1.55},
  rain:   {label:'Falling Embers', type:'rain', range:420, radius:73, wind:1.05, cd:6.2, power:1.47}
};

const SKILL_TIERS=30;
function tierEffects(tier) {
  return [
    [3,'Larger footprint'],[6,'Faster recovery'],[9,'Staggering impact'],[12,'Follow-up echo'],
    [15,'Piercing impact and longer support'],[18,'Recovery on hit'],[21,'Protective ward'],
    [24,'Twin echoes'],[27,'Finisher'],[30,'Masterwork shockwave']
  ].filter(([at])=>at<=tier).map(([,label])=>label);
}
function skillStats(hero, slot, tuning) {
  const base = HEROES[hero.kind].skills[slot];
  const level=clamp(hero.upgrades[slot],0,SKILL_TIERS),tier=level;
  const value=key=>tuned(tuning,'skill.'+hero.kind+'.'+slot+'.'+key);
  const g=tuned(tuning,'cast.rankGrowth'), size=tuned(tuning,'cast.range');
  const rank=level/30, effective=rank*Math.min(g,3);
  const kit=hero.kit||{};
  const utility=['shield','chant','disrupt','barrier'].includes(base.mode);
  return {...base,level,tier,stage:Math.min(3,Math.floor(level/8)),
    power:(value('power')*(1+effective*(utility?1.50:3.65))+(utility?0:kit.damage||0))*tuned(tuning,'cast.power'),
    range:(value('range')*size*(1+effective*.35+(tier>=3?.09:0))+(kit.range||0)*.33),
    width:base.width?value('width')*size*(1+effective*.36+(tier>=3?.08:0)):0,
    cd:Math.max(.045,value('cd')*tuned(tuning,'cast.cooldown')/(1+effective*.48+(tier>=6?.08:0)+clamp(kit.rate||0,-.55,1.35))),
    duration:base.duration?(value('duration')+effective*1.8+(tier>=15?.5:0))*tuned(tuning,'cast.duration'):0,
    interval:base.interval?Math.max(.08,value('interval')*tuned(tuning,'cast.interval')/(1+effective*.36)):0
  };
}

function upgradePrice(skill, level, tuning) {
  const part=n=>Math.max(1,Math.ceil(n*tuned(tuning,'loot.upgradeParts')));
  return {xp:Math.ceil((18+level*18+Math.floor(level/3)*21)*tuned(tuning,'loot.upgradeXP')),
    parts:[[skill.stock[0],part(3+level*2)],[skill.stock[1],part(2+level)]]};
}

function exchangePrice(quantity, dungeon, tuning) {
  return Math.ceil(quantity*(8+dungeon*2)/3*tuned(tuning,'loot.exchange'));
}

function makeDungeon(dungeon,level,density=tuned(null,'enemy.count'),seed=0) {
  return DungeonGenerator.build({dungeon,level,density,seed});
}

function enemyStats(enemy,tuning) {
  const type=ENEMY_TYPES[enemy.species];
  const guardian=enemy.rank>=4;
  const baseHp=guardian?enemy.maxHp*tuned(tuning,enemy.rank===5?'enemy.bossHealth':'enemy.miniHealth'):
    enemy.maxHp*tuned(tuning,'species.'+enemy.species+'.hp')/type.hp;
  const baseDamage=guardian?enemy.damage*tuned(tuning,'enemy.bossDamage'):
    enemy.damage*tuned(tuning,'species.'+enemy.species+'.damage')/type.damage;
  return {
    maxHp:Math.max(1,Math.round(baseHp*tuned(tuning,'enemy.health'))),
    damage:baseDamage*tuned(tuning,'enemy.damage'),
    speed:enemy.speed*tuned(tuning,'enemy.speed')*tuned(tuning,'species.'+enemy.species+'.speed')/type.speed,
    armor:Math.min(0.95,tuned(tuning,'species.'+enemy.species+'.armor')+(guardian?0.10:0))
  };
}

function realmPoint(map,x,y,gates,opened,ignoreDoor,traps) {
  const inside=area=>x>=area.x&&x<area.x+area.w&&y>=area.y&&y<area.y+area.h;
  return !!map.floor(Math.floor(x/TILE),Math.floor(y/TILE)) &&
    !map.gates.some((gate,i)=>!(gates?.[i]??gate.open)&&inside(gate)) &&
    !map.doors.some(door=>door.id!==ignoreDoor&&!(opened.has?.(door.id)??opened.includes(door.id))&&inside(door)) &&
    !map.secrets.some(door=>door.id!==ignoreDoor&&!(opened.has?.(door.id)??opened.includes(door.id))&&featureWall({x:door.x0,y:door.y0,w:door.w,h:door.h},x,y)) &&
    !map.traps.some(trap=>traps?.[trap.id]!==undefined&&trap.walls.some(wall=>featureWall(wall,x,y)));
}

function interactionPoint(map,obj,hero) {
  if (obj.type!=='door') return obj;
  const door=map.doors.find(d=>d.id===obj.id);
  return {x:clamp(hero.x,door.x+12,door.x+door.w-12),y:obj.y};
}

function featureWall(area,x,y) {
  return x>=area.x&&x<area.x+area.w&&y>=area.y&&y<area.y+area.h;
}
