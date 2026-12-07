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

const TAP_ROWS=[['tap','Tap'],['double','Double tap'],['triple','Triple tap']];
const GESTURE_ENDINGS=['tap','hold','flick','drag'];
const gesturePath=(count,end)=>end==='tap'?TAP_ROWS[count-1]?.[0]:
  count?TAP_ROWS[count-1]?.[0]+end[0].toUpperCase()+end.slice(1):null;
const TOUCH_PATHS=TAP_ROWS.flatMap(([prefix,label],i)=>GESTURE_ENDINGS.map(end=>({
  id:gesturePath(i+1,end),count:i+1,end,label:label+(end==='tap'?'':', then '+end)
})));
const GESTURE_META=Object.fromEntries(TOUCH_PATHS.map(path=>[path.id,path]));
const GESTURE_STARTS=TAP_ROWS.map(([prefix,label],i)=>[prefix,label,TOUCH_PATHS.filter(p=>p.count===i+1).map(p=>[p.id,p.label])]);
const GESTURE_KEYS=TOUCH_PATHS.map(path=>path.id);
const GESTURE_START=Object.fromEntries(TOUCH_PATHS.map(path=>[path.id,TAP_ROWS[path.count-1][0]]));
const GESTURE_LABELS=Object.fromEntries(TOUCH_PATHS.map(path=>[path.id,path.label]));
const oldGesture=id=>({flick:'tapFlick',drag:'tapDrag',hold:'tapHold',tapReady:'tapDrag',doubleAim:'doubleDrag',tripleAim:'tripleDrag',charge:'tripleHold'})[id]||id;
const powerTarget=(kind,power)=>power===null?null:actionInfo({kind,upgrades:[0,0,0]},power)?.target;
function allowsTouch(kind,power,id) {
  if(!id) return true;
  const end=GESTURE_META[id]?.end,target=powerTarget(kind,power);
  if(!end) return false;
  if(power===null) return true;
  if(target==='Charge') return end==='hold';
  if(target==='Instant') return end==='tap'||end==='hold';
  return end==='flick'||end==='drag';
}
const REPEAT_MODES=['press','hold','toggle'];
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
const CONTROL_TIMING={bias:50,motion:11,tapMax:190,hold:320,second:260,third:275,fourth:290};
const sanitizeControlTiming=value=>Object.fromEntries(Object.entries(CONTROL_TIMING).map(([id,fallback])=>{
  const [min,max]={bias:[0,100],motion:[5,32],tapMax:[100,350],hold:[180,850],second:[140,490],third:[140,490],fourth:[140,490]}[id];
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
  return {power,gesture,group:power==='ultimate'?'major':itemAction(power)?'cycle':'main',ready:false,repeat:'press'};
}
const isSlotId=value=>typeof value==='string'&&/^slot-[1-9]\d{0,7}$/.test(value);
function addCombatSlot(profile,power,gesture='') {
  profile.slots.push({...defaultCombatSlot(power,gesture),id:'slot-'+profile.nextSlot++});
}
function cleanCombatProfile(value,legacy,kind=0) {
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
  const defaults=[0,1,2,'ultimate'].map((power,i)=>{
    const target=powerTarget(kind,power);
    const gesture=power==='ultimate'?'tripleHold':target==='Instant'?(i===1?'tap':'double'):
      i===0?'tapFlick':i===1?'tapDrag':'doubleDrag';
    const slot=defaultCombatSlot(power,gesture);
    if(i===0&&target!=='Instant'&&powerTarget(kind,1)==='Instant') slot.aliases=['tapDrag'];
    return slot;
  });
  const source=Array.isArray(value?.slots)?value.slots:defaults;
  const slots=[], powers=new Set(), paths=new Set();
  for(const row of source.slice(0,24)) {
    if(!row||row.power!==null&&!validPower(row.power)||powers.has(row.power)) continue;
    const migrated=[row.gesture,...(Array.isArray(row.aliases)?row.aliases:[])].map(oldGesture);
    if(Array.isArray(value?.slots)&&value.touchVersion!==2) {
      const previous=Object.entries(legacy||{}).filter(([,power])=>power===row.power).map(([id])=>oldGesture(id));
      migrated.push(...previous);
      if(migrated.some(Boolean)) migrated.push(defaults.find(s=>s.power===row.power)?.gesture);
    }
    const choices=[...new Set(migrated)].filter(id=>id&&allowsTouch(kind,row.power,id)&&!paths.has(id));
    const [gesture='',...aliases]=choices;
    const slot={id:row.id,power:row.power,gesture,group:groups.some(g=>g.id===row.group)?row.group:'',ready:row.ready===true,
      repeat:REPEAT_MODES.includes(row.repeat)?row.repeat:'press'};
    if(choices.length) choices.forEach(id=>paths.add(id));
    if(row.power!==null) powers.add(row.power);
    if(aliases.length) slot.aliases=aliases;
    slots.push(slot);
  }
  const existing=new Set();
  let nextSlot=Number.isSafeInteger(value?.nextSlot)&&value.nextSlot>0&&value.nextSlot<1e8?value.nextSlot:1;
  for(const slot of slots) if(isSlotId(slot.id)) nextSlot=Math.max(nextSlot,Number(slot.id.slice(5))+1);
  for(const slot of slots) {
    if(!isSlotId(slot.id)||existing.has(slot.id)) slot.id='slot-'+nextSlot++;
    existing.add(slot.id);
  }
  return {slots,groups,nextSlot,touchVersion:2};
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
const DESKTOP_SLOT_KEYS=[...'1234567890qerftg'];
const DESKTOP_ACTIONS={
  'direction:up':'Move up','direction:down':'Move down','direction:left':'Move left','direction:right':'Move right',
  'cursor':'Move to cursor','auto':'Toggle autofire','interact':'Interact','switch':'Switch hero',
  'rally':'Rally party','fullscreen':'Toggle full screen','ping':'Ping location',
  'character':'Open Character','inventory':'Open Inventory','back':'Game menu / back',
  'full-map':'Open full map','map-cycle':'Cycle map views','page-up':'Scroll menu up','page-down':'Scroll menu down'
};
const DESKTOP_NAV=new Set(['character','inventory','back','full-map','map-cycle','page-up','page-down']);
const mouseSource=(button,gesture)=>'mouse'+button+(gesture==='tap'?'':':'+gesture);
const DESKTOP_MOUSE=[0,1,2].flatMap(button=>TOUCH_PATHS.map(path=>mouseSource(button,path.id)));
const desktopKey=key=>typeof key==='string'&&([...key].length===1||DESKTOP_MOVE.includes(key)||/^f(?:[1-9]|1[0-2])$/.test(key)||
  ['enter','escape','tab','backspace','delete','insert','home','end','pageup','pagedown'].includes(key));
const validDesktopSource=key=>desktopKey(key)||DESKTOP_MOUSE.includes(key);
const validGestureRoute=value=>typeof value==='string'&&value.startsWith('gesture:')&&GESTURE_KEYS.includes(value.slice(8));
const validDesktopTarget=id=>isSlotId(id)||validGestureRoute(id)||Object.hasOwn(DESKTOP_ACTIONS,id);
function desktopLabel(key) {
  if(key===' ') return 'Space';
  if(!key?.startsWith('mouse')) return key?.toUpperCase()||'';
  const [button,gesture='tap']=key.split(':');
  const name={mouse0:'Left',mouse1:'Middle',mouse2:'Right'}[button];
  return name+' · '+GESTURE_LABELS[gesture].replace(/^Triple tap/,'Triple click').replace(/^Double tap/,'Double click').replace(/^Tap/,'Click');
}
function cleanDesktopBindings(value,profile) {
  return Object.fromEntries(Object.entries(value&&typeof value==='object'?value:{}).flatMap(([key,old])=>{
    if(!validDesktopSource(key)) return [];
    if(old===null) return [[key,null]];
    const raw=typeof old==='object'?old.target:old;
    const target=typeof raw==='string'&&raw.startsWith('gesture:')?'gesture:'+oldGesture(raw.slice(8)):
      validPower(raw)?profile.slots.find(slot=>slot.power===raw)?.id:raw;
    if(!validDesktopTarget(target)) return [];
    return [[key,{target,mode:REPEAT_MODES.includes(old?.mode)?old.mode:'press'}]];
  }));
}
function defaultDesktopBindings(profile) {
  const controls={w:'direction:up',arrowup:'direction:up',s:'direction:down',arrowdown:'direction:down',
    a:'direction:left',arrowleft:'direction:left',d:'direction:right',arrowright:'direction:right',' ':'interact',p:'ping',
    c:'character',i:'inventory',escape:'back',m:'full-map',tab:'map-cycle',pageup:'page-up',pagedown:'page-down'};
  DESKTOP_SLOT_KEYS.forEach((key,i)=>{if(profile.slots[i]) controls[key]=profile.slots[i].id;});
  for(const [key,i] of [['mouse0',0],['mouse2',1],['mouse1',2]]) if(profile.slots[i]) controls[key]=profile.slots[i].id;
  return Object.fromEntries(Object.entries(controls).map(([key,target])=>[key,{target,mode:'press'}]));
}
function desktopRouteSlot(profile,route) {
  if(isSlotId(route)) return profile.slots.find(slot=>slot.id===route);
  if(validGestureRoute(route)) {
    const gesture=route.slice(8);
    return profile.slots.find(slot=>slot.gesture===gesture||slot.aliases?.includes(gesture));
  }
}
function desktopAssignments(profile,custom={}) {
  return Object.fromEntries(Object.entries({...defaultDesktopBindings(profile),...custom}).filter(([,value])=>value));
}
function desktopBindings(profile,hero,custom={}) {
  const available=[...availableActions(hero),'ultimate'];
  return Object.fromEntries(Object.entries(desktopAssignments(profile,custom)).map(([key,binding])=>
    [key,{...binding,power:desktopRouteSlot(profile,binding.target)?.power}])
    .filter(([,binding])=>Object.hasOwn(DESKTOP_ACTIONS,binding.target)||available.includes(binding.power)));
}
function isDesktopInput() {return matchMedia('(pointer:fine) and (hover:hover)').matches;}
