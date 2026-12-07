'use strict';

const combatGroupNode=id=>({main:'skillsHud',cycle:'itemMoves',major:'majorMoves'}[id]||'combat-'+id);
const QUICK_COOLDOWN=2;
const powerName=power=>power.name+(power.count>1?' ×'+power.count:'');
const slotOption=(value,label,selected)=>'<option value="'+value+'"'+(selected?' selected':'')+'>'+label+'</option>';
function buttonText(color,data,label) {
  return '<button type="button" '+data+(color?' style="--sigil:'+color+'"':'')+'>'+label+'</button>';
}

class CombatHud {
  constructor(root,web,api) {
    this.root=root;this.web=web;this.api=api;
    this.pages=new Map();this.grab=null;this.key='';
    this.art=web.querySelector('svg');
    this.spokes=web.querySelector('.web-spokes');
  }

  status(id,hero,t,tuning) {
    const power=actionInfo(hero,id,tuning), active=hero.channel?.slot===id||id==='ultimate'&&hero.ultimateStart!==undefined;
    const next=id==='ultimate'?hero.ultimateCD:itemAction(id)?hero.itemCD[itemAction(id)]||0:hero.cds[id];
    const wait=Math.max(0,(next||0)-t,hero.global-t);
    return {power,active,wait,locked:id==='ultimate'&&!hero.ultimateTier};
  }

  card(id,hero,tuning,passive=false) {
    const info=actionInfo(hero,id,tuning);
    const card=document.createElement(passive?'span':'button');
    card.className='skill-icon combat-power';
    card.dataset.power=String(id);
    card.style.setProperty('--skill',info.color||HEROES[hero.kind].light);
    if(!passive) card.type='button';
    card.innerHTML='<i></i><kbd class="power-key" hidden></kbd><em aria-hidden="true">'+info.icon+'</em><b>'+powerName(info)+'</b><small></small><small class="power-touch" hidden></small>';
    return card;
  }

  activate(id) {if(this.api.canUse()) this.api.use(id);}

  paint(hero,time,tuning,profile,settings) {
    const desktop=isDesktopInput(), touch=!desktop||settings.showDesktopGestures;
    const bindings=touch?combatBindings(profile,hero,true):{};
    const keys=desktop?Object.entries(this.api.desktop?.(hero)||{}).filter(([key,binding])=>desktopKey(key)&&validPower(binding.power)):[];
    const autoState=this.api.autoState?.(hero.kind), selectAuto=autoState?.enabled===true;
    const auto=new Set(this.api.auto?.(hero)||[]);
    const mapped=new Set([...Object.values(bindings),...keys.map(([,binding])=>binding.power)]);
    const groups=profile.groups.map(group=>({...group,ids:group.hidden?[]:groupPowers(profile,hero,group.id).filter(id=>
      !(!selectAuto&&group.id==='main'&&group.kind!=='web'&&settings.hideQuick&&mapped.has(id)&&actionInfo(hero,id,tuning).cd<=QUICK_COOLDOWN))}));
    const key=JSON.stringify([hero.kind,groups,mapped.size,[...mapped],hero.ultimateTier||0,settings.hudFill,settings.shortcuts,selectAuto,hero.kit.moveCounts]);
    if(key!==this.key) {
      const oldKind=this.kind;
      if(oldKind!==hero.kind) this.pages.clear();
      this.kind=hero.kind;this.key=key;this.reset();
      for(const id of CONTROL_GROUP_IDS) {
        const node=document.getElementById(combatGroupNode(id)), group=groups.find(g=>g.id===id);
        if(!group?.ids.length) {node.hidden=true;node.replaceChildren();continue;}
        node.dataset.kind=group.kind;node.dataset.shape=group.layout;node.dataset.fill=String(settings.hudFill);
        node.hidden=false;node.setAttribute('aria-label',group.label+' powers');
        this.paintGroup(node,group,hero,tuning,mapped,settings.shortcuts,selectAuto);
      }
    }
    for(const card of this.root.querySelectorAll('.combat-power')) {
      const id=parsePower(card.dataset.power),{power,active,wait,locked}=this.status(id,hero,time,tuning);
      const armed=this.api.armed()===id;
      const hint=keys.find(([,binding])=>binding.power===id)?.[0];
      const gesture=Object.keys(bindings).find(key=>bindings[key]===id);
      const touchHint=card.querySelector('.power-touch');
      touchHint.hidden=!gesture;
      if(gesture&&touchHint.textContent!==GESTURE_LABELS[gesture]) touchHint.textContent=GESTURE_LABELS[gesture];
      const included=selectAuto&&autoState.selected.has(id);
      card.classList.toggle('automatic',selectAuto?included:auto.has(id));
      card.classList.toggle('auto-choice',selectAuto&&!locked);
      const keycap=card.querySelector('kbd');
      keycap.hidden=hint===undefined;
      if(hint!==undefined&&keycap.textContent!==desktopLabel(hint)) keycap.textContent=desktopLabel(hint);
      const small=card.querySelector('small');
      const label=locked?'Locked':active?'Active':armed?'Ready to use':wait>0?(wait>9?Math.ceil(wait):wait.toFixed(1))+'s':'Ready';
      if(small.textContent!==label) small.textContent=label;
      card.classList.toggle('armed',armed||active);
      card.classList.toggle('waiting',wait>0&&!active);
      card.dataset.locked=String(locked);
      if(card.tagName==='BUTTON') {
        card.setAttribute('aria-label',power.name+', '+(selectAuto&&!locked?(included?'Included in autofire':'Excluded from autofire')+', ':'')+label);
        if(selectAuto&&!locked) card.setAttribute('aria-pressed',String(included));
        else card.removeAttribute('aria-pressed');
      }
      const ratio=active?1:1-Math.min(1,wait/Math.max(1,power.cd));
      card.style.setProperty('--ready',ratio);
    }
  }

  paintGroup(node,group,hero,tuning,mapped,mainShortcuts,selectAuto) {
    const {ids,id,kind,size}=group;
    const pageSize=kind==='web'?5:size;
    const pages=Math.ceil(ids.length/pageSize), index=Math.min(pages-1,this.pages.get(id)||0);
    const shown=ids.slice(index*pageSize,(index+1)*pageSize);
    const list=document.createElement('div');
    list.className='combat-powers';
    if(kind==='web'&&index===0) {
      const [centre,...spokes]=shown, button=this.card(centre,hero,tuning);
      button.classList.add('web-centre');
      button.setAttribute('aria-expanded','false');
      const action=selectAuto?'Toggle in autofire':'Activate';
      button.title=action+(spokes.length?', or drag to another power.':'');
      button.onclick=e=>{if(e.detail===0) this.activate(centre);};
      button.onkeydown=e=>{
        if(e.key==='ArrowDown'&&spokes.length) {
          e.preventDefault();this.openWeb(button,spokes,hero,tuning,true);
        }
      };
      button.addEventListener('pointerdown',e=>this.webDown(e,button,centre,spokes,hero,tuning));
      list.append(button);
    } else for(const power of shown) {
      const passive=!selectAuto&&id==='main'&&mapped.has(power)&&!mainShortcuts;
      const card=this.card(power,hero,tuning,passive);
      if(!passive) card.onclick=()=>this.activate(power);
      list.append(card);
    }
    node.replaceChildren(list);
    if(pages>1) {
      const nav=document.createElement('div');
      nav.className='combat-pages';
      for(const [step,label] of [[-1,'‹'],[1,'›']]) {
        const button=document.createElement('button');
        button.type='button';button.textContent=label;
        button.setAttribute('aria-label',(step<0?'Previous ':'Next ')+group.label+' page');
        button.onclick=()=>{this.pages.set(id,(index+step+pages)%pages);this.key='';};
        if(step>0) nav.append(document.createTextNode((index+1)+'/'+pages));
        nav.append(button);
      }
      node.append(nav);
    }
  }

  webDown(e,button,centre,spokes,hero,tuning) {
    if(e.button!==0||this.grab||!this.api.canUse()) return;
    e.preventDefault();
    this.closeWeb();
    button.setPointerCapture?.(e.pointerId);
    const x=e.clientX,y=e.clientY;
    const clear=()=>{this.grab?.abort();this.grab=null;this.closeWeb();};
    this.grab=new AbortController();
    const signal=this.grab.signal;
    let pulled=false, selected=null;
    button.addEventListener('pointermove',event=>{
      if(event.pointerId!==e.pointerId) return;
      if(!pulled&&Math.hypot(event.clientX-x,event.clientY-y)>=14) {
        pulled=true;
        if(spokes.length) this.openWeb(button,spokes,hero,tuning);
      }
      if(pulled&&spokes.length) selected=this.selectSpoke(event.clientX,event.clientY);
    },{signal});
    button.addEventListener('pointerup',event=>{
      if(event.pointerId!==e.pointerId) return;
      if(Math.hypot(event.clientX-x,event.clientY-y)>=14&&!pulled&&spokes.length) {
        pulled=true;this.openWeb(button,spokes,hero,tuning);
      }
      if(pulled&&spokes.length) selected=this.selectSpoke(event.clientX,event.clientY);
      const use=pulled?selected:centre;
      clear();
      if(use!==null) this.activate(use);
    },{signal});
    for(const name of ['pointercancel','lostpointercapture']) button.addEventListener(name,event=>{
      if(event.pointerId===e.pointerId) clear();
    },{signal});
  }

  openWeb(anchor,ids,hero,tuning,keyboard=false) {
    this.web.hidden=false;this.anchor=anchor;
    anchor.setAttribute('aria-expanded','true');
    this.web.classList.toggle('keyboard-web',keyboard);
    const r=this.web.getBoundingClientRect(), a=anchor.getBoundingClientRect();
    const x=a.left+a.width/2-r.left,y=a.top+a.height/2-r.top;
    const phase=Math.atan2(r.height/2-y,r.width/2-x);
    const ratio=ids.length===1?0:Math.min(1.08,2.5/(ids.length-1));
    const radius=clamp(Math.min(r.width,r.height)*.42,108,166);
    this.art.setAttribute('viewBox','0 0 '+r.width+' '+r.height);
    this.art.replaceChildren();
    this.spokes.replaceChildren();
    ids.forEach((id,index)=>{
      const theta=phase+(index-(ids.length-1)/2)*ratio;
      const targetX=clamp(x+Math.cos(theta)*radius,49,r.width-49);
      const targetY=clamp(y+Math.sin(theta)*radius,26,r.height-26);
      const line=document.createElementNS('http://www.w3.org/2000/svg','line');
      for(const [key,value] of Object.entries({x1:x,y1:y,x2:targetX,y2:targetY})) line.setAttribute(key,value);
      this.art.append(line);
      const card=this.card(id,hero,tuning);
      card.classList.add('web-spoke');
      card.style.left=targetX+'px';card.style.top=targetY+'px';
      card.tabIndex=keyboard?0:-1;
      card.onclick=()=>{this.closeWeb();this.activate(id);};
      card.onkeydown=e=>{
        if(e.key==='Escape') {e.stopPropagation();this.closeWeb();anchor.focus();}
      };
      this.spokes.append(card);
    });
    if(keyboard) this.spokes.firstElementChild?.focus();
  }

  selectSpoke(x,y) {
    let nearest=null,best=Infinity;
    for(const card of this.spokes.children) {
      const r=card.getBoundingClientRect();
      const score=Math.hypot(x-r.left-r.width/2,y-r.top-r.height/2);
      if(score<best&&score<Math.max(43,r.width*.59)) {best=score;nearest=card;}
    }
    for(const card of this.spokes.children) card.classList.toggle('spoke-selected',card===nearest);
    return nearest?parsePower(nearest.dataset.power):null;
  }

  closeWeb() {
    this.web.hidden=true;
    this.anchor?.setAttribute('aria-expanded','false');
    this.anchor=null;
    this.spokes.replaceChildren();
  }

  reset() {
    this.grab?.abort();this.grab=null;this.closeWeb();
  }
}

function ultimatePanel(hero,state,atForge=false) {
  const {name,description,icon,color}=ULTIMATE_DATA[hero.kind],tier=hero.ultimateTier||0;
  const price=ultimateCost(tier);
  const canBuy=atForge&&tier&&tier<ULTIMATE_MAX&&state.xp>=price.xp&&state.coins>=price.coins&&state.materials[4]>=price.runes;
  return '<div class="ultimate-detail" style="--sigil:'+color+'"><h3>'+icon+' '+name+'</h3><p>'+description+'</p>'+
    (tier?'<p>Tier '+tier+' of '+ULTIMATE_MAX+' · Hold the assigned input to charge. Release after 0.6, 1.8 or 4.8 seconds to cast.</p>':
      '<p>Unlocks at '+ULTIMATE_UNLOCK.toLocaleString()+' lifetime party XP. '+Math.min(state?.xpEarned||0,ULTIMATE_UNLOCK).toLocaleString()+' earned.</p>')+
    (atForge&&tier&&tier<ULTIMATE_MAX?'<button data-ultimate-buy="'+hero.kind+'" data-expected="'+tier+'" '+(canBuy?'':'disabled')+
      '>Upgrade · '+price.xp+' XP · '+price.coins+' coins · '+price.runes+' runes</button>':'')+'</div>';
}

const CONTROL_PRESETS={
  Balanced:{...CONTROL_TIMING},
  'Prefer flick':{...CONTROL_TIMING,bias:78},
  'Prefer drag':{...CONTROL_TIMING,bias:27}
};
const TIMING_FIELDS=[
  ['bias','Flick ↔ Drag','More room for a flick',0,100,1],
  ['motion','Movement threshold','How far before a touch counts as movement',5,32,1],
  ['tapMax','Tap ends','Longest touch that still counts as a tap',100,350,5],
  ['hold','Hold starts','How long a still touch takes to become a hold',180,850,5],
  ['second','Second touch','Time allowed to start the next tap',140,490,5],
  ['third','Third touch','Time allowed to start the third touch',140,490,5],
  ['fourth','Fourth touch','Time allowed after a triple tap',140,490,5]
];
const paletteNames={power:'Power',gesture:'Gesture',group:'HUD group'};
const slotColor={flick:'#e6b76a',drag:'#83d1bf',tap:'#e3a5bb',double:'#b6a1de',triple:'#e7c980',hold:'#a1c4e8'};
const groupMark={main:'◆',cycle:'↻',major:'✹'};
const firstGesture=start=>GESTURE_STARTS.find(([id])=>id===start);
const powerId=value=>value===''?null:parsePower(value);

class CombatEditor {
  constructor(root,render,context) {
    this.root=root;this.render=render;this.context=context;this.palette=null;this.trace=null;this.drag=null;
    root.addEventListener('pointerdown',e=>this.paletteDown(e));
    root.addEventListener('pointermove',e=>this.paletteMove(e));
    root.addEventListener('pointerup',e=>this.paletteUp(e));
    root.addEventListener('pointercancel',()=>this.cancelDrag());
    root.addEventListener('lostpointercapture',()=>this.cancelDrag());
  }

  begin(settings,kind) {
    this.settings=structuredClone(settings);this.lastSample=null;this.kind=kind;this.view='loadout';this.openGroup='main';
    this.palette=null;this.trace=null;this.message='';this.active=true;
  }

  close() {this.active=false;this.cancelDrag();this.palette=null;this.trace=null;}
  get profile() {return this.settings.profiles[this.kind];}
  get hero() {
    return this.context(this.kind)||{kind:this.kind,upgrades:[0,0,0],kit:{moves:[],moveCounts:{}}};
  }
  get groups() {return this.profile.groups;}
  get list() {
    const hero=this.hero;
    const ids=[...availableActions(hero),'ultimate',...this.profile.slots.flatMap(slot=>slot.power===null?[]:[slot.power])];
    return [...new Set(ids)];
  }

  markup() {
    return '<div class="control-workbench" style="--hero-ink:'+HEROES[this.kind].light+'">'+
      '<nav class="control-nav" aria-label="Combat controls">'+[['loadout','Loadout'],...(this.settings.showTouch?[['practice','Practice']]:[]),['groups','HUD groups']].map(([id,label])=>
        buttonText(null,'data-control-view="'+id+'" aria-pressed="'+(id===this.view)+'"',label)).join('')+'</nav>'+
      '<div class="control-heroes" aria-label="Hero">'+HEROES.map((h,i)=>buttonText(h.color,
        'data-control-hero="'+i+'" aria-pressed="'+(i===this.kind)+'"',h.name)).join('')+'</div>'+
      (this.view==='practice'?this.practice():this.view==='groups'?this.hudGroups():this.loadout())+
      '<output class="control-feedback" role="status">'+this.message+'</output>'+
      '<div class="dev-footer">'+buttonText(null,'data-control-reset','Reset '+(this.view==='practice'?'timing':'this hero'))+
        '<button class="primary" data-action="bindings-save">Save controls</button></div></div>';
  }

  loadout() {
    const availability=new Set([...availableActions(this.hero),'ultimate']);
    const rows=this.profile.slots.map((slot,i)=>{
      const info=slot.power===null?null:actionInfo(this.hero,slot.power);
      const group=this.groups.find(g=>g.id===slot.group);
      const field=(id,label)=>(this.palette?.index===i&&this.palette.field===id?' aria-pressed="true"':'')+
        ' data-slot-field="'+id+'" data-slot-index="'+i+'" aria-label="'+paletteNames[id]+', '+label+'"';
      const power=info?powerName(info):'Choose power';
      const gesture=GESTURE_LABELS[slot.gesture]||'No gesture';
      const label=group?' '+group.label:'No HUD';
      return '<article class="combat-slot" data-slot-drop="'+i+'" style="--slot-edge:'+(slotColor[GESTURE_START[slot.gesture]]||'#606457')+'">'+
        '<div class="slot-heading"><span>Slot '+(i+1)+'</span>'+
        buttonText(null,'class="slot-remove" data-control-remove-slot="'+i+'" aria-label="Remove slot '+(i+1)+'" title="Remove slot"','×')+'</div>'+
        buttonText(null,'class="slot-power"'+field('power',power),(info?'<em>'+info.icon+'</em> ':'')+power)+
        '<small>'+(info?[info.source,info.shape,info.target,availability.has(slot.power)?'':'Unequipped'].filter(Boolean).join(' · '):'Empty slot')+'</small>'+
        '<div class="slot-fields">'+(this.settings.showTouch?buttonText(null,field('gesture',gesture),gesture):'')+
        buttonText(null,field('group',label),(group?groupMark[group.id]||'◇':'')+label)+'</div>'+
        (this.settings.showTouch&&slot.aliases?.length?'<small class="slot-alias">Also '+slot.aliases.map(key=>GESTURE_LABELS[key]).join(', ')+'</small>':'')+
        (this.settings.showTouch&&slot.power!==null&&slot.power!=='ultimate'&&[slot.gesture,...(slot.aliases||[])].some(id=>['drag','hold'].includes(GESTURE_META[id]?.end))?
          '<label class="slot-ready">Hold or drag behaviour <select data-control-repeat="'+i+'">'+REPEAT_MODES.map(mode=>
            slotOption(mode,{press:'Once',hold:'Autofire while held',toggle:'Toggle autofire'}[mode],slot.repeat===mode)).join('')+'</select></label>':'')+
        (info?.target==='Instant'?'<label class="slot-ready"><input data-control-ready="'+i+'" type="checkbox" '+(slot.ready?'checked':'')+
          '> Ready first when pressed</label>':'')+'</article>';
    }).map((row,i)=>row+(this.palette?.index===i?this.paletteMarkup():'')).join('');
    const equipped=new Set([...availableActions(this.hero),'ultimate']);
    const unslotted=this.list.filter(id=>equipped.has(id)&&!this.profile.slots.some(slot=>slot.power===id));
    return (this.settings.showTouch?'<p>Use tap or hold for instant powers, flick or drag for aimed powers. Follow-up motions start after the last tap.</p>':'<p>Assign powers and HUD groups. Edit keys and mouse actions under Keyboard and mouse.</p>')+
      (unslotted.length?'<div class="loose-powers">'+unslotted.map(id=>
        buttonText(null,'data-control-add-power="'+id+'"','+ '+powerName(actionInfo(this.hero,id)))).join('')+'</div>':'')+
      '<div class="combat-slot-board">'+rows+'</div>'+
      '<div class="panel-actions">'+buttonText(null,'data-control-add-slot','Add slot')+'</div>'+
      '<details class="control-advanced"><summary>Assignment options</summary>'+
      (this.settings.showTouch?'<label><input type="checkbox" data-control-filter="hideGestures" '+(this.settings.hideGestures?'checked':'')+'> Hide gestures already in use</label>':'')+
      '<label><input type="checkbox" data-control-filter="hidePowers" '+(this.settings.hidePowers?'checked':'')+'> Hide powers already in use</label>'+
      '<p>With hiding off, choosing an existing assignment moves it to this slot.</p></details>';
  }

  paletteMarkup() {
    if(!this.palette) return '';
    const {index,field,start}=this.palette,slot=this.profile.slots[index];
    if(!slot) return '';
    const choice=(value,label,tip='')=>buttonText(null,'data-control-choice="'+value+'" data-control-choice-field="'+field+'"',
      label+(tip?'<small>'+tip+'</small>':''));
    const others=this.profile.slots.filter((_,i)=>i!==index);
    let choices='';
    if(field==='power') {
      const equipped=new Set([...availableActions(this.hero),'ultimate']);
      choices=this.list.filter(id=>!this.settings.hidePowers||!others.some(row=>row.power===id)).map(id=>{
        const info=actionInfo(this.hero,id);
        return choice(id,info.icon+' '+powerName(info),[info.source,info.shape,info.target,equipped.has(id)?'':'Unequipped'].filter(Boolean).join(' · '));
      }).join('');
    } else if(field==='group') {
      choices=this.groups.map(group=>choice(group.id,(groupMark[group.id]||'◇')+' '+group.label,group.kind==='web'?'Power web':group.kind==='cycle'?'Pages':'Always visible')).join('');
    } else {
      const used=new Set(others.flatMap(row=>[row.gesture,...(row.aliases||[])]));
      const canUse=id=>allowsTouch(this.kind,slot.power,id)&&(!this.settings.hideGestures||!used.has(id));
      const root=firstGesture(start);
      if(root) choices=buttonText(null,'data-control-start=""','‹ Gestures')+
        root[2].filter(([id])=>canUse(id)).map(([id,follow])=>choice(id,follow)).join('');
      else choices=GESTURE_STARTS.filter(([, ,options])=>options.some(([id])=>canUse(id))).map(([id,label,options])=>
        options.length===1?choice(id,label):buttonText(null,'data-control-start="'+id+'"',label)).join('');
    }
    return '<fieldset class="slot-palette"><legend>'+paletteNames[field]+'</legend><div class="slot-choices">'+
      choices+choice('','Clear '+paletteNames[field].toLowerCase())+'</div></fieldset>';
  }

  practice() {
    const rows=TIMING_FIELDS.map(([id,label,detail,lo,hi,step])=>
      '<label class="timing-control"><span>'+label+'</span><small>'+detail+'</small><input aria-label="'+label+'" type="range" min="'+lo+'" max="'+hi+'" step="'+step+
      '" data-control-timing="'+id+'" value="'+this.settings.timing[id]+'"><output data-timing-value="'+id+'"></output></label>');
    return '<p>Try the same attack-side gestures you use while playing.</p><div class="gesture-practice">'+
      '<div id="bindingTest" aria-label="Gesture practice pad"><canvas aria-hidden="true"></canvas><span>Try a gesture</span></div>'+
      '<p id="practiceResult" role="status">Waiting for a touch</p>'+
      '<div class="gesture-ruler"><i></i><b></b><em></em></div><div class="ruler-labels"><small>Still</small><small>Flick reach</small><small>Long drag</small></div>'+
      '<div class="gesture-clock"><i></i><b></b><em></em></div><div class="ruler-labels"><small>Tap</small><small>Hold starts</small><small>Held</small></div></div>'+
      '<div class="control-presets">'+Object.keys(CONTROL_PRESETS).map(name=>buttonText(null,'data-control-preset="'+name+'"',name)).join('')+'</div>'+
      rows[0]+ '<details class="control-advanced"><summary>Advanced timing</summary>'+rows.slice(1).join('')+'</details>';
  }

  hudGroups() {
    const group=this.groups.find(g=>g.id===this.openGroup)||this.groups[0];
    const ids=this.profile.slots.map((slot,i)=>({slot,i})).filter(({slot})=>slot.group===group.id&&slot.power!==null);
    const powers=groupPowers(this.profile,this.hero,group.id);
    const extras=powers.filter(id=>!ids.some(({slot})=>slot.power===id));
    const position=(id,order)=>{
      if(group.kind!=='web') return order+1;
      const i=powers.indexOf(id);
      return i<0?'Unequipped':i===0?'Centre':i<5?'Spoke '+i:'Reserve page';
    };
    const paged=group.kind==='cycle'||group.kind==='fixed'&&ids.length+extras.length>group.size;
    return '<div class="control-groups">'+this.groups.map(g=>buttonText(null,'data-control-group="'+g.id+'" aria-pressed="'+(g.id===group.id)+'"',
      (groupMark[g.id]||'◇')+' '+g.label)).join('')+
      (this.groups.length<CONTROL_GROUP_IDS.length?buttonText(null,'data-control-add-group','+ Group'):'')+'</div>'+
      '<fieldset class="group-setting"><legend>'+group.label+'</legend><div class="group-options">'+
      [['fixed','Always on'],['cycle','Pages'],['web','Power web']].map(([id,label])=>
        buttonText(null,'data-group-kind="'+id+'" aria-pressed="'+(group.kind===id)+'"',label)).join('')+'</div>'+
      (group.kind==='web'?'<p>Tap the centre power. Drag from it to choose one of four spokes.</p>'+ (powers.length>5?
        '<p>Equipment beyond the first five powers is available on Reserve pages.</p>':''):
        '<div class="group-options">'+[['row','Row'],['column','Column'],['grid','Grid']].map(([id,label])=>
          buttonText(null,'data-group-layout="'+id+'" aria-pressed="'+(group.layout===id)+'"',label)).join('')+
        '</div><div class="group-options">'+[3,4].map(size=>buttonText(null,'data-group-size="'+size+
          '" aria-pressed="'+(group.size===size)+'"',size+' powers '+(paged?'per page':'visible'))).join('')+'</div>')+
      '<label><input type="checkbox" data-control-hidden '+(group.hidden?'checked':'')+'> Hide '+group.label+' from the HUD</label></fieldset>'+
      '<div class="group-order" aria-label="Power order">'+ids.map(({slot,i},pos)=>{
        const info=actionInfo(this.hero,slot.power);
        return '<div data-order-i="'+i+'"><span><small>'+position(slot.power,pos)+'</small> '+info.icon+' '+powerName(info)+'</span>'+
          (pos>0&&group.kind==='web'?buttonText(null,'data-control-centre="'+i+'" aria-label="Make '+info.name+' the centre"','◎'):'')+
        (pos>0?buttonText(null,'data-control-order="'+i+'" data-step="-1" aria-label="Move '+info.name+' earlier"','↑'):'<i></i>')+
          (pos<ids.length-1?buttonText(null,'data-control-order="'+i+'" data-step="1" aria-label="Move '+info.name+' later"','↓'):'<i></i>')+'</div>';
      }).join('')+
      extras.map((id,k)=>'<div><span><small>'+(group.kind==='web'?position(id,ids.length+k):'Equipment')+'</small> '+
        powerName(actionInfo(this.hero,id))+'</span>'+buttonText(null,'data-control-add-power="'+id+'"','Add to order')+'</div>').join('')+
      (!ids.length&&!extras.length?'<p>Assign powers to this group in Loadout.</p>':'')+'</div>'+
      '<div class="settings-list combat-visual-options">'+
      [['hideQuick','Hide short cooldowns for Main gestures'],['hudFill','Fill tiles to show cooldown recovery'],['shortcuts','Make mapped Main tiles touchable']].map(([id,label])=>
        '<label>'+label+'<input type="checkbox" data-control-filter="'+id+'" '+(this.settings[id]?'checked':'')+'></label>').join('')+'</div>';
  }

  assign(index,field,value) {
    const row=this.profile.slots[index];
    if(!row) return;
    this.message='';
    if(field==='power') {
      const id=powerId(value);
      if(id!==null&&row.power===null&&this.groups.find(g=>g.id===row.group)?.kind==='web'&&
          this.profile.slots.filter(slot=>slot.group===row.group&&slot.power!==null&&slot.power!==id).length>=5) {
        this.message='A power web holds one centre power and four spokes.';this.render();return;
      }
      const other=this.profile.slots.find(slot=>slot!==row&&id!==null&&slot.power===id);
      if(other) {other.power=null;other.ready=false;other.repeat='press';}
      row.power=id;
      if(!allowsTouch(this.kind,id,row.gesture)) row.gesture='';
      if(row.aliases) row.aliases=row.aliases.filter(gesture=>allowsTouch(this.kind,id,gesture));
      row.repeat='press';
      row.ready=false;
    } else if(field==='group') {
      const group=this.groups.find(g=>g.id===value);
      if(group?.kind==='web'&&this.profile.slots.filter(slot=>slot!==row&&slot.group===value&&slot.power!==null).length>=5) {
        this.message='A power web holds one centre power and four spokes.';this.render();return;
      }
      row.group=value;
    } else {
      if(!allowsTouch(this.kind,row.power,value)) return;
      for(const other of this.profile.slots) if(other!==row&&value) {
        if(other.gesture===value) other.gesture='';
        if(other.aliases) other.aliases=other.aliases.filter(id=>id!==value);
      }
      delete row.aliases;
      row.gesture=value;row.repeat='press';
    }
    this.palette=null;this.render();
  }

  click(data) {
    if(data.slotField) this.palette={index:+data.slotIndex,field:data.slotField,start:null};
    else if(data.controlChoice!==undefined&&this.palette) {
      this.assign(this.palette.index,this.palette.field,data.controlChoice);return true;
    } else if(data.controlStart!==undefined&&this.palette) this.palette.start=data.controlStart;
    else if(data.controlView) {this.view=data.controlView;this.palette=null;}
    else if(data.controlHero!==undefined) {this.kind=+data.controlHero;this.palette=null;this.openGroup='main';}
    else if(data.controlGroup) {this.openGroup=data.controlGroup;this.palette=null;}
    else if(data.controlPreset) {this.settings.timing={...CONTROL_PRESETS[data.controlPreset]};}
    else if(data.controlReset!==undefined) {
      if(this.view==='practice') this.settings.timing={...CONTROL_TIMING};
      else {this.settings.profiles[this.kind]=cleanCombatProfile(null,null,this.kind);this.openGroup='main';this.palette=null;}
    } else if(data.controlRemoveSlot!==undefined) {
      const i=+data.controlRemoveSlot;
      if(this.profile.slots[i]) this.profile.slots.splice(i,1);
      this.palette=null;
    } else if(data.controlAddSlot!==undefined||data.controlAddPower!==undefined) {
      const id=powerId(data.controlAddPower||'');
      if(this.profile.slots.length>=24||id!==null&&this.profile.slots.some(slot=>slot.power===id)) return true;
      if(id!==null&&itemAction(id)&&this.groups.find(g=>g.id==='cycle')?.kind==='web'&&
          this.profile.slots.filter(slot=>slot.group==='cycle'&&slot.power!==null).length>=5) {
        this.message='Move a power out of Reserve before adding another to its order.';this.render();return true;
      }
      addCombatSlot(this.profile,id);
      if(!id&&id!==0) this.palette={index:this.profile.slots.length-1,field:'power',start:null};
    } else if(data.controlAddGroup!==undefined) {
      const id=EXTRA_GROUP_IDS.find(id=>!this.groups.some(g=>g.id===id));
      if(id) {this.groups.push({id,label:'Group '+id.slice(5),kind:'cycle',layout:'row',hidden:false,size:3});this.openGroup=id;}
    } else if(data.controlCentre!==undefined) {
      const list=this.profile.slots,i=+data.controlCentre;
      const first=list.findIndex(slot=>slot.group===list[i].group&&slot.power!==null);
      if(first>=0) list.splice(first,0,...list.splice(i,1));
    } else if(data.controlOrder!==undefined) {
      const i=+data.controlOrder,step=+data.step,list=this.profile.slots,group=list[i]?.group;
      for(let n=i+step;list[n];n+=step) if(list[n].group===group&&list[n].power!==null) {
        [list[i],list[n]]=[list[n],list[i]];break;
      }
    } else if(data.groupKind||data.groupLayout||data.groupSize) {
      const group=this.groups.find(g=>g.id===this.openGroup);
      if(data.groupKind==='web'&&this.profile.slots.filter(slot=>slot.group===group.id&&slot.power!==null).length>5) {
        this.message='Move extra powers to another group before turning this group into a web.';this.render();return true;
      }
      if(data.groupKind) group.kind=data.groupKind;
      if(data.groupLayout) group.layout=data.groupLayout;
      if(data.groupSize) group.size=+data.groupSize;
    } else return false;
    this.message='';this.render();
    if(data.slotField||data.controlStart!==undefined) this.root.querySelector('.slot-palette')?.scrollIntoView({block:'nearest'});
    return true;
  }

  change(node) {
    const d=node.dataset;
    if(d.controlRepeat!==undefined&&REPEAT_MODES.includes(node.value)) this.profile.slots[+d.controlRepeat].repeat=node.value;
    else if(d.controlReady!==undefined) this.profile.slots[+d.controlReady].ready=node.checked;
    else if(d.controlFilter) {this.settings[d.controlFilter]=node.checked;this.render();}
    else if(d.controlHidden!==undefined) this.groups.find(g=>g.id===this.openGroup).hidden=node.checked;
    else return false;
    return true;
  }

  adjust(node) {
    const id=node.dataset.controlTiming;
    if(!id) return false;
    const timing=this.settings.timing;
    timing[id]=+node.value;
    if(id==='tapMax') timing.hold=Math.max(timing.hold,timing.tapMax+25);
    if(id==='hold') timing.tapMax=Math.min(timing.tapMax,timing.hold-25);
    this.renderRulers();return true;
  }

  renderRulers() {
    const ruler=this.root.querySelector('.gesture-ruler'),clock=this.root.querySelector('.gesture-clock');
    if(!ruler) return;
    const timing=this.settings.timing,limits=strokeLimits(timing);
    const distance=this.lastSample?.distance||0,duration=this.lastSample?.duration||0;
    ruler.style.setProperty('--one',Math.min(95,timing.motion/2.4)+'%');
    ruler.style.setProperty('--two',Math.min(95,limits.distance/2.4)+'%');
    ruler.style.setProperty('--sample',Math.min(100,distance/2.4)+'%');
    clock.style.setProperty('--one',timing.tapMax/9+'%');
    clock.style.setProperty('--two',timing.hold/9+'%');
    clock.style.setProperty('--sample',Math.min(100,duration/9)+'%');
    for(const [id,, , , ,] of TIMING_FIELDS) {
      const input=this.root.querySelector('[data-control-timing="'+id+'"]');
      const output=this.root.querySelector('[data-timing-value="'+id+'"]');
      if(input&&+input.value!==timing[id]) input.value=timing[id];
      if(output) output.textContent=timing[id]+(id==='motion'?' px':id==='bias'?'%':' ms');
    }
    if(this.lastSample) {
      const result=distance>=timing.motion?strokeGesture(timing,duration,distance):
        duration<=timing.tapMax?'tap':duration>=Math.max(timing.hold,timing.tapMax+25)?'hold':'between tap and hold';
      const path=result==='tap'?gesturePath(this.lastSample.prefix+1,'tap'):gesturePath(this.lastSample.prefix,result);
      this.root.querySelector('#practiceResult').textContent='Recognised '+(GESTURE_LABELS[path]||result)+' · '+Math.round(distance)+' px · '+Math.round(duration)+' ms';
    }
  }

  sample(point,finished,now) {
    const pad=this.root.querySelector('#bindingTest');
    if(!pad) return;
    const canvas=pad.querySelector('canvas'),r=pad.getBoundingClientRect(),c=canvas.getContext('2d');
    if(this.trace?.id!==point.id||this.trace?.at!==point.now) {
      this.trace={id:point.id,at:point.now,points:[[point.x0-r.left,point.y0-r.top]]};
    }
    const points=this.trace.points;
    points.push([point.x-r.left,point.y-r.top]);
    if(points.length>350) points.splice(1,1);
    canvas.width=Math.round(r.width);canvas.height=Math.round(r.height);
    c.strokeStyle='#f2c884';c.lineWidth=2;c.beginPath();
    for(const [x,y] of points) c.lineTo(x,y);
    c.stroke();c.fillStyle='#f2c884';
    for(const [x,y] of [points[0],points.at(-1)]) {c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.fill();}
    pad.classList.add('traced');
    if(finished) {this.lastSample={distance:point.max,duration:now-point.now,prefix:point.prefix||0};this.renderRulers();}
  }

  paletteDown(e) {
    const btn=e.target.closest('[data-control-choice]');
    if(!this.active||!btn||e.button!==0) return;
    this.drag={id:e.pointerId,btn,x:e.clientX,y:e.clientY,field:btn.dataset.controlChoiceField,value:btn.dataset.controlChoice};
  }
  paletteMove(e) {
    const drag=this.drag;
    if(!drag||e.pointerId!==drag.id) return;
    if(!drag.ghost&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<9) return;
    if(!drag.ghost) {
      this.root.setPointerCapture?.(e.pointerId);
      drag.ghost=document.createElement('span');drag.ghost.className='slot-ghost';
      drag.ghost.textContent=drag.btn.firstChild.textContent;
      document.body.append(drag.ghost);
    }
    drag.ghost.style.left=e.clientX+'px';drag.ghost.style.top=e.clientY+'px';
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-slot-drop]');
    for(const slot of this.root.querySelectorAll('[data-slot-drop]')) slot.classList.toggle('slot-drop-ready',slot===target);
  }
  paletteUp(e) {
    const drag=this.drag;
    if(!drag||drag.id!==e.pointerId) return;
    const target=drag.ghost&&document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-slot-drop]');
    this.cancelDrag();
    if(target) this.assign(+target.dataset.slotDrop,drag.field,drag.value);
  }
  cancelDrag() {
    if(!this.drag) return;
    this.drag.ghost?.remove();this.drag=null;
    for(const slot of this.root.querySelectorAll('.slot-drop-ready')) slot.classList.remove('slot-drop-ready');
  }
}
