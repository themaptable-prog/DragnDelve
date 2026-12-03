'use strict';

const $=id=>document.getElementById(id);
const basePrefs={mirrored:false,full:true,guide:false,shortcuts:false,music:0.42,sound:0.61,muted:false,hero:0,difficulty:'Easy',dev:false,
  hudBG:1,hudOpacity:1};
const STORE='dragndelve.v1.';
const get=(key,fallback=null)=>{
  try {return JSON.parse(localStorage.getItem(STORE+key)) ?? fallback;} catch {return fallback;}
};
const put=(key,value)=>{
  try {localStorage.setItem(STORE+key,JSON.stringify(value));return true;} catch {return false;}
};
function validSave(key) {
  const value=get(key);
  return isCampaign(value)?value:null;
}
const prefs={...basePrefs,...get('settings',{})};
if (![0,1,2,3].includes(prefs.hero)) prefs.hero=0;
if (!ALLOWED_DIFFICULTIES.includes(prefs.difficulty)) prefs.difficulty='Easy';
prefs.zones=sanitizeZones(prefs.zones);
prefs.hudLayout=cleanHudLayout(prefs.hudLayout);
prefs.bindings=checkBindings(prefs.bindings);
prefs.actionSlots=cleanActionSlots(prefs.actionSlots);
prefs.hudBG=Number.isFinite(prefs.hudBG)?clamp(prefs.hudBG,0,1):1;
prefs.hudOpacity=Number.isFinite(prefs.hudOpacity)?clamp(prefs.hudOpacity,0.25,1):1;
let devProfile=sanitizeTuning(get('devTuning')),devDraft={};
const touchProfile=()=>prefs.dev?devProfile:null;
const worldProfile=()=>prefs.dev?Object.fromEntries(Object.entries(devProfile).filter(([key])=>!key.startsWith('touch.'))):{};

const view=new DungeonView($('dungeon'));
const hudLayout=new DelveHud($('arenaHud'));
hudLayout.opacity(prefs.hudBG,prefs.hudOpacity);
const audio=new DelveAudio();
audio.volume(prefs.music,prefs.sound,prefs.muted);

let game=null, current=null, map=null, modal=null, lobby=null, mode='home', networked=false;
let saveKey='solo', session=null, localPlayer='solo', mapKey='', bannerUntil=0, toastUntil=0, partyUntil=0;
let lastEvent=0, sceneKey='', localHero=0, resumePrepped=null, initialRequest=false, lastFrame=performance.now();
let shopTab=0,cart=[0,0,0,0,0],pendingCart=null, shopQuote=null, shopKey='', worldPick=0, worldKey='', worldActive=0, worldTransition=false, armedSlot=null;
const gearUI={query:{},page:null,request:0,revision:-1,tab:'inventory',assign:null,portrait:null,filterTap:null};
let miniVisible=false, menuTrail=[];
let hudDraft=null,hudOrientation='portrait',bindingDraft=null,bindingHero=0,bindingTester=null;
const choicesByPlayer=new Map();
const playerRates=new Map();
let nextSnapshot=0, nextHud=0, nextPing=0, nextFocusTry=0, lastProjection=0;

const input=new DelveInput($('dungeon'),view,{
  context:()=>context(),
  send:command,
  mirrored:()=>prefs.mirrored,
  zones:()=>prefs.zones,
  bindings:kind=>{
    const hero=current?.heroes[kind];
    return hero?Object.fromEntries(Object.entries(prefs.bindings[kind]).filter(([,id])=>availableActions(hero).includes(id))):prefs.bindings[kind];
  },
  touchTuning:touchProfile,
  unlock:()=>audio.unlock(),
  map:()=>toggleMap(),
  inventory:()=>{if(context()) {openGear();setModal('inventory');}},
  itemMove:point=>{const hero=current?.heroes[localHero],move=hero?.kit.moves[0];if(move) command({type:'itemCast',move,...point});},
  party:()=>showParty(),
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
const zoneEditor=new ZoneEditor($('zoneEditor'),{
  read:()=>prefs.zones,
  mirrored:()=>prefs.mirrored,
  commit:layout=>{prefs.zones=layout;put('settings',prefs);paintZoneGuides();},
  closed:()=>$('panelBody').querySelector('[data-action="zones"]')?.focus({preventScroll:true})
});

const multiplayer=PlayLink.create({
  mount:$('playlinkMount'),gameId:'dragndelve',gameVersion:'1.5.0',maxPlayers:4,minPlayers:1,
  initialSettings:{difficulty:prefs.difficulty,resume:false},
  validateSettings:s=>!!s&&ALLOWED_DIFFICULTIES.includes(s.difficulty)&&typeof s.resume==='boolean',
  captureState:()=>game?.transfer(),
  validateHandoffState:p=>isCampaign(p?.data)&&isCampaign(p?.saved)&&Number.isFinite(p.t)&&p.seats&&p.heroes?.length===4&&p.map?.length===3
});
lobby=multiplayer.getState();
multiplayer.on('state',s=>{
  const before=lobby;
  lobby=s;
  if (s.localId && (before.localId!==s.localId || before.phase!==s.phase) && s.phase==='lobby') {
    if (s.isHost) choicesByPlayer.set(s.localId,prefs.hero);
    else multiplayer.send({kind:'preference',hero:prefs.hero});
  }
  if (s.phase==='lobby'&&s.isHost&&validSave('coop')&&before.phase!=='lobby'&&s.directorId===s.localId) {
    multiplayer.setSettings({difficulty:validSave('coop').difficulty,resume:true});
  }
  if (networked && game && s.phase==='game' && s.isHost) {
    const available=s.players.map(p=>p.id).filter(id=>!s.recovering.includes(id));
    const signature=available.sort().join('|');
    if (signature!==game.onlineSignature) {
      game.onlineSignature=signature;
      game.setOnline(available);
    }
  }
  if (modal==='coop-config'&&s.phase==='lobby') renderPanel();
});
multiplayer.on('start-request',()=>{
  if (!lobby.isHost || lobby.phase!=='lobby') return;
  const roster=lobby.players.map(p=>p.id);
  const used=new Set();
  const seats=Object.fromEntries(roster.map(id=>{
    const preferred=id===lobby.localId?prefs.hero:choicesByPlayer.get(id);
    const kind=[preferred,0,1,2,3].find(v=>Number.isInteger(v)&&!used.has(v));
    used.add(kind);
    return [id,kind];
  }));
  saveKey='coop';
  const from=lobby.settings?.resume ? validSave(saveKey) : null;
  const save=from || newCampaign(lobby.settings?.difficulty||prefs.difficulty);
  resumePrepped={save,seats,make:!from};
  multiplayer.startGame({seats,dungeon:save.dungeon,level:save.level,difficulty:save.difficulty});
});
multiplayer.on('game-start',({id,data,resuming})=>{
  if (!data?.seats || !lobby.localId) return;
  networked=true; session=id; localPlayer=lobby.localId;
  multiplayer.close();
  if (lobby.isHost && resumePrepped) {
    const {save,seats,make}=resumePrepped;resumePrepped=null;
    begin(save,seats,make);return;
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
    saveKey='handoff';put(saveKey,game.saved);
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

function context() {
  if (!current || mode!=='arena' || modal || zoneEditor.open || lobby.handoffPending&&networked || current.scene!=='play') return null;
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
    save:value=>{if (!put(saveKey,value)) showBanner('This browser could not save the checkpoint.',4500);},
    controller:()=>networked?(lobby.controllerId||lobby.hostId):localPlayer,
    host:()=>networked?lobby.hostId:localPlayer,
  };
}
function begin(save,seats,make=false) {
  current=null;map=null;mapKey='';sceneKey='';lastEvent=0;nextSnapshot=0;lastProjection=0;
  miniVisible=false;input.reset(false);setModal(null,false);show('arena');
  game=new Expedition({...save,tuning:worldProfile()},seats,hooks());
  if (make) game.checkpoint(game.spawn,true);
  if (save.complete) game.scene='win';
  adopt(game.snapshot());
  if (networked) sendSnapshot();
}
function startSolo(difficulty,hero,resume=false) {
  networked=false;localPlayer='solo';session=null;saveKey='solo';
  audio.unlock();fullScreen();
  const existing=resume?validSave('solo'):null;
  if (resume&&!existing) return;
  begin(existing||newCampaign(difficulty),{solo:hero},!existing);
}
function goHome() {
  input.reset(false);networked=false;session=null;game=null;current=null;map=null;mapKey='';sceneKey='';localPlayer='solo';
  lastEvent=0;miniVisible=false;setModal(null,false);show('home');updateResume();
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
  const save=validSave('solo');
  $('resume').disabled=!save;
  $('resumeDetail').textContent=save?(save.complete?'Expedition won':DUNGEONS[save.dungeon].levels[save.level][0]):'';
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
  const mapIdentity=nextMap+':'+state.density+':'+state.seed;
  if (mapIdentity!==mapKey) {
    map=makeDungeon(state.dungeon,state.level,state.density,state.seed);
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
    input.clearAbility();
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
    } else if (state.scene==='recover') {
      input.reset(false);setModal(null,false);show('arena');
      $('veilTop').textContent=DUNGEONS[state.dungeon].name;
      $('veilText').textContent=state.prompt||map.name;$('veil').hidden=false;
    } else if (state.scene==='play') {
      if (mode!=='arena') show('arena');
      $('veil').hidden=true;
    }
  }
  if (state.scene==='play' && state.shops[localPlayer] && modal!=='shop' && !(modal==='bindings'&&menuTrail.includes('shop'))) {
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
  if (was==='map'&&name!==was) {overlayTouches.clear();mapTap=0;}
  if (was==='bindings'&&name!==was) {bindingTester=null;bindingDraft=null;}
  if (was==='hud-layout'&&name!==was) hudDraft=null;
  modal=name;
  if (back&&was===back) menuTrail.push(back);
  else menuTrail=[];
  if (was==='shop'&&name!==was&&!(name==='bindings'&&back==='shop')) {command({type:'unshop'});pendingCart=null;}
  $('overlay').hidden=!name;
  if (name) {
    renderPanel();
    if (name!==was) $('panelBody').scrollTop=0;
  }
}
function toggleMap() {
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
  if (menuTrail.length) {
    const back=menuTrail.at(-1), trail=menuTrail.slice(0,-1);
    setModal(back);menuTrail=trail;return;
  }
  setModal(null);
  if (mode==='arena') $('dungeon').focus({preventScroll:true});
}
function escapeGame() {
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
  const save=validSave('solo');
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
  const visible=prefs.guide&&mode==='arena'&&current?.scene==='play';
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
  const skills=$('skillsHud');
  if (skills.dataset.kind!==String(hero.kind)) {
    skills.dataset.kind=hero.kind;
    skills.innerHTML=HEROES[hero.kind].skills.map((s,i)=>'<button tabindex="-1" class="skill-icon" data-skill="'+i+'" style="--skill:'+hpColor(hero)+
      '"><em>'+s.symbol+'</em><b>'+s.name+'</b><small></small><i></i></button>').join('');
    for (const btn of skills.children) {
      btn.addEventListener('pointerdown',e=>input.buttonDown(e,+btn.dataset.skill));
      for (const event of ['pointerup','pointercancel','lostpointercapture']) btn.addEventListener(event,e=>input.buttonUp(e));
    }
  }
  skills.classList.toggle('shortcuts',prefs.shortcuts);
  HEROES[hero.kind].skills.forEach((info,i)=>{
    const btn=skills.children[i];
    const available=Math.max(0,hero.cds[i]-current.t,hero.global-current.t);
    const tier=hero.upgrades[i];
    const active=hero.channel?.slot===i;
    btn.classList.toggle('armed',armedSlot===i||active);
    btn.classList.toggle('waiting',available>0&&!active);
    const gesture=labelsForAbility(prefs.bindings[hero.kind],i);
    btn.title=gesture;
    btn.querySelector('small').textContent=active?'Active':available>0?available.toFixed(1)+'s':(tier?'Tier '+tier+' · ':'')+gesture;
    btn.style.setProperty('--ready',active?1:1-Math.min(1,available/skillStats(hero,i,current.tuning).cd));
  });
  const obj=current.scene==='play'&&hero.status==='up'&&!modal?map.objects.filter(o=>o.type!=='secret').map(o=>[o,interactionPoint(map,o,hero)])
    .filter(([o,point])=>!current.opened.includes(o.id)&&distance(hero,point)<=tuned(current.tuning,'party.reach')&&
      traceLine(hero,point,(x,y)=>realmPoint(map,x,y,current.gates,current.opened,o.type==='door'?o.id:undefined,current.traps)).clear)
    .sort((a,b)=>distance(hero,a[1])-distance(hero,b[1]))[0]?.[0]:null;
  $('objectHint').hidden=!obj;
  if (obj) $('objectHint').textContent=obj.type==='door'?(current.keys.includes(obj.key)?'Unlock iron door · Tap / E':'Locked iron door · Find the keykeeper'):obj.name+' · Tap / E';
  $('aimHint').hidden=armedSlot===null||modal||current.scene!=='play';
  if (!$('aimHint').hidden) {
    const s=actionInfo(hero,armedSlot,current.tuning);
    if(s) $('aimHint').textContent=s.name+(s.mode==='beam'?' · Aim and hold':s.mode==='disrupt'?' · Tap to cast':' · Aim and release');
  }
  const itemMoves=$('itemMoves'), slots=characterActions(hero,prefs.actionSlots);
  const available=availableActions(hero);
  const wait=id=>Math.ceil(Math.max(0,(itemAction(id)?hero.itemCD[itemAction(id)]||0:hero.cds[id]||0)-current.t));
  const moveKey=hero.kind+':'+slots.map(id=>available.includes(id)?id+':'+wait(id):'').join(',');
  if(itemMoves.dataset.moves!==moveKey) {
    itemMoves.dataset.moves=moveKey;
    itemMoves.innerHTML=slots.map((id,i)=>available.includes(id)?
      '<button data-hud-action="'+id+'" title="Slot '+(i+1)+'">'+actionInfo(hero,id,current.tuning).name+(wait(id)?' · '+wait(id)+'s':'')+'</button>':
      '<span aria-hidden="true" class="empty-hud-slot"></span>').join('');
    for(const btn of itemMoves.children) if(btn.dataset.hudAction!==undefined) {
      btn.addEventListener('pointerdown',e=>input.actionButton(e,actionId(btn.dataset.hudAction)));
      for(const event of ['pointerup','pointercancel','lostpointercapture']) btn.addEventListener(event,e=>input.buttonUp(e));
    }
  }
  const afflictions=Object.keys(hero.afflictions).filter(id=>hero.afflictions[id]>current.t);
  $('statusHud').textContent=afflictions.map(id=>AFFLICTIONS[id].label).join(' · ');
  $('statusHud').hidden=!afflictions.length;
  $('gemHud').textContent=map.gems.length?' ◆ '+current.gems.length+'/'+map.gems.length:'';
  paintZoneGuides();
  hudLayout.paint(prefs.hudLayout);
  if (networked&&lobby.handoffPending) {
    $('veil').hidden=false;$('veilTop').textContent='Co-op';$('veilText').textContent='Passing the expedition';
  } else if (current.scene==='play') $('veil').hidden=true;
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
  if (!advanced) {
    body.innerHTML='<p class="dev-note">'+note+'</p>'+density+'<div class="dev-fields">'+
      QUICK_TUNING.map(tuneSlider).join('')+'</div><div class="panel-actions">'+panelButton('Advanced Dev menu','dev-advanced')+'</div>'+footer;
    return;
  }
  const family=fields=>{
    const prefix=fields[0][0].split('.')[0];
    return ({hero:'Heroes and abilities',species:'Monster types',attack:'Monster attacks'})[prefix]||'Game rules and controls';
  };
  const visible=TUNING_GROUPS.filter(([,fields])=>canTuneWorld()||fields[0][0].startsWith('touch.'));
  const families=[...new Set(visible.map(([,fields])=>family(fields)))];
  body.innerHTML='<p class="dev-note">'+note+'</p>'+density+families.map(name=>
    '<h3>'+name+'</h3>'+visible.filter(([,fields])=>family(fields)===name).map(([group,fields])=>
      '<details class="dev-group"><summary>'+group+'</summary><div class="dev-fields">'+
      fields.map(([id])=>tuneSlider(id)).join('')+'</div></details>').join('')
  ).join('')+footer;
}

function renderHudEditor(body) {
  body.innerHTML='<p>Drag a group to move it. Choose a group below if it overlaps another one.</p>'+
    '<label class="panel-select">Orientation <select data-hud-orientation><option value="portrait" '+(hudOrientation==='portrait'?'selected':'')+
    '>Portrait</option><option value="landscape" '+(hudOrientation==='landscape'?'selected':'')+'>Landscape</option></select></label>'+
    '<label class="panel-select">Select group <select data-hud-focus><option value="">Choose a group</option>'+
    HUD_GROUPS.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+
    '<div id="hudPreview" class="hud-preview" data-layout="'+hudOrientation+'"><canvas aria-hidden="true"></canvas>'+
    HUD_GROUPS.map(([id,label])=>'<button class="hud-edit-card" data-hud-group="'+id+'">'+label+'</button>').join('')+'</div>'+
    '<div class="dev-footer">'+panelButton('Reset this orientation','hud-reset')+panelButton('Save layout','hud-save','primary')+'</div>';
  const stage=$('hudPreview');
  if (stage&&hudDraft) hudLayout.preview(stage,$('dungeon'),hudOrientation,hudDraft);
}

function bindingValidation() {
  return validateBindings(bindingDraft?.[bindingHero]);
}
function invalidBindingHeroes() {
  return HEROES.filter((_,i)=>validateBindings(bindingDraft?.[i]).length>0);
}
function refreshBindings() {
  const errors=bindingValidation();
  const invalid=invalidBindingHeroes();
  $('bindingStatus').textContent=errors.length?errors.join(' '):invalid.length?
    'Fix the bindings for '+invalid.map(h=>h.name).join(', ')+' before saving.':'All three abilities have a valid gesture.';
  $('bindingStatus').classList.toggle('gesture-error',invalid.length>0);
  $('saveBindings').disabled=invalid.length>0;
  const pad=$('bindingTest');
  pad.textContent=errors.length?'Resolve the binding conflicts to test.':'Try a gesture here';
  bindingTester?.reset(false);
}
function renderBindings(body) {
  const profile=bindingDraft[bindingHero],hero=HEROES[bindingHero];
  const equipped=current?.heroes[bindingHero]||{kind:bindingHero,upgrades:[0,0,0]};
  const choices=availableActions(equipped);
  const nameFor=id=>actionInfo(equipped,id,current?.tuning)?.name||'Unavailable ability';
  const skills=hero.skills.map(s=>s.name);
  const option=(value,label,selected)=>'<option value="'+value+'"'+(selected?' selected':'')+'>'+label+'</option>';
  body.innerHTML='<p>Assign gestures on the attack side. Tap waits briefly when you also assign a gesture that starts with a tap.</p>'+
    '<label class="panel-select">Hero <select data-binding-hero>'+HEROES.map((h,i)=>option(i,h.name,bindingHero===i)).join('')+'</select></label>'+
    ACTION_GESTURES.map(([key,label,description])=>'<label class="gesture-row"><span>'+label+'<small>'+description+'</small></span>'+
      '<select data-bind="'+key+'">'+option('', 'Unassigned',profile[key]===undefined)+[...new Set([...choices,profile[key]].filter(id=>id!==undefined))].map(id=>option(id,nameFor(id),profile[key]===id)).join('')+
      '</select></label>').join('')+
    '<div class="panel-actions">'+panelButton('Use tap, then hold for '+skills[2],'bindings-taphold')+'</div>'+
    '<p id="bindingStatus" role="status"></p><div id="bindingTest" class="gesture-test" aria-live="polite">Try a gesture here</div>'+
    '<div class="dev-footer">'+panelButton('Reset this hero','bindings-reset')+
    '<button id="saveBindings" class="primary" data-action="bindings-save">Save controls</button></div>';
  const pad=$('bindingTest');
  if (!pad) return;
  const sample={kind:bindingHero,x:0,y:0,angle:0,upgrades:[0,0,0]};
  bindingTester=new DelveInput(pad,{camera:{scale:1},hitAt:()=>null,screenPoint:(x,y)=>({x,y})},{
    context:()=>modal==='bindings'&&!bindingValidation().length?{kind:sample.kind,hero:sample,state:{}}:null,
    bindings:()=>bindingDraft[bindingHero],touchTuning:touchProfile,zoneFor:()=>'action',unlock:()=>{},
    send:message=>{
      if (message.type==='cast'||message.type==='itemCast') pad.textContent=(message.channel?'Channeling ':'Cast ')+nameFor(message.move?'item:'+message.move:message.slot);
      if (message.type==='end') pad.textContent='Released '+nameFor(message.slot);
    },
    arm:(active,slot)=>{if(active) pad.textContent='Aiming '+nameFor(slot);},
    preview:slot=>{pad.textContent='Aiming '+nameFor(slot);}
  },{listenWindow:false});
  refreshBindings();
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
  gearUI.tab=tab;gearUI.assign=null;gearUI.filterTap=null;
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
  const available=availableActions(hero), bound=characterActions(hero,prefs.actionSlots);
  const occupied=bound.map((id,i)=>{
    const ready=available.includes(id), name=ready?actionInfo(hero,id,tuning).name:'Empty';
    return '<div class="action-slot"><button data-action-slot="'+i+'" '+(!ready?'class="empty"':'')+
      ' aria-label="Action '+(i+1)+', '+name+'">'+(i+1)+' · '+name+'</button>'+
      (id!==null?'<button data-clear-action="'+i+'" aria-label="Clear action '+(i+1)+'">×</button>':'')+'</div>';
  }).join('');
  const sources=available.map(id=>{
    const info=actionInfo(hero,id,tuning), gestures=labelsForAbility(prefs.bindings[k],id);
    return '<div class="ability-allocation"><button data-drag-action="'+id+'" aria-pressed="'+(gearUI.assign===id)+'"><b>'+info.name+
      '</b><small>'+gestures+'</small></button><label><span>HUD slot</span><select data-allocate-action="'+id+'" aria-label="Allocate '+info.name+'">'+
      '<option value="">None</option>'+Array.from({length:ACTION_SLOTS},(_,i)=>'<option value="'+i+'" '+(bound[i]===id?'selected':'')+
      '>Slot '+(i+1)+'</option>').join('')+'</select></label></div>';
  }).join('');
  return summary+gear+'<h3>Actions</h3><p>Drag an action into a HUD slot, or choose its slot from the list.</p>'+
    '<div class="action-slots">'+occupied+'</div><div class="ability-list">'+sources+'</div>'+
    '<div class="panel-actions">'+panelButton('Edit attack gestures','character-bindings')+panelButton('Reset HUD actions','action-reset')+'</div>';
}
function allocateAction(id,index) {
  const hero=current?.heroes[gearUI.query.hero];
  if(!hero||id!==null&&!availableActions(hero).includes(id)) return;
  const layout=characterActions(hero,prefs.actionSlots);
  prefs.actionSlots[hero.kind]=assignAction(layout,id,index);
  gearUI.assign=null;
  put('settings',prefs);renderPanel();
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
      '<button data-gear-group="all">All</button></div>';
  const nav='<div class="gear-actions"><button data-inventory-page="-1" '+(page.page===0?'disabled':'')+'>Previous</button>'+
    '<button data-inventory-page="1" '+(page.page+1===page.pages?'disabled':'')+'>Next</button><small>Page '+(page.page+1)+' / '+page.pages+' · '+page.total+' items</small></div>';
  const canEdit=!hero.owner||hero.owner===localPlayer;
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
      '<button data-item="'+entry.id+'" class="item-line">'+gearIcon(entry.type)+'<span><b>'+gearName(entry)+'</b><small>'+label+'</small></span></button></div>';
  }).join('');
  const rune=page.rune,target=page.gear||rune;
  let detail='<p>Select an item to inspect its attributes.</p>';
  if(target) {
    const def=GEAR[target.type], summary=gearMetrics(target,q.hero), sale=itemSale(target), price=def?itemCost(target):null;
    const data=def?def[2]+' · '+summary.damage.toFixed(1)+' damage · '+summary.range.toFixed(0)+' range · '+
      Math.round(100*summary.rate)+'% attack speed · '+Math.round(100*summary.speed)+'% movement · '+summary.armor.toFixed(2)+' armour':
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
      if(forge&&!other) actions+=action((target.tier<0?'Scrap':'Sell')+' · '+sale.coins+' coins + '+sale.parts+' '+MATERIALS[sale.material],'sell','',!!target.rune);
    }
    detail='<div class="item-line">'+gearIcon(target.type)+'<b>'+gearName(target)+'</b></div><p>Tier '+target.tier+
      ' · '+data+(ownerName(target)?' · Worn by '+ownerName(target):'')+'</p>'+
      (def?.[9]?'<p>'+ITEM_MOVES[def[9]][0]+' · '+ITEM_MOVES[def[9]][2]+'</p>':'')+
      (target.rune?'<p>Socketed '+gearName(target.rune)+'</p>':rune?'<p>Selected '+gearName(rune)+'</p>':'')+
      (locked?'<p>The host protects equipped items.</p>':!canEdit?'<p>This player manages their own equipment.</p>':'')+
      '<div class="gear-actions">'+actions+'</div>';
  }
  return head+controls+'<div class="gear-detail fixed-item-detail">'+detail+'</div><div class="shared-item-list">'+
    (list||'<p>No items match this filter.</p>')+'</div>'+nav;
}
function heroName(kind) {return HEROES[kind].name;}

function refreshInventorySearch() {
  const search=$('gearSearch');
  if(search) search.value=gearUI.query.search;
}

function renderPanel() {
  const title=$('panelTitle'), body=$('panelBody');
  if (!modal) return;
  if (modal==='new') {
    title.textContent='New expedition';
    body.innerHTML='<h3>Choose a hero</h3><div class="option-grid">'+heroOptions(prefs.hero)+'</div><h3>Difficulty</h3><div class="option-grid">'+
      difficultyOptions(prefs.difficulty)+'</div><div class="panel-actions">'+panelButton('Enter the Broken Keep ↗','start','primary')+'</div>';
  } else if (modal==='overwrite') {
    title.textContent='Start a new expedition?';
    body.innerHTML='<p>This replaces the saved solo expedition at the next Waystone.</p><div class="panel-actions">'+
      panelButton('Replace solo expedition','start-confirm','danger')+panelButton('Keep my expedition','dismiss')+'</div>';
  } else if (modal==='coop-config') {
    title.textContent='Co-op expedition';
    const managed=lobby.phase==='lobby'&&lobby.directorId===lobby.localId;
    const save=validSave('coop');
    const handoff=validSave('handoff');
    body.innerHTML='<p>One player per device. CPU companions fill the remaining seats.</p><h3>Preferred hero</h3><div class="option-grid">'+heroOptions(prefs.hero)+
      '</div>'+(managed?'<h3>Host settings</h3><div class="option-grid">'+difficultyOptions(lobby.settings?.difficulty,'lobby-difficulty')+'</div>'+
      (save?'<div class="settings-list"><label>Use the host’s saved checkpoint<input type="checkbox" id="coopResume" '+(lobby.settings?.resume?'checked':'')+'></label></div>':'')+
      (handoff?'<p>A checkpoint from a handed-off co-op session is available.</p>'+panelButton('Use handed-off checkpoint','use-handoff'):''):'')+
      '<div class="panel-actions">'+panelButton(lobby.phase==='lobby'?'Return to PlayLink ↗':'Open PlayLink ↗','open-playlink','primary')+'</div>';
  } else if (modal==='settings') {
    title.textContent='Settings';
    const checked=k=>prefs[k]?'checked':'';
    body.innerHTML='<div class="settings-list">'+
      '<label>Movement side<select data-pref="mirrored"><option value="false" '+(!prefs.mirrored?'selected':'')+'>Left</option><option value="true" '+(prefs.mirrored?'selected':'')+'>Right</option></select></label>'+
      '<label>Show touch zones in play<input type="checkbox" data-pref="guide" '+checked('guide')+'></label>'+
      '<label>Tap skill icons as shortcuts<input type="checkbox" data-pref="shortcuts" '+checked('shortcuts')+'></label>'+
      '<label>HUD background opacity<input type="range" min="0" max="100" value="'+Math.round(prefs.hudBG*100)+'" data-pref="hudBG"></label>'+
      '<label>HUD content opacity<input type="range" min="25" max="100" value="'+Math.round(prefs.hudOpacity*100)+'" data-pref="hudOpacity"></label>'+
      '<label>Try full screen when entering<input type="checkbox" data-pref="full" '+checked('full')+'></label>'+
      '<label>Music<input type="range" min="0" max="100" value="'+Math.round(prefs.music*100)+'" data-pref="music" aria-label="Music volume"></label>'+
      '<label>Sound effects<input type="range" min="0" max="100" value="'+Math.round(prefs.sound*100)+'" data-pref="sound" aria-label="Sound effects volume"></label>'+
      '<label>Mute all audio<input type="checkbox" data-pref="muted" '+checked('muted')+'></label>'+
      '<label>Dev tools<input type="checkbox" data-pref="dev" '+checked('dev')+'></label></div>'+
      '<div class="panel-actions">'+panelButton('Edit touch zones','zones')+panelButton('Edit controls','bindings')+panelButton('Move HUD elements','hud-layout')+
      (prefs.dev?panelButton('Dev menu','dev'):'')+
      panelButton('Full screen','fullscreen')+'</div>';
  } else if (modal==='hud-layout') {
    title.textContent='Move HUD elements';
    renderHudEditor(body);
  } else if (modal==='bindings') {
    title.textContent='Edit controls';
    renderBindings(body);
  } else if (modal==='dev'||modal==='dev-advanced') {
    title.textContent=modal==='dev'?'Dev menu':'Advanced Dev menu';
    renderDev(body,modal==='dev-advanced');
  } else if (modal==='help') {
    title.textContent='Controls';
    body.innerHTML='<p>Start a drag in either side zone. The gesture keeps its job until you lift. Move, resize, or swap the zones in Settings.</p>'+
      '<table class="control-table"><thead><tr><th>Gesture</th><th>Movement side</th><th>Attack side</th></tr></thead><tbody>'+
      '<tr><td>Drag</td><td>Walk. Hold the offset to keep moving.</td><td>Aim and release your assigned ability.</td></tr>'+
      '<tr><td>Tap</td><td>Interact nearby.</td><td>Quick cast, or start a longer assigned gesture.</td></tr>'+
      '<tr><td>Double-tap</td><td>Cycle to the next available CPU hero.</td><td>Cast or prepare your assigned ability.</td></tr>'+
      '<tr><td>Hold still</td><td>Keep CPU followers in formation.</td><td>Use the assigned hold ability.</td></tr></tbody></table>'+
      '<p>To pick a hero, tap the movement zone, then hold the second tap. Aim up for Warrior, right for Ranger, down for Wizard, or left for Priest. Release to switch.</p>'+
      '<p>Double-tap a CPU hero and keep the second tap held to drag them. Pull beyond the formation ring to take control.</p>'+
      '<p>Plant both thumbs and swipe up to rally or down to leave followers holding their ground. Tap both for party status. Double-tap both to cycle the mini-map and full map.</p>'+
      '<h3>Keyboard and mouse</h3><p>WASD or arrow keys move. Aim with the pointer and use 1–3 or click. Hold the skill key to channel. E interacts, Q switches, R rallies, M opens the map, and F requests full screen.</p>'+
      '<div class="panel-actions">'+panelButton('Done','dismiss','primary')+'</div>';
  } else if (modal==='pause') {
    title.textContent=networked?'Expedition menu':'Expedition paused';
    body.innerHTML='<div class="panel-actions">'+panelButton('Resume','dismiss','primary')+
      panelButton('Controls','help')+panelButton('Settings','settings')+panelButton('Inventory','inventory')+panelButton(document.fullscreenElement?'Exit full screen':'Full screen','fullscreen')+
      (prefs.dev?panelButton('Dev menu','dev'):'')+
      (networked&&lobby.isHost?'<div class="settings-list"><label>Lock equipped items in co-op<input data-gear-lock type="checkbox" '+(current?.gearLocked?'checked':'')+'></label></div>':'')+
      (networked?panelButton('PlayLink lobby','open-playlink')+
      panelButton('Co-op preferences','coop-config'):'')+panelButton(networked?'Leave co-op':'Return to title','quit-check','danger')+'</div>';
  } else if (modal==='quit-check') {
    title.textContent='Leave the expedition?';
    body.innerHTML='<p>Progress since the last Waystone is discarded if you reload from that checkpoint.</p><div class="panel-actions">'+
      panelButton('Keep exploring','dismiss','primary')+panelButton(networked?'Leave co-op':'Return to title','quit','danger')+'</div>';
  } else if (modal==='map') {
    const {dungeon,level,stage}=levelDetails();
    title.textContent=level;
    body.innerHTML='<p>'+dungeon+' · Level '+(current.level+1)+' of 5 · '+stage+'</p>'+(current.chart?'<p>Solid lines are explored. Dashed lines are revealed by the wall map.</p>':'')+
      '<canvas id="insideMap" class="map-inside" aria-label="Explored rooms, branches and Waystones"></canvas>';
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
  return current?.xp+':'+current?.coins+':'+current?.materials.join(',')+':'+current?.heroes.map(h=>h.upgrades.join(',')).join(';')+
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
      return '<button class="shop-row '+(shopQuote?.kind==='upgrade'&&shopQuote.id===i?'selected':'')+'" data-upgrade="'+i+'" '+(level>=SKILL_TIERS?'disabled':'')+
        '><div><b>'+s.name+'</b><small>Tier '+level+'/'+SKILL_TIERS+'</small><em>'+s.text+(tierEffects(level+1).length?' Next tier: '+tierEffects(level+1).at(-1)+'.':'')+'</em></div><span class="price">'+
        (level>=SKILL_TIERS?'Mastered':price.xp+' XP<small>'+price.parts.map(([idx,qty])=>
          '<span class="'+(current.materials[idx]<qty?'short-stock':'')+'">'+MATERIALS[idx]+' '+current.materials[idx]+'/'+qty+'</span>').join('')+'</small>')+'</span></button>';
    }).join('');
    const chosen=shopQuote?.kind==='upgrade';
    detail=chosen?HEROES[shopTab].skills[shopQuote.id].name+' · Tier '+(shopQuote.rank+1):'Select an upgrade.';
    if (chosen) {
      const price=upgradePrice(HEROES[shopTab].skills[shopQuote.id],shopQuote.rank,current.tuning);
      payable=hero.upgrades[shopQuote.id]===shopQuote.rank&&current.xp>=price.xp&&
        price.parts.every(([id,qty])=>current.materials[id]>=qty);
    }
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
  const mini=nearby!==undefined, first=mini&&!current.chart?Math.max(0,nearby-2):0, last=mini&&!current.chart?Math.min(15,nearby+2):15;
  const used=new Set(current.explored.filter(i=>i>=first&&i<=last));
  const branches=[...map.branches,...map.secrets.filter(door=>current.opened.includes(door.id)).map(door=>({room:door.room,from:door,to:door.to}))].filter(b=>current.chart||used.has(b.room));
  const points=map.rooms.slice(first,last+1).concat(branches.map(b=>b.to));
  const xmin=Math.min(...points.map(p=>p.x))-4*TILE, xmax=Math.max(...points.map(p=>p.x))+4*TILE;
  const ymin=map.rooms[first].y-5*TILE,ymax=map.rooms[last].y+5*TILE;
  const margin=mini?7:16;
  const transform=a=>[margin+(a.x-xmin)/(xmax-xmin)*(w-margin*2),margin+(a.y-ymin)/(ymax-ymin)*(h-margin*2)];
  c.lineWidth=mini?1.3:2.2;c.strokeStyle='#87958c';
  for (let i=1;i<map.rooms.length;i++) {
    const explored=used.has(i)&&used.has(i-1);
    if ((!explored&&!current.chart)||i<=first||i>last) continue;
    c.strokeStyle=explored?'#b5c0af':'#5e685f';
    c.setLineDash(explored?[]:[4,4]);
    const from=map.rooms[i-1], to=map.rooms[i];
    const a=transform(from),b=transform(to),m=transform({x:0,y:(to.approach.middle+0.5)*TILE})[1];
    c.beginPath();c.moveTo(...a);c.lineTo(a[0],m);c.lineTo(b[0],m);c.lineTo(...b);c.stroke();
  }
  for (const branch of branches) {
    const explored=used.has(branch.room);
    c.strokeStyle=explored?'#b4a480':'#576060';
    c.setLineDash(explored?[]:[3,4]);
    c.beginPath();c.moveTo(...transform(map.rooms[branch.room]));c.lineTo(...transform(branch.from));c.lineTo(...transform(branch.to));c.stroke();
  }
  c.setLineDash([]);
  for (const room of map.rooms) if(room.i>=first&&room.i<=last&&(used.has(room.i)||current.chart)) {
    const [x,y]=transform(room),size=mini?2:4;
    if(used.has(room.i)){c.fillStyle=map.theme.trim;c.fillRect(x-size,y-size,size*2,size*2);}
    else {c.strokeStyle='#68736a';c.strokeRect(x-size,y-size,size*2,size*2);}
  }
  for (const door of map.doors) if (used.has(door.room)||used.has(door.room-1)) {
    const [x,y]=transform({x:door.x+door.w/2,y:door.y+door.h/2});
    c.fillStyle=current.opened.includes(door.id)?'#778e79':'#deba74';c.fillRect(x-3,y-1.5,6,3);
  }
  for(const gem of map.gems) if(used.has(gem.room)&&!current.gems.includes(gem.id)) {
    const [x,y]=transform(gem);c.fillStyle='#84e5da';c.fillRect(x-2,y-2,4,4);
  }
  for (const obj of map.objects) if (current.discovered.includes(obj.id)) {
    if (obj.y<ymin||obj.y>ymax) continue;
    const [x,y]=transform(obj);c.fillStyle='#89d5db';c.fillRect(x-3,y-3,6,6);
  }
  for (const hero of current.heroes) {
    if (hero.x<xmin||hero.x>xmax||hero.y<ymin||hero.y>ymax) continue;
    const [x,y]=transform(hero);c.fillStyle=HEROES[hero.kind].color;
    c.beginPath();c.arc(x,y,hero.kind===localHero?(mini?3.5:5):(mini?2.2:3),0,PI*2);c.fill();
  }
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

let actionDrag=null;
$('panelBody').addEventListener('pointerdown',e=>{
  const node=e.target.closest('[data-drag-action],[data-action-slot]');
  if(!node||!gearActive()||gearUI.tab!=='character'||e.button!==0) return;
  const id=node.dataset.dragAction!==undefined?actionId(node.dataset.dragAction):
    characterActions(current.heroes[gearUI.query.hero],prefs.actionSlots)[+node.dataset.actionSlot];
  if(id===null||id===undefined) return;
  actionDrag={id,pointer:e.pointerId,x:e.clientX,y:e.clientY};
  node.setPointerCapture?.(e.pointerId);
});
$('panelBody').addEventListener('pointerup',e=>{
  const drag=actionDrag;
  if(!drag||drag.pointer!==e.pointerId) return;
  actionDrag=null;
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<9) return;
  gearUI.ignoreDrag=performance.now()+350;
  const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-action-slot]');
  if(target) allocateAction(drag.id,+target.dataset.actionSlot);
});
$('panelBody').addEventListener('pointercancel',()=>{actionDrag=null;});

document.addEventListener('click',e=>{
  const button=e.target.closest('button');
  if (!button || button.disabled) return;
  const d=button.dataset;
  if (zoneEditor.open) {
    if (d.action==='zones-reset') zoneEditor.reset();
    if (d.action==='zones-save'||d.action==='zones-cancel') zoneEditor.finish(d.action==='zones-save');
    return;
  }
  if (d.open) {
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
    shopQuote={kind:'upgrade',id:+d.upgrade,rank:current.heroes[shopTab].upgrades[+d.upgrade]};
    renderPanel();return;
  }
  if(d.itemMove&&context()) {command({type:'itemCast',move:d.itemMove});return;}
  if(gearActive()&&d.inventoryhero!==undefined) {
    const id=+d.inventoryhero;
    portraitPress('inventory',id,double=>{
      if(!gearActive()) return;
      gearUI.query.hero=id;gearUI.assign=null;
      if(double) gearUI.tab='character';
      gearQuery();renderPanel();
    });
    return;
  }
  if(gearActive()&&d.gearTab) {gearUI.tab=d.gearTab;gearUI.assign=null;renderPanel();return;}
  if(gearActive()&&d.gearGroup) {
    const id=d.gearGroup,last=gearUI.filterTap;
    gearUI.query.filters=id==='all'?Object.keys(GEAR_FILTERS):
      last===id?[id]:toggleGearFilter(gearUI.query.filters,id);
    gearUI.filterTap=last===id||id==='all'?null:id;
    gearUI.query.page=0;gearQuery();renderPanel();return;
  }
  if(gearActive()&&d.quickEquip!==undefined) {gearAction({id:+d.quickEquip,op:'equip'});renderPanel();return;}
  if(gearActive()&&gearUI.tab==='character'&&d.dragAction!==undefined) {
    if((gearUI.ignoreDrag||0)>performance.now()) return;
    gearUI.assign=actionId(d.dragAction);renderPanel();return;
  }
  if(gearActive()&&gearUI.tab==='character'&&d.actionSlot!==undefined) {
    if(gearUI.assign!==null) allocateAction(gearUI.assign,+d.actionSlot);
    else {
      gearUI.assign=characterActions(current.heroes[gearUI.query.hero],prefs.actionSlots)[+d.actionSlot];
      renderPanel();
    }
    return;
  }
  if(gearActive()&&gearUI.tab==='character'&&d.clearAction!==undefined) {allocateAction(null,+d.clearAction);return;}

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
    gearAction({op,id:+d.gearId,slot:d.slot,rune:+d.rune,to:+d.to,expected:+d.expected});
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
  if (action==='bindings'&&modal==='settings') {
    bindingDraft=checkBindings(prefs.bindings);bindingHero=current?localHero:prefs.hero;
    setModal('bindings',true,'settings');return;
  }
  if (modal==='bindings'&&(action==='bindings-reset'||action==='bindings-taphold')) {
    if (action==='bindings-reset') bindingDraft[bindingHero]={...DEFAULT_BINDINGS};
    else {
      const profile=bindingDraft[bindingHero];
      profile.tapHold=2;
      if (profile.doubleAim===2) delete profile.doubleAim;
    }
    renderPanel();return;
  }
  if (action==='bindings-save'&&modal==='bindings'&&!invalidBindingHeroes().length) {
    prefs.bindings=checkBindings(bindingDraft);
    put('settings',prefs);input.reset();dismissPanel();return;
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
    bindingDraft=checkBindings(prefs.bindings);bindingHero=gearUI.query.hero;
    setModal('bindings',true,modal);return;
  }
  if(action==='action-reset'&&gearActive()) {
    prefs.actionSlots[gearUI.query.hero]=null;gearUI.assign=null;put('settings',prefs);renderPanel();return;
  }
  if(action==='inventory'&&current){openGear();setModal('inventory',true,modal);return;}
  if (action==='continue') startSolo(prefs.difficulty,prefs.hero,true);
  if (action==='start') {
    if (validSave('solo')) setModal('overwrite');
    else startSolo(prefs.difficulty,prefs.hero);
  }
  if (action==='start-confirm') startSolo(prefs.difficulty,prefs.hero);
  if (action==='world') {fullScreen();openWorld(false,validSave('solo')?.dungeon??0);}
  if (action==='world-back') {show('home');updateResume();}
  if (action==='world-enter') {
    fullScreen();
    if (worldTransition) {
      if (worldPick===worldActive) command({type:'enter',dungeon:worldPick});
    } else if (validSave('solo')) startSolo(prefs.difficulty,prefs.hero,true);
    else setModal('new');
  }
  if (action==='multiplayer'||action==='coop-config') setModal('coop-config');
  if (action==='open-playlink') {fullScreen();setModal(null);multiplayer.open();}
  if (action==='use-handoff') {
    const from=validSave('handoff');
    if (from) {
      put('coop',from);multiplayer.setSettings({difficulty:from.difficulty,resume:true});renderPanel();
    }
  }
  if (action==='quit-check') setModal('quit-check');
  if (action==='quit') leaveRun();
  if (action==='map') toggleMap();
  if (action==='interact') {fullScreen();command({type:'interact'});}
  if(action==='purchase'&&modal==='shop'&&shopTab===4&&!pendingCart&&cart.some(Boolean)) {
    const quantities=cart.slice(),price=quantities.reduce((sum,n)=>sum+exchangePrice(n,current.dungeon,current.tuning),0);
    const receipt=localPlayer+'@'+performance.now();
    pendingCart={receipt,quantities};
    command({type:'basket',quantities,price,receipt});
    setTimeout(()=>{if(pendingCart?.receipt===receipt) {pendingCart=null;if(modal==='shop') renderPanel();}},1800);
    renderPanel();return;
  }
  if (action==='purchase'&&modal==='shop'&&shopQuote) {
    const quote=shopQuote;shopQuote=null;
    if (quote.kind==='buy') command({type:'buy',material:quote.id,quantity:quote.quantity,
      price:exchangePrice(quote.quantity,current.dungeon,current.tuning)});
    else command({type:'upgrade',hero:shopTab,slot:quote.id,expected:quote.rank,
      price:upgradePrice(HEROES[shopTab].skills[quote.id],quote.rank,current.tuning)});
    renderPanel();
  }
});
document.addEventListener('input',e=>{
  const node=e.target,key=node.dataset?.pref;
  const tune=node.dataset?.tune;
  if ((modal==='dev'||modal==='dev-advanced')&&TUNING_FIELDS.has(tune)&&!node.disabled&&(canTuneWorld()||tune.startsWith('touch.'))) {
    const updated=sanitizeTuning({[tune]:+node.value});
    if (Object.hasOwn(updated,tune)) devDraft[tune]=updated[tune];
    else delete devDraft[tune];
    node.closest('label').querySelector('output').textContent=formatTune(TUNING_FIELDS.get(tune),tuned(devDraft,tune));
    return;
  }
  if (node.id==='coopResume'&&lobby.phase==='lobby') {
    const saved=validSave('coop');
    if (saved) multiplayer.setSettings({difficulty:node.checked?saved.difficulty:prefs.difficulty,resume:node.checked});
  }
  if (!key||!Object.hasOwn(basePrefs,key)) return;
  prefs[key]=node.type==='checkbox'?node.checked:node.type==='range'?+node.value/100:node.value==='true';
  put('settings',prefs);
  audio.volume(prefs.music,prefs.sound,prefs.muted);
  if (key==='dev') {
    if (canTuneWorld()) game?.setTuning(worldProfile());
    renderPanel();
  }
  if (key==='mirrored'||key==='guide') paintZoneGuides();
  if (key==='hudBG'||key==='hudOpacity') hudLayout.opacity(prefs.hudBG,prefs.hudOpacity);
});
document.addEventListener('change',e=>{
  const node=e.target,d=node.dataset;
  if (!d) return;
  if(d.gearLock!==undefined&&networked&&lobby.isHost) {command({type:'gear-lock',value:node.checked});return;}
  if(gearActive()&&d.allocateAction!==undefined) {
    const action=actionId(d.allocateAction);
    const slots=characterActions(current.heroes[gearUI.query.hero],prefs.actionSlots);
    const slot=node.value===''?slots.indexOf(action):+node.value;
    if(slot>=0) allocateAction(node.value===''?null:action,slot);
    return;
  }
  if(gearActive()&&['search','filter','sort'].includes(d.gearFilter)) {
    gearUI.query[d.gearFilter]=node.value;gearUI.query.page=0;gearQuery();renderPanel();return;
  }
  if (modal==='hud-layout') {
    if (d.hudOrientation!==undefined&&ZONE_MODES.includes(node.value)) {hudOrientation=node.value;renderPanel();}
    if (d.hudFocus!==undefined&&node.value) hudLayout.focus(node.value);
  }
  if (modal!=='bindings') return;
  if (d.bindingHero!==undefined&&HEROES[+node.value]) {bindingHero=+node.value;renderPanel();return;}
  if (d.bind&&ACTION_GESTURES.some(([id])=>id===d.bind)) {
    if (node.value==='') delete bindingDraft[bindingHero][d.bind];
    else if (actionId(node.value)!==null) bindingDraft[bindingHero][d.bind]=actionId(node.value);
    refreshBindings();
  }
});
document.addEventListener('fullscreenchange',()=>{
  const active=!!document.fullscreenElement;
  for (const button of document.querySelectorAll('[data-action="fullscreen"]')) {
    if (button.closest('.hud-tools')) {
      button.title=active?'Exit full screen':'Full screen (F)';
      button.setAttribute('aria-label',active?'Exit full screen':'Full screen');
    } else button.textContent=active?'Exit full screen':'Full screen';
  }
});

let accumulator=0;
function frame(now) {
  const dt=clamp((now-lastFrame)/1000,0.001,0.06);
  lastFrame=now;
  if (!$('banner').hidden&&now>bannerUntil) $('banner').hidden=true;
  if (now>toastUntil) $('toast').classList.remove('visible');
  if (game && (!networked || lobby.isHost)) {
    const held=networked&&lobby.handoffPending;
    const paused=!networked&&modal&&game.scene==='play';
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
    if (!modal||modal==='victory') {
      const drift=current.scene==='play'?clamp((now-lastProjection)/1000,0,networked&&!lobby.isHost?0.105:0.044):0;
      view.worldView({...current,t:current.t+drift},map,localHero,input.preview,dt);
    }
    if (now-(hud.last||0)>105) {hud.last=now;hud(now);}
  }
  bindingTester?.tick(now);
  const mood=modal==='shop'?'shop':current?.scene==='recover'?'recover':
    current?.scene==='win'||worldTransition&&mode==='world'?'victory':mode==='arena'&&current?current.mood:'idle';
  audio.set(mood);
  requestAnimationFrame(frame);
}
updateResume();
requestAnimationFrame(frame);
