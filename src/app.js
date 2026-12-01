'use strict';

const $=id=>document.getElementById(id);
const basePrefs={mirrored:false,zone:0.25,full:true,guide:false,shortcuts:false,music:0.42,sound:0.61,muted:false,hero:0,difficulty:'Easy'};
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
prefs.zone=Number.isFinite(prefs.zone)?clamp(prefs.zone,0.18,0.40):0.25;

const view=new DungeonView($('dungeon'));
const audio=new DelveAudio();
audio.volume(prefs.music,prefs.sound,prefs.muted);

let game=null, current=null, map=null, modal=null, lobby=null, mode='home', networked=false;
let saveKey='solo', session=null, localPlayer='solo', mapKey='', bannerUntil=0, toastUntil=0, partyUntil=0;
let lastEvent=0, sceneKey='', localHero=0, resumePrepped=null, initialRequest=false, lastFrame=performance.now();
let shopTab=0, shopQuote=null, shopKey='', worldPick=0, worldKey='', worldActive=0, worldTransition=false, armedSlot=null;
let miniVisible=false, menuBack=null;
const choicesByPlayer=new Map();
const playerRates=new Map();
let nextSnapshot=0, nextHud=0, nextPing=0, nextFocusTry=0, lastProjection=0;

const input=new DelveInput($('dungeon'),view,{
  context:()=>context(),
  send:command,
  mirrored:()=>prefs.mirrored,
  zoneSize:()=>prefs.zone,
  unlock:()=>audio.unlock(),
  map:()=>toggleMap(),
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

const multiplayer=PlayLink.create({
  mount:$('playlinkMount'),gameId:'dragndelve',gameVersion:'1.1.0',maxPlayers:4,minPlayers:1,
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
    if (data.kind==='snapshot' && data.session===session && from===lobby.hostId && data.state?.heroes?.length===4) {
      if (!current || data.state.t>=current.t || data.state.serial!==current.serial) adopt(data.state);
    }
    return;
  }
  if (!game || !Object.hasOwn(game.seats,from) || !game.online.has(from)) return;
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
  if (!current || mode!=='arena' || modal || lobby.handoffPending&&networked || current.scene!=='play') return null;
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
  };
}
function begin(save,seats,make=false) {
  current=null;map=null;mapKey='';sceneKey='';lastEvent=0;nextSnapshot=0;lastProjection=0;
  miniVisible=false;input.reset(false);setModal(null,false);show('arena');
  game=new Expedition(save,seats,hooks());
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
  if (mode==='arena') {view.resize();$('dungeon').focus({preventScroll:true});}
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
window.addEventListener('resize',()=>view.resize());
document.addEventListener('fullscreenchange',()=>view.resize());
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
  if (bytes<=47500) multiplayer.send(packet,{to,replaceable:!to});
}
function adopt(state) {
  const nextMap=state.dungeon*5+state.level;
  if (nextMap!==mapKey) {
    map=makeDungeon(state.dungeon,state.level);
    mapKey=nextMap;
  }
  const priorKind=localHero;
  current=state;
  lastProjection=performance.now();
  localHero=state.seats[localPlayer]??prefs.hero;
  if (priorKind!==localHero) {
    $('aimHint').hidden=true;armedSlot=null;
  }
  for (const e of state.events) {
    if (e.id<=lastEvent) continue;
    lastEvent=e.id;
    if (e.player&&e.player!==localPlayer) continue;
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
  if (state.scene==='play' && state.shops[localPlayer] && modal!=='shop') {
    shopQuote=null;shopTab=localHero;setModal('shop');
  }
  if (modal==='shop'&&!state.shops[localPlayer]) setModal(null,false);
  if (modal==='shop' && getShopKey()!==shopKey) renderPanel();
  if (modal==='map') drawLocalMap();
}

function setModal(name,reset=true,back=null) {
  const was=modal;
  if (reset&&(name!==was)) input.reset();
  if (was==='map'&&name!==was) {overlayTouches.clear();mapTap=0;}
  modal=name;
  menuBack=back;
  if (was==='shop'&&name!==was) command({type:'unshop'});
  $('overlay').hidden=!name;
  if (name) renderPanel();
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
  if (menuBack) {setModal(menuBack);return;}
  setModal(null);
  if (mode==='arena') $('dungeon').focus({preventScroll:true});
}
function escapeGame() {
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
  $('stageName').textContent=stage;
  drawMap($('miniCanvas'),room.i);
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
    btn.disabled=!!member.owner||member.status!=='up';
    btn.querySelector('small').textContent=member.kind===localHero?'You':member.status==='fallen'?'Fallen':member.status==='stunned'?'Stunned':
      member.owner?'Player':member.holding?'Holding':now<partyUntil?'CPU follower':'CPU';
    btn.setAttribute('aria-label',HEROES[member.kind].name+' '+Math.ceil(member.hp)+' health'+(!btn.disabled?' · Take control':''));
  }
  const chain=current.remaining>0;
  $('chainHud').hidden=!chain;
  if (chain) {
    const factor=1+Math.min(0.65,Math.max(0,current.chain-1)*0.032);
    $('chainText').textContent='XP chain ×'+factor.toFixed(2);
    $('chainTime').textContent=Math.ceil(current.remaining)+'s';
    $('chainBar').style.setProperty('--fraction',current.remaining/30);
  }
  const boss=current.enemies.find(e=>map.enemies[e.id]?.rank>=4&&e.alerted&&e.awake&&distance(e,hero)<640);
  $('bossHud').hidden=!boss;
  if (boss) {
    const base=map.enemies[boss.id];
    $('bossName').textContent=base.name;
    $('bossAction').textContent=boss.anchor?(boss.anchor==='heal'?'Seeking a heal':'Seeking recharge'):boss.wind?ENEMY_ATTACKS[boss.wind.type].label:'';
    $('bossHp').style.setProperty('--fraction',boss.hp/base.maxHp);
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
    const tier=Math.floor(hero.upgrades[i]/3);
    const active=hero.channel?.slot===i;
    btn.classList.toggle('armed',armedSlot===i||active);
    btn.classList.toggle('waiting',available>0&&!active);
    btn.querySelector('small').textContent=active?'Active':available>0?available.toFixed(1)+'s':(tier?'Tier '+tier+' · ':'')+['Flick','Hold','Double-tap'][i];
    btn.style.setProperty('--ready',active?1:1-Math.min(1,available/info.cd));
  });
  const obj=current.scene==='play'&&hero.status==='up'&&!modal?map.objects.map(o=>[o,interactionPoint(map,o,hero)])
    .filter(([o,point])=>!current.opened.includes(o.id)&&distance(hero,point)<=INTERACT_RANGE&&
      traceLine(hero,point,(x,y)=>realmPoint(map,x,y,current.gates,current.opened,o.type==='door'?o.id:undefined)).clear)
    .sort((a,b)=>distance(hero,a[1])-distance(hero,b[1]))[0]?.[0]:null;
  $('objectHint').hidden=!obj;
  if (obj) $('objectHint').textContent=obj.type==='door'?(current.keys.includes(obj.key)?'Unlock iron door · Tap / E':'Locked iron door · Find the keykeeper'):obj.name+' · Tap / E';
  $('aimHint').hidden=armedSlot===null||modal||current.scene!=='play';
  if (!$('aimHint').hidden) {
    const s=HEROES[hero.kind].skills[armedSlot];
    $('aimHint').textContent=s.name+(s.mode==='beam'?' · Aim and hold':s.mode==='disrupt'?' · Tap to cast':' · Aim and release');
  }
  $('touchGuide').hidden=!prefs.guide||current.scene!=='play';
  $('touchGuide').children[0].textContent=prefs.mirrored?'Actions':'Movement';
  $('touchGuide').children[1].textContent=prefs.mirrored?'Movement':'Actions';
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
      '<label>Movement corner<select data-pref="mirrored"><option value="false" '+(!prefs.mirrored?'selected':'')+'>Bottom left</option><option value="true" '+(prefs.mirrored?'selected':'')+'>Bottom right</option></select></label>'+
      '<label>Corner depth <input type="range" min="18" max="40" step="1" value="'+Math.round(prefs.zone*100)+'" data-pref="zone" aria-label="Corner depth"></label>'+
      '<label>Show touch hints<input type="checkbox" data-pref="guide" '+checked('guide')+'></label>'+
      '<label>Tap skill icons as shortcuts<input type="checkbox" data-pref="shortcuts" '+checked('shortcuts')+'></label>'+
      '<label>Try full screen when entering<input type="checkbox" data-pref="full" '+checked('full')+'></label>'+
      '<label>Music<input type="range" min="0" max="100" value="'+Math.round(prefs.music*100)+'" data-pref="music" aria-label="Music volume"></label>'+
      '<label>Sound effects<input type="range" min="0" max="100" value="'+Math.round(prefs.sound*100)+'" data-pref="sound" aria-label="Sound effects volume"></label>'+
      '<label>Mute all audio<input type="checkbox" data-pref="muted" '+checked('muted')+'></label></div>'+
      '<div class="panel-actions">'+panelButton('Full screen','fullscreen')+'</div>';
  } else if (modal==='help') {
    title.textContent='Controls';
    body.innerHTML='<p>Start a drag in either bottom corner. The corner keeps its job until you lift. Swap sides in Settings.</p>'+
      '<table class="control-table"><thead><tr><th>Gesture</th><th>Movement corner</th><th>Action corner</th></tr></thead><tbody>'+
      '<tr><td>Drag</td><td>Walk. Hold the offset to keep moving.</td><td>Aim and release. Flick for a quick attack.</td></tr>'+
      '<tr><td>Tap</td><td>Interact nearby.</td><td>Frequent attack in your most recent aim direction.</td></tr>'+
      '<tr><td>Double-tap</td><td>Cycle to the next available CPU hero.</td><td>Prepare your third ability. Then tap or aim.</td></tr>'+
      '<tr><td>Hold still</td><td>Keep CPU followers in formation.</td><td>Defend. For Barrier, drag from the hold to place it.</td></tr></tbody></table>'+
      '<p>To pick a hero, tap the movement corner, then hold the second tap. Aim up for Warrior, right for Ranger, down for Wizard, or left for Priest. Release to switch.</p>'+
      '<p>Double-tap a CPU hero and keep the second tap held to drag them. Pull beyond the formation ring to take control.</p>'+
      '<p>Plant both thumbs and swipe up to rally or down to leave followers holding their ground. Tap both for party status. Double-tap both to cycle the mini-map and full map.</p>'+
      '<h3>Keyboard and mouse</h3><p>WASD or arrow keys move. Aim with the pointer and use 1–3 or click. Hold the skill key to channel. E interacts, Q switches, R rallies, M opens the map, and F requests full screen.</p>'+
      '<div class="panel-actions">'+panelButton('Done','dismiss','primary')+'</div>';
  } else if (modal==='pause') {
    title.textContent=networked?'Expedition menu':'Expedition paused';
    body.innerHTML='<div class="panel-actions">'+panelButton('Resume','dismiss','primary')+
      panelButton('Controls','help')+panelButton('Settings','settings')+panelButton(document.fullscreenElement?'Exit full screen':'Full screen','fullscreen')+
      (networked?panelButton('PlayLink lobby','open-playlink')+
      panelButton('Co-op preferences','coop-config'):'')+panelButton(networked?'Leave co-op':'Return to title','quit-check','danger')+'</div>';
  } else if (modal==='quit-check') {
    title.textContent='Leave the expedition?';
    body.innerHTML='<p>Progress since the last Waystone is discarded if you reload from that checkpoint.</p><div class="panel-actions">'+
      panelButton('Keep exploring','dismiss','primary')+panelButton(networked?'Leave co-op':'Return to title','quit','danger')+'</div>';
  } else if (modal==='map') {
    const {dungeon,level,stage}=levelDetails();
    title.textContent=level;
    body.innerHTML='<p>'+dungeon+' · Level '+(current.level+1)+' of 5 · '+stage+'</p>'+
      '<canvas id="insideMap" class="map-inside" aria-label="Explored rooms, branches and Waystones"></canvas>';
    drawLocalMap();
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
  return current?.xp+':'+current?.coins+':'+current?.materials.join(',')+':'+current?.heroes.map(h=>h.upgrades.join(',')).join(';');
}
function renderShop(body) {
  shopKey=getShopKey();
  const scroll=body.scrollTop;
  const tabs=heroOptions(shopTab,'shophero')+'<button data-shophero="4" aria-pressed="'+(shopTab===4)+'">Exchange<small>Coins for materials</small></button>';
  const stock='<div class="stocks"><b>◈ '+current.coins+'</b><b>'+current.xp+' XP</b>'+MATERIALS.map((name,i)=>
    '<span style="color:'+MATERIAL_COLORS[i]+'">'+name+' '+current.materials[i]+'</span>').join('')+'</div>';
  let list='', detail='', payable=false, quantityControls='';
  if (shopTab===4) {
    const quantity=shopQuote?.quantity??3;
    const price=exchangePrice(quantity,current.dungeon);
    const chosen=shopQuote?.kind==='buy';
    list=MATERIALS.map((m,i)=>'<button class="shop-row '+(shopQuote?.kind==='buy'&&shopQuote.id===i?'selected':'')+'" data-buy="'+i+
      '"><div><b>'+m+'</b><small>'+current.materials[i]+' in stock</small></div><span class="price">'+price+' coins</span></button>').join('');
    quantityControls='<div class="shop-quantity"><span>Qty</span><button data-quantity="-1" aria-label="Decrease quantity" '+
      (!chosen||quantity<=1?'disabled':'')+'>−</button><output aria-live="polite">'+(chosen?quantity:'—')+
      '</output><button data-quantity="1" aria-label="Increase quantity" '+(!chosen||quantity>=99?'disabled':'')+'>+</button></div>';
    detail=chosen?price+' coins · '+current.coins+' available':'Select a material.';
    payable=chosen&&current.coins>=price;
  } else {
    const hero=current.heroes[shopTab];
    list=HEROES[shopTab].skills.map((s,i)=>{
      const level=current.heroes[shopTab].upgrades[i],price=upgradePrice(s,level);
      return '<button class="shop-row '+(shopQuote?.kind==='upgrade'&&shopQuote.id===i?'selected':'')+'" data-upgrade="'+i+'" '+(level>=9?'disabled':'')+
        '><div><b>'+s.name+'</b><small>Rank '+level+'/9 · Tier '+Math.floor(level/3)+'</small><em>'+s.text+'</em></div><span class="price">'+
        (level>=9?'Mastered':price.xp+' XP<small>'+price.parts.map(([idx,qty])=>
          '<span class="'+(current.materials[idx]<qty?'short-stock':'')+'">'+MATERIALS[idx]+' '+current.materials[idx]+'/'+qty+'</span>').join('')+'</small>')+'</span></button>';
    }).join('');
    const chosen=shopQuote?.kind==='upgrade';
    detail=chosen?HEROES[shopTab].skills[shopQuote.id].name+' · rank '+(shopQuote.rank+1):'Select an upgrade.';
    if (chosen) {
      const price=upgradePrice(HEROES[shopTab].skills[shopQuote.id],shopQuote.rank);
      payable=hero.upgrades[shopQuote.id]===shopQuote.rank&&current.xp>=price.xp&&
        price.parts.every(([id,qty])=>current.materials[id]>=qty);
    }
  }
  body.innerHTML=stock+'<div class="option-grid">'+tabs+'</div><div class="shop-list">'+list+'</div>'+
    '<div class="shop-confirm"><p>'+detail+'</p>'+quantityControls+'<button class="primary" data-action="purchase" '+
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
  const mini=nearby!==undefined, first=mini?Math.max(0,nearby-2):0, last=mini?Math.min(15,nearby+2):15;
  const used=new Set(current.explored.filter(i=>i>=first&&i<=last));
  const branches=map.branches.filter(b=>used.has(b.room));
  const points=map.rooms.slice(first,last+1).concat(branches.map(b=>b.to));
  const xmin=Math.min(...points.map(p=>p.x))-4*TILE, xmax=Math.max(...points.map(p=>p.x))+4*TILE;
  const ymin=map.rooms[first].y-5*TILE,ymax=map.rooms[last].y+5*TILE;
  const margin=mini?7:16;
  const transform=a=>[margin+(a.x-xmin)/(xmax-xmin)*(w-margin*2),margin+(a.y-ymin)/(ymax-ymin)*(h-margin*2)];
  c.lineWidth=mini?1.3:2.2;c.strokeStyle='#87958c';
  for (let i=1;i<map.rooms.length;i++) {
    if (!used.has(i)||!used.has(i-1)) continue;
    const from=map.rooms[i-1], to=map.rooms[i];
    const a=transform(from),b=transform(to),m=transform({x:0,y:(to.approach.middle+0.5)*TILE})[1];
    c.beginPath();c.moveTo(...a);c.lineTo(a[0],m);c.lineTo(b[0],m);c.lineTo(...b);c.stroke();
  }
  c.strokeStyle='#b4a480';
  for (const branch of branches) {
    c.beginPath();c.moveTo(...transform(map.rooms[branch.room]));c.lineTo(...transform(branch.from));c.lineTo(...transform(branch.to));c.stroke();
  }
  for (const room of map.rooms) if (used.has(room.i)) {
    const [x,y]=transform(room);c.fillStyle=map.theme.trim;const size=mini?2:4;
    c.fillRect(x-size,y-size,size*2,size*2);
  }
  for (const door of map.doors) if (used.has(door.room)||used.has(door.room-1)) {
    const [x,y]=transform({x:door.x+door.w/2,y:door.y+door.h/2});
    c.fillStyle=current.opened.includes(door.id)?'#778e79':'#deba74';c.fillRect(x-3,y-1.5,6,3);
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

document.addEventListener('click',e=>{
  const button=e.target.closest('button');
  if (!button || button.disabled) return;
  const d=button.dataset;
  if (d.open) { audio.unlock();setModal(d.open);return; }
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
  if (d.heroSwitch!==undefined&&context()) {command({type:'switch',hero:+d.heroSwitch});return;}
  if (d.shophero!==undefined) {shopTab=+d.shophero;shopQuote=null;renderPanel();return;}
  if (d.quantity!==undefined&&modal==='shop'&&shopQuote?.kind==='buy') {
    shopQuote.quantity=clamp(shopQuote.quantity + +d.quantity,1,99);
    renderPanel();return;
  }
  if (d.buy!==undefined||d.upgrade!==undefined) {
    shopQuote=d.buy!==undefined?{kind:'buy',id:+d.buy,quantity:shopQuote?.quantity??3}:
      {kind:'upgrade',id:+d.upgrade,rank:current.heroes[shopTab].upgrades[+d.upgrade]};
    renderPanel();return;
  }
  const action=d.action;
  if (!action) return;
  audio.unlock();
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
  if (action==='purchase'&&modal==='shop'&&shopQuote) {
    const quote=shopQuote;shopQuote=null;
    if (quote.kind==='buy') command({type:'buy',material:quote.id,quantity:quote.quantity});
    else command({type:'upgrade',hero:shopTab,slot:quote.id,expected:quote.rank});
    renderPanel();
  }
});
document.addEventListener('input',e=>{
  const node=e.target,key=node.dataset?.pref;
  if (node.id==='coopResume'&&lobby.phase==='lobby') {
    const saved=validSave('coop');
    if (saved) multiplayer.setSettings({difficulty:node.checked?saved.difficulty:prefs.difficulty,resume:node.checked});
  }
  if (!key||!Object.hasOwn(basePrefs,key)) return;
  prefs[key]=node.type==='checkbox'?node.checked:node.type==='range'?+node.value/100:node.value==='true';
  put('settings',prefs);
  audio.volume(prefs.music,prefs.sound,prefs.muted);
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
  const mood=modal==='shop'?'shop':current?.scene==='recover'?'recover':
    current?.scene==='win'||worldTransition&&mode==='world'?'victory':mode==='arena'&&current?current.mood:'idle';
  audio.set(mood);
  requestAnimationFrame(frame);
}
updateResume();
requestAnimationFrame(frame);
