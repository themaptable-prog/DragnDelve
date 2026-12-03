'use strict';

const TILE = 48;
const DEFAULT_MONSTER_DENSITY = 10;
const PI = Math.PI;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const center = (x, y) => ({x: (x + 0.5) * TILE, y: (y + 0.5) * TILE});

const FIXTURE = {
  carpet:{radius:47,hp:0}, curtain:{radius:29,hp:0}, pool:{radius:42,hp:0},
  fountain:{radius:29,hp:0,solid:true}, chair:{radius:13,hp:24,solid:true},
  table:{radius:24,hp:62,solid:true}, urn:{radius:14,hp:30,solid:true}
};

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

const AFFLICTIONS={
  drain:{label:'Life drain',color:'#e38be8',duration:6},
  slow:{label:'Slow',color:'#80ccef',duration:6.5},
  cool:{label:'Cooldown drag',color:'#e7c287',duration:7},
  weak:{label:'Weakened',color:'#f19388',duration:7}
};

const ENCOUNTER_TYPES={
  escort:['Lantern escort','Walk beside the lantern to guide it to the far end of the side room.'],
  wards:['Ward-pillar fight','Disable the ward pillars, then defeat their guards.'],
  timed:['Timed cache','Reach the marked cache before its seal closes.'],
  hunt:['Elite hunt','Defeat the marked elite and its guards.']
};
