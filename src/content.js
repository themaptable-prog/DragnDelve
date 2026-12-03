'use strict';

const TILE = 48;
const HERO_SPEED = 157;
const PARTY_LIMIT = 205;
const INTERACT_RANGE = 132;
const TOUCH_REACH = 48;
const SAVE_VERSION = 1;
const PI = Math.PI;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const angleDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const center = (x, y) => ({x: (x + 0.5) * TILE, y: (y + 0.5) * TILE});
const polar = (origin, angle, length) => ({x: origin.x + Math.cos(angle) * length, y: origin.y + Math.sin(angle) * length});
const MATERIALS = ['Metal', 'Cloth', 'Wood', 'Paper', 'Runes'];
const MATERIAL_COLORS = ['#a3d5de', '#eaa4bb', '#c88858', '#f6dfaa', '#c18aff'];
const ALLOWED_DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const FIXTURE = {
  carpet:{radius:47,hp:0}, curtain:{radius:29,hp:0}, pool:{radius:42,hp:0},
  fountain:{radius:29,hp:0,solid:true}, chair:{radius:13,hp:24,solid:true},
  table:{radius:24,hp:62,solid:true}, urn:{radius:14,hp:30,solid:true}
};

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

const ENEMY_TYPES = {
  skulk:   {shape:'rat', hp:26, speed:114, damage:13, attacks:['bite'], eyes:'#ffa979'},
  swarm:   {shape:'bat', hp:22, speed:137, damage:11, attacks:['lunge'], eyes:'#ffe09a'},
  knight:  {shape:'guard', hp:55, speed:72, damage:17, armor:0.19, attacks:['cleave'], eyes:'#ff716e'},
  hex:     {shape:'mage', hp:35, speed:75, damage:15, attacks:['bolt'], eyes:'#c797fc'},
  slinger: {shape:'archer', hp:35, speed:84, damage:15, attacks:['arrow'], eyes:'#ffcf77'},
  ooze:    {shape:'ooze', hp:47, speed:58, damage:14, attacks:['pool'], eyes:'#a3f9b0'},
  wisp:    {shape:'wisp', hp:23, speed:108, damage:14, attacks:['bolt'], eyes:'#8af2ff'},
  lurker:  {shape:'spider', hp:39, speed:111, damage:15, attacks:['lunge'], eyes:'#fddc82'},
  husk:    {shape:'guard', hp:76, speed:60, damage:19, armor:0.26, attacks:['slam'], eyes:'#f3ae59'},
  shield:  {shape:'guard', hp:65, speed:83, damage:17, armor:0.24, attacks:['ward'], eyes:'#ffe798'},
  drake:   {shape:'drake', hp:51, speed:105, damage:18, attacks:['breath'], eyes:'#fb9a67'},
  ember:   {shape:'wisp', hp:28, speed:116, damage:15, attacks:['spark'], eyes:'#ff936b'}
};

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

const DUNGEONS = [
  {name:'The Broken Keep', mark:'♜', floor:'#514747', wall:'#302d3b', trim:'#9d7d68', light:'#fbb16a', map:[14,68],
    roster:['skulk','knight','swarm','slinger','shield'], nouns:['Ash Rat','Rustguard','Rafter Bat','Keep Archer','Shield Thrall'],
    boss:'Warden of Nails', shape:'guard', bossAttacks:['cleave','ward','charge','volley','nova'],
    levels:[
      ['The Outer Gate','1223454312465421','212310132240432','011232421231213','Split Gate|Gatehouse Row|The Broken Standard','The Nail-Eater'],
      ['The Watch Galleries','2112346543245632','120321432103242','123012332123443','Watch Steps|The Arrow Slits|Banner Walk','Sergeant Cinder'],
      ['The Oubliettes','4332123456543452','132014231432012','210324423231341','Iron Stair|Forgotten Cells|The Chain Well','The Gaoler Below'],
      ['The Feast of Dust','2312456534245634','321402134231240','032143211242434','Burnt Kitchens|Hall of Plates|The Empty Feast','The Ragged Steward'],
      ['The Nail Throne','3212354654324565','214231342042132','132341232423434','Crown Approach|The Bent Crown|Throne of Nails','Crownless Halvard']
    ]},
  {name:'The Glasswater Catacombs', mark:'◒', floor:'#365156', wall:'#20353d', trim:'#6ca59a', light:'#83e8d7', map:[28,39],
    roster:['ooze','wisp','lurker','hex','shield'], nouns:['Grave Slime','Glasslight','Mire Crawler','Drowned Reader','Crypt Acolyte'],
    boss:'The Drowned Cantor', shape:'mage', bossAttacks:['bolt','pool','volley','ward','nova'],
    levels:[
      ['The Silt Steps','4432345654323432','024132041241302','211320431240432','Silt Landing|Flood Marks|The Sunken Lintel','Siltjaw'],
      ['The Salt Reliquary','2134543245632341','102341224130243','132243312344323','Salt Steps|Pillars of Wax|Relic Vault','Saltbone Keeper'],
      ['The Reed Graves','3456543234543212','130423042134102','241320421341234','Reed Cut|The Still Boats|Lantern Graves','The Wailing Ferry'],
      ['The Candle Flood','2343245643456432','234101421324203','141233241423343','Candle Shelf|The Long Drowning|Wet Cathedral','The Wax Widow'],
      ['The Silver Water','5432346543234566','341230142430142','032143242344434','Sinking Door|The Glass Choir|Cantor’s Basin','First Voice Morn']
    ]},
  {name:'Briarwake Abbey', mark:'✥', floor:'#405044', wall:'#273832', trim:'#94a56d', light:'#c8ed87', map:[54,65],
    roster:['lurker','swarm','ooze','hex','husk'], nouns:['Cloister Spider','Moss Bat','Spore Curd','Thorn Scribe','Root Husker'],
    boss:'The Briar Abbot', shape:'mage', bossAttacks:['pool','slam','ward','rain','charge'],
    levels:[
      ['The Root Doors','1245654345432321','123401243120342','120431223431342','The Tangle|Broken Vestry|Root Doors','Brother Burrow'],
      ['The Spore Cloister','5432324564323434','212433014230431','213231424203434','Spore Walk|The Green Glass|The Moss Dome','Mother Puffball'],
      ['The Bell Garden','2334543256543453','340123420413123','321243102441343','Slow Garden|Silent Belfries|The Hanging Bell','The Last Bell-Ringer'],
      ['The Chapel of Thorns','4334543235654345','412431024314230','242321342143324','Briar Wall|The Snagged Pews|Thorn Altar','Sister Nightthorn'],
      ['The Heartwood','3212465432354566','314203124321403','134242441232434','Heartwood Steps|The Abbot’s Roots|The Buried Canopy','The Root Deacon']
    ]},
  {name:'The Hollow Forge', mark:'⟁', floor:'#59443e', wall:'#392c2e', trim:'#ba8060', light:'#ff9274', map:[69,40],
    roster:['ember','husk','slinger','knight','drake'], nouns:['Kiln Ember','Slag Golem','Cinderbolt','Hammer Guard','Coal Drake'],
    boss:'The Kiln Tyrant', shape:'husk', bossAttacks:['slam','charge','spark','nova','volley'],
    levels:[
      ['The Coal Run','3456432345654321','241032314230143','021342431421234','Coal Chutes|The Sorting Floor|Red Shafts','Slagback'],
      ['The Iron Moulds','2234564324565432','014321432023412','141324422342343','Old Forms|The Pouring Room|Molten Gallery','The Iron Figure'],
      ['The Ventworks','4432356543234562','321430241234021','214342143243422','Air Shafts|The Copper Lungs|Searing Vents','Sootlung'],
      ['The Hammer Crucible','2324564324356543','243012343421014','342141234234444','Scrap Duct|Furnace Run|The Great Hammer','Crucible Maw'],
      ['The Kiln Below','5432134564324566','423104322143124','141234432441343','The Fire Doors|The Old Anvil|The Tyrant’s Kiln','Anvil-Saint Tern']
    ]},
  {name:'The Dragon’s Hollow', mark:'♞', floor:'#514150', wall:'#2c263b', trim:'#b38b96', light:'#ffd380', map:[88,18],
    roster:['drake','ember','husk','wisp','lurker'], nouns:['Hollow Drake','Scorchling','Obsidian Husk','Goldwisp','Scale Crawler'],
    boss:'Veyr, the Gold-Eater', shape:'dragon', bossAttacks:['inferno','charge','rain','volley','nova'],
    levels:[
      ['The Scales of Stone','1345654324345632','142301423420131','142343124231443','Scale Shelves|The Stone Ribs|The Scratched Gate','Ashclaw'],
      ['The Oxide Caverns','4323456543245653','321421403214234','331442341322434','Golden Silt|Oxide Tunnels|The Bright Divide','Giltjaw'],
      ['The Ember Choir','2334543234565432','413240324213041','142343424334434','Hushed Cracks|Ember Ridges|The Singing Floor','The Coal Herald'],
      ['The Old Hoard','3212356543245632','340124321423412','213444332423434','Copper Slope|Forsaken Tribute|The Hollow Hoard','The Hoardkeeper'],
      ['The Crown of Fire','6543234564324566','423413024342134','342441234324444','Crown Switchbacks|The Dragon’s Gate|Crown of Fire','Neral, Last Drakesworn']
    ]}
];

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

function makeDungeon(dungeon, level, density=tuned(null,'enemy.count'),seed=0) {
  const theme = DUNGEONS[dungeon];
  const [name, route, sideRoutes, encounters, stages, mini] = theme.levels[level];
  const plan=seed?floorPlan((seed+Math.imul(dungeon*5+level+1,0x9e3779b1))>>>0):null;
  const height=plan?plan.rows.at(-1)+14:387, width=plan?plan.columns:124;
  const tiles = new Uint8Array(width * height);
  const rooms = [], objects = [], torches = [], enemies = [], anchors = [], gates = [], doors = [], branches = [], props = [], gems=[];
  const floor = (x,y) => x >= 0 && y >= 0 && x < width && y < height ? tiles[y * width + x] : 0;
  function carve(x, y, w, h, style) {
    for (let py = y; py < y + h; py++) {
      for (let px = x; px < x + w; px++) tiles[py * width + px] = style;
    }
  }
  function link(x1,y1,x2,y2,radius,style) {
    const middle = Math.floor((y1 + y2) / 2);
    carve(x1 - radius, y1, radius * 2 + 1, middle - y1 + 1, style);
    carve(Math.min(x1,x2) - radius, middle - radius, Math.abs(x2-x1) + radius * 2 + 1, radius * 2 + 1, style);
    carve(x2 - radius, middle, radius * 2 + 1, y2 - middle + 1, style);
    return middle;
  }
  const miniRoom = level === 4 ? 8 : 15;
  const salt = dungeon * 113 + level * 53+(seed%100003);
  const hash = n => ((Math.imul(n + salt, 1103515245) ^ Math.imul(n + 829, 171779)) >>> 13) >>> 0;
  const progress = dungeon * 5 + level;
  let roomIndex=0;
  function addEnemy(index, x, y, rank, extra={}) {
    const type = theme.roster[index % theme.roster.length];
    const entry = ENEMY_TYPES[type];
    const named = rank === 4 ? mini : rank === 5 ? theme.boss : theme.nouns[index % theme.roster.length];
    const attacks = [...entry.attacks];
    const additions = [index % 2 ? 'ward' : 'cleave', index % 2 ? 'cleave' : 'ward', 'bolt','charge','nova','volley','rain'];
    for (const add of additions) {
      if (attacks.length >= rank) break;
      if (!attacks.includes(add)) attacks.push(add);
    }
    if (rank === 4) attacks.splice(0, attacks.length, 'cleave', dungeon % 2 ? 'pool' : 'ward', 'volley', dungeon > 2 ? 'charge' : 'nova');
    if (rank === 5) attacks.splice(0, attacks.length, ...theme.bossAttacks);
    const hp = rank === 5 ? (dungeon===4?18000:1250+dungeon*640) : rank === 4 ? 325 + progress * 24 : Math.round(entry.hp * (1 + progress * 0.057) * [0,1,1.7,2.45][rank]);
    enemies.push({...center(x,y), id:enemies.length, hp, maxHp:hp, speed:entry.speed * (rank >= 4 ? 1.05 : 1),
      name:named, shape:rank === 5 ? theme.shape : entry.shape, rank, attacks, eyes:entry.eyes,
      armor:(entry.armor || 0) + (rank >= 4 ? 0.10 : 0),
      damage:(rank >= 4 ? 24 + rank * 2 : entry.damage) * (1 + progress * 0.042), radius:[0,15,19,23,33,theme.shape === 'dragon' ? 53 : 41][rank],
      room:roomIndex,species:type,...extra
    });
    return enemies.length - 1;
  }
  for (let i = 0; i < 16; i++) {
    roomIndex=i;
    const x=plan?plan.route[i]:23 + +route[i] * 12;
    const y=plan?plan.rows[i]:14 + i * 23 + (i % 3);
    const stage = i < 5 ? 1 : i < 10 ? 2 : 3;
    const final = i === 15 && level === 4;
    const bossRoom = i === miniRoom || final;
    const refuge = i === 0 || i === 5 || i === 10 || i === 14;
    const rx = bossRoom ? final ? 10 : 7 : 5 + hash(i) % 3;
    const ry = bossRoom ? final ? 9 : 6 : 4 + hash(i + 19) % 2;
    const room = {...center(x,y), mx:x,my:y,rx,ry,stage,i};
    const prev = rooms.at(-1);
    if (prev) {
      const radius = (i + dungeon + level) % 4 === 0 ? 1 : 2 + hash(i + 31) % 2;
      const middle = link(prev.mx,prev.my,x,y,radius,stage);
      room.approach={middle,radius};
      for (const dx of [-1,1]) {
        if (Math.abs(x-prev.mx) > 10) torches.push({...center(Math.round((2*x+prev.mx)/3),middle + dx * radius), type:'hanging', stage});
      }
      if (level === 4 && i === miniRoom + 1) {
        const start = Math.max(middle + radius + 1, y - ry - 2);
        gates.push({x:(x-radius)*TILE,y:start*TILE,w:(2*radius+1)*TILE,h:TILE});
      }
    }
    rooms.push(room);
    carve(x-rx,y-ry,2*rx+1,2*ry+1,stage);
    for (const side of [-1,1]) {
      torches.push({...center(x + side * (rx - 1), y - ry + 1), type:refuge ? 'candle' : bossRoom ? 'brazier' : 'wall', stage});
      torches.push({...center(x + side * (rx - 1), y + ry - 1), type:refuge ? 'candle' : bossRoom ? 'brazier' : 'wall', stage});
    }
    if (refuge) {
      objects.push({...room,id:'camp'+i,type:'checkpoint',name:'Waystone',stage});
      objects.push({...center(x+rx-2,y-1),id:'shop'+i,type:'shop',name:'Runeforge',stage});
      if (i === 0 && progress > 0) objects.push({...center(x-4,y-2),id:'back',type:'back',name:'Return to previous level',stage});
    }
    if (bossRoom) {
      room.guardian = addEnemy(4, x, y+2, final ? 5 : 4);
      if (final) {
        anchors.push({...center(x-rx+2,y-ry+2),kind:'heal', guardian:room.guardian});
        anchors.push({...center(x+rx-2,y+ry-2),kind:'haste', guardian:room.guardian});
      }
    } else if (!refuge) {
      const mix=plan?plan.encounters[i-1]:+encounters[i-1];
      const count = 4 + ((mix + hash(i + 7)) % 4);
      const slots = [[-3,-2],[2,-2],[-2,1],[3,2],[0,3],[0,-3],[-4,2]];
      for (let e = 0; e < count; e++) {
        const [dx,dy] = slots[e];
        const rank = e === 0 && mix >= 3 ? ((i + progress) % 4 === 0 ? 3 : 2) : 1;
        addEnemy(mix+e+i, x+dx, y+dy, rank);
      }
    }
    if (i === 15) {
      objects.push({...center(x,y+ry-2),id:'exit',type:'exit',name:progress === 24 ? 'Claim the dragon’s hoard' : 'Open the next passage',stage});
    }
    const branch=plan?plan.branches[i-1]:+sideRoutes[i-1];
    if (i===0||i===15||bossRoom||!branch) continue;
    const side=plan?(x>width-24?-1:x<24?1:(branch%2?1:-1)):(x>73||(x>41&&branch%2===0)?-1:1);
    const length=plan?10+branch:12+branch*2;
    const bx = x + side * length;
    const by = y + (i % 2 ? -3 : 3);
    const branchRadius = branch >= 3 ? 6 : 4;
    branches.push({room:i,from:center(x,by),to:center(bx,by),grade:branch});
    carve(Math.min(x,bx),by-1,Math.abs(x-bx)+1,3,stage);
    carve(bx-branchRadius,by-4,2*branchRadius+1,9,stage);
    torches.push({...center(bx,by-3),type:branch > 2 ? 'hearth' : 'hanging',stage});
    if (branch <= 2 || branch === 4) {
      objects.push({...center(bx+side*2,by),id:'chest'+i,type:'chest',name:branch === 4 ? 'Ironbound Chest' : 'Cache',stage,grade:branch});
    }
    if (branch >= 3) {
      for (let n=0; n < branch+2; n++) addEnemy(i+n+1,bx + (n % 3) - 1,by + Math.floor(n/3) - 1,n === 0 ? 3 : 1);
    }
  }
  const fixturesByDungeon=[
    ['carpet','curtain','chair','table','fountain','urn'],
    ['pool','urn','chair','fountain','table','curtain'],
    ['carpet','fountain','curtain','table','chair','pool'],
    ['table','urn','pool','chair','curtain','carpet'],
    ['pool','curtain','urn','table','carpet','fountain']
  ];
  const originalEnemies=enemies.length;
  const placements=fixturesByDungeon[dungeon];
  function lockedPassage(before,after) {
    const minY=before.my-10, maxY=after.my+10;
    const candidates=[];
    for (let y=before.my+5;y<after.my-4;y++) {
      let x=0;
      while (x<width) {
        if (!floor(x,y)) {x++;continue;}
        const left=x;
        while (floor(x,y)) x++;
        if (x-left>=3) candidates.push({left,right:x-1,row:y,width:x-left});
      }
    }
    candidates.sort((a,b)=>a.width-b.width||Math.abs(a.row-after.approach.middle)-Math.abs(b.row-after.approach.middle));
    for (const cut of candidates) {
      const seen=new Uint8Array((maxY-minY+1)*width);
      const queue=[before.mx+(before.my-minY)*width];
      seen[queue[0]]=1;
      const exit=after.mx+(after.my-minY)*width;
      for (let index=0;index<queue.length&&!seen[exit];index++) {
        const current=queue[index],cx=current%width,cy=Math.floor(current/width)+minY;
        for (const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0]]) {
          const x=cx+dx,y=cy+dy;
          if (y<minY||y>maxY||!floor(x,y)||y===cut.row&&x>=cut.left&&x<=cut.right) continue;
          const key=x+(y-minY)*width;
          if (seen[key]) continue;
          seen[key]=1;queue.push(key);
        }
      }
      if (seen[exit]) continue;
      const midpoint=Math.round((cut.left+cut.right)/2);
      for (const offset of [2,3,1,4]) {
        for (const x of [midpoint,midpoint-1,midpoint+1]) {
          const y=cut.row-offset;
          if (seen[x+(y-minY)*width]&&floor(x-1,y)&&floor(x+1,y)) return {...cut,guardX:x,guardY:y};
        }
      }
    }
    return null;
  }
  for (const room of rooms) {
    roomIndex=room.i;
    const side=hash(room.i+63)%2?1:-1;
    const offsets=[
      [room.rx-2,room.ry-1],[-room.rx+2,-room.ry+2],[-room.rx+2,room.ry-2]
    ];
    for (let index=0;index<offsets.length;index++) {
      if (room.guardian!==undefined&&index===2) continue;
      const [dx,dy]=offsets[index];
      const type=room.i===0 ? ['carpet','chair','fountain'][index] : placements[(room.i+level+room.stage*(index+1)+index)%placements.length];
      const position=center(room.mx+dx*side,room.my+dy);
      if (FIXTURE[type].solid&&anchors.some(anchor=>distance(position,anchor)<98)) continue;
      props.push({...position,id:props.length,type,angle:(index%2?PI/2:0),hp:FIXTURE[type].hp});
    }
    const branch=branches.find(b=>b.room===room.i);
    if (branch) {
      const type=placements[(room.i+level+2)%placements.length];
      props.push({x:branch.to.x+side*TILE,y:branch.to.y+2*TILE,id:props.length,type,angle:PI/2,hp:FIXTURE[type].hp});
    }
    const objective=plan?(room.i===4&&plan.objectives.includes('key')?'key':room.i===11&&plan.objectives.includes('gate')?'gate':null):
      ([3,7,12].includes(room.i)&&(room.i!==7||(level+dungeon)%2===0)?'key':null);
    if (objective) {
      const passage=lockedPassage(rooms[room.i-1],room);
      if (passage) {
        const {left,row,guardX,guardY,width}=passage;
        const id='lock'+room.i;
        const key='iron'+room.i;
        const points=center(left+(width-1)/2,row);
        const guard=objective==='key'?addEnemy((room.i+1)%5,guardX,guardY,2,{key,reinforcement:true,watch:points}):null;
        doors.push({id,key,guard,room:room.i,x:left*TILE,y:row*TILE,w:width*TILE,h:TILE});
        objects.push({...points,id,type:'door',name:objective==='key'?'Iron door':'Rune gate',key,stage:room.stage});
        if (objective==='gate') {
          const before=rooms[room.i-1];
          objects.push({...center(before.mx+2,before.my),id:'switch'+room.i,type:'switch',name:'Gate switch',door:id,stage:before.stage});
        }
      }
    }
    if (room.i && room.i!==14 && room.guardian===undefined && room.i!==5 && room.i!==10 && (progress<5 || room.i%3===1)) {
      const {middle,radius}=room.approach;
      if (!doors.some(d=>d.room===room.i)) {
        const approach=Math.max(middle+radius,room.my-room.ry-3);
        addEnemy(room.i+level,room.mx,approach,1,{reinforcement:true});
        if (progress<2 && (room.i<5 || room.i%3===1)) addEnemy(room.i+level+1,room.mx+Math.min(radius,1),approach+1,1,{reinforcement:true});
      }
    }
  }
  if (plan?.gems) {
    const spots=[...branches.map(b=>({...b.to,room:b.room})),...rooms.filter(r=>![0,5,10,14,15].includes(r.i)).map(r=>({...center(r.mx+2,r.my-2),room:r.i}))];
    const shuffled=spots.slice().sort((a,b)=>hash(Math.round(a.x+a.y*33))-hash(Math.round(b.x+b.y*33)));
    for (const [i,spot] of shuffled.slice(0,plan.gems).entries()) gems.push({...spot,id:'gem'+i});
  }
  const guardians = rooms.filter(room => room.guardian !== undefined).map(room => room.guardian);
  for (const gate of gates) gate.guardian = guardians[0];
  const baseline=enemies.length;
  if (density<1) {
    const optional=enemies.filter(e=>e.rank<4&&!e.key).sort((a,b)=>hash(a.id+131)-hash(b.id+131));
    for (const enemy of optional.slice(Math.round(optional.length*density))) enemy.disabled=true;
  }
  if (density>1) {
    const packs=[];
    for (const room of rooms) {
      if ([0,5,10,14].includes(room.i)||room.guardian!==undefined) continue;
      const slots=[];
      for (let dy=-room.ry+1;dy<room.ry;dy++) for (let dx=-room.rx+1;dx<room.rx;dx++) {
        const x=room.mx+dx,y=room.my+dy,spot=center(x,y);
        if (enemies.some(e=>distance(e,spot)<60)||props.some(p=>FIXTURE[p.type].solid&&distance(p,spot)<48)||
            doors.some(d=>spot.x>=d.x&&spot.x<d.x+d.w&&Math.abs(spot.y-d.y)<TILE*2)) continue;
        slots.push({x,y,order:hash(x*409+y)});
      }
      slots.sort((a,b)=>a.order-b.order);
      const spaced=[];
      for (const p of slots) if (spaced.every(s=>Math.hypot(s.x-p.x,s.y-p.y)>1.1)) spaced.push(p);
      if (spaced.length) packs.push({room:room.i,spaced,slots});
    }
    const goal=baseline+Math.round((density-1)*(baseline-guardians.length-doors.length));
    for (let wave=0;enemies.length<goal&&packs.some(p=>p.spaced[wave]);wave++) {
      for (const pack of packs) {
        const slot=pack.spaced[wave];
        if (!slot||enemies.length>=goal) continue;
        roomIndex=pack.room;
        addEnemy((pack.room+wave+level)%5,slot.x,slot.y,wave>2&&(pack.room+wave)%5===0?2:1,{densityExtra:true});
      }
    }
    // Keep the v1.2 positions and IDs, then add closer formations beyond the old density range.
    const offsets=[[.27,.25],[-.25,-.27],[.28,-.23],[-.27,.28]];
    for (const [layer,[dx,dy]] of offsets.entries()) {
      if (enemies.length>=goal) break;
      for (let wave=0;enemies.length<goal&&packs.some(p=>p.slots[wave]);wave++) {
        for (const pack of packs) {
          const slot=pack.slots[wave];
          if (!slot||enemies.length>=goal) continue;
          const x=slot.x+dx,y=slot.y+dy,spot=center(x,y);
          if (props.some(p=>FIXTURE[p.type].solid&&distance(p,spot)<FIXTURE[p.type].radius+17)) continue;
          roomIndex=pack.room;
          addEnemy((pack.room+wave+layer+level)%5,x,y,(wave+pack.room)%9===0?2:1,{densityExtra:true});
        }
      }
    }
  }
  return dungeonFeatures({dungeon,level,progress,name,theme,stages:stages.split('|'),tiles,width,height,floor,rooms,objects,torches,enemies,anchors,gates,guardians,
    originalEnemies,branches,doors,props,density,baseline,seed,gems,objectives:plan?.objectives||['key']});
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
