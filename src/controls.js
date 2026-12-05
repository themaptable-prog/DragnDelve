'use strict';

const ACTION_GESTURES = [
  ['tap','Tap','Quick cast'],
  ['drag','Drag','Aim and release'],
  ['hold','Hold','Hold still, then aim if needed'],
  ['double','Double-tap','Quick cast'],
  ['doubleAim','Double-tap, then aim','Tap or drag again to cast'],
  ['tapHold','Tap, then hold','Hold on the second touch, then aim and release'],
  ['tapDrag','Tap, then drag','Aim on the second touch and release']
];
const DEFAULT_BINDINGS = {tap:0,drag:0,hold:1,doubleAim:2};
const SECOND_TOUCH_GESTURES = ['double','doubleAim','tapHold','tapDrag'];

function validateBindings(bindings) {
  const errors=[];
  if (!bindings || typeof bindings!=='object') return ['A gesture profile is required.'];
  for (const [gesture,slot] of Object.entries(bindings)) {
    if (!ACTION_GESTURES.some(([id])=>id===gesture)||(![0,1,2].includes(slot)&&!itemAction(slot))) {
      errors.push('A gesture or ability is invalid.');
      break;
    }
  }
  if (bindings.double!==undefined&&bindings.doubleAim!==undefined) {
    errors.push('Choose one double-tap action. The two double-tap options start with the same gesture.');
  }
  for (let i=0;i<3;i++) {
    if (!Object.values(bindings).includes(i)) errors.push('Ability '+(i+1)+' needs a gesture.');
  }
  return errors;
}
function checkBindings(profile) {
  return HEROES.map((_,i)=>validateBindings(profile?.[i]).length?{...DEFAULT_BINDINGS}:{...profile[i]});
}
function labelsForAbility(bindings,slot) {
  const names=ACTION_GESTURES.filter(([id])=>bindings[id]===slot).map(([,label])=>label);
  return names.join(' / ');
}

function itemAction(id) {
  return typeof id==='string'&&id.startsWith('item:')&&Object.hasOwn(ITEM_MOVES,id.slice(5))?id.slice(5):null;
}
function actionId(value) {
  return ['0','1','2'].includes(value)?+value:itemAction(value)?value:null;
}
function actionInfo(hero,id,tuning) {
  const item=itemAction(id);
  if(id==='ultimate') return {...ULTIMATE_DATA[hero.kind],cd:ULTIMATE_DATA[hero.kind].cooldown,mode:'ultimate',target:'Charge',source:'Ultimate'};
  if(!item) {
    if(!Number.isInteger(id)||id<0||id>2) return null;
    const skill=skillStats(hero,id,tuning);
    const target=['fireball','hail','barrier'].includes(skill.mode)?'Placement':
      ['guard','shield','chant','disrupt'].includes(skill.mode)?'Instant':'Aim';
    const shape={line:'Line',square:'Square',arrows:'Line',beam:'Line',sweep:'Arc',fireball:'Area',hail:'Area',
      barrier:'Wall',guard:'Guard',shield:'Guard',chant:'Healing',disrupt:'Area'}[skill.mode];
    return {...skill,target,shape,source:'Character',icon:HEROES[hero.kind].skills[id].symbol};
  }
  const shapes={rend:['sweep',118],dash:['line',190],quake:['square',122],salvo:['line',250],
    nova:['shield',126],ward:['shield',170],mend:['shield',170],renew:['shield',170],cleanse:['shield',170]};
  const [mode,range]=shapes[item], [name,cd,text]=ITEM_MOVES[item];
  const target=needsItemAim(item)?'Aim':'Instant';
  const shape={rend:'Arc',dash:'Movement',quake:'Square',salvo:'Line',nova:'Area',ward:'Guard',mend:'Healing',renew:'Healing',cleanse:'Cleanse'}[item];
  return {name,cd,text,mode,range,width:23,stage:0,item,target,shape,source:'Item',icon:ITEM_ACTION_ICONS[item],
    count:hero.kit?.moveCounts?.[item]||1};
}
function availableActions(hero) {
  return [0,1,2,...(hero.kit?.moves||[]).map(id=>'item:'+id)];
}

const GESTURE_STARTS=[
  ['flick','Flick',[['flick','Aim and release']]],
  ['drag','Drag',[['drag','Aim and release']]],
  ['tap','Tap',[['tap','Use the power'],['tapReady','Ready for tap or aim'],['tapDrag','Drag to aim'],['tapHold','Hold, aim and release']]],
  ['double','Double-tap',[['double','Use the power'],['doubleAim','Ready for tap or aim'],['doubleDrag','Drag to aim']]],
  ['triple','Triple-tap',[['triple','Use the power'],['tripleAim','Ready for tap or aim'],['tripleDrag','Drag to aim'],['charge','Hold the third touch to charge']]],
  ['hold','Hold',[['hold','Hold, then aim if needed']]]
];
const GESTURE_KEYS=GESTURE_STARTS.flatMap(([, ,options])=>options.map(([id])=>id));
const GESTURE_START=Object.fromEntries(GESTURE_STARTS.flatMap(([start,,options])=>options.map(([id])=>[id,start])));
const GESTURE_LABELS=Object.fromEntries(GESTURE_STARTS.flatMap(([,label,options])=>options.map(([id,follow],i)=>
  [id,id==='charge'?'Tap, tap, hold':label+(i?' · '+follow:'')])));
const ULTIMATE_DATA=[
  {name:'Bastion Break',icon:'◆',color:'#ff9f59',cooldown:65,description:'Crack the floor, stagger foes, shatter props and brace allies.'},
  {name:'Canopy Storm',icon:'➶',color:'#a5e67e',cooldown:70,description:'Mark foes for arrow volleys, pin them and quicken allies.'},
  {name:'Astral Convergence',icon:'✦',color:'#a6a1ff',cooldown:75,description:'Collapse orbiting sigils into a burst that slows foes and shields allies.'},
  {name:'Dawn Sanctuary',icon:'✚',color:'#ffe2a1',cooldown:80,description:'Sanctify the ground, weaken foes and heal and cleanse allies.'}
];
const ULTIMATE_BASE=.6, ULTIMATE_STAGES=[.6,1.8,4.8], ULTIMATE_UNLOCK=2400, ULTIMATE_MAX=5;
const ultimateStage=age=>age>=ULTIMATE_STAGES[2]-1e-6?3:age>=ULTIMATE_STAGES[1]-1e-6?2:age>=ULTIMATE_BASE-1e-6?1:0;
const ultimateCost=tier=>({xp:450*tier*tier,coins:145*tier*tier,runes:5*tier});
const CONTROL_GROUPS=[
  {id:'main',label:'Main',kind:'fixed',layout:'row',size:3,hidden:false},
  {id:'cycle',label:'Reserve',kind:'cycle',layout:'row',size:3,hidden:false},
  {id:'major',label:'Major',kind:'fixed',layout:'row',size:3,hidden:false}
];
const EXTRA_GROUP_IDS=['extra1','extra2','extra3','extra4'];
const CONTROL_GROUP_IDS=[...CONTROL_GROUPS.map(g=>g.id),...EXTRA_GROUP_IDS];
const CONTROL_TIMING={bias:50,motion:11,tapMax:190,hold:320,second:260,third:275};
const sanitizeControlTiming=value=>Object.fromEntries(Object.entries(CONTROL_TIMING).map(([id,fallback])=>{
  const [min,max]={bias:[0,100],motion:[5,32],tapMax:[100,350],hold:[180,850],second:[140,490],third:[140,490]}[id];
  return [id,Number.isFinite(value?.[id])?clamp(value[id],min,max):fallback];
}));
function strokeLimits(timing) {
  return {time:85+timing.bias*2.5,distance:36+timing.bias*1.35};
}
function strokeGesture(timing,age,distance) {
  const limit=strokeLimits(timing);
  return age<=limit.time&&distance<=limit.distance?'flick':'drag';
}
function validPower(id) {return [0,1,2,'ultimate'].includes(id)||!!itemAction(id);}
function parsePower(value) {return value==='ultimate'?'ultimate':actionId(value);}
function defaultCombatSlot(power,gesture='') {
  return {power,gesture,group:power==='ultimate'?'major':itemAction(power)?'cycle':'main',ready:false};
}
const isSlotId=value=>typeof value==='string'&&/^slot-[1-9]\d{0,7}$/.test(value);
function addCombatSlot(profile,power,gesture='') {
  profile.slots.push({...defaultCombatSlot(power,gesture),id:'slot-'+profile.nextSlot++});
}
function cleanCombatProfile(value,legacy) {
  const groups=CONTROL_GROUPS.map(group=>({...group}));
  for(const id of EXTRA_GROUP_IDS) if(value?.groups?.some?.(g=>g?.id===id)) {
    groups.push({id,label:'Group '+id.slice(5),kind:'cycle',layout:'row',size:3,hidden:false});
  }
  for(const group of groups) {
    const old=value?.groups?.find?.(g=>g?.id===group.id);
    if(old) {
      if(['fixed','cycle','web'].includes(old.kind)) group.kind=old.kind;
      if(['row','column','grid'].includes(old.layout)) group.layout=old.layout;
      group.size=old.size===4?4:3;
      group.hidden=old.hidden===true;
    }
  }
  let slots;
  if(Array.isArray(value?.slots)) {
    slots=[];
    const powers=new Set(), paths=new Set();
    for(const row of value.slots.slice(0,24)) {
      if(!row||row.power!==null&&!validPower(row.power)||powers.has(row.power)) continue;
      const gesture=GESTURE_KEYS.includes(row.gesture)&&!paths.has(row.gesture)&&(row.gesture!=='charge'||row.power==='ultimate')?row.gesture:'';
      const slot={id:row.id,power:row.power,gesture,group:groups.some(g=>g.id===row.group)?row.group:'',ready:row.ready===true};
      if(gesture) paths.add(gesture);
      if(row.power!==null) powers.add(row.power);
      const aliases=Array.isArray(row.aliases)?row.aliases.filter(id=>GESTURE_KEYS.includes(id)&&id!=='charge'&&!paths.has(id)):[];
      if(aliases.length) {slot.aliases=[...new Set(aliases)];slot.aliases.forEach(id=>paths.add(id));}
      slots.push(slot);
    }
  } else {
    const bindings=legacy||DEFAULT_BINDINGS;
    slots=[0,1,2,...new Set(Object.values(bindings).filter(itemAction))].map(power=>{
      const gestures=Object.keys(bindings).filter(id=>bindings[id]===power);
      const slot=defaultCombatSlot(power,gestures[0]);
      if(gestures.length>1) slot.aliases=gestures.slice(1);
      return slot;
    });
    if(!legacy) {slots[0].gesture='flick';slots[0].aliases=['tap','drag'];}
    slots.push(defaultCombatSlot('ultimate','charge'));
  }
  const existing=new Set();
  let nextSlot=Number.isSafeInteger(value?.nextSlot)&&value.nextSlot>0&&value.nextSlot<1e8?value.nextSlot:1;
  for(const slot of slots) if(isSlotId(slot.id)) nextSlot=Math.max(nextSlot,Number(slot.id.slice(5))+1);
  for(const slot of slots) {
    if(!isSlotId(slot.id)||existing.has(slot.id)) slot.id='slot-'+nextSlot++;
    existing.add(slot.id);
  }
  return {slots,groups,nextSlot};
}
function combatBindings(profile,hero,practice=false) {
  const allowed=hero?availableActions(hero):[];
  if(hero&&(practice||hero.ultimateTier)) allowed.push('ultimate');
  const bindings={};
  for(const slot of profile.slots) {
    if(!allowed.includes(slot.power)) continue;
    for(const key of [slot.gesture,...(slot.aliases||[])]) if(key) bindings[key]=slot.power;
  }
  return bindings;
}
function groupPowers(profile,hero,id) {
  const current=[...availableActions(hero),'ultimate'];
  const placed=new Set(profile.slots.map(slot=>slot.power));
  const explicit=profile.slots.filter(slot=>slot.group===id&&current.includes(slot.power)).map(slot=>slot.power);
  return [...explicit,...current.filter(power=>!placed.has(power)&&itemAction(power)&&id==='cycle')];
}

const DESKTOP_MOVE=['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'];
const DESKTOP_KEYS=[...Array.from('1234567890'),...Array.from('ztxyugjklvbn'),' ','mouse0','mouse1','mouse2'];
const desktopLabel=key=>({mouse0:'Left click',mouse1:'Middle click',mouse2:'Right click',' ':'Space'})[key]||key.toUpperCase();
const validGestureRoute=value=>typeof value==='string'&&value.startsWith('gesture:')&&GESTURE_KEYS.includes(value.slice(8));
function cleanDesktopBindings(value,profile) {
  return Object.fromEntries(DESKTOP_KEYS.flatMap(key=>{
    const old=value?.[key];
    if(old===null||isSlotId(old)||validGestureRoute(old)) return [[key,old]];
    if(validPower(old)) return [[key,profile.slots.find(slot=>slot.power===old)?.id??null]];
    return [];
  }));
}
function defaultDesktopRoute(profile,key) {
  const index=({'mouse0':0,'mouse2':1,'mouse1':2,' ':0})[key]??'1234567890'.indexOf(key);
  return profile.slots[index]?.id;
}
function desktopRouteSlot(profile,route) {
  if(isSlotId(route)) return profile.slots.find(slot=>slot.id===route);
  if(validGestureRoute(route)) {
    const gesture=route.slice(8);
    return profile.slots.find(slot=>slot.gesture===gesture||slot.aliases?.includes(gesture));
  }
}
function desktopBindings(profile,hero,custom={}) {
  const allowed=[...availableActions(hero),'ultimate'];
  return Object.fromEntries(DESKTOP_KEYS.flatMap(key=>{
    const route=Object.hasOwn(custom,key)?custom[key]:defaultDesktopRoute(profile,key);
    const power=desktopRouteSlot(profile,route)?.power;
    return allowed.includes(power)?[[key,power]]:[];
  }));
}
