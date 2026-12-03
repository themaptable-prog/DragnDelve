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

const ACTION_SLOTS=8;
function itemAction(id) {
  return typeof id==='string'&&id.startsWith('item:')&&Object.hasOwn(ITEM_MOVES,id.slice(5))?id.slice(5):null;
}
function actionId(value) {
  return ['0','1','2'].includes(value)?+value:itemAction(value)?value:null;
}
function actionInfo(hero,id,tuning) {
  const item=itemAction(id);
  if(!item) return Number.isInteger(id)&&id>=0&&id<3?skillStats(hero,id,tuning):null;
  const shapes={rend:['sweep',118],dash:['line',190],quake:['square',122],salvo:['line',250],
    nova:['shield',126],ward:['shield',170],mend:['shield',170],renew:['shield',170]};
  const [mode,range]=shapes[item], [name,cd,text]=ITEM_MOVES[item];
  return {name,cd,text,mode,range,width:23,stage:0,item};
}
function availableActions(hero) {
  return [0,1,2,...(hero.kit?.moves||[]).map(id=>'item:'+id)];
}
function cleanActionSlots(value) {
  return HEROES.map((_,i)=>Array.isArray(value?.[i])?Array.from({length:ACTION_SLOTS},(_,n)=>{
    const id=value[i][n];return [0,1,2].includes(id)||itemAction(id)?id:null;
  }):null);
}
function characterActions(hero,slots) {
  return slots[hero.kind]||Array.from({length:ACTION_SLOTS},(_,i)=>availableActions(hero)[i]??null);
}
function assignAction(layout,action,index) {
  const slots=layout.slice();
  if(!Number.isInteger(index)||index<0||index>=ACTION_SLOTS) return slots;
  const prior=slots.indexOf(action);
  if(action!==null&&prior>=0&&prior!==index) slots[prior]=slots[index];
  slots[index]=action;
  return slots;
}
