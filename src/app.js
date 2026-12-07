'use strict';

const $=id=>document.getElementById(id);
const basePrefs={mirrored:false,full:true,guide:false,shortcuts:false,music:0.42,sound:0.61,muted:false,hero:0,difficulty:'Easy',dev:false,
  hudBG:1,hudOpacity:1,cooldownFeedback:true,cooldownMinimum:2.5,desktopDock:true,showDesktopGestures:false,heroLight:1,attackLight:1,hideQuick:true,hudFill:false,hideGestures:true,hidePowers:true};
const STORE='dragndelve.v1.';
const get=(key,fallback=null)=>{
  try {return JSON.parse(localStorage.getItem(STORE+key)) ?? fallback;} catch {return fallback;}
};
const put=(key,value)=>{
  try {localStorage.setItem(STORE+key,JSON.stringify(value));return true;} catch {return false;}
};
function readExpedition(key) {
  const record=get(SAVE_PREFIX+key), raw=record?.checkpoint??(['solo','coop','handoff'].includes(key)?get(key):null);
  const checkpoint=cleanCheckpoint(raw);
  if(!checkpoint) return null;
  return {key,checkpoint,name:typeof record?.name==='string'?record.name.slice(0,60):
    ({solo:'Solo expedition',coop:'Co-op expedition',handoff:'Handed-off expedition'}[key]||'Expedition'),
    version:typeof record?.version==='string'&&/^v?\d+(\.\d+){1,2}$/.test(record.version)?record.version:'0.1.7',
    updated:Number.isFinite(record?.updated)?record.updated:0,hero:saveInt(record?.hero,0,3),
    coOp:record?.coOp===true||key==='coop'||key==='handoff'};
}
function expeditionList() {
  const keys=new Set(['solo','coop','handoff',...saveList(get('expedition-index'))]);
  try {
    for(let i=0;i<localStorage.length;i++) {
      const key=localStorage.key(i);
      if(key?.startsWith(STORE+SAVE_PREFIX)) keys.add(key.slice((STORE+SAVE_PREFIX).length));
    }
  } catch {}
  return [...keys].filter(key=>typeof key==='string'&&/^[a-z0-9-]{1,70}$/.test(key))
    .map(readExpedition).filter(Boolean).sort((a,b)=>b.updated-a.updated);
}
function latestExpedition() {return readExpedition(get('expedition-active'))||expeditionList()[0]||null;}
function createSaveSlot() {return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);}
function writeExpeditionRecord(key,record) {
  if(!key||!put(SAVE_PREFIX+key,record)) return false;
  put('expedition-index',[...new Set([key,...saveList(get('expedition-index'))])]);
  put('expedition-active',key);return true;
}
function saveExpedition(key,checkpoint) {
  const name=saveTitle||readExpedition(key)?.name||'Expedition';
  return writeExpeditionRecord(key,{version:GAME_VERSION,name,updated:Date.now(),hero:game?.seats[localPlayer]??localHero,coOp:networked,checkpoint});
}
function downloadExpedition(key) {
  const record=readExpedition(key);
  if(!record) {showBanner('No saved checkpoint found.');return;}
  const file=new Blob([serializeSave(record)],{type:'application/octet-stream'});
  const url=URL.createObjectURL(file),link=document.createElement('a');
  link.href=url;link.download=saveFileName(record);
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function importExpedition(file) {
  if(!file) return;
  if(file.size>PORTABLE_SAVE_LIMIT) {showBanner('This save file exceeds 12 MB.');return;}
  try {
    const record=parseSave(await file.text());
    if(!record) {showBanner('Choose a compatible DragNDelve .sav file.');return;}
    if(!writeExpeditionRecord(createSaveSlot(),record)) {showBanner('This browser could not store the imported save.');return;}
    updateResume();
    if(modal==='saves') renderPanel();
    showBanner('Expedition imported into a new slot.');
  } catch {showBanner('That save file could not be read.');}
}
const prefs={...basePrefs,...get('settings',{})};
if (![0,1,2,3].includes(prefs.hero)) prefs.hero=0;
if (!ALLOWED_DIFFICULTIES.includes(prefs.difficulty)) prefs.difficulty='Easy';
prefs.zones=sanitizeZones(prefs.zones);
prefs.cooldownFeedback=prefs.cooldownFeedback!==false;
prefs.cooldownMinimum=saveNumber(prefs.cooldownMinimum,READY_FEEDBACK_MIN,30,2.5);
prefs.desktopDock=prefs.desktopDock!==false;
prefs.heroLight=saveNumber(prefs.heroLight,1,1.8,1);
prefs.attackLight=saveNumber(prefs.attackLight,1,2.2,1);

prefs.hudLayout=cleanHudLayout(prefs.hudLayout);
const previousBindings=Array.isArray(prefs.bindings)?checkBindings(prefs.bindings):null;
prefs.combatProfiles=HEROES.map((_,i)=>cleanCombatProfile(prefs.combatProfiles?.[i],previousBindings?.[i],i));
prefs.desktop=HEROES.map((_,i)=>cleanDesktopBindings(prefs.desktop?.[i],prefs.combatProfiles[i]));
prefs.combatTiming=sanitizeControlTiming(prefs.combatTiming);
delete prefs.bindings;
delete prefs.actionSlots;
prefs.hudBG=Number.isFinite(prefs.hudBG)?clamp(prefs.hudBG,0,1):1;
prefs.hudOpacity=Number.isFinite(prefs.hudOpacity)?clamp(prefs.hudOpacity,0.25,1):1;
let devProfile=sanitizeTuning(get('devTuning')),devDraft={};
const touchProfile=()=>prefs.dev?devProfile:null;
const worldProfile=()=>Object.fromEntries(Object.entries(devProfile).filter(([key])=>
  !key.startsWith('touch.')&&(prefs.dev||key.startsWith('module.'))));

const view=new DungeonView($('dungeon'));
view.lightSettings={hero:prefs.heroLight,attack:prefs.attackLight};
view.cooldownFeedback={enabled:prefs.cooldownFeedback,min:prefs.cooldownMinimum};
$('arenaHud').dataset.desktopDock=String(prefs.desktopDock);
const hudLayout=new DelveHud($('arenaHud'));
hudLayout.opacity(prefs.hudBG,prefs.hudOpacity);
const audio=new DelveAudio();
audio.volume(prefs.music,prefs.sound,prefs.muted);

let game=null, current=null, map=null, modal=null, lobby=null, mode='home', networked=false;
let desktopTarget=null;
let saveKey='solo', saveTitle='', draftTitle='', desktopHero=0, session=null, localPlayer='solo', mapKey='', bannerUntil=0, toastUntil=0, partyUntil=0;
let lastEvent=0, sceneKey='', localHero=0, resumePrepped=null, initialRequest=false, lastFrame=performance.now();
let shopTab=0,cart=[0,0,0,0,0],pendingCart=null, shopQuote=null, shopKey='', worldPick=0, worldKey='', worldActive=0, worldTransition=false, armedSlot=null;
const gearUI={query:{},page:null,request:0,revision:-1,tab:'inventory',portrait:null,filterTap:null};
let miniVisible=false,menuTrail=[],tierPreview={hero:0,slot:0};
let waypoint=null,mapPing='',damageUntil=0,mapRoutes=null,mapHeroView='local';
const PING_STYLE={go:['Rally','#8bdfa8'],danger:['Danger','#ff938c'],loot:['Loot','#f5ce84'],help:['Help','#c5a7ff']};
let hudDraft=null,hudOrientation='portrait',bindingTester=null;
const choicesByPlayer=new Map();
const playerRates=new Map();
let nextSnapshot=0, nextHud=0, nextPing=0, nextFocusTry=0, lastProjection=0;

const input=new DelveInput($('dungeon'),view,{
  context:()=>context(),
  send:command,
  mirrored:()=>prefs.mirrored,
  zones:()=>prefs.zones,
  bindings:kind=>combatBindings(prefs.combatProfiles[kind],current?.heroes[kind]),
  combatTiming:()=>prefs.combatTiming,
  touchRepeat:(kind,power)=>prefs.combatProfiles[kind].slots.find(slot=>slot.power===power)?.repeat,
  canAutoAim:(skill,c,point)=>{
    if(skill.target!=='Placement') return true;
    const check=target=>realmPoint(c.map,target.x,target.y,c.state.gates,c.state.opened,undefined,c.state.traps);
    const destination=point.x===undefined?polar(c.hero,c.hero.angle,skill.mode==='barrier'?109:skill.range):
      polar(c.hero,bearing(c.hero,point),Math.min(distance(c.hero,point),skill.range));
    const resolved=aimTrace(c.hero,destination,skill.mode,(x,y)=>check({x,y}));
    return distance(c.hero,resolved.point)>28;
  },
  desktop:hero=>desktopBindings(prefs.combatProfiles[hero.kind],hero,prefs.desktop[hero.kind]),
  desktopMenus:()=>{
    const kind=current?.heroes[localHero]?.kind??prefs.hero;
    return desktopAssignments(prefs.combatProfiles[kind],prefs.desktop[kind]);
  },
  readyPreference:(kind,power)=>prefs.combatProfiles[kind].slots.find(slot=>slot.power===power)?.ready,
  ultimateRadius:hero=>{
    const box=$('dungeon').getBoundingClientRect();
    const corners=[[box.left,box.top],[box.right,box.top],[box.right,box.bottom],[box.left,box.bottom]];
    return Math.max(...corners.map(([x,y])=>distance(hero,view.screenPoint(x,y))));
  },
  charge:updateCharge,
  touchTuning:touchProfile,
  unlock:()=>audio.unlock(),
  map:()=>toggleMap(),
  fullMap:()=>shortcutFullMap(),
  inventory:tab=>{
    if(modal==='inventory') {gearUI.tab=tab;renderPanel();return true;}
    if(!context()) return false;
    openGear(localHero,tab);setModal('inventory');return true;
  },
  gameUI:()=>mode==='arena'||mode==='world'&&worldTransition,
  menuScroll:direction=>{
    if(!modal||lobby.isOpen) return false;
    const body=$('panelBody');
    body.scrollBy(0,direction*body.clientHeight*.86);return true;
  },
  itemMove:point=>{const hero=current?.heroes[localHero],move=hero?.kit.moves[0];if(move) command({type:'itemCast',move,...point});},
  party:()=>showParty(),
  ping:point=>sendPartyPing(point),
  full:()=>fullScreen(true),
  escape:()=>escapeGame(),
  select:(open,kind)=>{
    const picker=$('heroPick');
    picker.hidden=!open;
    if (open) for (const label of picker.children) {
      const i=+label.dataset.direction,member=current?.heroes[i];
      label.classList.toggle('selected',i===kind);
      label.classList.toggle('unavailable',!member||member.kind===localHero||member.owner||member.status!=='up'||Object.values(current.seats).includes(i));
    }
  },
  arm:(enabled,slot=2)=>{
    armedSlot=enabled?slot:null;
    if (!enabled) $('aimHint').hidden=true;
  }
});
const combatHud=new CombatHud($('arenaHud'),$('combatWeb'),{
  canUse:()=>!!context(),use:power=>{
    const c=context(), state=c&&input.autoState(c.kind);
    if(!state?.enabled) {input.shortcut(power);return;}
    if(autoPowers(c.hero).includes(power)) {
      input.setAutoPower(c.kind,power,!state.selected.has(power));
      hud(performance.now());
    }
  },armed:()=>armedSlot,
  autoState:kind=>input.autoState(kind),
  auto:hero=>input.autoEntries({kind:hero.kind,hero}).map(entry=>entry.power),
  desktop:hero=>desktopBindings(prefs.combatProfiles[hero.kind],hero,prefs.desktop[hero.kind])
});
const combatEditor=new CombatEditor($('panelBody'),()=>renderPanel(),kind=>current?.heroes[kind]);
function updateCharge(elapsed) {
  const meter=$('ultimateCharge');
  meter.hidden=elapsed===null;
  if(meter.hidden) return;
  const tier=ultimateStage(elapsed/1000);
  meter.style.setProperty('--charge',clamp(elapsed/(ULTIMATE_STAGES[2]*1000),0,1));
  meter.querySelector('strong').textContent=tier?'Release · Charge '+tier:'Charging…';
  meter.querySelector('small').textContent=tier===3?'Fully charged · Hold until ready':'Keep holding to increase power and cooldown';
}
function openCombatEditor(kind,back) {
  combatEditor.begin({
    profiles:prefs.combatProfiles,timing:prefs.combatTiming,showTouch:showTouchControls(),hideGestures:prefs.hideGestures,hidePowers:prefs.hidePowers,
    hideQuick:prefs.hideQuick,hudFill:prefs.hudFill,shortcuts:prefs.shortcuts
  },kind);
  setModal('bindings',true,back);
}
const zoneEditor=new ZoneEditor($('zoneEditor'),{
  read:()=>prefs.zones,
  mirrored:()=>prefs.mirrored,
  commit:layout=>{prefs.zones=layout;put('settings',prefs);paintZoneGuides();},
  closed:()=>$('panelBody').querySelector('[data-action="zones"]')?.focus({preventScroll:true})
});

const multiplayer=PlayLink.create({
  mount:$('playlinkMount'),gameId:'dragndelve',gameVersion:GAME_VERSION,allowLateJoin:true,simpleLobby:true,maxPlayers:4,minPlayers:1,
  initialSettings:{difficulty:prefs.difficulty,resume:false},
  validateSettings:s=>!!s&&ALLOWED_DIFFICULTIES.includes(s.difficulty)&&typeof s.resume==='boolean',
  captureState:()=>game?.transfer(),
  validateHandoffState:validHandoff
});
lobby=multiplayer.getState();
multiplayer.on('state',s=>{
  const before=lobby;
  lobby=s;
  if (s.localId && (before.localId!==s.localId || before.phase!==s.phase) && s.phase==='lobby') {
    if (s.isHost) choicesByPlayer.set(s.localId,prefs.hero);
    else multiplayer.send({kind:'preference',hero:prefs.hero});
  }
  if(s.isOpen&&!before.isOpen) input.reset();
  if(!s.isOpen&&before.isOpen&&mode==='arena'&&!modal) $('dungeon').focus({preventScroll:true});
  if (networked && game && s.phase==='game' && s.isHost) {
    const available=s.players.map(p=>p.id).filter(id=>!s.recovering.includes(id));
    const signature=available.sort().join('|');
    if (signature!==game.onlineSignature) {
      game.onlineSignature=signature;
      const roster=new Set(s.players.map(p=>p.id));
      const seats=game.seats;
      for(const id of Object.keys(seats)) if(!roster.has(id)) {
        game.command(id,{type:'cancel'});
        delete seats[id];playerRates.delete(id);
      }
      for(const id of available) if(!Object.hasOwn(seats,id)) {
        const free=game.heroes.filter(h=>!Object.values(seats).includes(h.kind));
        const hero=free.find(h=>h.status==='up')||free[0];
        if(hero) seats[id]=hero.kind;
      }
      game.setOnline(available);
      if(game.homeExpedition) {game.homeExpedition.seats={...seats};game.homeExpedition.setOnline(available);}
      nextSnapshot=0;
    }
  }
  if (modal==='coop-config'&&s.phase==='lobby') renderPanel();
});
multiplayer.on('start-request',()=>{
  if(!lobby.isHost||lobby.phase!=='lobby') return;
  multiplayer.close();draftTitle='';setModal('host-start');
});
function launchCoop(record=null,attach=false) {
  if(!lobby.isHost||lobby.phase!=='lobby'||!lobby.players.every(p=>p.ready)) return;
  const used=new Set(), hostKind=attach?localHero:prefs.hero;
  const seats=Object.fromEntries(lobby.players.map(({id})=>{
    const preferred=id===lobby.localId?hostKind:choicesByPlayer.get(id);
    const kind=[preferred,0,1,2,3].find(i=>Number.isInteger(i)&&!used.has(i));
    used.add(kind);return [id,kind];
  }));
  const save=record?.checkpoint||newCampaign(prefs.difficulty);
  const key=attach?saveKey:record?.key||createSaveSlot(), title=attach?saveTitle:record?.name||draftTitle.trim()||'Co-op expedition';
  resumePrepped={save,seats,make:!record,attach,key,title};
  const run=attach?(game.homeExpedition||game).data:save;
  if(!multiplayer.startGame({seats,dungeon:run.dungeon,level:run.level,difficulty:run.difficulty})) {
    resumePrepped=null;setModal(null);multiplayer.open();showBanner('All connected players must be ready.',3000);
  }
}

multiplayer.on('game-start',({id,data,resuming})=>{
  if (!data?.seats || !lobby.localId) return;
  networked=true; session=id; localPlayer=lobby.localId;
  multiplayer.close();
  if (lobby.isHost && resumePrepped) {
    const {save,seats,make,attach,key,title}=resumePrepped;resumePrepped=null;
    saveKey=key;saveTitle=title;
    if(attach&&game) {
      game.command('solo',{type:'cancel'});
      game.seats={...seats};game.setOnline(Object.keys(seats));
      if(game.homeExpedition) {game.homeExpedition.seats={...seats};game.homeExpedition.setOnline(Object.keys(seats));}
      setModal(null);adopt(game.snapshot());sendSnapshot();return;
    }
    put('expedition-active',key);begin(save,seats,make);return;
  }
  if (lobby.isHost && game) return;
  game=null;current=null;map=null;mapKey='';sceneKey='';lastEvent=0;
  input.reset(false);setModal(null,false);show('arena');
  $('veilTop').textContent='Co-op';
  $('veilText').textContent=resuming?'Rejoining expedition':'Waiting for the host';
  $('veil').hidden=false;
  nextPing=0;
  multiplayer.send({kind:'sync'});
});
multiplayer.on('message',({from,data})=>{
  if (!data || typeof data.kind!=='string') return;
  if (lobby.isHost && data.kind==='preference' && lobby.phase==='lobby' && [0,1,2,3].includes(data.hero)) {
    choicesByPlayer.set(from,data.hero);return;
  }
  if (!networked || lobby.phase!=='game') return;
  if (!lobby.isHost) {
    if (data.kind==='inventory-page'&&data.session===session&&from===lobby.hostId&&data.request===gearUI.request&&gearActive()) {
      gearUI.page=data.page;gearUI.revision=data.revision;renderPanel();return;
    }
    if (data.kind==='snapshot' && data.session===session && from===lobby.hostId && data.state?.heroes?.length===4) {
      if (!current || data.state.t>=current.t || data.state.serial!==current.serial) adopt(data.state);
    }
    return;
  }
  if (!game || !Object.hasOwn(game.seats,from) || !game.online.has(from)) return;
  if (data.kind==='inventory-query'&&data.query&&Number.isSafeInteger(data.request)) {
    multiplayer.send({kind:'inventory-page',session,request:data.request,revision:game.data.inventory.revision,page:inventoryPage(game.data.inventory,data.query)},{to:from});
    return;
  }
  if (data.kind==='sync') {
    sendSnapshot(from);
    return;
  }
  if (data.kind!=='command' || !data.action) return;
  const time=performance.now();
  let window=playerRates.get(from);
  if (!window || time-window.at>1000) {
    window={at:time,count:0};playerRates.set(from,window);
  }
  if (++window.count>115) return;
  game.command(from,data.action);
});
multiplayer.on('notice',s=>{ if (typeof s==='string') showBanner(s,2200); });
multiplayer.on('recovery',({active,playerId})=>{
  if (!networked) return;
  if (active&&playerId===lobby.hostId&&!lobby.isHost) showBanner('Reconnecting to the host…',3500);
  if (active&&game) game.command(playerId,{type:'cancel'});
  if (!active&&game&&lobby.isHost) sendSnapshot(playerId);
});
multiplayer.on('handoff',({hostId,isHost,checkpoint})=>{
  if (!networked) return;
  input.reset(false);
  if (isHost && checkpoint) {
    game=Expedition.restore(checkpoint,hooks());
    saveKey=createSaveSlot();saveTitle='Handed-off expedition';saveExpedition(saveKey,(game.homeExpedition||game).saved);
    game.setOnline(lobby.players.map(p=>p.id).filter(id=>!lobby.recovering.includes(id)));
    game.onlineSignature=null;
    nextSnapshot=0;adopt(game.snapshot());
    showBanner('You now host the expedition.',2600);
  } else {
    game=null;nextPing=0;
    showBanner('Reconnecting to the new host.',2400);
  }
});
multiplayer.on('game-end',({reason})=>{
  if (!networked) return;
  const notice=(reason&&reason!=='finished')?'Session ended. Resume from the host’s last checkpoint.':'Expedition closed.';
  goHome();showBanner(notice,3400);
});
$('playlinkMount').addEventListener('click',e=>{
  const target=e.composedPath()[0];
  if (target?.tagName==='BUTTON' && /^start (game|expedition)$/i.test(target.textContent.trim())) fullScreen();
},true);

function validHandoff(packet) {
  if(packet?.rematch) {
    const {dungeon,attempt}=packet.rematch;
    return Number.isInteger(dungeon)&&dungeon>=0&&dungeon<DUNGEONS.length&&Number.isSafeInteger(attempt)&&attempt>0&&
      Number.isFinite(packet.hp)&&Number.isFinite(packet.t)&&packet.heroes?.length===4&&!packet.home?.rematch&&validHandoff(packet.home);
  }
  return isCampaign(packet?.data)&&isCampaign(packet?.saved)&&Number.isFinite(packet.t)&&packet.seats&&packet.heroes?.length===4&&packet.map?.length===3;
}
function startBossRematch(dungeon) {
  if(networked&&!lobby.isHost) return;
  const fromOverworld=mode==='world'&&!worldTransition;
  if(!game) {
    const record=latestExpedition(), saved=record?.checkpoint;
    if(!saved||!rematchUnlocked(saved,dungeon)) return;
    startSolo(saved.difficulty,prefs.hero,true,record);
  }
  const arena=game.startRematch(dungeon);
  if(!arena) return;
  arena.returnToOverworld=fromOverworld;
  game=arena;setModal(null,false);adopt(game.snapshot());sendSnapshot();
}
function returnFromRematch() {
  if(!game?.homeExpedition||networked&&!lobby.isHost) return;
  const arena=game,home=arena.homeExpedition;
  home.serial=arena.serial+1;home.uid=Math.max(arena.uid,home.uid);
  home.seats={...arena.seats};
  home.setOnline([...arena.online]);
  home.inputs.clear();
  game=home;setModal(null,false);adopt(game.snapshot());sendSnapshot();
  if(!networked&&(arena.returnToOverworld||home.scene==='win')) {
    goHome();openWorld(false,arena.rematch.dungeon);
  }
}
function sendPartyPing(point,kind='go') {
  if(!networked||!current) return;
  const hero=current.heroes[localHero];
  const target=point&&realmPoint(map,point.x,point.y,current.gates,current.opened,undefined,current.traps)?point:hero;
  command({type:'ping',kind,x:target.x,y:target.y});
}
function context() {
  if (!current || mode!=='arena' || modal || zoneEditor.open || lobby.isOpen || lobby.handoffPending&&networked || current.scene!=='play') return null;
  const hero=current.heroes[localHero];
  if (!hero) return null;
  return {state:current,map,kind:localHero,hero};
}
function command(action) {
  if (game && (!networked||lobby.isHost)) game.command(localPlayer,action);
  else if (networked&&lobby.phase==='game'&&!lobby.handoffPending) multiplayer.send({kind:'command',action});
}
function hooks() {
  return {
    save:value=>{if (!saveExpedition(saveKey,value)) showBanner('This browser could not save the checkpoint.',4500);},
    controller:()=>networked?(lobby.controllerId||lobby.hostId):localPlayer,
    host:()=>networked?lobby.hostId:localPlayer,
  };
}
function begin(save,seats,make=false) {
  input.autoByHero.clear();current=null;map=null;mapKey='';sceneKey='';lastEvent=0;nextSnapshot=0;lastProjection=0;
  miniVisible=false;waypoint=null;mapPing='';damageUntil=0;input.reset(false);setModal(null,false);show('arena');
  game=new Expedition({...save,tuning:worldProfile()},seats,hooks());
  if (make) game.checkpoint(game.spawn,true);
  if (save.complete) game.scene='win';
  adopt(game.snapshot());
  if (networked) sendSnapshot();
}
function startSolo(difficulty,hero,resume=false,record=resume?latestExpedition():null) {
  if(resume&&!record) return;
  networked=false;localPlayer='solo';session=null;
  saveKey=record?.key||createSaveSlot();saveTitle=record?.name||draftTitle.trim()||'Expedition';
  put('expedition-active',saveKey);
  audio.unlock();fullScreen();
  begin(record?.checkpoint||newCampaign(difficulty),{solo:hero},!record);
}
function goHome() {
  input.reset(false);input.autoByHero.clear();networked=false;session=null;game=null;current=null;map=null;mapKey='';sceneKey='';localPlayer='solo';
  lastEvent=0;miniVisible=false;waypoint=null;damageUntil=0;setModal(null,false);show('home');updateResume();
}
function show(next) {
  mode=next=== 'arena'?'arena':next==='world'?'world':'home';
  $('home').hidden=mode!=='home';
  $('arena').hidden=mode!=='arena';
  $('worldScreen').hidden=mode!=='world';
  if (mode==='arena') {view.resize();hudLayout.paint(prefs.hudLayout);$('dungeon').focus({preventScroll:true});}
  window.scrollTo(0,0);
}
function showBanner(message,ms=2600) {
  $('banner').textContent=message;$('banner').hidden=false;bannerUntil=performance.now()+ms;
}
function toast(message,ms=2200) {
  $('toast').textContent=message;$('toast').classList.add('visible');toastUntil=performance.now()+ms;
}
function showParty() {
  if (current) {
    partyUntil=performance.now()+3500;
    const controlled=current.heroes.filter(h=>h.owner).length;
    toast(controlled+' human'+(controlled===1?'':'s')+' · '+(4-controlled)+' companions');
  }
}
function updateResume() {
  const record=latestExpedition(),save=record?.checkpoint;
  $('resume').disabled=false;
  $('resumeDetail').textContent=save?(save.complete?'Expedition won':record.name):'Import a save';
}
async function fullScreen(manual=false) {
  if ((!manual&&!prefs.full)||document.fullscreenElement||document.webkitFullscreenElement||initialRequest) return;
  const root=document.documentElement;
  const request=root.requestFullscreen||root.webkitRequestFullscreen;
  if (!request) {
    if (manual) showBanner('Full screen is unavailable in this browser. Opening the game from your home screen may use more space.',4200);
    return;
  }
  initialRequest=true;
  try { await Promise.resolve(request.call(root)); }
  catch {if (manual) showBanner('The browser declined full screen for this view.',3000);}
  finally {initialRequest=false;}
}
function resizeView() {
  view.resize();
  zoneEditor.paint();
  paintZoneGuides();
  hudLayout.paint(prefs.hudLayout);
  if (modal==='hud-layout') renderPanel();
}
window.addEventListener('resize',resizeView);
document.addEventListener('fullscreenchange',resizeView);
$('worldScreen').addEventListener('pointerdown',()=>audio.unlock(),{passive:true});

function sendSnapshot(to) {
  if (!game || !session || !networked || !lobby.isHost) return;
  const state=game.snapshot();
  const packet={kind:'snapshot',session,state};
  let bytes=new TextEncoder().encode(JSON.stringify(packet)).length;
  if (bytes>46500) {
    const keys=state.loot.filter(drop=>drop.kind===-2);
    state.effects=state.effects.slice(-17);state.events=state.events.slice(-20);state.loot=[...state.loot.filter(drop=>drop.kind!==-2).slice(-54),...keys];
    bytes=new TextEncoder().encode(JSON.stringify(packet)).length;
  }
  if (bytes>47500) {
    state.effects=state.effects.slice(-4);
    state.fields=state.fields.slice(-8);
    state.projectiles=state.projectiles.slice(-22);
    state.crowd=state.crowd.slice(0,90);
    bytes=new TextEncoder().encode(JSON.stringify(packet)).length;
  }
  if (bytes<=47500) multiplayer.send(packet,{to,replaceable:!to});
}
function adopt(state) {
  const nextMap=state.dungeon*5+state.level;
  const mapIdentity=nextMap+':'+state.density+':'+state.seed+':'+(state.rematch?.attempt||0);
  if(waypoint&&waypoint.floor!==mapIdentity) waypoint=null;
  const seat=state.seats[localPlayer]??prefs.hero;
  if(networked&&current?.serial===state.serial&&localHero===seat&&
     (state.heroes[seat].hits||0)>(current.heroes[seat].hits||0)) damageUntil=performance.now()+390;
  if(mapIdentity!==mapKey) {
    map=makeDungeon(state.dungeon,state.level,state.density,state.seed);
    mapRoutes=surveyRoutes(map);
    mapKey=mapIdentity;
  }
  const priorKind=localHero, lockChanged=current?.gearLocked!==state.gearLocked||current?.playerCount!==state.playerCount;
  current=state;
  if(pendingCart&&state.cartReceipts?.[localPlayer]===pendingCart.receipt) {
    cart=cart.map((n,i)=>Math.max(0,n-pendingCart.quantities[i]));
    pendingCart=null;
    shopKey='';
  }
  lastProjection=performance.now();
  localHero=state.seats[localPlayer]??prefs.hero;
  if (priorKind!==localHero) {
    input.cancelAutoPass(priorKind);input.clearAbility();updateCharge(null);combatHud.reset();
  }
  for (const e of state.events) {
    if (e.id<=lastEvent) continue;
    lastEvent=e.id;
    if (e.player&&e.player!==localPlayer) continue;
    if(e.receipt&&e.receipt===pendingCart?.receipt) {cart=cart.map((n,i)=>Math.max(0,n-pendingCart.quantities[i]));pendingCart=null;}
    if (e.text) toast(e.text);
    if (e.type==='switch'&&e.player===localPlayer) toast('Now controlling '+HEROES[e.hero].name);
    audio.event(e,state.heroes[localHero]);
  }
  const nowKey=state.serial+':'+state.scene+':'+nextMap;
  if (nowKey!==sceneKey) {
    sceneKey=nowKey;
    if (state.scene==='world') {
      input.reset(false);setModal(null,false);openWorld(true,state.next??state.dungeon,true);
    } else if (state.scene==='win') {
      shopQuote=null;setModal('victory');if(mode!=='arena') show('arena');
    } else if (state.scene==='rematch-result') {
      $('veil').hidden=true;setModal('rematch-result',false);if(mode!=='arena') show('arena');
    } else if (state.scene==='recover') {
      input.reset(false);setModal(null,false);show('arena');
      $('veilTop').textContent=DUNGEONS[state.dungeon].name;
      $('veilText').textContent=state.prompt||map.name;$('veil').hidden=false;
    } else if (state.scene==='play') {
      if (mode!=='arena') show('arena');
      if(modal==='rematch-result') setModal(null,false);
      $('veil').hidden=true;
    }
  }
  if (state.scene==='play' && state.shops[localPlayer] && modal!=='shop' && !(['bindings','tiers'].includes(modal)&&menuTrail.includes('shop'))) {
    shopQuote=null;shopTab=localHero;cart=[0,0,0,0,0];pendingCart=null;setModal('shop');
  }
  if (modal==='shop'&&!state.shops[localPlayer]) setModal(null,false);
  if(gearActive()&&gearUI.revision!==state.inventoryRev&&performance.now()-(gearUI.last||0)>220) {
    gearUI.last=performance.now();gearQuery();
    if(game) renderPanel();
  }
  if(gearActive()&&lockChanged) renderPanel();
  if (modal==='shop'&&getShopKey()!==shopKey) renderPanel();
  if (modal==='map') drawLocalMap();
}

function setModal(name,reset=true,back=null) {
  const was=modal;
  if (reset&&(name!==was)) input.reset();
  if (was==='map'&&name!==was) {overlayTouches.clear();mapTap=0;mapPing='';}
  if (was==='bindings'&&name!==was) {bindingTester?.reset(false);bindingTester=null;combatEditor.close();}
  if (name) combatHud.reset();
  else if(mode==='arena'&&!lobby.isOpen) $('dungeon').focus({preventScroll:true});
  if (was==='hud-layout'&&name!==was) hudDraft=null;
  modal=name;
  if (back&&was===back) menuTrail.push(back);
  else menuTrail=[];
  if (was==='shop'&&name!==was&&!(['bindings','tiers'].includes(name)&&back==='shop')) {command({type:'unshop'});pendingCart=null;}
  $('overlay').hidden=!name;
  $('overlay').classList.toggle('live-menu',networked);
  if (name) {
    renderPanel();
    if (name!==was) $('panelBody').scrollTop=0;
  }
}
function shortcutFullMap() {
  if(lobby.isOpen||zoneEditor.open) return false;
  if(modal==='map') {closeMap();return true;}
  if(current?.scene!=='play'||mode!=='arena'||modal) return false;
  miniVisible=false;drawMiniMap();setModal('map');return true;
}
function showTouchControls() {return !isDesktopInput()||prefs.showDesktopGestures===true;}

function toggleMap() {
  if(lobby.isOpen||zoneEditor.open) return false;
  if (modal==='map') {closeMap();return true;}
  if (current?.scene==='play'&&mode==='arena'&&!modal) {
    if (miniVisible) {miniVisible=false;drawMiniMap();setModal('map');}
    else {miniVisible=true;drawMiniMap();}
    return true;
  }
  return false;
}
function closeMap() {
  miniVisible=false;
  setModal(null);
  drawMiniMap();
}
function dismissPanel() {
  if (modal==='map') {closeMap();return;}
  if(modal==='host-start') {setModal(null);multiplayer.open();return;}
  if(modal==='rematch-result') {if(!networked||lobby.isHost) returnFromRematch();return;}
  if (menuTrail.length) {
    const back=menuTrail.at(-1), trail=menuTrail.slice(0,-1);
    setModal(back);menuTrail=trail;return;
  }
  setModal(null);
  if (mode==='arena') $('dungeon').focus({preventScroll:true});
}
function escapeGame() {
  if(lobby.isOpen) {multiplayer.close();return;}
  if (zoneEditor.open) {zoneEditor.finish(false);return;}
  if (modal) { if (modal==='victory') leaveRun();else dismissPanel();return; }
  if (mode==='world'&&!worldTransition) show('home');
  else if (mode==='arena'&&current?.scene==='play') setModal('pause');
}
function leaveRun() {
  if (networked) {
    multiplayer.leave();
    return;
  }
  goHome();
}

const worldNames=['Broken Keep','Glasswater','Briarwake','Hollow Forge','Dragon’s Hollow'];
function openWorld(active=false,selected=0,animate=false) {
  worldTransition=active;
  worldPick=clamp(selected,0,4);worldKey='';
  show('world');
  drawWorld(animate);
}
function drawWorld(animate=false) {
  const save=latestExpedition()?.checkpoint;
  const here=worldTransition?(current?.next??0):(save?.dungeon??0);
  const furthest=worldTransition?(current?.furthest??0):(save?.furthest??0);
  const coords=DUNGEONS.map(d=>d.map);
  const route=coords.slice(1).map(([x,y],i)=>{
    const [a,b]=coords[i];
    const d='M '+a*10+' '+b*10+' Q '+((a+x)*5)+' '+((b+y)*5+(i%2===0?76:-72))+' '+x*10+' '+y*10;
    return '<path d="'+d+'" fill="none" stroke="#161715" stroke-width="10" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="'+d+
      '" fill="none" stroke="'+(i<furthest?'#e0b45f':'#a3966e')+'" stroke-opacity="'+(i<furthest?'1':'.63')+
      '" stroke-width="2.4" stroke-dasharray="3.5 7" stroke-linecap="round" vector-effect="non-scaling-stroke"/>';
  });
  const base=furthest+':'+here;
  if (worldKey!==base) {
    worldKey=base;
    $('worldTrails').innerHTML=route.join('');
    $('mapMarkers').innerHTML=DUNGEONS.map((d,i)=>'<button class="world-node '+(i>furthest?'locked':'')+'" data-world="'+i+
      '" style="left:'+d.map[0]+'%;top:'+d.map[1]+'%" aria-label="'+d.name+(i>furthest?' · locked':'')+'">'+d.mark+
      '<strong>'+worldNames[i]+'</strong></button>').join('');
    const marker=$('worldHelmet');
    marker.getAnimations().forEach(a=>a.cancel());
    marker.style.left=coords[here][0]+'%';marker.style.top=coords[here][1]+'%';
    if (animate&&here>0&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const [x,y]=coords[here-1], [ex,ey]=coords[here], bend=(here%2===1?7.6:-7.2);
      marker.animate([{left:x+'%',top:y+'%'},{left:(x+ex)/2+'%',top:((y+ey)/2+bend/2)+'%'},{left:ex+'%',top:ey+'%'}],
        {duration:2350,easing:'ease-in-out'});
    }
    worldActive=here;
  }
  Array.from($('mapMarkers').children).forEach((node,i)=>node.setAttribute('aria-pressed',String(i===worldPick)));
  $('worldTitle').textContent=worldTransition?'The route is open':'Overworld';
  $('worldBack').hidden=worldTransition;
  const detail=$('worldDetail');
  detail.innerHTML='<h2>'+DUNGEONS[worldPick].name+'</h2><p>'+(worldPick===here?
    worldTransition?'Next dungeon · '+DUNGEONS[worldPick].levels[0][0]:save?'Current expedition · '+DUNGEONS[worldPick].levels[save.level][0]:'The expedition starts here.':
    worldPick>furthest?'Defeat the previous dungeon’s boss to open this route.':'Cleared · revisit from a level entrance.')+'</p>';
  const canControl=!networked||lobby.controllerId===localPlayer;
  const enter=$('worldEnter');
  enter.disabled=worldPick!==here||worldTransition&&!canControl;
  enter.textContent=worldTransition?(canControl?'Enter dungeon ↗':'Waiting for the host'):save?'Continue expedition ↗':'New expedition ↗';
  const rematch=$('worldRematch');
  const expedition=worldTransition?current:save;
  rematch.hidden=!expedition||!rematchUnlocked(expedition,worldPick);
  rematch.disabled=networked&&!lobby.isHost;
  const attempt=rematchCount(expedition||{},worldPick)+1;
  rematch.textContent='Boss rematch '+attempt+(attempt>=3?' · No rewards':'');
}

function hpColor(hero) {return HEROES[hero.kind].color;}
function levelDetails() {
  const member=current.heroes[localHero]||current.heroes[0];
  const room=map.rooms.reduce((a,b)=>Math.abs(a.y-member.y)<Math.abs(b.y-member.y)?a:b,map.rooms[0]);
  return {room, dungeon:DUNGEONS[current.dungeon].name, level:map.name, stage:map.stages[room.stage-1]};
}
function drawMiniMap() {
  const display=miniVisible&&current?.scene==='play'&&mode==='arena'&&modal!=='map';
  $('miniMap').hidden=!display;
  $('mapToggle').setAttribute('aria-label',display?'Open full map':'Show mini-map');
  if (!display) return;
  const {room,dungeon,level,stage}=levelDetails();
  $('dungeonName').textContent=dungeon+' · '+(current.level+1)+'/5';
  $('levelName').textContent=level;
  $('stageName').textContent=stage+(current.chart?' · Wall map':'');
  drawMap($('miniCanvas'),room.i);
}
function paintZoneGuides() {
  const visible=prefs.guide&&showTouchControls()&&mode==='arena'&&current?.scene==='play';
  const layout=visible?prefs.zones[zoneMode($('dungeon').getBoundingClientRect())]:null;
  for (const side of ZONE_SIDES) {
    const node=$('zone-guide-'+side);
    node.hidden=!visible;
    if (!node.hidden) {
      const role=controlRole(side,prefs.mirrored);
      setZoneStyle(node,layout[side],role);
      node.textContent=role==='move'?'Movement':'Attack';
    }
  }
}
function hud(now) {
  if (mode!=='arena'||!current||!map) return;
  const hero=current.heroes[localHero];
  drawMiniMap();
  $('goldHud').textContent='◈ '+current.coins;
  $('xpHud').textContent=current.xp+' XP';
  if (!$('partyHud').children.length) {
    $('partyHud').innerHTML=HEROES.map((h,i)=>'<button class="party-member" data-hero-switch="'+i+'" style="--hero:'+h.color+
      '"><span class="picon">'+['♜','➶','✦','✚'][i]+'</span><span class="pname">'+h.name+'</span><small></small><i></i></button>').join('');
  }
  for (const member of current.heroes) {
    const btn=$('partyHud').children[member.kind];
    btn.style.setProperty('--hp',member.hp/member.maxHp);
    btn.classList.toggle('local',member.kind===localHero);
    btn.classList.toggle('fallen',member.status!=='up');
    btn.disabled=false;
    btn.querySelector('small').textContent=member.kind===localHero?'You':member.status==='fallen'?'Fallen':member.status==='stunned'?'Stunned':
      member.owner?'Player':member.holding?'Holding':now<partyUntil?'CPU follower':'CPU';
    const rescue=rescueInfo(member);
    if(rescue) btn.querySelector('small').textContent=rescue;
    btn.setAttribute('aria-label',HEROES[member.kind].name+' '+Math.ceil(member.hp)+' health · Double-tap for character');
  }
  const chain=current.remaining>0;
  $('chainHud').hidden=!chain;
  if (chain) {
    const factor=1+Math.min(tuned(current.tuning,'loot.chainCap'),Math.max(0,current.chain-1)*tuned(current.tuning,'loot.chainStep'));
    $('chainText').textContent='XP chain ×'+factor.toFixed(2);
    $('chainTime').textContent=Math.ceil(current.remaining)+'s';
    $('chainBar').style.setProperty('--fraction',current.remaining/tuned(current.tuning,'loot.chainTime'));
  }
  const boss=current.enemies.find(e=>map.enemies[e.id]?.rank>=4&&e.alerted&&e.awake&&distance(e,hero)<640);
  $('bossHud').hidden=!boss;
  if (boss) {
    const base=map.enemies[boss.id];
    $('bossName').textContent=base.name;
    $('bossAction').textContent=boss.anchor?(boss.anchor==='heal'?'Seeking a heal':'Seeking recharge'):boss.wind?ENEMY_ATTACKS[boss.wind.type].label:'';
    $('bossHp').style.setProperty('--fraction',boss.hp/boss.maxHp);
  }
  combatHud.paint(hero,current.t,current.tuning,prefs.combatProfiles[hero.kind],prefs);
  const auto=input.autoState(hero.kind), autoButton=$('autoFire');
  autoButton.dataset.mode=auto.burst?'once':auto.enabled?'on':'off';
  autoButton.textContent=auto.burst?'Auto once':auto.enabled?'Auto '+autoPowers(hero).filter(power=>auto.selected.has(power)).length:'Auto off';
  autoButton.setAttribute('aria-pressed',String(auto.enabled));
  const opened=new Set(current.opened);
  const readyToInteract=current.scene==='play'&&hero.status==='up'&&!modal;
  const fixtures=readyToInteract?mechanicFixtures(current.props,map,current,opened):[];
  const obj=readyToInteract?[...map.objects,...fixtures].filter(o=>o.type!=='secret').map(o=>[o,interactionPoint(map,o,hero)])
    .filter(([o,point])=>!opened.has(o.id)&&distance(hero,point)<=tuned(current.tuning,'party.reach')&&
      traceLine(hero,point,(x,y)=>realmPoint(map,x,y,current.gates,opened,o.type==='door'?o.id:undefined,current.traps)).clear)
    .sort((a,b)=>distance(hero,a[1])-distance(hero,b[1]))[0]?.[0]:null;
  $('objectHint').hidden=!obj;
  if (obj) {
    $('objectHint').dataset.object=obj.id;
    const key=isDesktopInput()?Object.entries(desktopBindings(prefs.combatProfiles[hero.kind],hero,prefs.desktop[hero.kind]))
      .find(([source,binding])=>desktopKey(source)&&binding.target==='interact')?.[0]:'Tap';
    const hint=key?' · '+(key==='Tap'?key:desktopLabel(key)):'';
    $('objectHint').textContent=obj.type==='door'?(current.keys.includes(obj.key)?'Unlock iron door'+hint:'Locked iron door · Find the keykeeper'):(obj.prompt||obj.name)+hint;
  }
  $('aimHint').hidden=armedSlot===null||modal||current.scene!=='play';
  if (!$('aimHint').hidden) {
    const s=actionInfo(hero,armedSlot,current.tuning);
    if(s) {
      const hint=isDesktopInput()?(s.target==='Charge'?'Click and hold to charge':s.duration?'Click and hold to channel':
        s.target==='Instant'?'Click to use':'Aim at the cursor and click'):
        (s.target==='Charge'?'Hold to charge':s.duration?'Aim and hold':s.target==='Instant'?'Touch to use':
          s.target==='Placement'?'Tap to place or drag to aim':'Aim and release');
      $('aimHint').textContent=s.name+' · '+hint;
    }
  }
  renderPartyCues(hero);
  const afflictions=Object.keys(hero.afflictions).filter(id=>hero.afflictions[id]>current.t);
  $('statusHud').textContent=afflictions.map(id=>AFFLICTIONS[id].label+' '+Math.ceil(hero.afflictions[id]-current.t)+'s').join(' · ');
  $('statusHud').hidden=!afflictions.length;
  $('gemHud').textContent=map.gems.length?' ◆ '+current.gems.length+'/'+map.gems.length:'';
  paintZoneGuides();
  hudLayout.paint(prefs.hudLayout);
  if (networked&&lobby.handoffPending) {
    $('veil').hidden=false;$('veilTop').textContent='Co-op';$('veilText').textContent='Passing the expedition';
  } else if (current.scene==='play') $('veil').hidden=true;
}

function rescueInfo(hero) {
  const trapped=map.traps.some(trap=>current.traps[trap.id]!==undefined&&insideTrap(trap,hero));
  if(hero.status==='fallen') return 'Fallen'+(hero.revive>0?' · '+Math.floor(100*hero.revive/tuned(current.tuning,'party.revive'))+'%':'');
  if(hero.status==='stunned') return 'Stunned · '+Math.max(0,Math.ceil(hero.until-current.t))+'s';
  if(trapped) return 'Trapped';
  return '';
}
function renderPartyCues(local) {
  const cue=(point,label)=>{
    const arrow=['→','↘','↓','↙','←','↖','↑','↗'][(Math.round(bearing(local,point)*4/PI)+8)%8];
    return arrow+' '+label+' · '+Math.round(distance(local,point)/TILE)+' tiles';
  };
  const labels=current.heroes.filter(h=>h.kind!==local.kind&&rescueInfo(h)).map(h=>cue(h,HEROES[h.kind].name+' '+rescueInfo(h)));
  if(current.difficulty==='Medium'&&current.heroes.some(h=>h.status==='fallen'&&distance(local,h)<52))
    labels.push('Stand beside the fallen hero without attacking to revive.');
  if(waypoint) labels.push(cue(waypoint,'Waypoint'));
  for(const ping of current.pings) labels.push(cue(ping,PING_STYLE[ping.kind][0]));
  for(const active of current.trials) {
    const spec=map.encounters.find(entry=>entry.id===active.id);
    if(spec?.kind==='timed') labels.push(cue(spec.end,'Cache '+Math.max(0,Math.ceil(active.deadline-current.t))+'s'));
    else if(spec?.kind==='escort') labels.push(cue(active,'Escort the lantern'));
    else if(spec) labels.push(cue(spec.start,ENCOUNTER_TYPES[spec.kind][0]));
  }
  $('partyCues').textContent=labels.join('  •  ');
  $('partyCues').hidden=!labels.length;
}

const heroOptions=(selected,kind='choose')=>HEROES.map((h,i)=>'<button data-'+kind+'="'+i+'" aria-pressed="'+(i===selected)+'" style="--selection:'+h.color+
  '"><b>'+h.name+'</b><small>'+['Guard and cleave','Arrows and cover','Fire and force','Mend and disrupt'][i]+'</small></button>').join('');
const difficultyDesc={Easy:'Stunned for 10 seconds',Medium:'Allies can revive you',Hard:'Return at a Waystone'};
const difficultyOptions=(selected,kind='difficulty')=>ALLOWED_DIFFICULTIES.map(d=>'<button data-'+kind+'="'+d+'" aria-pressed="'+(d===selected)+
  '"><b>'+d+'</b><small>'+difficultyDesc[d]+'</small></button>').join('');
const panelButton=(label,action,cls='')=>'<button class="'+cls+'" data-action="'+action+'">'+label+'</button>';

const canTuneWorld=()=>!networked||lobby.isHost;
function tuneSlider(id) {
  const field=TUNING_FIELDS.get(id);
  const [,label,,min,max,step]=field;
  const disabled=!canTuneWorld()&&!id.startsWith('touch.');
  const value=tuned(disabled&&current?current.tuning:devDraft,id);
  return '<label class="dev-slider"><span>'+label+'</span><output>'+formatTune(field,value)+'</output>'+
    '<input type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'" data-tune="'+id+'" aria-label="'+label+'"'+
    (disabled?' disabled':'')+'></label>';
}
function formatTune(field,value) {
  return field[6]==='×'?Number(value).toFixed(field[5]<0.01?3:2)+'×':Number(value)+field[6];
}
function renderDev(body,advanced) {
  const footer='<div class="dev-footer">'+panelButton('Reset to defaults','dev-reset')+
    panelButton('Apply','dev-apply','primary')+'</div>';
  const note=canTuneWorld()?'Health and damage apply now. Monster count is set when you first enter a floor.':
    'The host controls world tuning. Touch gesture settings apply on this device.';
  const density=canTuneWorld()&&current?'<p class="dev-note">Current floor uses '+Number(current.density).toFixed(2)+'× monster count.</p>':'';
  const modules=FLOOR_MECHANICS.size?'<h3>Gameplay modules</h3><div class="settings-list">'+
    [...FLOOR_MECHANICS.values()].map(({id,label})=>{
      const key=mechanicKey(id), active=tuned(canTuneWorld()?devDraft:current?.tuning,key)!==0;
      return '<label>'+label+'<input type="checkbox" data-module="'+id+'"'+(active?' checked':'')+(canTuneWorld()?'':' disabled')+'></label>';
    }).join('')+'</div>':'';
  if (!advanced) {
    body.innerHTML='<p class="dev-note">'+note+'</p>'+density+'<div class="dev-fields">'+
      QUICK_TUNING.map(tuneSlider).join('')+'</div>'+modules+'<div class="panel-actions">'+panelButton('Advanced Dev menu','dev-advanced')+'</div>'+footer;
    return;
  }
  const family=fields=>{
    const prefix=fields[0][0].split('.')[0];
    return ({hero:'Heroes and abilities',species:'Monster types',attack:'Monster attacks'})[prefix]||'Game rules and controls';
  };
  const visible=TUNING_GROUPS.filter(([,fields])=>canTuneWorld()||fields[0][0].startsWith('touch.'));
  const families=[...new Set(visible.map(([,fields])=>family(fields)))];
  body.innerHTML='<p class="dev-note">'+note+'</p>'+density+modules+families.map(name=>
    '<h3>'+name+'</h3>'+visible.filter(([,fields])=>family(fields)===name).map(([group,fields])=>
      '<details class="dev-group"><summary>'+group+'</summary><div class="dev-fields">'+
      fields.map(([id])=>tuneSlider(id)).join('')+'</div></details>').join('')
  ).join('')+footer;
}

function renderHudEditor(body) {
  const active=(prefs.combatProfiles[current?localHero:prefs.hero]?.groups||[]).map(group=>group.id);
  const layoutGroups=HUD_GROUPS.filter(([id])=>!CONTROL_GROUP_IDS.some(g=>combatGroupNode(g)===id)||active.some(g=>combatGroupNode(g)===id));
  body.innerHTML='<p>Drag a group to move it. Choose a group below if it overlaps another one.</p>'+
    '<label class="panel-select">Orientation <select data-hud-orientation><option value="portrait" '+(hudOrientation==='portrait'?'selected':'')+
    '>Portrait</option><option value="landscape" '+(hudOrientation==='landscape'?'selected':'')+'>Landscape</option></select></label>'+
    '<label class="panel-select">Select group <select data-hud-focus><option value="">Choose a group</option>'+
    layoutGroups.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+
    '<div id="hudPreview" class="hud-preview" data-layout="'+hudOrientation+'"><canvas aria-hidden="true"></canvas>'+
    layoutGroups.map(([id,label])=>'<button class="hud-edit-card" data-hud-group="'+id+'">'+label+'</button>').join('')+'</div>'+
    '<div class="dev-footer">'+panelButton('Reset this orientation','hud-reset')+panelButton('Save layout','hud-save','primary')+'</div>';
  const stage=$('hudPreview');
  if (stage&&hudDraft) hudLayout.preview(stage,$('dungeon'),hudOrientation,hudDraft,layoutGroups);
}

function renderBindings(body) {
  bindingTester?.reset(false);bindingTester=null;
  const scroll=body.scrollTop;
  body.innerHTML=combatEditor.markup();
  body.scrollTop=scroll;
  const pad=$('bindingTest');
  if(!pad) return;
  combatEditor.renderRulers();
  const hero={...combatEditor.hero,x:0,y:0,angle:0,ultimateTier:1};
  const label=pad.querySelector('span');
  bindingTester=new DelveInput(pad,{camera:{scale:1},hitAt:()=>null,screenPoint:(x,y)=>({x,y})},{
    context:()=>modal==='bindings'&&combatEditor.view==='practice'?{kind:hero.kind,hero,state:{}}:null,
    bindings:()=>combatBindings(combatEditor.profile,hero,true),combatTiming:()=>combatEditor.settings.timing,
    touchTuning:touchProfile,zoneFor:()=>'action',unlock:()=>{},map:()=>{},party:()=>{},full:()=>{},escape:()=>{},
    arm:(on,slot)=>{if(on) label.textContent=actionInfo(hero,slot)?.name+' · Ready';},
    trace:(p,finished,now)=>combatEditor.sample(p,finished,now),
    charge:elapsed=>{if(elapsed!==null) label.textContent='Charge '+ultimateStage(elapsed/1000)+' · '+(elapsed/1000).toFixed(1)+'s';},
    send:msg=>{
      if(msg.type==='cast'||msg.type==='itemCast') label.textContent=actionInfo(hero,msg.type==='cast'?msg.slot:'item:'+msg.move).name;
      if(msg.type==='ultimate-release') label.textContent='Ultimate released';
    }
  },{listenWindow:false});
}
function gearQuery() {
  const q={...gearUI.query};
  gearUI.request++;
  if(game&&(!networked||lobby.isHost)) {
    gearUI.page=inventoryPage(game.data.inventory,q);
    gearUI.revision=game.data.inventory.revision;
  } else if(networked&&session) multiplayer.send({kind:'inventory-query',request:gearUI.request,query:q});
}
function gearAction(msg) {
  command({type:'gear',hero:gearUI.query.hero,id:gearUI.query.gear,...msg});
  gearQuery();
}
function gearActive() {return modal==='inventory'||modal==='shop'&&shopTab===5;}
function openGear(hero=localHero,tab='inventory') {
  gearUI.query={hero,filters:Object.keys(GEAR_FILTERS),sort:'recent',search:'',page:0,gear:null,rune:null};
  gearUI.tab=tab;gearUI.filterTap=null;
  gearUI.page=null;gearQuery();
}
function portraitPress(channel,index,open) {
  const now=performance.now(), previous=gearUI.portrait;
  if(previous?.channel===channel&&previous.index===index&&now-previous.at<=450) {
    if(previous.timer) clearTimeout(previous.timer);
    gearUI.portrait=null;open(true);return;
  }
  if(previous?.timer) {clearTimeout(previous.timer);previous.single();}
  const token={channel,index,at:now,single:()=>open(false)};
  gearUI.portrait=token;
  if(channel==='hud') token.timer=setTimeout(()=>{
    if(gearUI.portrait!==token) return;
    gearUI.portrait=null;open(false);
  },450);
  else open(false);
}
function characterScreenMarkup(hero,page) {
  const k=hero.kind,tuning=current.tuning,kit=hero.kit,base=stat=>tunedHero(tuning,k,stat),movement=tuned(tuning,'party.speed');
  const status=hero.afflictions||{}, slows=status.slow>current.t, weaker=status.weak>current.t;
  const first=skillStats(hero,0,tuning), standardFirst=skillStats({...hero,kit:null},0,tuning);
  const stats=[
    ['Health capacity',hero.maxHp,base('hp'),0,''],
    ['Armour rating',base('armor')+kit.armor,base('armor'),2,''],
    ['Armour soak',100*armorSoak(base('armor')+kit.armor),100*armorSoak(base('armor')),1,'%'],
    ['Dodge chance',100*base('defense'),100*base('defense'),1,'%'],
    ['Movement speed',movement*(1+kit.speed)*(slows?.66:1),movement,1,' px/s'],
    ['Attack speed',base('rate')*(1+kit.rate)*(slows?.73:1),base('rate'),2,'×'],
    ['Primary attack power',first.power*(weaker?.66:1),standardFirst.power,1,''],
    ['Primary attack range',first.range,standardFirst.range,0,' px'],
    ['Damage multiplier',base('damage')*(weaker?.66:1),base('damage'),2,'×'],
    ['Equipment damage',kit.damage,0,1,''],
    ['Equipment range',kit.range,0,0,' px'],
    ['Light reach',(k===2?225:208)+(kit.light||0),k===2?225:208,0,''],
    ['Curse resistance',100*Math.min(.65,kit.resist||0),0,1,'%'],
    ['Cooldown recovery',status.cool>current.t?.65:1,1,2,'×'],
    ['Health regeneration',(2.2+hero.maxHp*.0058)*tuned(tuning,'party.regen'),(2.2+base('hp')*.0058)*tuned(tuning,'party.regen'),2,' HP/s']
  ];
  const fmt=(n,places,unit)=>Number(n.toFixed(places))+unit;
  const summary='<h3>Stats</h3><dl class="character-stats">'+stats.map(([name,total,standard,digits,unit])=>{
    const a=fmt(total,digits,unit),b=fmt(standard,digits,unit);
    const color=a===b?'':total>standard?'stat-up':'stat-down';
    return '<div><dt>'+name+'</dt><dd><b class="'+color+'">'+a+'</b> <span>('+b+')</span></dd></div>';
  }).join('')+'</dl>';
  const gear='<h3>Worn equipment</h3><div class="gear-grid">'+Object.entries(GEAR_SLOTS).map(([slot,label])=>{
    const equip=page?.equipped?.[slot], primary=page?.equipped?.weapon;
    const blocked=slot==='offhand'&&GEAR[primary?.type]?.[1]==='two'&&!(k===3&&primary.type==='hammer');
    return '<div class="gear-detail"><small>'+label+'</small>'+(equip?
      '<span class="item-line">'+gearIcon(equip.type)+gearName(equip)+'</span>':blocked?'Two-handed weapon':'Empty')+'</div>';
  }).join('')+'</div>';
  const desktop=isDesktopInput()?desktopBindings(prefs.combatProfiles[k],hero,prefs.desktop[k]):{};
  const label=power=>{
    const keys=Object.entries(desktop).filter(([,binding])=>binding.power===power).map(([key])=>desktopLabel(key));
    if(showTouchControls()) keys.push(...prefs.combatProfiles[k].slots.filter(slot=>slot.power===power)
      .flatMap(slot=>[slot.gesture,...(slot.aliases||[])]).filter(Boolean).map(key=>GESTURE_LABELS[key]));
    return keys.length?' · '+keys.join(' / '):'';
  };
  const rows=HEROES[k].skills.map((skill,slot)=>'<div><span>'+skill.name+label(slot)+
    '</span><button data-tier-preview="'+slot+'" data-tier-hero="'+k+'">Preview tiers</button></div>');
  const extra=equipmentActions(hero).map(move=>'<div><span>'+ITEM_ACTION_ICONS[move]+' '+powerName(actionInfo(hero,'item:'+move))+
    '</span><small>'+(label('item:'+move).slice(3)||(needsItemAim(move)?'Aimed':'Instant'))+'</small></div>');
  return summary+gear+'<h3>Primary actions</h3><div class="action-list">'+rows.join('')+'</div>'+
    '<h3>Equipment actions</h3>'+(extra.length?'<div class="action-list">'+extra.join('')+'</div>':'<p>Equip an item with an action to fill this row.</p>')+
    ultimatePanel(hero,current)+
    '<div class="panel-actions">'+panelButton('Edit loadout','character-bindings')+'</div>';
}
function renderGearPanel(forge=false) {
  const q=gearUI.query,page=gearUI.page, ready=page?.hero===q.hero, hero=current.heroes[q.hero], items=gearUI.tab!=='character';
  const head='<div class="gear-tabs"><button data-gear-tab="inventory" aria-pressed="'+items+'">Inventory</button>'+
    '<button data-gear-tab="character" aria-pressed="'+!items+'">Character</button></div>'+
    '<div class="option-grid">'+heroOptions(q.hero,'inventoryhero')+'</div>';
  if(!ready) return head+'<p>Loading equipment…</p>';
  if(!items) return head+characterScreenMarkup(hero,page);
  const opt=(v,label)=>'<option value="'+v+'" '+(q.sort===v?'selected':'')+'>'+label+'</option>';
  const controls='<div class="gear-filters"><input id="gearSearch" data-gear-filter="search" type="search" maxlength="75" placeholder="Find an item" aria-label="Find an item">'+
    '<select data-gear-filter="sort" aria-label="Sort items">'+Object.entries({recent:'Newest',tier:'Highest tier',name:'Name',affinity:'Class affinity'}).map(([v,n])=>opt(v,n)).join('')+
    '</select></div><div class="gear-filter-buttons" aria-label="Item groups">'+Object.entries(GEAR_FILTERS).map(([id,[name,icon]])=>
      '<button data-gear-group="'+id+'" aria-pressed="'+q.filters.includes(id)+'" title="'+name+'">'+gearIcon(icon)+'<span>'+name+'</span></button>').join('')+
      '<button data-gear-group="all">All</button><button data-favourites aria-pressed="'+!!q.favorites+'">★ Favourites</button></div>';
  const nav='<div class="gear-actions"><button data-inventory-page="-1" '+(page.page===0?'disabled':'')+'>Previous</button>'+
    '<button data-inventory-page="1" '+(page.page+1===page.pages?'disabled':'')+'>Next</button><small>Page '+(page.page+1)+' / '+page.pages+' · '+page.total+' items</small></div>';
  const canEdit=!current.rematch&&(!hero.owner||hero.owner===localPlayer);
  const protectedItem=entry=>current.gearLocked&&current.playerCount>1&&page.worn[entry.id]>=0&&page.worn[entry.id]!==q.hero;
  const ownerName=entry=>page.worn[entry.id]>=0?HEROES[page.worn[entry.id]].name:'';
  const list=page.items.map(entry=>{
    const label=(entry.tier<0?'Broken T'+entry.tier:'Tier '+entry.tier)+(entry.enhance?' · +'+entry.enhance:'')+
      (GEAR[entry.type]?.[3].includes(q.hero)?' · Affinity':'')+(ownerName(entry)?' · '+ownerName(entry):'');
    const slot=entry.tier>0?quickEquipSlot(entry,page.equipped,q.hero):null;
    const allowed=canEdit&&slot&&!protectedItem(entry);
    const color=HEROES[page.worn[entry.id]]?.color;
    return '<div class="shared-item '+(page.gear?.id===entry.id||page.rune?.id===entry.id?'selected':'')+'"'+(color?' style="--wearer:'+color+'"':'')+'>'+
      '<button data-quick-equip="'+entry.id+'" aria-label="Equip '+gearName(entry)+' on '+heroName(q.hero)+'" '+(allowed?'':'disabled')+'>+</button>'+
      '<button data-item="'+entry.id+'" class="item-line">'+gearIcon(entry.type)+'<span><b>'+(entry.favorite?'★ ':'')+gearName(entry)+'</b><small>'+label+'</small></span></button></div>';
  }).join('');
  const rune=page.rune,target=page.gear||rune;
  let detail='<p>Select an item to inspect its attributes.</p>';
  if(target) {
    const def=GEAR[target.type], summary=gearMetrics(target,q.hero), sale=itemSale(target), price=def?itemCost(target):null;
    const data=def?def[2]+' · '+summary.damage.toFixed(1)+' damage · '+summary.range.toFixed(0)+' range · '+
      Math.round(100*summary.rate)+'% attack speed · '+Math.round(100*summary.speed)+'% movement · '+summary.armor.toFixed(2)+' armour'+(summary.resist?' · '+Math.round(100*summary.resist)+'% curse resistance':''):
      RUNE_TYPES[target.type][1]+' attack layer';
    const locked=protectedItem(target), other=page.worn[target.id]>=0&&current.heroes[page.worn[target.id]]?.owner&&current.heroes[page.worn[target.id]].owner!==localPlayer;
    const action=(name,op,extra='',disabled=false)=>'<button data-gear-op="'+op+'" data-gear-id="'+target.id+'" '+extra+(disabled?' disabled':'')+'>'+name+'</button>';
    let actions='';
    if(canEdit&&!locked) {
      if(def&&target.tier>0) {
        actions=Object.entries(GEAR_SLOTS).filter(([slot])=>gearSlot(target,slot,q.hero)).map(([slot,label])=>
          action('Equip '+label,'equip','data-slot="'+slot+'" ',slot==='offhand'&&!offhandFits(page.equipped.weapon,target,q.hero))).join('');
        if(page.worn[target.id]===q.hero) actions+=action('Unequip','unequip');
        if(!other) {
          if(target.rune) actions+=action('Remove '+gearName(target.rune),'remove');
          else if(rune) actions+=action('Socket '+gearName(rune),'socket','data-rune="'+rune.id+'" ');
          if(forge) actions+=action('Enhance · '+price.xp+' XP + '+price.coins+' coins + '+price.parts+' '+MATERIALS[price.material],
            'enhance','data-expected="'+(target.enhance||0)+'" ',(target.enhance||0)>=10||current.coins<price.coins||current.xp<price.xp||current.materials[price.material]<price.parts);
        }
      }
      if(!other) actions+=action(target.favorite?'Unfavourite':'Favourite','favorite','data-fav-value="'+!target.favorite+'" ');
      if(forge&&!other) actions+=action((target.tier<0?'Scrap':'Sell')+' · '+sale.coins+' coins + '+sale.parts+' '+MATERIALS[sale.material],'sell','',!!target.rune||!!target.favorite);
    }
    const comparison=def?Object.entries(GEAR_SLOTS).map(([slot,label])=>{
      const result=previewEquipment(target,page.equipped,q.hero,slot);
      if(!result) return '';
      const metrics={damage:['damage',1,1],range:['range',1,0],rate:['attack speed %',100,1],armor:['armour',1,2],speed:['movement %',100,1],resist:['curse resistance %',100,1]};
      const differences=Object.entries(metrics).map(([key,[name,scale,digits]])=>{
        const delta=Number(((result.after[key]-result.before[key])*scale).toFixed(digits));
        return delta?'<span class="'+(delta>0?'stat-up':'stat-down')+'">'+(delta>0?'+':'')+delta+' '+name+'</span>':'';
      }).filter(Boolean);
      return '<div><b>'+label+'</b> '+(differences.length?differences.join(' · '):'Same equipment stats')+
        (result.lost.length?' <small>Replaces '+result.lost.join(', ')+'</small>':'')+'</div>';
    }).join(''):'';
    detail='<div class="item-line">'+gearIcon(target.type)+'<b>'+(target.favorite?'★ ':'')+gearName(target)+'</b></div><p>Tier '+target.tier+
      ' · '+data+(ownerName(target)?' · Worn by '+ownerName(target):'')+'</p>'+
      (def?.[9]?'<p>'+ITEM_MOVES[def[9]][0]+' · '+ITEM_MOVES[def[9]][2]+'</p>':'')+
      (target.rune?'<p>Socketed '+gearName(target.rune)+'</p>':rune?'<p>Selected '+gearName(rune)+'</p>':'')+
      (current.rematch?'<p>Equipment changes are available after the rematch.</p>':locked?'<p>The host protects equipped items.</p>':!canEdit?'<p>This player manages their own equipment.</p>':'')+
      '<div class="gear-actions">'+actions+'</div>'+(comparison?'<div class="gear-compare" aria-label="Equipment comparison">'+comparison+'</div>':'');
  }
  return head+controls+'<div class="gear-detail fixed-item-detail">'+detail+'</div><div class="shared-item-list">'+
    (list||'<p>No items match this filter.</p>')+'</div>'+nav;
}
function heroName(kind) {return HEROES[kind].name;}

function refreshInventorySearch() {
  const search=$('gearSearch');
  if(search) search.value=gearUI.query.search;
}

function saveNameField() {
  return '<label class="panel-select">Expedition name <input id="saveTitle" maxlength="60" placeholder="Expedition" value="'+escapeMarkup(draftTitle)+'"></label>';
}
function saveChoices(exportable=false) {
  const records=expeditionList();
  return records.length?'<div class="save-records">'+records.map(record=>{
    const save=record.checkpoint;
    const level=save.complete?'Completed':DUNGEONS[save.dungeon].levels[save.level][0];
    return '<div class="save-row"><button data-save-slot="'+record.key+'"><strong>'+escapeMarkup(record.name)+'</strong>'+
      '<small>'+level+' · '+save.difficulty+' · v'+record.version.replace(/^v/,'')+' · '+(record.coOp?'Co-op':'Solo')+'</small></button>'+
      (exportable?'<button data-export-save="'+record.key+'" aria-label="Export '+escapeMarkup(record.name)+'">Export .sav</button>':'')+'</div>';
  }).join('')+'</div>':'<p>No Waystone saves yet.</p>';
}
function desktopHeroModel() {
  return current?.heroes[desktopHero]||{kind:desktopHero,upgrades:[0,0,0],kit:{moves:[]}};
}
function desktopMarkup() {
  const hero=desktopHeroModel(), profile=prefs.combatProfiles[desktopHero], custom=prefs.desktop[desktopHero];
  const assigned=Object.entries(desktopAssignments(profile,custom));
  const labelFor=slot=>slot?'Slot '+(profile.slots.indexOf(slot)+1)+' · '+(slot.power!==null?powerName(actionInfo(hero,slot.power)):'Empty'):'Unassigned';
  const row=(target,label,power)=>{
    const choices=assigned.filter(([,binding])=>binding.target===target);
    const modeControl=target==='cursor'||isSlotId(target)||validGestureRoute(target);
    return '<div class="desktop-assignment"><div><strong>'+label+'</strong>'+
      (validPower(power)?'<label><input data-desktop-auto="'+power+'" type="checkbox" '+(input.autoState(desktopHero).selected.has(power)?'checked':'')+'> Selected autofire</label>':'')+
      '</div><div class="desktop-chips">'+choices.map(([key,binding])=>
        '<span class="desktop-chip"><kbd>'+escapeMarkup(desktopLabel(key))+'</kbd>'+
        (modeControl?'<select data-desktop-mode="'+escapeMarkup(key)+'" aria-label="Behaviour for '+escapeMarkup(desktopLabel(key))+'">'+
          REPEAT_MODES.map(mode=>slotOption(mode,{press:'Once',hold:'While held',toggle:'Toggle'}[mode],binding.mode===mode)).join('')+'</select>':'')+
        '<button data-desktop-remove="'+escapeMarkup(key)+'" aria-label="Remove '+escapeMarkup(desktopLabel(key))+'">×</button></span>').join('')+
      panelButton('Add input','desktop-add').replace('data-action="desktop-add"','data-desktop-target="'+target+'"')+'</div></div>';
  };
  const gestures=TOUCH_PATHS.filter(({id})=>desktopRouteSlot(profile,'gesture:'+id)||
    assigned.some(([,value])=>value.target==='gesture:'+id)||desktopTarget==='gesture:'+id);
  const editor=desktopTarget&&validDesktopTarget(desktopTarget)?'<fieldset id="desktopAddInput"><legend>Add an input</legend>'+
    '<label>Keyboard <input id="desktopKeyCapture" readonly placeholder="Press a key" aria-label="Press a key to bind" autocomplete="off"></label>'+
    '<label>Mouse <select data-desktop-mouse><option value="">Choose a mouse input</option>'+
    [0,1,2].map(button=>'<optgroup label="'+['Left button','Middle button','Right button'][button]+'">'+
      TOUCH_PATHS.map(path=>slotOption(mouseSource(button,path.id),desktopLabel(mouseSource(button,path.id)),false)).join('')+'</optgroup>').join('')+
    '</select></label>'+panelButton('Cancel','desktop-cancel')+'</fieldset>':'';
  return '<p>Assign inputs from each action’s row. Once acts one time. While held follows the cursor or repeats after cooldown. Toggle keeps going until you use that input again.</p>'+
    '<div class="option-grid">'+heroOptions(desktopHero,'desktop-hero')+'</div>'+editor+
    '<h3>Movement and commands</h3><div class="desktop-controls">'+
    Object.entries(DESKTOP_ACTIONS).map(([target,label])=>row(target,label)).join('')+'</div>'+
    '<h3>Attack and power slots</h3><div class="desktop-controls">'+profile.slots.map(slot=>row(slot.id,labelFor(slot),slot.power)).join('')+'</div>'+
    (showTouchControls()?'<h3>Follow touch assignments</h3><div class="desktop-controls">'+
      gestures.map(({id,label})=>row('gesture:'+id,label+' · '+labelFor(desktopRouteSlot(profile,'gesture:'+id)))).join('')+
      '</div><label>Add a gesture target <select data-desktop-extra><option value="">Choose a gesture</option>'+
      TOUCH_PATHS.filter(({id})=>!gestures.find(path=>path.id===id)).map(path=>slotOption('gesture:'+path.id,path.label,false)).join('')+
      '</select></label>':'')+
    '<div class="panel-actions">'+panelButton('Reset this hero','desktop-reset')+panelButton('Done','dismiss','primary')+'</div>';
}
function assignDesktopSource(source) {
  if(!validDesktopSource(source)||!validDesktopTarget(desktopTarget)) return;
  prefs.desktop[desktopHero][source]={target:desktopTarget,mode:'press'};
  desktopTarget=null;put('settings',prefs);renderPanel();
}
function openDesktopAssignment(target) {
  if(!validDesktopTarget(target)) return;
  desktopTarget=target;renderPanel();
  $('desktopKeyCapture').focus({preventScroll:true});
  $('desktopAddInput').scrollIntoView({block:'nearest'});
}
document.addEventListener('keydown',e=>{
  if(e.target.id!=='desktopKeyCapture'||modal!=='desktop') return;
  e.preventDefault();e.stopPropagation();
  if(!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey) assignDesktopSource(e.key.toLowerCase());
});
function renderPanel() {
  const title=$('panelTitle'), body=$('panelBody');
  if (!modal) return;
  if (modal==='new') {
    title.textContent='New expedition';
    body.innerHTML=saveNameField()+'<h3>Choose a hero</h3><div class="option-grid">'+heroOptions(prefs.hero)+'</div><h3>Difficulty</h3><div class="option-grid">'+
      difficultyOptions(prefs.difficulty)+'</div><div class="panel-actions">'+panelButton('Enter the Broken Keep ↗','start','primary')+'</div>';
  } else if(modal==='saves') {
    title.textContent='Continue expedition';
    body.innerHTML=saveChoices(true)+'<div class="panel-actions">'+panelButton('New expedition','new-slot')+
      panelButton('Import .sav','import-save')+'<input id="saveImport" type="file" accept=".sav" hidden></div>'+
      '<details><summary>When the game saves</summary><p>Use a Waystone to save the expedition. Starting a run, moving between levels, opening the next dungeon, and claiming the hoard also save. Rematch attempts and eligible rewards, and changes to the co-op equipment lock, update the existing save.</p>'+
      '<p>Export downloads the latest saved state. On return, the party starts at the saved Waystone.</p></details>';
  } else if(modal==='host-start') {
    title.textContent='Choose a co-op expedition';
    if(game&&!networked) body.innerHTML='<p>Invite the lobby into the expedition you are playing.</p>'+
      '<div class="panel-actions">'+panelButton('Continue current expedition together','host-attach','primary')+
      panelButton('Return to lobby','open-playlink')+'</div>';
    else body.innerHTML='<h3>Continue from a Waystone</h3>'+saveChoices()+
      '<h3>Start a new expedition</h3>'+saveNameField()+'<div class="option-grid">'+difficultyOptions(prefs.difficulty)+'</div>'+
      '<div class="panel-actions">'+panelButton('Start new co-op expedition','host-new','primary')+panelButton('Return to lobby','open-playlink')+'</div>';
  } else if (modal==='coop-config') {
    title.textContent=networked?'Co-op lobby':'Play together';
    body.innerHTML='<p>'+(networked?'Open the lobby to invite another player. A connected guest takes over an available companion.':
      game?'Open or create a lobby. After everyone is ready, choose your current expedition.':
      'Host a lobby to show your invite. On the second device, choose Join and scan the invite. Scan the reply back on the host. Once everyone is ready, the host chooses an expedition.')+
      '</p><h3>Preferred hero</h3><div class="option-grid">'+heroOptions(prefs.hero)+'</div>'+
      '<div class="panel-actions">'+panelButton('Open lobby','open-playlink','primary')+'</div>';
  } else if(modal==='autofire') {
    title.textContent='Autofire powers';
    const hero=current.heroes[localHero], state=input.autoState(localHero);
    body.innerHTML='<p>Tap Auto to turn it on or off. While it is on, tap a power tile to include or exclude it. Double-tap Auto to fire each ready power once, then resume your selection.</p>'+
      '<div class="settings-list">'+autoPowers(hero).map(power=>
        '<label>'+powerName(actionInfo(hero,power,current.tuning))+'<input type="checkbox" data-live-auto="'+power+'" '+(state.selected.has(power)?'checked':'')+'></label>'
      ).join('')+'</div><div class="panel-actions">'+panelButton('Done','dismiss','primary')+'</div>';
  } else if(modal==='desktop') {
    title.textContent='Keyboard and mouse';
    body.innerHTML=desktopMarkup();
  } else if (modal==='settings') {
    title.textContent='Settings';
    const checked=k=>prefs[k]?'checked':'';
    const touch=showTouchControls();
    body.innerHTML='<div class="settings-list">'+
      (touch?'<label>Movement side<select data-pref="mirrored"><option value="false" '+(!prefs.mirrored?'selected':'')+'>Left</option><option value="true" '+(prefs.mirrored?'selected':'')+'>Right</option></select></label>'+
      '<label>Show touch zones in play<input type="checkbox" data-pref="guide" '+checked('guide')+'></label>':'')+
      '<label>Use skill icons as shortcuts<input type="checkbox" data-pref="shortcuts" '+checked('shortcuts')+'></label>'+
      '<label>HUD background opacity<input type="range" min="0" max="100" value="'+Math.round(prefs.hudBG*100)+'" data-pref="hudBG"></label>'+
      '<label>HUD content opacity<input type="range" min="25" max="100" value="'+Math.round(prefs.hudOpacity*100)+'" data-pref="hudOpacity"></label>'+
      '<label>Show touch gestures on desktop<input type="checkbox" data-pref="showDesktopGestures" '+checked('showDesktopGestures')+'></label>'+
      '<label>Desktop power bar<input type="checkbox" data-pref="desktopDock" '+checked('desktopDock')+'></label>'+
      '<label>Show cooldown pulses<input type="checkbox" data-pref="cooldownFeedback" '+checked('cooldownFeedback')+'></label>'+
      '<label>Minimum cooldown for a pulse <output id="cooldownSeconds">'+prefs.cooldownMinimum+' s</output>'+
      '<input type="range" min="'+READY_FEEDBACK_MIN+'" max="30" step=".5" value="'+prefs.cooldownMinimum+'" aria-label="Minimum cooldown seconds" data-cooldown-min></label>'+
      '<label>Hero light reach<input type="range" min="100" max="180" value="'+Math.round(prefs.heroLight*100)+'" data-pref="heroLight"></label>'+
      '<label>Attack light intensity<input type="range" min="100" max="220" value="'+Math.round(prefs.attackLight*100)+'" data-pref="attackLight"></label>'+
      '<label>Try full screen when entering<input type="checkbox" data-pref="full" '+checked('full')+'></label>'+
      '<label>Music<input type="range" min="0" max="100" value="'+Math.round(prefs.music*100)+'" data-pref="music" aria-label="Music volume"></label>'+
      '<label>Sound effects<input type="range" min="0" max="100" value="'+Math.round(prefs.sound*100)+'" data-pref="sound" aria-label="Sound effects volume"></label>'+
      '<label>Mute all audio<input type="checkbox" data-pref="muted" '+checked('muted')+'></label>'+
      '<label>Dev tools<input type="checkbox" data-pref="dev" '+checked('dev')+'></label></div>'+
      '<div class="panel-actions">'+(touch?panelButton('Edit touch zones','zones'):'')+panelButton('Keyboard and mouse','desktop')+panelButton('Combat controls','bindings')+panelButton('Move HUD elements','hud-layout')+
      (prefs.dev?panelButton('Dev menu','dev'):'')+
      panelButton('Full screen','fullscreen')+'</div>';
  } else if (modal==='hud-layout') {
    title.textContent='Move HUD elements';
    renderHudEditor(body);
  } else if (modal==='bindings') {
    title.textContent='Combat controls';
    renderBindings(body);
  } else if (modal==='dev'||modal==='dev-advanced') {
    title.textContent=modal==='dev'?'Dev menu':'Advanced Dev menu';
    renderDev(body,modal==='dev-advanced');
  } else if (modal==='help') {
    title.textContent='Controls';
    body.innerHTML='<h3>Keyboard and mouse</h3><p>WASD or arrow keys move. Aim at the cursor and use 1–0, Q, E, R, F, T, or G for power slots. Space interacts. M opens the full map, Tab cycles maps, I opens Inventory, and C opens Character.</p>'+
      (showTouchControls()?'<h3>Touch</h3><p>Use the movement zone to walk and interact. On the attack side, tap one, two, or three times. For a combo, make a separate follow-up hold, flick, or drag. Drag can repeat while held or toggle repeat.</p>'+
      '<p>On the movement side, double-tap to cycle heroes or tap then hold to pick one. Swipe up with both thumbs to rally or down to leave followers holding.</p>':'')+
      '<div class="panel-actions">'+panelButton('Done','dismiss','primary')+'</div>';
  } else if (modal==='tiers') {
    const {hero:kind,slot}=tierPreview,hero=current.heroes[kind];
    title.textContent=HEROES[kind].skills[slot].name+' tiers';
    const bought=hero.upgrades[slot];
    body.innerHTML='<p>'+HEROES[kind].name+' · Tier '+bought+' / '+SKILL_TIERS+'</p>'+
      '<div class="tier-list"><table class="control-table"><thead><tr><th>Tier</th><th>Power</th><th>Range</th><th>Cooldown</th><th>Unlock and cost</th></tr></thead><tbody>'+
      tierRows(hero,slot,current.tuning).map(({tier,stats,perk,price})=>'<tr'+(tier===bought?' class="current-tier"':'')+'><th>'+tier+'</th>'+
        '<td>'+stats.power.toFixed(1)+'</td><td>'+Math.round(stats.range)+'</td><td>'+stats.cd.toFixed(2)+'s</td><td>'+
        (perk?'<b>'+perk+'</b><br>':'')+price.xp+' XP · '+price.parts.map(([material,qty])=>qty+' '+MATERIALS[material]).join(', ')+'</td></tr>').join('')+
      '</tbody></table></div>';
  } else if(modal==='rematches') {
    title.textContent='Boss rematches';
    body.innerHTML='<p>Choose a defeated boss. Starting a rematch counts as an attempt for that boss.</p><div class="action-list">'+
      DUNGEONS.map((d,i)=>{
        const attempt=rematchCount(current,i)+1,available=rematchUnlocked(current,i);
        return '<div><span>'+d.boss+'<small>'+d.name+'</small></span><button data-rematch="'+i+'" '+
          (available?'':'disabled')+'>'+(available?'Attempt '+attempt+(attempt>=3?' · 2× HP and damage, no rewards':''):'Locked')+'</button></div>';
      }).join('')+'</div>';
  } else if(modal==='rematch-result') {
    const result=current.rematch,won=result.outcome==='victory',reward=result.reward;
    title.textContent=won?'Rematch won':'Party defeated';
    body.innerHTML='<p>'+DUNGEONS[result.dungeon].boss+' · Attempt '+result.attempt+'</p>'+
      (reward?'<p>'+reward.xp+' XP · '+reward.coins+' coins · '+reward.parts+' '+MATERIALS[reward.material]+' · '+gearName(reward.item)+'</p>':
        '<p>'+(result.rewards?'Defeat the boss to earn rewards.':'This rematch grants no loot or XP.')+'</p>')+
      '<div class="panel-actions">'+(!networked||lobby.isHost?panelButton('Return to expedition','return-rematch','primary'):'<p>Waiting for the host to return the party.</p>')+'</div>';
  } else if (modal==='pause') {
    title.textContent=networked?'Expedition menu':'Expedition paused';
    body.innerHTML='<div class="panel-actions">'+panelButton('Resume','dismiss','primary')+
      panelButton('Controls','help')+panelButton('Autofire powers','autofire')+panelButton('Settings','settings')+panelButton('Inventory','inventory')+panelButton(document.fullscreenElement?'Exit full screen':'Full screen','fullscreen')+
      (current?.rematch?(!networked||lobby.isHost?panelButton('Leave rematch','return-rematch'):''):
        current&&(!networked||lobby.isHost)&&DUNGEONS.some((_,i)=>rematchUnlocked(current,i))?panelButton('Boss rematches','rematches'):'')+
      (prefs.dev?panelButton('Dev menu','dev'):'')+
      (networked&&lobby.isHost?'<div class="settings-list"><label>Lock equipped items in co-op<input data-gear-lock type="checkbox" '+(current?.gearLocked?'checked':'')+'></label></div>':'')+
      ((!networked||lobby.isHost)&&readExpedition(saveKey)?panelButton('Export saved expedition','export-active-save'):'')+
      (networked?panelButton(lobby.isHost?'Lobby and invites':'Co-op lobby','open-playlink'):panelButton('Invite players into this expedition','coop-config'))+panelButton(networked?'Leave co-op':'Return to title','quit-check','danger')+'</div>';
  } else if (modal==='quit-check') {
    title.textContent='Leave the expedition?';
    body.innerHTML='<p>Progress since the last Waystone is discarded if you reload from that checkpoint.</p><div class="panel-actions">'+
      panelButton('Keep exploring','dismiss','primary')+panelButton(networked?'Leave co-op':'Return to title','quit','danger')+'</div>';
  } else if (modal==='map') {
    const {dungeon,level,stage}=levelDetails();
    title.textContent=level;
    body.innerHTML='<p>'+dungeon+' · Level '+(current.level+1)+' of 5 · '+stage+'</p>'+
      '<div class="map-actions"><label>Trail <select data-map-hero>'+slotOption('local','Controlled hero',mapHeroView==='local')+
      HEROES.map((h,i)=>slotOption(i,h.name,mapHeroView===String(i))).join('')+'</select></label>'+
      '<span>Coloured: selected hero · Pale: party'+(current.chart?' · Dashed: wall map':'')+'</span><span class="map-objects"><i>□ Runeforge</i> <b>◇ Waystone</b></span>'+
      panelButton('Clear waypoint','waypoint-clear')+
      (networked?Object.entries(PING_STYLE).map(([kind,[label]])=>'<button data-map-ping="'+kind+'" aria-pressed="'+(mapPing===kind)+'">'+label+' ping</button>').join(''):'')+
      '<output id="mapMode"></output></div><canvas id="insideMap" class="map-inside" aria-label="Explored dungeon routes, Runeforges and Waystones"></canvas>';
    drawLocalMap();
  } else if (modal==='inventory') {
    title.textContent='Party';
    const scroll=body.scrollTop;
    body.innerHTML=renderGearPanel();
    refreshInventorySearch();
    body.scrollTop=scroll;
  } else if (modal==='shop') {
    title.textContent='Runeforge';
    renderShop(body);
  } else if (modal==='victory') {
    title.textContent='The dragon has fallen';
    const hours=Math.floor(current.stats.time/3600),minutes=Math.floor(current.stats.time/60)%60;
    body.innerHTML='<p>The expedition reached the Crown of Fire and claimed the Gold-Eater’s hoard.</p>'+
      '<div class="stocks"><b>'+current.stats.kills+' enemies defeated</b><b>'+hours+'h '+minutes+'m exploring</b><b>'+current.coins+' coins remaining</b></div>'+
      '<div class="panel-actions">'+panelButton('Return to title','quit','primary')+'</div>';
  }
}

function getShopKey() {
  return current?.xp+':'+current?.coins+':'+current?.materials.join(',')+':'+current?.heroes.map(h=>[...h.upgrades,h.ultimateTier].join(',')).join(';')+
    ':'+['loot.exchange','loot.upgradeXP','loot.upgradeParts'].map(key=>tuned(current?.tuning,key)).join(',');
}
function renderShop(body) {
  shopKey=getShopKey();
  const scroll=body.scrollTop;
  const tabs=heroOptions(shopTab,'shophero')+'<button data-shophero="4" aria-pressed="'+(shopTab===4)+'">Exchange<small>Coins for materials</small></button>'+
    '<button data-shophero="5" aria-pressed="'+(shopTab===5)+'">Equipment<small>Enhance or sell</small></button>';
  const stock='<div class="stocks"><b>◈ '+current.coins+'</b><b>'+current.xp+' XP</b>'+MATERIALS.map((name,i)=>
    '<span style="color:'+MATERIAL_COLORS[i]+'">'+name+' '+current.materials[i]+'</span>').join('')+'</div>';
  let list='', detail='', payable=false;
  if(shopTab===5) {
    body.innerHTML=stock+'<div class="option-grid">'+tabs+'</div>'+renderGearPanel(true);
    refreshInventorySearch();body.scrollTop=scroll;return;
  }
  if (shopTab===4) {
    const total=cart.reduce((sum,n)=>sum+exchangePrice(n,current.dungeon,current.tuning),0);
    list=MATERIALS.map((name,i)=>'<div class="cart-row"><div><strong>'+name+'</strong><span>'+current.materials[i]+' owned · '+cart[i]+
      ' in basket</span></div><div class="cart-steps">'+[-1,1,10,50,0].map(step=>'<button data-material="'+i+'" data-cart-step="'+step+'" '+
      (pendingCart||step<=0&&!cart[i]?'disabled':'')+'>'+(step===0?'Clear':step>0?'+'+step:'−1')+'</button>').join('')+'</div></div>').join('');
    detail='Coins '+total+' · '+current.coins+' available';
    payable=cart.some(Boolean)&&current.coins>=total&&!pendingCart;
  } else {
    const hero=current.heroes[shopTab];
    list=HEROES[shopTab].skills.map((s,i)=>{
      const level=current.heroes[shopTab].upgrades[i],price=upgradePrice(s,level,current.tuning);
      return '<div class="upgrade-preview"><button class="shop-row '+(shopQuote?.kind==='upgrade'&&shopQuote.id===i?'selected':'')+'" data-upgrade="'+i+'" '+(level>=SKILL_TIERS?'disabled':'')+
        '><div><b>'+s.name+'</b><small>Tier '+level+'/'+SKILL_TIERS+'</small><em>'+s.text+(tierEffects(level+1).length?' Next tier: '+tierEffects(level+1).at(-1)+'.':'')+'</em></div><span class="price">'+
        (level>=SKILL_TIERS?'Mastered':price.xp+' XP<small>'+price.parts.map(([idx,qty])=>
          '<span class="'+(current.materials[idx]<qty?'short-stock':'')+'">'+MATERIALS[idx]+' '+current.materials[idx]+'/'+qty+'</span>').join('')+'</small>')+'</span></button><button data-tier-preview="'+i+'" data-tier-hero="'+shopTab+'">Tiers</button></div>';
    }).join('');
    list+=ultimatePanel(hero,current,true);
    const selected=shopQuote?.id;
    if(Number.isInteger(selected)) {
      const skill=HEROES[shopTab].skills[selected],rank=hero.upgrades[selected];
      const price=upgradePrice(skill,rank,current.tuning);
      detail=skill.name+' · '+(rank>=SKILL_TIERS?'Mastered':'Tier '+(rank+1));
      payable=rank<SKILL_TIERS&&current.xp>=price.xp&&price.parts.every(([id,qty])=>current.materials[id]>=qty);
    } else detail='Select an upgrade.';
  }
  body.innerHTML=stock+'<div class="option-grid">'+tabs+'</div><div class="shop-list">'+list+'</div>'+
    '<div class="shop-confirm"><p>'+detail+'</p><button class="primary" data-action="purchase" '+
    (payable?'':'disabled')+'>'+ (shopTab===4?'Buy':'Upgrade')+'</button></div>';
  body.scrollTop=scroll;
}

function drawLocalMap() {
  drawMap($('insideMap'));
}

function drawMap(canvas,nearby) {
  if (!canvas||!current||!map) return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if (!w||!h) return;
  if (canvas.width!==w||canvas.height!==h) {canvas.width=w;canvas.height=h;}
  const c=canvas.getContext('2d');
  c.clearRect(0,0,w,h);
  const mini=nearby!==undefined, local=current.heroes[localHero];
  const selected=mini||mapHeroView==='local'?localHero:+mapHeroView, mask=1<<selected;
  const opened=new Set(current.opened), routes=mapRoutes?.parts||[];
  const bits=surveyRead(current.survey,routes.length);
  const visibleRoutes=routes.filter((part,i)=>(!part.secret||opened.has(part.secret))&&(current.chart||bits[i]));
  const points=visibleRoutes.flatMap(({a,b})=>[a,b]);
  points.push(local);
  const margin=mini?9:18;
  const xmin=mini?0:Math.min(...points.map(p=>p.x));
  const xmax=mini?0:Math.max(...points.map(p=>p.x));
  const ymin=mini?0:Math.min(...points.map(p=>p.y));
  const ymax=mini?0:Math.max(...points.map(p=>p.y));
  const scale=mini?Math.min(w,h)/910:Math.min((w-margin*2)/Math.max(240,xmax-xmin),(h-margin*2)/Math.max(240,ymax-ymin));
  const center=mini?local:{x:(xmin+xmax)/2,y:(ymin+ymax)/2};
  const transform=p=>[w/2+(p.x-center.x)*scale,h/2+(p.y-center.y)*scale];
  const visibleMark=point=>{
    const [x,y]=transform(point);
    return x>=0&&x<=w&&y>=0&&y<=h;
  };
  const candidates=[];
  for(const [i,part] of routes.entries()) {
    const bit=bits[i];
    if(part.secret&&!opened.has(part.secret)||!bit&&!current.chart) continue;
    const [ax,ay]=transform(part.a),[bx,by]=transform(part.b);
    c.setLineDash([]);
    if(bit) {
      c.lineWidth=mini?1.8:2.8;
      c.strokeStyle=bit&mask?HEROES[selected].light:'#a0aca4';
    } else {
      c.lineWidth=mini?.8:1.2;c.strokeStyle='#697065';
      const length=Math.hypot(bx-ax,by-ay);
      c.setLineDash(length<4?[]:[length*.62,length]);
    }
    c.lineCap='round';c.beginPath();c.moveTo(ax,ay);c.lineTo(bx,by);c.stroke();
    candidates.push(part.mid,part.a,part.b);
  }
  c.setLineDash([]);
  const inSurvey=point=>current.chart||current.discovered.includes(point.id)||
    routes.some((part,i)=>bits[i]&&(!part.secret||opened.has(part.secret))&&distance(part.mid,point)<SURVEY_REACH&&
      traceLine(point,part.mid,(x,y)=>realmPoint(map,x,y,current.gates,opened,point.type==='door'?point.id:undefined,current.traps)).clear);
  canvas.mapProjection={transform,points:candidates};
  for(const obj of map.objects) if(['shop','checkpoint','exit','back','door','switch'].includes(obj.type)&&visibleMark(obj)&&inSurvey(obj)) {
    const point=obj.type==='door'?{x:obj.x+obj.w/2,y:obj.y+obj.h/2}:obj;
    const [x,y]=transform(point);
    if(obj.type==='shop') {
      c.strokeStyle='#d2a6ff';c.strokeRect(x-(mini?2:4),y-(mini?2:4),mini?4:8,mini?4:8);
    } else mapSymbol(c,x,y,mini?2.5:4,obj.type==='checkpoint'?'#8ce8e2':obj.type==='door'&&opened.has(obj.id)?'#768a7e':'#e4bd76','diamond');
    if(!mini&&w>430&&['shop','checkpoint'].includes(obj.type)) {
      const forge=obj.type==='shop';
      c.fillStyle=forge?'#d2a6ff':'#a8e8e4';c.font='11px system-ui';
      c.textAlign=forge?'left':'right';c.fillText(obj.name,x+(forge?7:-7),y-4);c.textAlign='start';
    }
  }
  for(const gem of map.gems) if(!current.gems.includes(gem.id)&&visibleMark(gem)&&inSurvey(gem)) {
    const [x,y]=transform(gem);c.fillStyle='#84e5da';c.fillRect(x-2,y-2,4,4);
  }
  for(const ping of current.pings) if(visibleMark(ping)) {
    const [x,y]=transform(ping);
    mapSymbol(c,x,y,mini?5:8,PING_STYLE[ping.kind][1],'ring');
  }
  if(waypoint&&visibleMark(waypoint)) {
    const [x,y]=transform(waypoint);
    mapSymbol(c,x,y,mini?4:7,'#9edefd','diamond');
  }
  for (const hero of current.heroes) {
    if(!visibleMark(hero)) continue;
    const [x,y]=transform(hero);c.fillStyle=HEROES[hero.kind].color;
    c.beginPath();c.arc(x,y,hero.kind===localHero?(mini?3.5:5):(mini?2.2:3),0,PI*2);c.fill();
    if(rescueInfo(hero)) mapSymbol(c,x,y,mini?4:7,'#ffc391','ring');
  }
}

function mapSymbol(c,x,y,size,color,shape) {
  c.beginPath();c.strokeStyle=color;c.lineWidth=1.6;
  if(shape==='diamond') {c.moveTo(x,y-size);c.lineTo(x+size,y);c.lineTo(x,y+size);c.lineTo(x-size,y);c.closePath();}
  else c.arc(x,y,size,0,PI*2);
  c.stroke();
}
function markMap(event) {
  const {target}=event, projected=target.mapProjection;
  if(!projected?.points.length) return;
  const bounds=target.getBoundingClientRect(),x=event.clientX-bounds.left,y=event.clientY-bounds.top;
  let closest=null,distance=Infinity;
  for(const point of projected.points) {
    const [px,py]=projected.transform(point),d=Math.hypot(x-px,y-py);
    if(d<distance) {distance=d;closest=point;}
  }
  if(distance>Math.max(24,target.height/20)) {
    $('mapMode').textContent='Tap an explored or revealed section of the route.';
    return;
  }
  if(mapPing) {
    sendPartyPing(closest,mapPing);mapPing='';renderPanel();return;
  }
  waypoint={x:closest.x,y:closest.y,floor:mapKey};
  drawLocalMap();$('mapMode').textContent='Waypoint set.';
}

const overlayTouches=new Map();
let mapTap=0;
$('overlay').addEventListener('pointerdown',e=>{
  if (modal!=='map'||e.target.closest('button')) return;
  overlayTouches.set(e.pointerId,{at:performance.now(),x:e.clientX,y:e.clientY});
},{passive:true});
$('overlay').addEventListener('pointerup',e=>{
  const pointer=overlayTouches.get(e.pointerId);
  if (!pointer||modal!=='map') return;
  const now=performance.now();
  pointer.released=true;
  pointer.valid=now-pointer.at<290&&Math.hypot(pointer.x-e.clientX,pointer.y-e.clientY)<13;
  const pair=[...overlayTouches.values()].filter(p=>now-p.at<330);
  if (pair.length>=2&&pair.every(p=>p.released)) {
    if (pair.every(p=>p.valid) && Math.abs(pair[0].at-pair[1].at)<110) {
      if (mapTap && now-mapTap<310) {mapTap=0;closeMap();}
      else mapTap=now;
    }
    overlayTouches.clear();
  } else if (pair.length<2) setTimeout(()=>overlayTouches.delete(e.pointerId),140);
},{passive:true});
$('overlay').addEventListener('pointercancel',e=>overlayTouches.delete(e.pointerId),{passive:true});

document.addEventListener('click',e=>{
  if(modal==='map'&&e.target.id==='insideMap') {markMap(e);return;}
  const button=e.target.closest('button');
  if (!button || button.disabled) return;
  const d=button.dataset;
  if (zoneEditor.open) {
    if (d.action==='zones-reset') zoneEditor.reset();
    if (d.action==='zones-save'||d.action==='zones-cancel') zoneEditor.finish(d.action==='zones-save');
    return;
  }
  if (d.open) {
    if(d.open==='new') draftTitle='';
    audio.unlock();
    if(d.open==='inventory') openGear();
    setModal(d.open);return;
  }
  if (d.choose!==undefined || d.difficulty || d.lobbyDifficulty) {
    if (d.choose!==undefined) {
      prefs.hero=+d.choose;
      if (lobby.phase==='lobby') {
        if (lobby.isHost) choicesByPlayer.set(lobby.localId,prefs.hero);
        else multiplayer.send({kind:'preference',hero:prefs.hero});
      }
    }
    if (d.difficulty) prefs.difficulty=d.difficulty;
    if (d.lobbyDifficulty) multiplayer.setSettings({difficulty:d.lobbyDifficulty,resume:false});
    put('settings',prefs);renderPanel();return;
  }
  if(modal==='bindings'&&combatEditor.click(d)) return;
  if(d.exportSave&&modal==='saves') {downloadExpedition(d.exportSave);return;}
  if(d.saveSlot&&['saves','host-start'].includes(modal)) {
    const record=readExpedition(d.saveSlot);
    if(record) {
      if(modal==='host-start') launchCoop(record);
      else startSolo(record.checkpoint.difficulty,record.hero,true,record);
    }
    return;
  }
  if(modal==='desktop') {
    if(d.desktopHero!==undefined) {desktopHero=+d.desktopHero;desktopTarget=null;renderPanel();return;}
    if(d.desktopTarget) {openDesktopAssignment(d.desktopTarget);return;}
    if(validDesktopSource(d.desktopRemove)) {prefs.desktop[desktopHero][d.desktopRemove]=null;put('settings',prefs);renderPanel();return;}
  }

  if(d.ultimateBuy!==undefined&&modal==='shop'&&current) {
    command({type:'ultimate-upgrade',hero:+d.ultimateBuy,expected:+d.expected});return;
  }
  if(d.tierPreview!==undefined&&current) {
    const kind=+d.tierHero,slot=+d.tierPreview;
    if(HEROES[kind]?.skills[slot]) {tierPreview={hero:kind,slot};setModal('tiers',true,modal);}
    return;
  }
  if(d.rematch!==undefined&&modal==='rematches') {startBossRematch(+d.rematch);return;}
  if(d.mapPing&&modal==='map'&&networked) {
    mapPing=mapPing===d.mapPing?'':d.mapPing;renderPanel();
    if(mapPing) $('mapMode').textContent='Tap a room to send a '+PING_STYLE[mapPing][0].toLowerCase()+' ping.';
    return;
  }
  if (d.world!==undefined) {worldPick=+d.world;drawWorld();return;}
  if(d.heroSwitch!==undefined&&current&&!modal) {
    const id=+d.heroSwitch;
    portraitPress('hud',id,double=>{
      if(double&&current&&!modal) {openGear(id,'character');setModal('inventory');}
      else if(context()&&!current.heroes[id].owner&&current.heroes[id].status==='up') command({type:'switch',hero:id});
    });
    return;
  }
  if (d.shophero!==undefined&&modal==='shop') {
    shopTab=+d.shophero;shopQuote=null;if(shopTab===5) openGear();renderPanel();return;
  }
  if(d.cartStep!==undefined&&modal==='shop'&&shopTab===4&&!pendingCart) {
    const i=+d.material, n=+d.cartStep;
    if([0,1,2,3,4].includes(i)&&[-1,0,1,10,50].includes(n)) cart[i]=n?clamp(cart[i]+n,0,9999):0;
    renderPanel();return;
  }
  if (d.upgrade!==undefined&&modal==='shop'&&shopTab<4) {
    shopQuote={kind:'upgrade',id:+d.upgrade};
    renderPanel();return;
  }
  if(d.itemMove&&context()) {command({type:'itemCast',move:d.itemMove});return;}
  if(gearActive()&&d.inventoryhero!==undefined) {
    const id=+d.inventoryhero;
    portraitPress('inventory',id,double=>{
      if(!gearActive()) return;
      gearUI.query.hero=id;
      if(double) gearUI.tab='character';
      gearQuery();renderPanel();
    });
    return;
  }
  if(gearActive()&&d.gearTab) {gearUI.tab=d.gearTab;renderPanel();return;}
  if(gearActive()&&d.gearGroup) {
    const id=d.gearGroup,last=gearUI.filterTap;
    gearUI.query.filters=id==='all'?Object.keys(GEAR_FILTERS):
      last===id?[id]:toggleGearFilter(gearUI.query.filters,id);
    gearUI.filterTap=last===id||id==='all'?null:id;
    gearUI.query.page=0;gearQuery();renderPanel();return;
  }
  if(gearActive()&&d.quickEquip!==undefined) {gearAction({id:+d.quickEquip,op:'equip'});renderPanel();return;}
  if(gearActive()&&d.favourites!==undefined) {
    gearUI.query.favorites=!gearUI.query.favorites;gearUI.query.page=0;gearQuery();renderPanel();return;
  }
  if(gearActive()&&d.inventoryPage!==undefined) {gearUI.query.page=gearUI.page.page+ +d.inventoryPage;gearQuery();renderPanel();return;}
  if(gearActive()&&d.item!==undefined) {
    const id=+d.item;
    const item=gearUI.page.items.find(i=>i.id===id)||Object.values(gearUI.page.equipped).find(i=>i?.id===id);
    if(item) {
      if(RUNE_TYPES[item.type]) gearUI.query.rune=gearUI.query.rune===id?null:id;
      else gearUI.query.gear=id;
      gearQuery();renderPanel();
    }
    return;
  }
  if(gearActive()&&d.gearOp) {
    const op=d.gearOp;
    gearAction({op,id:+d.gearId,slot:d.slot,rune:+d.rune,to:+d.to,expected:+d.expected,value:d.favValue==='true'});
    renderPanel();return;
  }
  const action=d.action;
  if (!action) return;
  audio.unlock();
  if (action==='zones'&&modal==='settings') {input.reset();zoneEditor.start();return;}
  if (action==='hud-layout'&&modal==='settings') {
    hudDraft=cleanHudLayout(prefs.hudLayout);
    hudOrientation=zoneMode({width:window.innerWidth,height:window.innerHeight});
    setModal('hud-layout',true,'settings');return;
  }
  if (action==='hud-reset'&&modal==='hud-layout') {
    hudDraft[hudOrientation]={};
    renderPanel();return;
  }
  if (action==='hud-save'&&modal==='hud-layout') {
    prefs.hudLayout=cleanHudLayout(hudDraft);
    put('settings',prefs);hudLayout.paint(prefs.hudLayout);dismissPanel();return;
  }
  if(action==='bindings'&&modal==='settings') {openCombatEditor(current?localHero:prefs.hero,'settings');return;}
  if(action==='bindings-save'&&modal==='bindings') {
    const {profiles,timing,showTouch,...settings}=combatEditor.settings;
    prefs.combatProfiles=profiles.map((profile,kind)=>cleanCombatProfile(profile,null,kind));
    prefs.combatTiming=sanitizeControlTiming(timing);
    Object.assign(prefs,settings);
    put('settings',prefs);input.reset();combatHud.key='';dismissPanel();return;
  }
  if (action==='dev'&&prefs.dev) {
    devDraft=game&&canTuneWorld()?{...Object.fromEntries(Object.entries(devProfile).filter(([key])=>key.startsWith('touch.'))),
      ...game.tuning}:{...devProfile};
    setModal('dev',true,modal);
    return;
  }
  if (action==='dev-advanced'&&modal==='dev') {setModal('dev-advanced',true,'dev');return;}
  if ((modal==='dev'||modal==='dev-advanced')&&action==='dev-reset') {
    devDraft=canTuneWorld()?{}:Object.fromEntries(Object.entries(devProfile).filter(([key])=>!key.startsWith('touch.')));
    renderPanel();return;
  }
  if ((modal==='dev'||modal==='dev-advanced')&&action==='dev-apply') {
    devProfile=sanitizeTuning(devDraft);
    put('devTuning',devProfile);
    if (canTuneWorld()) game?.setTuning(worldProfile());
    showBanner('Dev settings applied.',1900);
    return;
  }
  if (action==='fullscreen') {
    if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
    else if (document.webkitFullscreenElement) document.webkitExitFullscreen?.();
    else fullScreen(true);
  }
  if (action==='dismiss') {
    if (modal==='victory') leaveRun();
    else dismissPanel();
  }
  if (action==='help'||action==='settings') setModal(action,true,modal==='pause'?'pause':null);
  if(action==='character-bindings'&&gearActive()) {
    openCombatEditor(gearUI.query.hero,modal);return;
  }
  if(action==='inventory'&&current){openGear();setModal('inventory',true,modal);return;}
  if(action==='import-save'&&modal==='saves') {$('saveImport').click();return;}
  if(action==='export-active-save'&&modal==='pause'&&(!networked||lobby.isHost)) {downloadExpedition(saveKey);return;}
  if(action==='desktop'&&modal==='settings') {desktopTarget=null;desktopHero=current?localHero:prefs.hero;setModal('desktop',true,'settings');return;}
  if(action==='autofire'&&current&&modal==='pause') {setModal('autofire',true,'pause');return;}
  if(action==='desktop-cancel'&&modal==='desktop') {desktopTarget=null;renderPanel();return;}
  if(action==='auto-fire'&&context()) {input.pressAuto(context());hud(performance.now());return;}
  if(action==='desktop-reset'&&modal==='desktop') {desktopTarget=null;prefs.desktop[desktopHero]={};put('settings',prefs);renderPanel();return;}
  if(action==='continue') {setModal('saves');return;}
  if(action==='new-slot') {draftTitle='';setModal('new',true,'saves');return;}
  if(action==='start') {startSolo(prefs.difficulty,prefs.hero);return;}
  if(action==='host-new'&&modal==='host-start') {launchCoop();return;}
  if(action==='host-attach'&&modal==='host-start'&&game&&!networked) {launchCoop(null,true);return;}
  if (action==='world') {fullScreen();openWorld(false,latestExpedition()?.checkpoint.dungeon??0);}
  if(action==='world-rematch'&&mode==='world') {fullScreen();startBossRematch(worldPick);return;}
  if(action==='return-rematch') {returnFromRematch();return;}
  if(action==='rematches'&&current&&!current.rematch&&(!networked||lobby.isHost)) {setModal('rematches',true,modal);return;}
  if(action==='waypoint-clear'&&modal==='map') {waypoint=null;mapPing='';renderPanel();return;}
  if (action==='world-back') {show('home');updateResume();}
  if (action==='world-enter') {
    fullScreen();
    if (worldTransition) {
      if (worldPick===worldActive) command({type:'enter',dungeon:worldPick});
    } else if (latestExpedition()) setModal('saves');
    else setModal('new');
  }
  if (action==='multiplayer'||action==='coop-config') setModal('coop-config');
  if(action==='open-playlink') {fullScreen();input.reset();setModal(null);multiplayer.open();return;}
  if (action==='quit-check') setModal('quit-check');
  if (action==='quit') leaveRun();
  if (action==='map') toggleMap();
  if (action==='interact') {fullScreen();command({type:'interact',id:d.object});}
  if(action==='purchase'&&modal==='shop'&&shopTab===4&&!pendingCart&&cart.some(Boolean)) {
    const quantities=cart.slice(),price=quantities.reduce((sum,n)=>sum+exchangePrice(n,current.dungeon,current.tuning),0);
    const receipt=localPlayer+'@'+performance.now();
    pendingCart={receipt,quantities};
    command({type:'basket',quantities,price,receipt});
    setTimeout(()=>{if(pendingCart?.receipt===receipt) {pendingCart=null;if(modal==='shop') renderPanel();}},1800);
    renderPanel();return;
  }
  if(action==='purchase'&&modal==='shop'&&shopTab<4&&shopQuote) {
    const {id}=shopQuote,rank=current.heroes[shopTab].upgrades[id];
    if(rank>=SKILL_TIERS) return;
    command({type:'upgrade',hero:shopTab,slot:id,expected:rank,price:upgradePrice(HEROES[shopTab].skills[id],rank,current.tuning)});
    if(game&&(!networked||lobby.isHost)) adopt(game.snapshot());
  }
});
document.addEventListener('input',e=>{
  const node=e.target,key=node.dataset?.pref;
  if(node.dataset?.cooldownMin!==undefined) {
    prefs.cooldownMinimum=saveNumber(+node.value,READY_FEEDBACK_MIN,30,2.5);
    view.cooldownFeedback.min=prefs.cooldownMinimum;
    $('cooldownSeconds').textContent=prefs.cooldownMinimum+' s';
    put('settings',prefs);return;
  }
  if(node.id==='saveTitle') {draftTitle=node.value.slice(0,60);return;}
  if(modal==='bindings'&&combatEditor.adjust(node)) return;
  const tune=node.dataset?.tune;
  if ((modal==='dev'||modal==='dev-advanced')&&TUNING_FIELDS.has(tune)&&!node.disabled&&(canTuneWorld()||tune.startsWith('touch.'))) {
    const updated=sanitizeTuning({[tune]:+node.value});
    if (Object.hasOwn(updated,tune)) devDraft[tune]=updated[tune];
    else delete devDraft[tune];
    node.closest('label').querySelector('output').textContent=formatTune(TUNING_FIELDS.get(tune),tuned(devDraft,tune));
    return;
  }
  if (!key||!Object.hasOwn(basePrefs,key)) return;
  prefs[key]=node.type==='checkbox'?node.checked:node.type==='range'?+node.value/100:node.value==='true';
  put('settings',prefs);
  audio.volume(prefs.music,prefs.sound,prefs.muted);
  if (key==='dev') {
    if (canTuneWorld()) game?.setTuning(worldProfile());
    renderPanel();
  }
  if(key==='cooldownFeedback') view.cooldownFeedback.enabled=prefs.cooldownFeedback;
  if(key==='desktopDock') {
    $('arenaHud').dataset.desktopDock=String(prefs.desktopDock);
    hudLayout.paint(prefs.hudLayout);
  }
  if(key==='heroLight'||key==='attackLight') view.lightSettings={hero:prefs.heroLight,attack:prefs.attackLight};
  if (key==='mirrored'||key==='guide') paintZoneGuides();
  if (key==='showDesktopGestures') {
    paintZoneGuides();
    renderPanel();
    document.querySelector('[data-pref="showDesktopGestures"]')?.focus({preventScroll:true});
  }
  if (key==='hudBG'||key==='hudOpacity') hudLayout.opacity(prefs.hudBG,prefs.hudOpacity);
});
document.addEventListener('change',e=>{
  const node=e.target,d=node.dataset;
  if(node.id==='saveImport') {
    const file=node.files[0];node.value='';importExpedition(file);return;
  }
  if (!d) return;
  if((modal==='dev'||modal==='dev-advanced')&&canTuneWorld()&&FLOOR_MECHANICS.has(d.module)) {
    if(node.checked) delete devDraft[mechanicKey(d.module)];
    else devDraft[mechanicKey(d.module)]=0;
    return;
  }
  if(modal==='map'&&d.mapHero!==undefined) {mapHeroView=node.value;drawLocalMap();return;}
  if(modal==='autofire'&&d.liveAuto!==undefined) {
    const power=parsePower(d.liveAuto);
    if(validPower(power)) input.setAutoPower(localHero,power,node.checked);
    return;
  }
  if(modal==='desktop') {
    if(d.desktopMouse!==undefined) {assignDesktopSource(node.value);return;}
    if(d.desktopExtra!==undefined) {openDesktopAssignment(node.value);return;}
    if(d.desktopAuto!==undefined) {
      const power=parsePower(d.desktopAuto);
      if(validPower(power)) input.setAutoPower(desktopHero,power,node.checked);
      return;
    }
    if(validDesktopSource(d.desktopMode)&&REPEAT_MODES.includes(node.value)) {
      const binding=desktopAssignments(prefs.combatProfiles[desktopHero],prefs.desktop[desktopHero])[d.desktopMode];
      if(binding) {prefs.desktop[desktopHero][d.desktopMode]={...binding,mode:node.value};put('settings',prefs);}
      return;
    }
  }
  if(d.gearLock!==undefined&&networked&&lobby.isHost) {command({type:'gear-lock',value:node.checked});return;}
  if(gearActive()&&['search','filter','sort'].includes(d.gearFilter)) {
    gearUI.query[d.gearFilter]=node.value;gearUI.query.page=0;gearQuery();renderPanel();return;
  }
  if (modal==='hud-layout') {
    if (d.hudOrientation!==undefined&&ZONE_MODES.includes(node.value)) {hudOrientation=node.value;renderPanel();}
    if (d.hudFocus!==undefined&&node.value) hudLayout.focus(node.value);
  }
  if(modal==='bindings') combatEditor.change(node);
});
document.addEventListener('fullscreenchange',()=>{
  const active=!!document.fullscreenElement;
  for (const button of document.querySelectorAll('[data-action="fullscreen"]')) {
    if (button.closest('.hud-tools')) {
      button.title=active?'Exit full screen':'Full screen';
      button.setAttribute('aria-label',active?'Exit full screen':'Full screen');
    } else button.textContent=active?'Exit full screen':'Full screen';
  }
});

let hoverPoint=null, nextInspect=0;
const dungeonCanvas=$('dungeon'), hoverInfo=$('hoverInfo');
dungeonCanvas.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse') {hoverPoint={x:e.clientX,y:e.clientY};nextInspect=0;}
}, {passive:true});
dungeonCanvas.addEventListener('pointerleave',()=>{
  hoverPoint=null;hoverInfo.hidden=true;
}, {passive:true});
function paintInspect(now) {
  if(!hoverPoint||!context()) {hoverInfo.hidden=true;return;}
  if(now<nextInspect) return;
  nextInspect=now+85;
  const {x,y}=hoverPoint;
  const hit=view.inspectAt(x,y,current,map);
  hoverInfo.hidden=!hit;
  if(!hit) return;
  const label=hoverInfo.querySelector('strong'),detail=hoverInfo.querySelector('small');
  if(label.textContent!==hit.name) label.textContent=hit.name;
  if(detail.textContent!==hit.description) detail.textContent=hit.description;
  detail.hidden=!hit.description;
  const left=x+15+hoverInfo.offsetWidth>view.w?Math.max(4,x-hoverInfo.offsetWidth-10):x+15;
  const top=y+17+hoverInfo.offsetHeight>view.h?Math.max(4,y-hoverInfo.offsetHeight-10):y+17;
  hoverInfo.style.transform='translate('+left+'px,'+top+'px)';
}

let accumulator=0;
function frame(now) {
  const dt=clamp((now-lastFrame)/1000,0.001,0.06);
  lastFrame=now;
  if (!$('banner').hidden&&now>bannerUntil) $('banner').hidden=true;
  if (now>toastUntil) $('toast').classList.remove('visible');
  if (game && (!networked || lobby.isHost)) {
    const held=networked&&lobby.handoffPending;
    const paused=!networked&&!!(modal||zoneEditor.open||lobby.isOpen||mode!=='arena');
    if (!held&&!paused) {
      accumulator+=dt;
      while (accumulator>=0.025) { game.step(0.025);accumulator-=0.025; }
    } else accumulator=0;
    if (now>=nextHud) {
      nextHud=now+46;
      adopt(game.snapshot());
    }
    if (networked&&now>=nextSnapshot&&!held) {
      nextSnapshot=now+88;sendSnapshot();
    }
  } else if (networked&&!current&&lobby.phase==='game'&&now>nextPing) {
    multiplayer.send({kind:'sync'});nextPing=now+850;
  }
  if (mode==='world'&&worldTransition&&current && now>=nextFocusTry) {
    nextFocusTry=now+600;drawWorld();
  }
  if (mode==='arena'&&current&&map) {
    input.tick(now);
    if (!modal||networked||modal==='victory'||modal==='rematch-result') {
      const drift=current.scene==='play'?clamp((now-lastProjection)/1000,0,networked&&!lobby.isHost?0.105:0.044):0;
      view.worldView({...current,t:current.t+drift,waypoint},map,localHero,input.preview,dt);
    }
    if (now-(hud.last||0)>105) {hud.last=now;hud(now);if(modal==='map'&&networked) drawLocalMap();}
  }
  paintInspect(now);
  $('damageFlash').style.opacity=networked?Math.max(0,(damageUntil-now)/390)*.62:0;
  bindingTester?.tick(now);
  const mood=modal==='shop'?'shop':current?.scene==='recover'?'recover':
    current?.scene==='win'||current?.rematch?.outcome==='victory'||worldTransition&&mode==='world'?'victory':mode==='arena'&&current?current.mood:'idle';
  audio.set(mood);
  requestAnimationFrame(frame);
}
updateResume();
requestAnimationFrame(frame);
