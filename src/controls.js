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
    if (!ACTION_GESTURES.some(([id])=>id===gesture)||![0,1,2].includes(slot)) {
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
