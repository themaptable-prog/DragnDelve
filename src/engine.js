'use strict';

const FORMATION = [{forward:-66,side:-63},{forward:-66,side:63},{forward:-112,side:0}];
const READY_FEEDBACK_MIN=1, READY_FEEDBACK_LIFE=1.6;
const SPAWN_OFFSETS = [[-33,-29],[33,-29],[-33,29],[33,29]];
const VALID_MODES = new Set(['checkpoint','shop','chest','exit','back','door','switch','chart','secret','trial','trial-cache','trial-ward']);
const newCampaign = (difficulty,seed=1+Math.floor(Math.random()*4294967294)) => ({
  seed,
  version:SAVE_VERSION, difficulty, dungeon:0, level:0, furthest:0, complete:false, checkpoint:'camp0',
  coins:0, xp:0, materials:[0,0,0,0,0], upgrades:HEROES.map(() => [0,0,0]), realms:{}, stats:{kills:0, time:0, xpEarned:0}, ultimateRanks:[1,1,1,1]
});

function isCampaign(value) {
  return !!value && value.version === SAVE_VERSION && ALLOWED_DIFFICULTIES.includes(value.difficulty) &&
    Number.isInteger(value.dungeon) && value.dungeon >= 0 && value.dungeon < 5 && Number.isInteger(value.level) &&
    value.level >= 0 && value.level < 5 && Number.isInteger(value.furthest) && value.furthest >= value.dungeon && value.furthest < 5 &&
    ['camp0','camp5','camp10','camp14'].includes(value.checkpoint) &&
    [value.xp,value.coins].every(n => Number.isFinite(n) && n >= 0) &&
    value.materials?.length === 5 && value.materials.every(n => Number.isInteger(n) && n >= 0) &&
    value.upgrades?.length === 4 && value.upgrades.every(u => u?.length === 3 && u.every(n => Number.isInteger(n) && n >= 0 && n <= SKILL_TIERS)) &&
    value.realms && typeof value.realms === 'object' && Number.isFinite(value.stats?.kills) && Number.isFinite(value.stats?.time);
}

function segmentDistance(point, a, b) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const f=clamp(((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy || 1),0,1);
  return Math.hypot(point.x-(a.x+dx*f),point.y-(a.y+dy*f));
}

function formationOffset(hero,leader) {
  const dx=hero.x-leader.x,dy=hero.y-leader.y;
  const angle=leader.angle;
  return {forward:dx*Math.cos(angle)+dy*Math.sin(angle),side:-dx*Math.sin(angle)+dy*Math.cos(angle)};
}

function formationGoal(hero,leader,spacing=1) {
  const slot=hero.kind-(hero.kind>leader.kind?1:0);
  const basis=FORMATION[slot];
  const {forward,side}=hero.offset || {forward:basis.forward*spacing,side:basis.side*spacing};
  const angle=leader.angle;
  return {x:leader.x+Math.cos(angle)*forward-Math.sin(angle)*side,y:leader.y+Math.sin(angle)*forward+Math.cos(angle)*side};
}

class Expedition {
  constructor(save, seats, hooks={}) {
    this.data = structuredClone(save);
    this.saved = structuredClone(save);
    if(!this.data.inventory) this.data.inventory={next:0,revision:0,items:[],equipped:HEROES.map(()=>({}))};
    if(!this.data.inventory.items.length&&!this.data.inventory.next) {
      const starters=[['sword','shield'],['bow','boots'],['staff','robe'],['hammer','crown']];
      for(const [kind,types] of starters.entries()) for(const type of types) {
        const id=++this.data.inventory.next,slot=GEAR[type][1];
        this.data.inventory.items.push({id,type,tier:1,enhance:0,hero:kind});
        this.data.inventory.equipped[kind][slot==='two'?'weapon':slot]=id;
      }
    }
    this.data.stats.xpEarned=Math.max(this.data.xp,this.data.stats.xpEarned||0);
    this.data.ultimateRanks=HEROES.map((_,i)=>{
      const rank=this.data.ultimateRanks?.[i];
      return Number.isInteger(rank)?clamp(rank,1,5):1;
    });
    this.data.seed=(this.data.seed||0)>>>0;
    if(!this.data.seed) {this.data.legacyFloor=save.dungeon*5+save.level;this.data.seed=(Math.random()*4294967295>>>0)||1;}
    if(!this.saved.inventory) this.saved.inventory=structuredClone(this.data.inventory);
    this.saved.seed=this.data.seed;
    this.saved.legacyFloor=this.data.legacyFloor;
    this.hooks = hooks;
    this.gearLocked=save.gearLocked!==false;
    this.setTuning(this.data.tuning);
    this.seats = {...seats};
    this.online = new Set(Object.keys(seats));
    this.t = 0;
    this.uid = 0;
    this.serial = 0;
    this.lastHit = -100;
    this.chain = 0;
    this.events = [];
    this.inputs = new Map();
    this.shops = new Map();
    this.receipts=new Map();
    this.cartReceipts={};
    this.threatSlots=new Map();
    this.loadRealm(save.dungeon,save.level,save.checkpoint);
  }

  loadRealm(dungeon, level, checkpoint='camp0') {
    const oldCooldowns=this.heroes?.map(h=>({until:h.ultimateCD,span:h.cooldownSpans.ultimate}));
    this.ultimateBursts=[];
    this.serial++;
    const realm=this.data.realms[dungeon*5+level] || {};
    const [, , ,minDensity,maxDensity]=TUNING_FIELDS.get('enemy.count');
    const density=Number.isFinite(realm.density)?clamp(realm.density,minDensity,maxDensity):this.value('enemy.count');
    const seed=realm.seed??(this.data.legacyFloor===dungeon*5+level||realm.version&&!Object.hasOwn(realm,'seed')?0:this.data.seed);
    this.map=makeDungeon(dungeon,level,density,seed);
    this.data.dungeon=dungeon;
    this.data.level=level;
    this.data.checkpoint=checkpoint;
    this.spawn=this.map.objects.find(o=>o.id===checkpoint) || this.map.objects[0];
    this.opened=new Set(realm.opened || []);
    this.trials={};this.pings=Object.create(null);this.pingTimes=Object.create(null);
    this.chart=!!realm.chart;
    this.activeTraps={};this.trapRoster={};this.trapRetry={};this.doorMotion={};
    this.keys=new Set(realm.keys || []);this.gems=new Set(realm.gems||[]);
    this.discovered=new Set(realm.discovered || ['camp0']);
    this.explored=new Set(realm.explored || []);
    this.routeSurvey=typeof surveyRoutes==='function'?surveyRoutes(this.map):null;
    this.survey=this.routeSurvey?surveyRead(realm.survey,this.routeSurvey.parts.length):null;
    this.nextSurvey=0;
    const legacy=realm.version!==2;
    const settled=Math.max(this.spawn.i||0,...this.explored);
    if (legacy) for (const door of this.map.doors) if (door.room<=settled) {
      this.opened.add(door.id);
    }
    this.props=this.map.props.map(prop=>{
      const restored={...prop,...realm.props?.[prop.id],motion:0};
      if(prop.type==='fountain') restored.angle=0;
      return restored;
    });
    this.enemies=this.map.enemies.map(template=>{
      const saved=realm.enemies?.[template.id];
      const stats=enemyStats(template,this.tuning);
      const migrated=legacy&&template.reinforcement&&(template.key?this.opened.has('lock'+template.room):this.explored.has(template.room));
      const populated=!Number.isFinite(realm.density)&&template.densityExtra&&template.room<=settled;
      const fraction=saved?.hp!==undefined?clamp(saved.hp/(saved.maxHp||template.hp),0,1):1;
      return {...template,awake:0,alerted:false,hearing:0,angle:-PI/2,
        home:{x:template.x,y:template.y},patrolStep:0,patrolAt:this.t,lastSeen:-100,
        next:0,cds:{},ward:0,disrupted:0,anchor:null,anchorIntent:0,path:null,
        ...(saved?.x!==undefined?{x:saved.x,y:saved.y}:{}),...stats,
        hp:template.disabled||migrated||populated?0:Math.ceil(stats.maxHp*fraction)};
    });
    this.loot=(realm.loot || []).map(item=>({...item,id:++this.uid,born:this.t-1}));
    this.projectiles=[];
    this.effects=[];
    this.barriers=[];
    this.fields=[];
    this.shops.clear();
    this.cartReceipts={};
    this.lastHit=-100;
    this.chain=0;
    this.lastAttack=-100;
    this.lastEngaged=-100;
    this.defeats=0;
    this.scene='recover';
    this.sceneUntil=this.t+1.35;
    this.prompt=this.map.name;
    this.inputs.clear();
    this.dragClaim=new Map();
    this.heroes=HEROES.map((_,kind)=>{
      const offset=SPAWN_OFFSETS[kind];
      const hp=tunedHero(this.tuning,kind,'hp');
      return {kind,x:this.spawn.x+offset[0],y:this.spawn.y+offset[1],radius:15,hp,maxHp:hp,angle:PI/2,
        upgrades:this.data.upgrades[kind],owner:null,leader:null,offset:null,followAt:0,followLocked:false,holding:false,holdOwner:null,
        afflictions:{},drainAt:0,hits:0,ultimateCD:oldCooldowns?.[kind]?.until||0,
        cooldownSpans:oldCooldowns?.[kind]?.span?{ultimate:oldCooldowns[kind].span}:{},readyPulses:[],ultimateCharge:null,fleet:0,itemCD:{},itemGuard:0,renew:0,status:'up',until:0,lastHurt:-100,guard:0,global:0,cds:[0,0,0],channel:null,pending:[],revive:0,path:null,fixtureContacts:new Set()};
    });
    for(const hero of this.heroes) this.refreshKit(hero);
    this.syncSeats();
    this.updateGates();
  }

  value(id) { return tuned(this.tuning,id); }
  skill(hero,slot) { return skillStats(hero,slot,this.tuning); }

  setTuning(profile) {
    const tuning=sanitizeTuning(profile);
    this.tuning=tuning;
    this.data.tuning=tuning;
    this.attackBook=Object.fromEntries(Object.keys(ENEMY_ATTACKS).map(key=>[key,tunedAttack(tuning,key)]));
    for (const hero of this.heroes || []) {
      const hp=tunedHero(tuning,hero.kind,'hp');
      hero.hp=hero.hp/hero.maxHp*hp;
      hero.maxHp=hp;
      this.refreshKit(hero);
    }
    for (const enemy of this.enemies || []) {
      const fraction=enemy.hp/enemy.maxHp;
      Object.assign(enemy,enemyStats(this.map.enemies[enemy.id],tuning));
      if(enemy.rank===5&&this.rematch) {enemy.maxHp*=this.rematch.scale;enemy.damage*=this.rematch.scale;}
      enemy.hp=fraction*enemy.maxHp;
    }
  }

  syncSeats() {
    for (const hero of this.heroes) hero.owner=null;
    for (const [player,kind] of Object.entries(this.seats)) {
      if (this.online.has(player)) {
        const hero=this.heroes[kind];
        if (hero) {
          hero.owner=player; hero.leader=null; hero.holding=false; hero.holdOwner=null;
        }
      }
    }
    for (const hero of this.heroes) if (!hero.owner) this.follow(hero,true);
  }

  setOnline(players) {
    const previous=this.online;
    this.online=new Set(players);
    for (const id of previous) if (!this.online.has(id)) {
      const hero=this.hero(id);
      if (hero) {this.stopChannel(hero);this.cancelUltimate(hero);}
      this.inputs.delete(id); this.shops.delete(id); this.dragClaim.delete(id);
    }
    this.syncSeats();
  }

  hero(player) { return this.heroes[this.seats[player]]; }

  event(type,x,y,extra={}) {
    this.events.push({id:++this.uid,type,x,y,...extra});
    if (this.events.length>90) this.events.shift();
  }

  effect(kind, origin, data={}, time=0.36) {
    this.effects.push({kind,x:origin.x,y:origin.y,start:this.t,until:this.t+time,...data});
  }

  updateGates() {
    for (const gate of this.map.gates) gate.open=this.enemies[gate.guardian].hp<=0;
  }

  pointWalkable(x,y,enemy=false,ignoreDoor) {
    if (this.arenaLimits&&!featureWall(this.arenaLimits,x,y)) return false;
    if (!realmPoint(this.map,x,y,null,this.opened,ignoreDoor,this.activeTraps)) return false;
    if (enemy) {
      for (const b of this.barriers) if (b.hp>0 && segmentDistance({x,y},b.a,b.b)<13) return false;
    }
    return true;
  }

  walkable(x,y,r=0,enemy=false,props=false) {
    return this.pointWalkable(x,y,enemy) && (!props || !this.props.some(p=>this.propBlocks(p,x,y,r))) && (r===0 || (
      this.pointWalkable(x-r,y-r,enemy) && this.pointWalkable(x+r,y-r,enemy) &&
      this.pointWalkable(x-r,y+r,enemy) && this.pointWalkable(x+r,y+r,enemy)));
  }

  clear(a,b,enemy=false, radius=0,props=false) {
    return traceLine(a,b,(x,y)=>this.walkable(x,y,radius,enemy,props)).clear;
  }

  propBlocks(prop,x,y,radius) {
    const shape=FIXTURE[prop.type];
    return shape.solid && (!shape.hp||prop.hp>0) && Math.hypot(x-prop.x,y-prop.y)<shape.radius+radius*0.73;
  }

  move(unit,x,y,enemy=false,straight=false) {
    const before={x:unit.x,y:unit.y};
    const r=Math.min(unit.radius || 14,enemy ? 33 : 20);
    const pass=(x,y)=>this.walkable(x,y,r,enemy) && !this.props.some(p=>
      this.propBlocks(p,x,y,r) && Math.hypot(x-p.x,y-p.y)<distance(unit,p));
    const steps=Math.max(1,Math.ceil(Math.max(Math.abs(x),Math.abs(y))/(TILE/4)));
    const dx=x/steps,dy=y/steps;
    for (let i=0;i<steps;i++) {
      if (straight) {
        if (!pass(unit.x+dx,unit.y+dy)) break;
        unit.x+=dx;unit.y+=dy;
        continue;
      }
      const horizontal=dx!==0&&pass(unit.x+dx,unit.y);
      if (horizontal) unit.x+=dx;
      const vertical=dy!==0&&pass(unit.x,unit.y+dy);
      if (vertical) unit.y+=dy;
      if (!horizontal&&!vertical) break;
    }
    return distance(unit,before)>0.01;
  }

  course(unit,target,enemy=false) {
    const r=Math.min(unit.radius || 14, enemy ? 32 : 15);
    const direct=distance(unit,target);
    if (direct<6) return null;
    if (direct<650) {
      const route=unit.directRoute;
      const recent=enemy&&route&&this.t<route.until&&distance(route.from,unit)<28&&distance(route.to,target)<28;
      const clear=recent?route.clear:this.clear(unit,target,enemy,r*0.8,true);
      if(enemy&&!recent) unit.directRoute={clear,from:{x:unit.x,y:unit.y},to:{x:target.x,y:target.y},until:this.t+.14};
      if(clear) {
        unit.path=null;
        return target;
      }
    }
    const targetKey=Math.floor(target.x/TILE)+Math.floor(target.y/TILE)*this.map.width;
    if (!unit.path || unit.path.key!==targetKey && this.t>unit.path.until || this.t>unit.path.until+1) {
      unit.path={key:targetKey,until:this.t+0.30+Math.random()*0.22,steps:findPath(this,unit,target,enemy,r*0.68)};
    }
    const steps=unit.path.steps;
    while (steps.length && distance(unit,steps[0])<17) steps.shift();
    return steps[0] || (direct<100 && this.clear(unit,target,enemy) ? target : null);
  }

  follow(hero, force=false) {
    if (hero.holding) return;
    const humans=this.heroes.filter(h=>h.owner && h.status==='up');
    if (!humans.length) return;
    const nearest=humans.reduce((a,b)=>distance(hero,a)<distance(hero,b)?a:b);
    let leader=this.heroes[hero.leader];
    if (!leader || !leader.owner || leader.status!=='up') {
      hero.leader=nearest.kind; hero.followLocked=false; hero.followAt=0;hero.offset=null;
      return;
    }
    if (nearest===leader || distance(hero,nearest)>94) {
      hero.followAt=0;
      if (humans.every(a=>a===leader || distance(a,leader)>190)) hero.followLocked=false;
      return;
    }
    if (!force && !hero.followLocked && distance(hero,nearest)+22<distance(hero,leader)) {
      if (!hero.followAt) hero.followAt=this.t+0.86;
      if (this.t>=hero.followAt) {
        hero.leader=nearest.kind; hero.followLocked=true; hero.offset=null; hero.followAt=0;
      }
    }
  }

  setSeat(player,other,keepPoint=null) {
    const old=this.hero(player);
    if (!old || !other || other.owner || other.status!=='up' || Object.values(this.seats).includes(other.kind)) return false;
    this.stopChannel(old);this.cancelUltimate(old);
    this.inputs.delete(player);
    const remote=!keepPoint && (distance(old,other)>this.value('party.tether')*1.18||!this.clear(old,other));
    old.owner=null; old.leader=other.kind; old.holding=remote; old.holdOwner=remote?player:null;old.followLocked=true;
    old.offset=keepPoint?formationOffset(old,other):null;
    this.seats[player]=other.kind;
    other.owner=player; other.leader=null; other.holding=false; other.holdOwner=null;
    if (keepPoint) this.dragClaim.set(player,{kind:other.kind,promoted:true,target:keepPoint,expires:this.t+1.2});
    else this.dragClaim.delete(player);
    this.event('switch',other.x,other.y,{player,hero:other.kind});
    return true;
  }

  command(player, msg) {
    const hero=this.hero(player);
    if (!hero || !this.online.has(player) || !msg || typeof msg.type!=='string') return;
    if(msg.type==='moveTarget') {
      if(this.scene==='play'&&hero.status==='up'&&this.validPoint(msg)) {
        this.inputs.set(player,{target:{x:msg.x,y:msg.y},expire:this.t+(msg.fixed===true?120:.45)});
      }
      return;
    }
    if (msg.type==='move') {
      if (![msg.x,msg.y].every(Number.isFinite)) return;
      const magnitude=Math.hypot(msg.x,msg.y);
      this.inputs.set(player,{x:msg.x/Math.max(1,magnitude),y:msg.y/Math.max(1,magnitude),expire:this.t+0.45,hold:msg.hold===true});
      return;
    }
    if (msg.type==='unshop') { this.shops.delete(player); return; }
    if (msg.type==='cancel') {
      this.stopChannel(hero); this.cancelUltimate(hero); this.dragClaim.delete(player); this.inputs.delete(player);
      return;
    }
    if (msg.type==='enter' && this.scene==='world' && player===this.hooks.controller?.()) {
      if (!this.data.complete && Number.isInteger(msg.dungeon) && msg.dungeon===this.nextDungeon) {
        this.loadRealm(msg.dungeon,0);
        this.checkpoint(this.spawn,true);
      }
      return;
    }
    if (this.scene!=='play') return;
    if(msg.type==='ping') {
      if(this.t-(this.pingTimes[player]??-10)<1.2||!this.validPoint(msg)||!this.pointWalkable(msg.x,msg.y)) return;
      const kind=['go','danger','loot','help'].includes(msg.kind)?msg.kind:'go';
      this.pingTimes[player]=this.t;
      this.pings[player]={x:msg.x,y:msg.y,kind,hero:hero.kind,until:this.t+12};
      this.event('key',msg.x,msg.y,{text:HEROES[hero.kind].name+': '+({go:'Rally here',danger:'Danger',loot:'Loot',help:'Help here'})[kind]});
      return;
    }
    if (msg.type==='switch') {
      const pick=this.heroes.filter(h=>!h.owner && h.status==='up' && !Object.values(this.seats).includes(h.kind));
      const order=[1,2,3].map(offset=>(hero.kind+offset)%4);
      const other=pick.find(h=>h.kind===(Number.isInteger(msg.hero)?msg.hero:order.find(kind=>pick.some(c=>c.kind===kind))));
      if (other) this.setSeat(player,other);
      return;
    }
    if (hero.status!=='up') return;
    if(msg.type==='ultimate-upgrade') {this.upgradeUltimate(player,msg);return;}
    if(['ultimate-start','ultimate-keep','ultimate-release','ultimate-cancel'].includes(msg.type)) {
      if(!this.shops.has(player)||msg.type==='ultimate-cancel') this.ultimateCommand(hero,msg);
      return;
    }
    if (msg.type==='rally' || msg.type==='holdParty') {
      for (const companion of this.heroes.filter(h=>!h.owner && (h.leader===hero.kind||msg.type==='rally'&&h.holdOwner===player))) {
        companion.holding=msg.type==='holdParty';
        companion.holdOwner=companion.holding?player:null;
        if (!companion.holding) { companion.leader=hero.kind;companion.offset=null; }
      }
      this.event('command',hero.x,hero.y,{player,text:msg.type==='rally'?'Followers rallied':'Followers holding'});
      return;
    }
    if (msg.type==='drag' || msg.type==='dragEnd') { this.positionCompanion(player,hero,msg); return; }
    if (msg.type==='touchProp') {
      const prop=Number.isInteger(msg.prop)?this.props[msg.prop]:null;
      if (prop&&distance(hero,prop)<=this.value('party.reach')&&this.clear(hero,prop)) this.touchProp(prop,hero);
      return;
    }
    if (msg.type==='interact') { if(!this.rematch) this.interact(player,hero,msg); return; }
    if (msg.type==='gear-lock') {
      if(player===this.hooks.host?.()&&typeof msg.value==='boolean') {
        this.gearLocked=msg.value;this.data.gearLocked=msg.value;
        this.saved.gearLocked=msg.value;
        this.hooks.save?.(this.saved);
      }
      return;
    }
    if(this.rematch&&['gear','buy','basket','upgrade'].includes(msg.type)) return;
    if (msg.type==='gear') {this.tradeGear(player,hero,msg);return;}
    if (msg.type==='itemCast') {if(!this.shops.has(player)&&(msg.x===undefined||this.validPoint(msg))) this.specialGearMove(hero,msg);return;}
    if (msg.type==='buy' || msg.type==='basket' || msg.type==='upgrade') { this.purchase(player,hero,msg); return; }
    if (msg.type==='aim' || msg.type==='end') {
      if (hero.channel && (msg.slot===hero.channel.slot || msg.type==='end' && msg.slot===undefined)) {
        if (msg.type==='end') this.stopChannel(hero);
        else if (this.validPoint(msg)) hero.channel.aim={x:msg.x,y:msg.y};
      }
      return;
    }
    if (msg.type!=='cast' || !Number.isInteger(msg.slot) || msg.slot<0 || msg.slot>2 || this.shops.has(player)) return;
    if (msg.x!==undefined && !this.validPoint(msg)) return;
    this.cast(hero,msg.slot,msg.x===undefined?null:{x:msg.x,y:msg.y},msg.channel===true,msg.quick===true);
  }

  validPoint(value) {
    return Number.isFinite(value.x) && Number.isFinite(value.y) &&
      value.x > -TILE && value.y > -TILE && value.x < (this.map.width+1)*TILE && value.y < (this.map.height+1)*TILE;
  }

  positionCompanion(player,hero,msg) {
    const claim=this.dragClaim.get(player);
    if (msg.type==='dragEnd') {
      if (claim && !claim.promoted) {
        const target=this.heroes[claim.kind];
        target.offset=formationOffset(target,hero);
      }
      this.dragClaim.delete(player);
      return;
    }
    if (!this.validPoint(msg) || !Number.isInteger(msg.hero)) return;
    const target=this.heroes[msg.hero];
    if (!target || target.status!=='up') return;
    if (claim?.promoted) {
      if (claim.kind!==msg.hero) return;
      claim.target={x:msg.x,y:msg.y}; claim.expires=this.t+1.2;
      return;
    }
    if (target.owner || Object.values(this.seats).includes(target.kind) || distance(hero,target)>this.value('party.tether')*1.3 || !this.clear(hero,target)) return;
    for (const [id,value] of this.dragClaim) if (id!==player && value.kind===msg.hero && value.expires>this.t) return;
    if (claim && claim.kind!==target.kind) return;
    const angle=bearing(hero,msg);
    const d=distance(hero,msg);
    const limited=polar(hero,angle,Math.min(d,this.value('party.tether')));
    const point=traceLine(target,limited,(x,y)=>this.pointWalkable(x,y)).point;
    const routeClear=d>this.value('party.tether')+19 && this.clear(target,polar(hero,angle,this.value('party.tether')+23),false,10);
    const state=claim || {kind:target.kind,overAt:0,promoted:false};
    state.expires=this.t+1.2; state.target=point;
    if (routeClear && distance(hero,target)>this.value('party.tether')-42) {
      if (!state.overAt) state.overAt=this.t+0.16;
      if (this.t>=state.overAt && this.setSeat(player,target,{x:msg.x,y:msg.y})) return;
    } else state.overAt=0;
    target.leader=hero.kind; target.followLocked=true; target.holding=false; target.holdOwner=null;
    this.dragClaim.set(player,state);
  }

  canInteract(hero,obj) {
    const point=interactionPoint(this.map,obj,hero);
    const secret=obj.type==='secret';
    return !this.opened.has(obj.id) && distance(hero,point)<=(secret?82:this.value('party.reach')) &&
      (!secret||Math.sign(hero.x-obj.x)===-obj.side) &&
      traceLine(hero,point,(x,y)=>this.pointWalkable(x,y,false,obj.type==='door'||secret?obj.id:undefined)).clear;
  }

  nearestObject(hero,fixtures) {
    return [...this.map.objects,...fixtures].filter(o=>o.type!=='secret'&&this.canInteract(hero,o))
      .sort((a,b)=>distance(hero,a)-distance(hero,b))[0];
  }

  interact(player,hero,msg) {
    const fixtures=mechanicFixtures(this.props,this.map,this,this.opened);
    const obj=typeof msg.id==='string' ? this.map.objects.find(o=>o.id===msg.id)||fixtures.find(o=>o.id===msg.id) :
      this.nearestObject(hero,fixtures);
    if (!obj || !this.canInteract(hero,obj)) return;
    if(obj.mechanic) {FLOOR_MECHANICS.get(obj.mechanic).use(this,player,hero,obj);return;}
    if(!VALID_MODES.has(obj.type)) return;
    if(obj.type.startsWith('trial')) {this.trialInteraction(player,hero,obj);return;}
    if(obj.type==='chart') {
      this.chart=true;this.opened.add(obj.id);
      this.event('key',obj.x,obj.y,{player,text:'Wall map found · Unexplored rooms are now outlined.'});return;
    }
    if(obj.type==='secret') {
      this.opened.add(obj.id);this.doorMotion[obj.id]=this.t+.72;
      this.event('break',obj.x,obj.y,{player,text:'A hidden chamber opens.'});return;
    }
    if(obj.type==='switch') {
      this.opened.add(obj.id);this.opened.add(obj.door);
      this.event('key',obj.x,obj.y,{player,text:'Rune gate opened'});return;
    }
    if (obj.type==='door') {
      if(obj.name==='Rune gate') {
        this.event('command',obj.x,obj.y,{player,text:'Find the gate switch on this side.'});return;
      }
      if (!this.keys.delete(obj.key)) {
        this.event('command',obj.x,obj.y,{player,text:'Locked. The nearby keykeeper has the iron key.'});
        return;
      }
      this.opened.add(obj.id);
      this.effect('burst',obj,{radius:63,color:'#e7bc76'},0.44);
      this.event('chest',obj.x,obj.y);
      return;
    }
    if (obj.type==='checkpoint') { this.checkpoint(obj); return; }
    if (obj.type==='shop') { this.shops.set(player,obj.id); this.stopChannel(hero);this.cancelUltimate(hero); return; }
    if (obj.type==='chest') {
      this.opened.add(obj.id);
      this.drop(obj,(obj.grade||1)*8+5, (obj.grade||1)*3+4);
      this.lootGear(obj,2+Math.floor((obj.grade||1)/2)+Math.floor(Math.random()*2),hero);
      this.event('chest',obj.x,obj.y);
      this.effect('burst',obj,{radius:70,color:'#f6ca70'},0.54);
      return;
    }
    if (obj.type==='exit' && this.map.guardians.some(id=>this.enemies[id].hp>0)) {
      this.event('command',obj.x,obj.y,{player,text:'Defeat the guardians to open this passage.'});
      return;
    }
    if(obj.type==='exit'&&this.gems.size<this.map.gems.length) {
      this.event('command',obj.x,obj.y,{player,text:'Gems '+this.gems.size+'/'+this.map.gems.length+' · Find the remaining gems to open the final door.'});return;
    }
    this.recordRealm();
    if (obj.type==='back') {
      const prev=this.map.progress-1;
      this.loadRealm(Math.floor(prev/5),prev%5,'camp14');
      this.checkpoint(this.spawn,true);
      return;
    }
    if (this.map.progress===24) {
      this.data.complete=true;
      this.scene='win';
      this.prompt='The hoard is yours.';
      this.save();
      this.event('victory',hero.x,hero.y);
    } else if (this.map.level===4) {
      this.nextDungeon=this.map.dungeon+1;
      this.data.furthest=Math.max(this.nextDungeon,this.data.furthest);
      this.data.dungeon=this.nextDungeon; this.data.level=0; this.data.checkpoint='camp0';
      this.scene='world';
      this.prompt='The route to '+DUNGEONS[this.nextDungeon].name+' is open.';
      this.save();
      this.event('victory',hero.x,hero.y);
    } else {
      this.loadRealm(this.map.dungeon,this.map.level+1);
      this.checkpoint(this.spawn,true);
    }
  }

  purchase(player,hero,msg) {
    const shop=this.map.objects.find(o=>o.id===this.shops.get(player) && o.type==='shop');
    if (!shop || distance(hero,shop)>this.value('party.reach')+20) return;
    if(msg.type==='basket') {
      const cart=msg.quantities;
      if(!Array.isArray(cart)||cart.length!==5||!cart.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=9999)||!cart.some(Boolean)) return;
      if(typeof msg.receipt!=='string'||msg.receipt.length>100) return;
      const tag=player+'\x1f'+msg.receipt;
      if(this.receipts.has(tag)) {this.cartReceipts[player]=msg.receipt;return;}
      const total=cart.reduce((cost,n)=>cost+exchangePrice(n,this.map.dungeon,this.tuning),0);
      if(msg.price!==total||this.data.coins<total) {
        this.event('command',hero.x,hero.y,{player,text:'Check the coin total and try again.'});return;
      }
      this.data.coins-=total;
      cart.forEach((n,i)=>{this.data.materials[i]+=n;});
      this.receipts.set(tag,true);
      this.cartReceipts[player]=msg.receipt;
      if(this.receipts.size>256) this.receipts.delete(this.receipts.keys().next().value);
      this.event('shop',hero.x,hero.y,{player,receipt:msg.receipt});return;
    }
    if (msg.type==='buy') {
      if (!Number.isInteger(msg.material) || msg.material<0 || msg.material>=5) return;
      const quantity=msg.quantity??3;
      if (!Number.isInteger(quantity)||quantity<1||quantity>99) return;
      const cost=exchangePrice(quantity,this.map.dungeon,this.tuning);
      if (msg.price!==undefined && msg.price!==cost) {
        this.event('command',hero.x,hero.y,{player,text:'Price changed. Choose the material again.'});return;
      }
      if (this.data.coins<cost) { this.event('command',hero.x,hero.y,{player,text:'The party needs '+cost+' coins.'}); return; }
      this.data.coins-=cost;
      this.data.materials[msg.material]+=quantity;
    } else {
      if (!Number.isInteger(msg.hero) || !Number.isInteger(msg.slot) || msg.slot<0 || msg.slot>2 || !this.heroes[msg.hero]) return;
      const upgrades=this.data.upgrades[msg.hero];
      const current=upgrades[msg.slot];
      if (current>=SKILL_TIERS || msg.expected!==current) return;
      const price=upgradePrice(HEROES[msg.hero].skills[msg.slot],current,this.tuning);
      if (msg.price!==undefined && (msg.price?.xp!==price.xp||!price.parts.every(([kind,qty],i)=>
        msg.price?.parts?.[i]?.[0]===kind&&msg.price?.parts?.[i]?.[1]===qty))) {
        this.event('command',hero.x,hero.y,{player,text:'Price changed. Choose the upgrade again.'});return;
      }
      if (this.data.xp<price.xp || price.parts.some(([kind,qty])=>this.data.materials[kind]<qty)) {
        this.event('command',hero.x,hero.y,{player,text:'The party needs more XP or materials.'}); return;
      }
      this.data.xp-=price.xp;
      for (const [kind,qty] of price.parts) this.data.materials[kind]-=qty;
      upgrades[msg.slot]++;
      this.event('command',hero.x,hero.y,{player,text:'Tier '+upgrades[msg.slot]+' unlocked'});
    }
    this.event('shop',hero.x,hero.y,{player});
  }

  recordRealm() {
    const enemies={};
    for (const e of this.enemies) {
      const base=this.map.enemies[e.id];
      if (base.disabled) continue;
      if (e.hp<=0) enemies[e.id]={hp:0};
      else if (e.hp<e.maxHp-0.01 || Math.hypot(e.x-base.x,e.y-base.y)>2) {
        enemies[e.id]={hp:Math.min(e.maxHp,Math.ceil(e.hp)),maxHp:e.maxHp,x:Math.round(e.x),y:Math.round(e.y)};
      }
    }
    const props={};
    for (const p of this.props) {
      const base=this.map.props[p.id];
      if (p.hp!==base.hp||distance(p,base)>1) props[p.id]={x:Math.round(p.x),y:Math.round(p.y),hp:p.hp,angle:p.angle};
    }
    this.data.realms[this.map.progress]={version:2,seed:this.map.seed,chart:this.chart,gems:[...this.gems],density:this.map.density,enemies,props,keys:[...this.keys],opened:[...this.opened],discovered:[...this.discovered],
      explored:[...this.explored],survey:this.survey?surveyWrite(this.survey):'',loot:this.loot.filter(drop=>drop.kind!==-4).map(({x,y,kind,qty,key,item,recipient})=>({x:Math.round(x),y:Math.round(y),kind,qty,key,item,recipient}))};
  }

  save() {
    this.saved=structuredClone(this.data);
    this.hooks.save?.(this.saved);
  }

  checkpoint(obj,silent=false) {
    this.spawn=obj;
    this.data.checkpoint=obj.id;
    this.discovered.add(obj.id);
    for (const hero of this.heroes) {
      if (hero.status!=='up') {
        const offset=SPAWN_OFFSETS[hero.kind];
        hero.x=obj.x+offset[0]; hero.y=obj.y+offset[1];
        hero.status='up'; hero.revive=0; hero.pending=[]; hero.hp=hero.maxHp*this.value('party.campHealth');
      }
    }
    this.surveyParty(true);this.recordRealm();
    this.save();
    if (!silent) {
      this.event('checkpoint',obj.x,obj.y);
      this.effect('burst',obj,{radius:155,color:'#a5e9e3'},0.85);
      this.scene='recover'; this.sceneUntil=this.t+1.35; this.prompt='Checkpoint secured';
      this.inputs.clear();
      for (const hero of this.heroes) {this.stopChannel(hero);this.cancelUltimate(hero);}
    }
  }

  rollback() {
    this.data=structuredClone(this.saved);
    this.data.tuning=this.tuning;
    this.data.stats.xpEarned=Math.max(this.data.stats.xpEarned||0,this.data.xp);
    this.data.ultimateRanks??=[1,1,1,1];
    this.loadRealm(this.saved.dungeon,this.saved.level,this.saved.checkpoint);
    this.prompt='Returning to the Waystone';
    this.sceneUntil=this.t+2.4;
  }

  refreshKit(hero) {
    const old=hero.maxHp||1;
    hero.kit=kitMetrics(this.data.inventory,hero.kind);
    hero.maxHp=tunedHero(this.tuning,hero.kind,'hp')*(1+hero.kit.armor*.22);
    hero.hp=hero.hp/old*hero.maxHp;
  }

  lootGear(origin,count,hero) {
    const progress=this.map.progress, options=Object.keys(GEAR), runes=Object.keys(RUNE_TYPES);
    for(let i=0;i<count;i++){
      const rune=Math.random()<(origin.type==='chest'?.22:.10);
      const choices=rune?runes:options;
      const type=choices[Math.floor(Math.random()*choices.length)];
      const tier=Math.random()<.085&&!rune?-(1+Math.floor(Math.random()*3)):
        clamp(Math.round(1+progress*29/24+(Math.random()-.4)*(origin.type==='chest'?6:4)),1,30);
      const spot=polar(origin,Math.random()*PI*2,10+i*13), landing=this.nextLanding(origin,spot.x,spot.y);
      this.loot.push({...landing,id:++this.uid,kind:-3,qty:1,born:this.t,item:{type,tier,enhance:0},recipient:hero?.owner?hero.kind:null});
    }
  }

  tradeGear(player,hero,msg) {
    const inventory=this.data.inventory, owner=Number.isInteger(msg.hero)?this.heroes[msg.hero]:null;
    if(!owner||owner.owner&&owner.owner!==player||!Number.isSafeInteger(msg.id)) return;
    const item=inventory.items.find(i=>i.id===msg.id);
    if(!item) return;
    const wearer=wearingHero(inventory,item.id), other=this.heroes[wearer];
    const locked=this.gearLocked&&this.online.size>1&&wearer>=0&&wearer!==owner.kind;
    if(locked||msg.op!=='equip'&&other?.owner&&other.owner!==player) {
      this.event('command',hero.x,hero.y,{player,text:'The other hero’s equipped item is protected.'});return;
    }
    const gear=GEAR[item.type], kit=inventory.equipped[owner.kind];
    const clearSlots=id=>{ for(const set of inventory.equipped) for(const slot of Object.keys(set)) if(set[slot]===id) delete set[slot]; };
    const forge=this.map.objects.find(o=>o.id===this.shops.get(player));
    const atForge=forge&&distance(hero,forge)<=this.value('party.reach')+20;
    if(msg.op==='favorite'&&typeof msg.value==='boolean') {item.favorite=msg.value;}
    else if(msg.op==='equip') {
      const loadout=Object.fromEntries(Object.entries(kit).map(([slot,id])=>[slot,inventory.items.find(i=>i.id===id)]));
      const target=msg.slot===undefined?quickEquipSlot(item,loadout,owner.kind):gearSlot(item,msg.slot,owner.kind);
      if(!target||item.tier<1) return;
      if(target==='offhand'&&!offhandFits(loadout.weapon,item,owner.kind)) {
        this.event('command',hero.x,hero.y,{player,text:'The main-hand weapon occupies the off hand.'});return;
      }
      clearSlots(item.id);
      if(target==='weapon'&&!offhandFits(item,loadout.offhand,owner.kind)) delete kit.offhand;
      kit[target]=item.id;
    } else if(msg.op==='unequip') {
      if(wearer!==owner.kind) return;
      clearSlots(item.id);
    } else if(msg.op==='socket'&&gear&&item.tier>0&&!item.rune) {
      const rune=inventory.items.find(i=>i.id===msg.rune&&RUNE_TYPES[i.type]);
      if(!rune) return;
      item.rune={id:rune.id,type:rune.type,tier:rune.tier,favorite:rune.favorite};
      inventory.items=inventory.items.filter(i=>i.id!==rune.id);
    } else if(msg.op==='remove'&&item.rune) {
      inventory.items.push({...item.rune,enhance:0});
      delete item.rune;
    } else if(msg.op==='sell'&&atForge) {
      if(item.favorite||item.rune) {
        this.event('command',hero.x,hero.y,{player,text:'Remove favourite protection and any rune before selling.'});return;
      }
      const sale=itemSale(item);this.data.coins+=sale.coins;this.data.materials[sale.material]+=sale.parts;
      clearSlots(item.id);
      inventory.items=inventory.items.filter(i=>i.id!==item.id);
    } else if(msg.op==='enhance'&&atForge&&gear&&item.tier>0&&(item.enhance||0)<10&&(item.enhance||0)===msg.expected) {
      const price=itemCost(item);
      if(this.data.xp<price.xp||this.data.coins<price.coins||this.data.materials[price.material]<price.parts) {
        this.event('command',hero.x,hero.y,{player,text:'You need more XP, coins or materials.'});return;
      }
      this.data.xp-=price.xp;this.data.coins-=price.coins;this.data.materials[price.material]-=price.parts;
      item.enhance=(item.enhance||0)+1;
    } else return;
    inventory.revision++;
    this.refreshKit(owner);
    if(other&&other!==owner) this.refreshKit(other);
    this.event('command',hero.x,hero.y,{player,text:'Inventory updated'});
  }

  gearAttack(hero,shape,origin,angle,reach,power,color,options={}) {
    const end=traceLine(origin,polar(origin,angle,reach),(x,y)=>this.pointWalkable(x,y)).point;
    const width=options.width||23;
    const area=shape==='area';
    const site=area&&options.target?options.target:origin;
    for(const foe of this.enemies) {
      if(foe.hp<=0||distance(foe,site)>reach+foe.radius||!this.clear(site,foe)) continue;
      if(!area) {
        const delta=angleDifference(bearing(origin,foe),angle);
        if(shape==='arc'&&Math.abs(delta)>1.06) continue;
        if(shape==='line'&&(Math.abs(delta)>PI/2||segmentDistance(foe,origin,end)>width+foe.radius)) continue;
        if(shape==='square') {
          const dx=foe.x-origin.x,dy=foe.y-origin.y;
          const forward=dx*Math.cos(angle)+dy*Math.sin(angle),side=Math.abs(-dx*Math.sin(angle)+dy*Math.cos(angle));
          if(forward<-foe.radius||forward>reach+foe.radius||side>reach*.47+foe.radius) continue;
        }
      }
      this.hitEnemy(foe,power,hero);
      if(options.slow&&foe.hp>0){foe.disrupted=this.t+1.6;foe.disruptPower=.2;}
      if(options.knock&&foe.hp>0) this.knock(foe,origin,options.knock);
    }
    this.effect(area?'burst':shape,site,{color,angle,radius:reach,spread:1.06,x2:end.x,y2:end.y,width,tier:2},.43);
  }

  specialGearMove(hero,msg) {
    const move=msg.move, kit=hero.kit;
    if(!kit.moves.includes(move)||hero.channel||hero.ultimateCharge||this.t<hero.global||(hero.itemCD[move]||0)>this.t) return;
    const aim=msg.x===undefined?hero.angle:bearing(hero,msg);
    this.startCooldown(hero,'item:'+move,ITEM_MOVES[move][1]);
    hero.global=this.t+.37;
    const stacks=kit.moveCounts[move]||1;
    const power=(35+kit.damage*.70)*stacks*this.value('cast.power')*this.attackCondition(hero);
    const color='#ccddfc';
    if(move==='dash') {
      const point=polar(hero,aim,138+Math.min(100,kit.speed*260+32*(stacks-1)));
      const end=traceLine(hero,point,(x,y)=>this.walkable(x,y,hero.radius,false,true)).point;
      this.move(hero,end.x-hero.x,end.y-hero.y);hero.itemGuard=this.t+.72;
      this.effect('ripple',hero,{radius:62,color},.5);
    } else if(['mend','renew','ward','cleanse'].includes(move)) {
      for(const ally of this.heroes) if(ally.status==='up'&&distance(hero,ally)<170&&this.clear(hero,ally)) {
        if(move==='cleanse') {ally.afflictions={};ally.pending.forEach(hit=>{delete hit.affliction;});}
        else if(move==='ward') ally.itemGuard=Math.max(ally.itemGuard,this.t+2.35*stacks);
        else {
          ally.hp=Math.min(ally.maxHp,ally.hp+ally.maxHp*stacks*(move==='mend'?.23:.12));
          if(move==='renew') ally.renew=Math.max(ally.renew,this.t+6*stacks);
        }
      }
      this.effect('bubble',hero,{radius:170,color},.7);
    } else if(move==='rend') this.gearAttack(hero,'arc',hero,aim,118,power,color,{knock:42});
    else if(move==='quake') this.gearAttack(hero,'square',hero,aim,122,power*1.35,color,{slow:true});
    else if(move==='salvo') for(const angle of [aim-.25,aim,aim+.25]) this.gearAttack(hero,'line',hero,angle,250,power*.70,color);
    else if(move==='nova') this.gearAttack(hero,'area',hero,aim,126,power*1.18,color);
    this.event('wind',hero.x,hero.y);
  }

  skillLayer(hero,skill,aim) {
    const tier=skill.tier, attack=!['shield','chant','disrupt','barrier'].includes(skill.mode);
    const power=skill.power*(hero.owner?1:this.value('party.cpuDamage'))*this.attackCondition(hero);
    const utilityPower=16+hero.kit.damage*.25+tier*1.18;
    const end=traceLine(hero,polar(hero,aim.angle,Math.min(153,skill.range)),(x,y)=>this.pointWalkable(x,y)).point;
    const color=HEROES[hero.kind].light;
    if(tier>=9&&attack) this.gearAttack(hero,'arc',hero,aim.angle,74,power*.09,color,{knock:14,slow:true});
    if(tier>=12) this.gearAttack(hero,'area',hero,aim.angle,68,attack?power*.20:utilityPower*.52,color,{target:end});
    if(tier>=15&&attack) this.gearAttack(hero,'line',hero,aim.angle,Math.min(310,skill.range*1.13),power*.16,color);
    if(tier>=18) hero.hp=Math.min(hero.maxHp,hero.hp+hero.maxHp*.035);
    if(tier>=21) hero.itemGuard=this.t+.65;
    if(tier>=24) for(const side of [-.40,.40]) this.gearAttack(hero,'line',hero,aim.angle+side,125,(attack?power:utilityPower)*.16,color);
    if(tier>=27) for(const foe of this.enemies) if(foe.hp>0&&foe.hp<foe.maxHp*.30&&distance(foe,end)<78&&this.clear(end,foe)) {
      this.hitEnemy(foe,(attack?power:utilityPower)*.32,hero);
    }
    if(tier===30) this.gearAttack(hero,'area',hero,aim.angle,120,(attack?power:utilityPower)*.30,color);
    for(const rune of hero.kit.runes) {
      const [,shape,runeColor]=RUNE_TYPES[rune.type];
      this.gearAttack(hero,shape,hero,aim.angle,shape==='line'?235:101,(8+rune.tier*2.35)*this.attackCondition(hero),runeColor);
    }
  }

  collectLoot(dt) {
    const attraction=this.value('loot.attract'),pool=Math.min(this.value('loot.pool'),attraction*.65);
    const buckets=new Map(),cell=Math.max(8,pool);
    for(const drop of this.loot) {
      if(drop.kind< -1||this.t-drop.born<.35) continue;
      const x=Math.floor(drop.x/cell),y=Math.floor(drop.y/cell);
      let merged=false;
      for(let dy=-1;dy<=1&&!merged;dy++) for(let dx=-1;dx<=1&&!merged;dx++) {
        const stack=buckets.get((x+dx)+','+(y+dy)+','+drop.kind);
        if(stack&&distance(stack,drop)<pool&&this.clear(stack,drop)) {
          stack.qty+=drop.qty;drop.qty=0;merged=true;
        }
      }
      const key=x+','+y+','+drop.kind;
      if(!merged&&!buckets.has(key)) buckets.set(key,drop);
    }
    const heroes=this.heroes.filter(h=>h.status==='up');
    this.loot=this.loot.filter(drop=>{
      if(!drop.qty||drop.kind===-4&&this.t>=drop.until) return false;
      if(this.t-drop.born<.35) return true;
      const collect=Math.min(attraction,this.value('loot.collect'));
      if(drop.kind===-4) {
        const recipient=heroes.filter(h=>h.hp<h.maxHp-.01&&distance(h,drop)<=collect&&this.clear(h,drop))
          .sort((a,b)=>distance(a,drop)-distance(b,drop))[0];
        if(!recipient) return true;
        recipient.hp=Math.min(recipient.maxHp,recipient.hp+Math.max(6,recipient.maxHp*drop.heal));
        this.event('heal',drop.x,drop.y);return false;
      }
      const picker=heroes.filter(h=>distance(h,drop)<attraction&&this.clear(h,drop)).sort((a,b)=>distance(a,drop)-distance(b,drop))[0];
      if(!picker) return true;
      const d=distance(drop,picker);
      if(d>collect) {
        const step=Math.min(d,dt*(130+(attraction-d)*3));
        const next=polar(drop,bearing(drop,picker),step);
        drop.x=next.x;drop.y=next.y;return true;
      }
      if(drop.kind===-2){this.keys.add(drop.key);this.event('key',drop.x,drop.y,{text:'Iron key collected'});}
      else if(drop.kind===-3) {
        const inventory=this.data.inventory;
        inventory.items.push({...drop.item,id:++inventory.next});
        inventory.revision++;
        this.event('loot',drop.x,drop.y,{text:gearName(drop.item)+' added to party inventory'});
      } else {
        if(drop.kind===-1) this.data.coins+=drop.qty;
        else this.data.materials[drop.kind]+=drop.qty;
        this.event('loot',drop.x,drop.y,{coin:drop.kind===-1});
      }
      return false;
    });
    for(const gem of this.map.gems) if(!this.gems.has(gem.id)&&heroes.some(h=>distance(h,gem)<Math.min(55,attraction)&&this.clear(h,gem))) {
      this.gems.add(gem.id);this.event('key',gem.x,gem.y,{text:'Gems '+this.gems.size+'/'+this.map.gems.length});
    }
  }

  aim(hero, stats, target, quick=false) {
    const aimed=target && distance(hero,target)>5;
    let angle=aimed ? bearing(hero,target) : hero.angle;
    let length=aimed ? Math.min(stats.range,distance(hero,target)) : stats.range;
    if (quick && ['fireball','arrows','beam'].includes(stats.mode)) {
      const choices=this.enemies.filter(e=>e.hp>0 && distance(hero,e)<stats.range+1 &&
        Math.abs(angleDifference(bearing(hero,e),angle))<0.30 && this.clear(hero,e));
      choices.sort((a,b)=>distance(hero,a)-distance(hero,b));
      if (choices.length) { angle=bearing(hero,choices[0]); length=distance(hero,choices[0]); }
      else length=stats.range;
    }
    if (['line','arrows','beam','sweep','square'].includes(stats.mode)) length=stats.range;
    if (!aimed && stats.mode==='barrier') length=109;
    const destination=polar(hero,angle,length);
    const clipped=aimTrace(hero,destination,stats.mode,(x,y)=>this.pointWalkable(x,y));
    return {angle,x:clipped.point.x,y:clipped.point.y,valid:distance(hero,clipped.point)>28,raw:destination};
  }

  cooldownDeadline(hero,power) {
    if(power==='ultimate') return hero.ultimateCD;
    if(power.startsWith('item:')) return hero.itemCD[power.slice(5)]||0;
    return hero.cds[+power]||0;
  }

  startCooldown(hero,power,seconds) {
    this.collectReadyPulses(hero);
    const deadline=this.t+seconds;
    if(power==='ultimate') hero.ultimateCD=deadline;
    else if(typeof power==='number') hero.cds[power]=deadline;
    else hero.itemCD[power.slice(5)]=deadline;
    if(seconds>=READY_FEEDBACK_MIN) hero.cooldownSpans[power]=seconds;
    else delete hero.cooldownSpans[power];
  }

  collectReadyPulses(hero) {
    while(hero.readyPulses.length&&hero.readyPulses[0][0]<this.t-READY_FEEDBACK_LIFE) hero.readyPulses.shift();
    for(const [power,seconds] of Object.entries(hero.cooldownSpans)) {
      const deadline=this.cooldownDeadline(hero,power);
      if(deadline>this.t) continue;
      delete hero.cooldownSpans[power];
      if(hero.status==='up'&&(!power.startsWith('item:')||hero.kit.moves.includes(power.slice(5)))) {
        hero.readyPulses.push([this.t,seconds]);
      }
    }
  }

  awardXP(amount) {
    this.data.xp+=amount;
    this.data.stats.xpEarned+=amount;
  }

  ultimateTier(kind) {
    return this.data.stats.xpEarned>=ULTIMATE_UNLOCK?this.data.ultimateRanks[kind]:0;
  }

  upgradeUltimate(player,msg) {
    if(this.rematch||!this.shops.has(player)||!this.heroes[msg.hero]) return;
    const tier=this.ultimateTier(msg.hero);
    if(!tier||tier>=ULTIMATE_MAX||msg.expected!==tier) return;
    const cost=ultimateCost(tier);
    if(this.data.xp<cost.xp||this.data.coins<cost.coins||this.data.materials[4]<cost.runes) return;
    this.data.xp-=cost.xp;this.data.coins-=cost.coins;this.data.materials[4]-=cost.runes;
    this.data.ultimateRanks[msg.hero]++;
    const hero=this.heroes[msg.hero];
    this.event('shop',hero.x,hero.y,{player,text:ULTIMATE_DATA[msg.hero].name+' upgraded to tier '+(tier+1)});
  }

  ultimateCommand(hero,msg) {
    if(msg.type==='ultimate-cancel') {this.cancelUltimate(hero);return;}
    if(msg.type==='ultimate-start') {
      if(hero.ultimateCharge||!this.ultimateTier(hero.kind)||hero.channel||hero.global>this.t||hero.ultimateCD>this.t) return;
      hero.ultimateCharge={since:this.t, expires:this.t+.75, pulses:0, radius:90};
      return;
    }
    const charge=hero.ultimateCharge;
    if(!charge||this.t>charge.expires) return;
    if(msg.type==='ultimate-keep') {charge.expires=this.t+.75;return;}
    const stage=ultimateStage(this.t-charge.since);
    hero.ultimateCharge=null;
    if(!stage) return;
    const data=ULTIMATE_DATA[hero.kind];
    const origin={x:hero.x,y:hero.y};
    const radius=Number.isFinite(msg.radius)?clamp(msg.radius,210,1900):540;
    const boost=[1,1.65,2.6][stage-1];
    const cast={hero:hero.kind,origin,radius,stage,boost,at:this.t+.34};
    this.ultimateBursts.push(cast);
    this.startCooldown(hero,'ultimate',data.cooldown*[1,1.28,1.65][stage-1]);
    hero.global=this.t+.48;
    hero.lastCast=this.lastAttack=this.t;
    this.noise(hero,Math.min(radius,650));
    this.effect('ultimate',origin,{hero:hero.kind,color:data.color,radius,stage,phase:'signal'},.62);
    this.event('ultimate',hero.x,hero.y,{hero:hero.kind,stage,text:data.name});
  }

  cancelUltimate(hero) {
    const charge=hero.ultimateCharge;
    if(!charge) return;
    const cooldown=ULTIMATE_DATA[hero.kind].cooldown*.5;
    if(charge.pulses&&hero.ultimateCD<this.t+cooldown) this.startCooldown(hero,'ultimate',cooldown);
    hero.ultimateCharge=null;
  }

  tickUltimate(hero) {
    const charge=hero.ultimateCharge;
    if(!charge) return;
    if(this.t>charge.expires) {this.cancelUltimate(hero);return;}
    const age=this.t-charge.since;
    if(age<ULTIMATE_BASE) return;
    hero.lastCast=this.t;
    if(charge.pulses<7&&age>=ULTIMATE_BASE+charge.pulses*.58) {
      charge.pulses++;
      this.resolveUltimate({hero:hero.kind,origin:hero,radius:charge.radius,stage:1,boost:.5/7,aura:true});
    }
  }

  resolveUltimate({hero:kind,origin,radius,stage,boost,aura}) {
    const source=this.heroes[kind],data=ULTIMATE_DATA[kind];
    const inRange=target=>distance(origin,target)<=radius&&this.clear(origin,target);
    const tier=this.ultimateTier(kind)||1;
    const factor=(1+(tier-1)*.31)*boost;
    const power=(56+source.kit.damage*.85+this.skill(source,0).power*.66)*factor*this.attackCondition(source);
    this.effect('ultimate',origin,{hero:kind,color:data.color,radius,stage,phase:aura?'aura':'impact'},aura?.65:1.5);
    for(const foe of this.enemies) {
      if(foe.hp<=0||!inRange(foe)) continue;
      this.hitEnemy(foe,power*[1.1,.93,1.34,.53][kind],source);
      if(this.rematch?.outcome) return;
      if(foe.hp>0) {
        foe.disrupted=Math.max(foe.disrupted||0,this.t+Math.min(10,(aura?.85:2.8)*boost+.55));
        foe.disruptPower=Math.max(foe.disruptPower||0,[.26,.41,.38,.56][kind]*(aura?.5:1));
        if(kind===0) this.knock(foe,origin,(aura?8:42)*boost);
        if(kind===1||kind===2) foe.ultimateSlow=Math.max(foe.ultimateSlow||0,this.t+(aura?.56:(kind===1?2.1:3.7)*boost));
      }
    }
    for(const ally of this.heroes) if(ally.status==='up'&&inRange(ally)) {
      if(kind===1) ally.fleet=Math.max(ally.fleet,this.t+(aura?.7:3*boost));
      if(kind===0||kind===2) ally.itemGuard=Math.max(ally.itemGuard,this.t+(aura?.48:(kind===2?2.2:1.7)*boost));
      if(kind===3) {
        ally.hp=Math.min(ally.maxHp,ally.hp+ally.maxHp*.30*factor);
        if(!aura) {ally.afflictions={};ally.pending.forEach(hit=>{delete hit.affliction;});}
      }
      if(!aura) this.effect('bubble',ally,{radius:31,color:data.color},1.25);
    }
    if(kind===0||kind===2) this.hitProps(origin,power*(kind===0?1.5:.63),inRange);
    if(!aura) this.effect('ultimate',origin,{hero:kind,color:data.color,radius,stage,phase:'residue'},3.4);
  }

  cast(hero,slot,target,channel,quick=false) {
    const skill=this.skill(hero,slot);
    if (hero.channel || hero.ultimateCharge || this.t<hero.global || this.t<hero.cds[slot]) { if (hero.owner) this.event('unready',hero.x,hero.y,{player:hero.owner}); return false; }
    const aim=this.aim(hero,skill,target,quick);
    if (['barrier','hail','fireball'].includes(skill.mode) && !aim.valid) return false;
    hero.angle=aim.angle;
    hero.aimed=true;
    hero.lastCast=this.t;
    const blessed=this.blessed(hero);
    const rate=tunedHero(this.tuning,hero.kind,'rate')*(hero.afflictions.slow?.73:1)*(blessed?this.value('cast.chantSpeed'):1);
    hero.global=this.t+this.value('cast.lock')/rate;
    this.lastAttack=this.t;
    this.noise(hero,hero.owner?330:235);
    this.skillLayer(hero,skill,aim);
    if (skill.duration) {
      const tapTime={arrows:0.59,shield:0.65,chant:0.95,beam:0.58}[skill.mode];
      hero.channel={slot,start:this.t,until:this.t+(channel?skill.duration:tapTime*this.value('cast.duration')),tick:this.t,aim:target||aim,quick};
      if (hero.owner) this.event('cast',hero.x,hero.y,{hero:hero.kind,slot});
      this.channelTick(hero);
    } else {
      this.startCooldown(hero,slot,skill.cd/rate);
      this.resolve(hero,skill,aim);
      this.event('cast',hero.x,hero.y,{hero:hero.kind,slot});
    }
    return true;
  }

  stopChannel(hero) {
    if (!hero.channel) return;
    const slot=hero.channel.slot;
    hero.channel=null;
    this.startCooldown(hero,slot,this.skill(hero,slot).cd/(tunedHero(this.tuning,hero.kind,'rate')*(hero.afflictions.slow?.73:1)*(this.blessed(hero)?this.value('cast.chantSpeed'):1)));
    hero.global=Math.max(hero.global,this.t+0.14);
  }

  blessed(hero) {
    return this.heroes.some(p=>p.kind===3 && p.status==='up' && p.channel?.slot===1 && distance(p,hero)<this.skill(p,1).range);
  }

  protected(hero) {
    return hero.itemGuard>this.t||this.heroes.some(p=>p.kind===0 && p.status==='up' && p.guard>this.t && distance(p,hero)<this.skill(p,1).range);
  }

  channelTick(hero) {
    const active=hero.channel;
    if (!active) return;
    if (!Number.isFinite(active.until) || this.t>=active.until || hero.status!=='up') { this.stopChannel(hero); return; }
    if (this.t+0.0001<active.tick) return;
    const skill=this.skill(hero,active.slot);
    if (!skill.duration || !skill.interval) { this.stopChannel(hero); return; }
    active.tick=this.t+skill.interval/(hero.afflictions.slow?.73:1)/(this.blessed(hero)&&skill.mode!=='chant'?1+(this.value('cast.chantSpeed')-1)*0.69:1);
    if (skill.mode==='chant') {
      for (const member of this.heroes) if (member.status==='up' && distance(member,hero)<skill.range && this.clear(member,hero)) {
        member.hp=Math.min(member.maxHp,member.hp+skill.power);
      }
      if (Math.round((this.t-active.start)*2)%3===0) this.event('heal',hero.x,hero.y);
    } else if (skill.mode!=='shield') {
      const aim=this.aim(hero,skill,active.aim,active.quick);
      active.quick=false;
      hero.angle=aim.angle;
      this.resolve(hero,skill,aim);
    }
  }

  resolve(hero,skill,aim) {
    const {mode,range,width,power,stage:tier}=skill;
    const color=mode==='fireball'?'#ff9e53':HEROES[hero.kind].light;
    const end={x:aim.x,y:aim.y};
    const scale=tunedHero(this.tuning,hero.kind,'damage')*this.attackCondition(hero)*(this.blessed(hero)?this.value('cast.chantDamage'):1)*(hero.owner?1:this.value('party.cpuDamage'));
    const hurt=(enemy,m=1)=>this.hitEnemy(enemy,power*m*scale,hero);
    const sameSide=(e,r=range)=>distance(e,hero)<r+e.radius && this.clear(hero,e);
    const show=(kind,data={},time)=>this.effect(kind,hero,{angle:aim.angle,color,tier,...data},time);
    const arc=(target,spread)=>
      sameSide(target) && Math.abs(angleDifference(bearing(hero,target),aim.angle))<spread;
    const line=target=>sameSide(target) &&
      segmentDistance(target,hero,end)<width+target.radius && Math.cos(angleDifference(bearing(hero,target),aim.angle))>0;
    const square=target=>{
      const dx=target.x-hero.x,dy=target.y-hero.y;
      const forward=dx*Math.cos(aim.angle)+dy*Math.sin(aim.angle);
      const side=-dx*Math.sin(aim.angle)+dy*Math.cos(aim.angle);
      return forward>=-target.radius && forward<range+target.radius && Math.abs(side)<range/2+target.radius && this.clear(hero,target);
    };
    if (mode==='guard') {
      hero.guard=this.t+this.value('cast.guard')+tier*0.22;
      for (const other of this.heroes) if (distance(hero,other)<range) {
        other.pending.length=0;
      }
      this.projectiles=this.projectiles.filter(p=>!p.enemy || distance(p,hero)>range);
      for (const enemy of this.enemies) if (enemy.hp>0 && sameSide(enemy)) {
        hurt(enemy,Math.abs(angleDifference(bearing(hero,enemy),aim.angle))<1.3 ? 1 : 0.58);
        this.knock(enemy,hero,43+10*tier);
        if (tier>=2) enemy.disrupted=this.t+1.4;
      }
      this.hitProps(hero,power*scale,sameSide);
      show('bubble',{radius:range},0.58);
      show('arc',{radius:range,spread:1.25},0.32);
      return;
    }
    if (mode==='barrier') {
      const a=polar(end,aim.angle+PI/2,width/2), b=polar(end,aim.angle-PI/2,width/2);
      const left=traceLine(end,a,(x,y)=>this.pointWalkable(x,y)).point;
      const right=traceLine(end,b,(x,y)=>this.pointWalkable(x,y)).point;
      this.barriers.push({id:++this.uid,x:end.x,y:end.y,a:left,b:right,hp:power,maxHp:power,until:this.t+9+tier*2.5,tier});
      show('burst',{x:end.x,y:end.y,radius:width*0.52},0.32);
      return;
    }
    if (mode==='hail') {
      this.fields.push({id:++this.uid,kind:'hail',x:end.x,y:end.y,radius:width,until:this.t+0.77+tier*0.33,
        next:this.t+0.32,interval:0.34,hero:hero.kind,power:power*scale*0.70,tier,color});
      show('target',{x:end.x,y:end.y,radius:width},0.32);
      return;
    }
    if (mode==='fireball') {
      this.projectiles.push({id:++this.uid,x:hero.x,y:hero.y,enemy:false,angle:aim.angle,endX:end.x,endY:end.y,
        expiry:this.t+1,speed:880,radius:width,damage:power*scale,hero:hero.kind,type:'fireball',tier,color});
      return;
    }
    if (mode==='arrows') {
      const angles=tier>=2?[aim.angle-0.075,aim.angle,aim.angle+0.075]:[aim.angle];
      for (const angle of angles) {
        this.projectiles.push({id:++this.uid,x:hero.x,y:hero.y,enemy:false,angle,endX:null,endY:null,
          expiry:this.t+range/780,speed:780,radius:Math.max(4,width*0.40),damage:power*scale*(angles.length>1?0.76:1),
          hero:hero.kind,type:'arrow',tier,color});
      }
      this.event('bow',hero.x,hero.y);
      return;
    }
    if (mode==='disrupt') {
      for (const enemy of this.enemies) if (enemy.hp>0 && sameSide(enemy)) {
        enemy.disrupted=this.t+4.7+tier*1.4; enemy.disruptPower=Math.min(0.82,power);
        if (tier>=2 && enemy.wind) { enemy.wind=null; enemy.next=this.t+0.7; }
      }
      show('disrupt',{radius:range},0.7);
      return;
    }
    if (mode==='line' || mode==='beam') {
      for (const enemy of this.enemies) if (enemy.hp>0 && line(enemy)) hurt(enemy);
      this.hitProps(hero,power*scale,line);
      show(mode,{x2:end.x,y2:end.y,width},mode==='beam'?0.27:0.24);
      return;
    }
    if (mode==='sweep') {
      const spread=0.92+tier*0.21;
      for (const enemy of this.enemies) if (enemy.hp>0 && arc(enemy,spread)) {
        hurt(enemy); this.knock(enemy,hero,27+tier*15);
      }
      this.hitProps(hero,power*scale,p=>arc(p,spread));
      show('arc',{radius:range,spread},0.32);
      return;
    }
    if (mode==='square') {
      for (const enemy of this.enemies) {
        if (enemy.hp>0 && square(enemy)) {
          hurt(enemy);
          if (tier) this.knock(enemy,hero,30+tier*10);
        }
      }
      this.hitProps(hero,power*scale*1.25,square);
      show('square',{radius:range},0.44);
      if (tier>=2) this.fields.push({id:++this.uid,kind:'echo',...polar(hero,aim.angle,range),radius:range*0.70,tier,color,
        next:this.t+0.28,until:this.t+0.31,interval:1,hero:hero.kind,power:power*scale*0.70});
    }
  }

  hitProps(source,power,inside) {
    for (const prop of this.props) {
      const shape=FIXTURE[prop.type];
      if (shape.hp && prop.hp<=0 || !inside({...prop,radius:shape.radius})) continue;
      this.touchProp(prop,source,power);
    }
  }

  touchProp(prop,source,power=0) {
    const shape=FIXTURE[prop.type];
    if (!shape || shape.hp && prop.hp<=0 || !power&&prop.motion>this.t) return;
    prop.motion=this.t+(power?0.67:0.44);
    if (shape.hp) {
      if (power) prop.hp=Math.max(0,prop.hp-Math.round(power*this.value('env.fixtureDamage')));
      if (prop.hp<=0) {
        this.effect('burst',prop,{radius:shape.radius*2.1,color:'#cc9d6f'},0.52);
        this.event('break',prop.x,prop.y);
        return;
      }
      const angle=bearing(source,prop);
      const destination=polar(prop,angle,(power?Math.min(66,22+power*0.88):16)*this.value('env.slide'));
      const spot=traceLine(prop,destination,(x,y)=>this.walkable(x,y,shape.radius*0.7)&&!this.props.some(other=>
        other!==prop&&this.propBlocks(other,x,y,shape.radius))).point;
      prop.x=spot.x; prop.y=spot.y;
      prop.angle+=power?0.22:0.10;
    }
    if (prop.type==='pool'||prop.type==='fountain') {
      this.effect('ripple',prop,{radius:shape.radius+12,color:'#81dae7'},0.58);
    }
    this.event('prop',prop.x,prop.y,{water:prop.type==='pool'||prop.type==='fountain'});
  }

  noise(source,range) {
    if (this.heroes.every(h=>!h.owner || distance(h,source)>this.value('enemy.awake'))) return;
    for (const e of this.enemies) if (e.hp>0 && distance(e,source)<range && this.clear(e,source)) {
      e.hearing=this.t+2;
    }
  }

  hitEnemy(enemy,power,source) {
    if (enemy.hp<=0) return;
    const blocked=enemy.ward>this.t ? 0.44 : 1;
    const amount=Math.max(1,Math.round(power*(1-enemy.armor)*blocked));
    enemy.hp=Math.max(0,enemy.hp-amount);
    enemy.hearing=this.t+2.9;
    enemy.alerted=true;
    if (this.t-this.lastHit>this.value('loot.chainTime')) this.chain=0;
    this.lastHit=this.t;
    this.lastEngaged=this.t;
    this.effect('number',enemy,{text:String(amount),color:blocked<1?'#a9cbda':'#fff1cb',dy:enemy.radius},0.58);
    this.event('hit',enemy.x,enemy.y);
    if (enemy.hp>0) return;
    if(this.rematch) {
      if(enemy.rank===5) this.finishRematch(true);
      return;
    }
    if(enemy.rank===5&&!this.data.bosses?.includes(this.map.dungeon)) this.data.bosses=[...(this.data.bosses||[]),this.map.dungeon];
    this.chain++;
    this.data.stats.kills++;
    this.awardXP(Math.round(([0,5,12,21,118,230][enemy.rank]+this.map.dungeon*2)*this.value('loot.xp')*(1+Math.min(this.value('loot.chainCap'),(this.chain-1)*this.value('loot.chainStep')))));
    this.drop(enemy,[0,4,10,17,39,67][enemy.rank]+this.map.dungeon, [0,1,2,4,7,12][enemy.rank]);
    if(Math.random()<[0,.035,.18,.48,.95,1][enemy.rank]) {
      this.loot.push({id:++this.uid,x:enemy.x,y:enemy.y,kind:-4,qty:1,born:this.t,until:this.t+4.5+enemy.rank*1.65,
        heal:[0,.13,.21,.33,.5,.7][enemy.rank],size:enemy.rank});
    }
    if(Math.random()<[0,.009,.035,.080,.9,1][enemy.rank]) this.lootGear(enemy,enemy.rank===5?4:enemy.rank===4?2:1,source);
    if (enemy.key && !this.opened.has('lock'+enemy.room) && !this.keys.has(enemy.key)) {
      this.loot.push({x:enemy.x,y:enemy.y,id:++this.uid,kind:-2,key:enemy.key,qty:1,born:this.t});
    }
    this.effect('burst',enemy,{radius:enemy.radius*2.9,color:enemy.eyes,tier:enemy.rank>=4?2:0},0.62);
    if (enemy.rank>=4) {
      this.updateGates();
      this.event('victory',enemy.x,enemy.y);
    }
  }

  nextLanding(origin,x,y) {
    const end={x,y};
    const point=traceLine(origin,end,(a,b)=>this.pointWalkable(a,b)).point;
    return {x:point.x,y:point.y};
  }

  drop(origin,coins,parts) {
    coins=Math.round(coins*this.value('loot.coins'));
    parts=Math.round(parts*this.value('loot.parts'));
    const count=Math.min(6,Math.ceil(coins/6));
    for (let i=0;i<count+parts;i++) {
      const scatter=polar(origin,i*2.399+Math.random(),18+Math.random()*(i>=count?69:51));
      const at=this.nextLanding(origin,scatter.x,scatter.y);
      const kind=i<count ? -1 : Math.floor(Math.random()*5);
      const qty=kind===-1 ? Math.floor(coins/count)+(i<coins%count?1:0) : origin.rank>=3 ? 2 : 1;
      this.loot.push({...at,id:++this.uid,kind,qty,born:this.t});
    }
  }

  knock(enemy,source,amount) {
    if (enemy.hp<=0) return;
    const factor=enemy.rank>=4 ? 0.14 : enemy.rank===3 ? 0.58 : 1;
    const dir=bearing(source,enemy);
    const end=polar(enemy,dir,amount*factor*this.value('cast.knock'));
    const clipped=traceLine(enemy,end,(x,y)=>this.walkable(x,y,Math.min(enemy.radius,30),true)).point;
    this.move(enemy,clipped.x-enemy.x,clipped.y-enemy.y,true);
  }

  queueDamage(hero,enemy,damage,other=false) {
    if (hero.status!=='up'||this.protected(hero)) return;
    const disruption=enemy.disrupted>this.t ? enemy.disruptPower||0.35 : 0;
    const accuracy=(enemy.rank>=4?0.98:0.91)-tunedHero(this.tuning,hero.kind,'defense')-disruption*0.31;
    if (Math.random()>accuracy) {
      this.effect('number',hero,{text:'Miss',color:'#aebea9',dy:19},0.40);
      return;
    }
    const shield=this.heroes.find(h=>h.kind===2 && h.channel?.slot===1 && h.status==='up' && distance(h,enemy)<this.skill(h,1).range);
    const low=0.68+Math.pow(Math.random(),1+disruption*4)*0.32;
    const multiplier=this.value('enemy.'+this.data.difficulty)*(shield?1-Math.min(this.skill(shield,1).power,0.74):1);
    const rating=tunedHero(this.tuning,hero.kind,'armor')+(hero.kit?.armor||0);
    const armor=armorSoak(rating);
    const amount=Math.max(1,Math.round(damage*low*(1-armor)*multiplier*(1-disruption*0.13)*(other?0.9:1)));
    hero.pending.push({at:this.t+this.value('cast.reaction'),amount,affliction:enemy.affliction});
    if (hero.pending.length>1 && hero.pending.at(-2).at>hero.pending.at(-1).at) hero.pending.sort((a,b)=>a.at-b.at);
  }

  applyDamage(hero,dmg,affliction) {
    if (hero.status!=='up' || this.protected(hero)) return;
    hero.hp=Math.max(0,hero.hp-dmg);
    hero.hits++;
    hero.lastHurt=this.t;
    if(affliction&&hero.hp>0) this.applyAffliction(hero,affliction);
    this.effect('number',hero,{text:'−'+dmg,color:'#ff9290',dy:24},0.63);
    this.event('hurt',hero.x,hero.y,{hero:hero.kind});
    if (hero.hp>0) return;
    this.stopChannel(hero);this.cancelUltimate(hero);
    hero.pending=[];
    hero.status=this.data.difficulty==='Easy'?'stunned':'fallen';
    hero.until=this.t+this.value('party.stun'); hero.revive=0;
    this.event('down',hero.x,hero.y,{hero:hero.kind});
    this.effect('burst',hero,{radius:36,color:HEROES[hero.kind].color},0.65);
  }

  updateHero(hero,dt) {
    while (hero.pending.length&&hero.pending[0].at<=this.t) {
      const hit=hero.pending.shift();this.applyDamage(hero,hit.amount,hit.affliction);
    }
    if (hero.status==='stunned') {
      if (this.t>=hero.until) {hero.status='up'; hero.hp=hero.maxHp*this.value('party.stunHealth'); this.event('heal',hero.x,hero.y);}
      return;
    }
    if (hero.status==='fallen') {
      if (this.data.difficulty!=='Medium') return;
      const reviver=this.heroes.find(h=>h.status==='up' && h.owner && distance(h,hero)<32 &&
        !this.inputs.get(h.owner)?.target&&Math.hypot(this.inputs.get(h.owner)?.x||0,this.inputs.get(h.owner)?.y||0)<0.13 && (h.lastCast||-100)<this.t-0.24 && !h.channel);
      if (!reviver) {hero.revive=0; return;}
      if (hero.reviver!==reviver.kind) hero.revive=0;
      hero.reviver=reviver.kind;
      hero.revive+=dt;
      if (hero.revive>=this.value('party.revive')) {hero.hp=hero.maxHp*this.value('party.reviveHealth'); hero.status='up'; hero.revive=0; this.event('heal',hero.x,hero.y);}
      return;
    }
    this.tickUltimate(hero);
    for(const [key,until] of Object.entries(hero.afflictions)) if(until<=this.t) delete hero.afflictions[key];
    if(hero.afflictions.drain&&this.t>=hero.drainAt) {
      hero.drainAt=this.t+.8;
      this.applyDamage(hero,Math.max(2,Math.round(hero.maxHp*.025)));
      if(hero.status!=='up') return;
    }
    if(hero.afflictions.cool) {
      for(let i=0;i<hero.cds.length;i++) if(hero.cds[i]>this.t) hero.cds[i]+=dt*.35;
      for(const key of Object.keys(hero.itemCD)) if(hero.itemCD[key]>this.t) hero.itemCD[key]+=dt*.35;
    }
    if (hero.renew>this.t||this.t-hero.lastHurt>this.value('party.regenDelay')) hero.hp=Math.min(hero.maxHp,hero.hp+(2.2+hero.maxHp*0.0058)*dt*this.value('party.regen')*(hero.renew>this.t?5:1));
    if (hero.owner) {
      const claim=this.dragClaim.get(hero.owner);
      let input=this.inputs.get(hero.owner);
      if (claim?.promoted && claim.expires>this.t) {
        const point=this.course(hero,claim.target);
        const d=point?distance(hero,point):0;
        input=d>5?{x:(point.x-hero.x)/d,y:(point.y-hero.y)/d,expire:this.t+1}:null;
      }
      if (claim && !claim.promoted) input=null;
      if(input&&input.expire>=this.t) {
        const velocity=this.value('party.speed')*(1+hero.kit.speed+(hero.fleet>this.t?.23:0))*(hero.afflictions.slow?.66:1);
        if(input.target) {
          const angle=bearing(hero,input.target), gap=distance(hero,input.target);
          const point=polar(hero,angle,Math.min(gap,velocity*dt));
          if(gap<=2||!this.move(hero,point.x-hero.x,point.y-hero.y,false,true)) this.inputs.delete(hero.owner);
          else {
            hero.walk=this.t+.1;
            if((hero.lastCast||-100)<this.t-.8&&!hero.channel) hero.angle=angle;
          }
        } else if(Math.hypot(input.x,input.y)>.12) {
          if((hero.lastCast||-100)<this.t-.8&&!hero.channel) hero.angle=Math.atan2(input.y,input.x);
          this.move(hero,input.x*velocity*dt,input.y*velocity*dt);hero.walk=this.t+.1;
        }
      }
    } else {
      this.controlCompanion(hero,dt);
    }
    this.channelTick(hero);
  }

  controlCompanion(hero,dt) {
    const claims=[...this.dragClaim.entries()];
    const ordering=claims.find(([,claim])=>!claim.promoted && claim.kind===hero.kind && claim.expires>this.t);
    if (ordering) {
      const {target}=ordering[1];
      const waypoint=this.course(hero,target);
      if (waypoint) this.advance(hero,waypoint,this.value('party.speed'),dt);
      return;
    }
    this.follow(hero);
    const leader=this.heroes[hero.leader];
    if (!leader) return;
    const hold=this.inputs.get(leader.owner);
    const formationHold=hero.holding || hold?.hold && hold.expire>=this.t;
    const ideal=formationGoal(hero,leader,this.value('party.formation'));
    const flank=polar(leader,leader.angle+PI,48+hero.kind*19);
    const dest=this.walkable(ideal.x,ideal.y,15,false,true) && this.clear(leader,ideal) ? ideal :
      this.walkable(flank.x,flank.y,15,false,true) && this.clear(leader,flank) ? flank : leader;
    let followed=false;
    if (!formationHold && distance(hero,dest)>24) {
      const point=this.course(hero,dest);
      if (point) followed=this.advance(hero,point,this.value('party.speed')*(1+hero.kit.speed+(hero.fleet>this.t?.23:0))*(hero.afflictions.slow?.66:1),dt);
    }
    const threats=this.enemies.filter(e=>e.hp>0 && e.alerted && distance(e,hero)<375 && this.clear(hero,e));
    if (!threats.length || this.t<hero.global || hero.channel) return;
    threats.sort((a,b)=>distance(a,hero)-distance(b,hero));
    const target=threats[0], d=distance(hero,target);
    if (!followed && !formationHold && distance(hero,leader)<this.value('party.tether')-40 && hero.kind%3===0 && d>96 && d<210 && distance(target,leader)<245) {
      this.advance(hero,target,this.value('party.speed'),dt);
    }
    const weak=this.heroes.some(h=>h.status==='up' && h.hp/h.maxHp<0.64 && distance(h,hero)<245);
    const imminent=threats.some(e=>e.wind && distance(e,hero)<145);
    if (hero.cds[1]<=this.t && ((hero.kind===0 && imminent) || (hero.kind===2 && d<168) ||
      (hero.kind===3 && weak) || (hero.kind===1 && d<161 && threats.length>2))) {
      const aim=hero.kind===1?polar(hero,bearing(hero,target),Math.min(d*0.62,109)):target;
      if (this.cast(hero,1,aim,hero.kind===2||hero.kind===3)) return;
    }
    if (hero.cds[2]<=this.t && d<this.skill(hero,2).range && (threats.length>1 || target.rank>=2)) {
      if (this.cast(hero,2,target,hero.kind===2)) return;
    }
    if (hero.cds[0]<=this.t && d<this.skill(hero,0).range) this.cast(hero,0,target,false);
  }

  advance(unit,to,speed,dt,enemy=false) {
    const d=distance(unit,to);
    if (d<3) return false;
    const direction=bearing(unit,to);
    const angle=direction;
    if (!unit.channel && ((unit.lastCast||-100)<this.t-0.64 || enemy)) unit.angle=angle;
    const step=Math.min(d,speed*dt);
    const moved=this.move(unit,Math.cos(angle)*step,Math.sin(angle)*step,enemy);
    if (moved) unit.walk=this.t+0.12;
    return moved;
  }

  enemyBehavior(enemy,dt) {
    if (enemy.hp<=0) return;
    const activation=this.value('enemy.awake');
    const visible=this.heroes.some(h=>h.owner&&distance(h,enemy)<activation)||
      this.map.traps.some(trap=>this.activeTraps[trap.id]!==undefined&&insideTrap(trap,enemy));
    if (!visible) {
      if (enemy.awake||enemy.alerted||enemy.wind||enemy.hearing) {
        enemy.awake=0;enemy.alerted=false;enemy.wind=null;enemy.hearing=0;enemy.lastSeen=-100;enemy.path=null;enemy.anchor=null;
      }
      return;
    }
    enemy.awake=1;
    const near=this.heroes.filter(h=>h.status==='up'&&distance(h,enemy)<activation);
    if (!near.length) {this.patrolEnemy(enemy,dt);return;}
    const sight=this.value(enemy.rank>=4?'enemy.bossSight':'enemy.sight');
    if(!enemy.perception||enemy.perception.until<=this.t) {
      enemy.perception={ids:new Set(near.filter(h=>distance(h,enemy)<sight&&this.clear(enemy,h)).map(h=>h.kind)),
        until:this.t+.085+(enemy.id%5)*.010};
    }
    const seen=near.filter(h=>enemy.perception.ids.has(h.kind)&&distance(h,enemy)<sight+12);
    if (seen.length) enemy.lastSeen=this.t;
    if (!enemy.alerted && (seen.length || enemy.hearing>this.t)) {
      enemy.alerted=true; enemy.next=this.t+(enemy.rank===5?0.9:0.45)+Math.random()*0.25;
      this.event(enemy.rank===5?'boss':'alert',enemy.x,enemy.y);
    }
    if (!enemy.alerted || (!enemy.wind&&!seen.length&&enemy.hearing<=this.t&&this.t-enemy.lastSeen>this.value('enemy.alert'))) {
      enemy.alerted=false;
      this.patrolEnemy(enemy,dt);
      return;
    }
    if (enemy.wind) {
      if (this.t>=enemy.wind.until) this.enemyStrike(enemy);
      return;
    }
    const choices=seen.length?seen:near;
    choices.sort((a,b)=>distance(a,enemy)-(a.owner?60:0)-distance(b,enemy)+(b.owner?60:0));
    const target=choices[0], d=distance(enemy,target);
    if (enemy.watch&&distance(target,enemy.watch)>405 && distance(enemy,enemy.home)>92) {
      const back=this.course(enemy,enemy.home,true);
      if (back) this.advance(enemy,back,enemy.speed*0.82,dt,true);
      return;
    }
    const shield=this.heroes.find(h=>h.kind===2 && h.channel?.slot===1 && h.status==='up' && distance(h,enemy)<this.skill(h,1).range);
    const speed=enemy.speed*(shield?1-Math.min(0.68,this.skill(shield,1).power*1.12):1)*
      (enemy.ultimateSlow>this.t?(enemy.rank>=4?.74:.44):1);
    if (enemy.rank===5 && this.bossRecharge(enemy,dt,speed)) return;
    const barrier=this.barriers.find(b=>b.hp>0 && segmentDistance(enemy,b.a,b.b)<enemy.radius+32 &&
      segmentDistance(b,target,enemy)<83);
    const slots=this.threatSlots.get(target.kind)||0;
    const ready=this.t>=enemy.next&&(enemy.rank>=4||slots<4);
    const available=ready?enemy.attacks.filter(key=>{
      const skill=this.attackBook[key];
      return (enemy.cds[key]||0)<=this.t && d<skill.range+target.radius*0.4 &&
        (key!=='ward'||enemy.hp<enemy.maxHp*0.91) && this.clear(enemy,target);
    }):[];
    if (ready&&(available.length||barrier)) {
      let type=available[0] || enemy.attacks[0];
      if (available.length>1) {
        if (enemy.rank===5 && available.length>2) type=available[1+Math.floor(Math.random()*(available.length-1))];
        else if (Math.random()<0.56) type=available[Math.floor(Math.random()*available.length)];
      }
      const skill=this.attackBook[type];
      const angle=bearing(enemy,barrier||target);
      const pos=(skill.type==='self'||skill.type==='ward') ? enemy :
        polar(enemy,angle,Math.min(distance(enemy,barrier||target),skill.range));
      enemy.wind={type,angle,x:pos.x,y:pos.y,until:this.t+skill.wind*this.value('cast.warn')*(enemy.disrupted>this.t?1.29:1),start:this.t,
        barrier:barrier?.id,target:target.kind};
      if(enemy.rank<4) this.threatSlots.set(target.kind,slots+1);
      enemy.angle=angle;
      if (enemy.rank>=4) this.event('wind',enemy.x,enemy.y);
      return;
    }
    const preferred=this.attackBook[enemy.attacks[0]];
    const targetDistance=preferred.type==='bolt' ? 175 : preferred.type==='circle' || preferred.type==='ward' ? 101 : 38;
    if (d<targetDistance && this.clear(enemy,target,true)) {
      if (d<enemy.radius+19) this.advance(enemy,polar(enemy,bearing(target,enemy),TILE),speed*0.3,dt,true);
      return;
    }
    const point=this.course(enemy,target,true);
    if (point) this.advance(enemy,point,speed,dt,true);
  }

  patrolEnemy(enemy,dt) {
    if (enemy.rank>=4 || this.t<enemy.patrolAt) return;
    const step=enemy.patrolStep++;
    const angle=(enemy.id%4)*PI/2;
    const stride=enemy.key?37:enemy.reinforcement?65:54+(enemy.id%3)*18;
    const direction=(step%6===0||step%6===5)?0:angle+(step%4)*PI/2;
    const goal=direction===0&&(step%6===0||step%6===5)?enemy.home:polar(enemy.home,direction,stride);
    if (!this.walkable(goal.x,goal.y,Math.min(22,enemy.radius),true,true)) {
      enemy.patrolAt=this.t+0.30;
      return;
    }
    enemy.patrolStep--;
    const path=this.course(enemy,goal,true);
    if (!path || !this.advance(enemy,path,enemy.speed*this.value('enemy.patrol'),dt,true)) {
      enemy.patrolStep++;
      enemy.patrolAt=this.t+0.22+(enemy.id%4)*0.19;
    }
  }

  bossRecharge(enemy,dt,speed) {
    const anchors=this.map.anchors.filter(a=>a.guardian===enemy.id);
    if (!anchors.length) return false;
    if (!enemy.anchor && this.t>enemy.anchorIntent) {
      const modes=anchors.filter(a=>(enemy.recharges?.[a.kind]||0)<this.t && enemy.hp<enemy.maxHp*(a.kind==='heal'?0.73:0.92));
      if (modes.length) enemy.anchor=modes.find(a=>a.kind==='heal')||modes[0];
      enemy.anchorIntent=this.t+this.value('boss.seek');
    }
    if (!enemy.anchor) return false;
    const target=enemy.anchor;
    if (distance(enemy,target)<44) {
      enemy.recharges||={};
      enemy.recharges[target.kind]=this.t+this.value(target.kind==='heal'?'boss.healDelay':'boss.hasteDelay');
      if (target.kind==='heal') enemy.hp=Math.min(enemy.maxHp,enemy.hp+enemy.maxHp*this.value('boss.heal'));
      else { enemy.cds={}; enemy.next=this.t+0.35; }
      this.effect('burst',target,{radius:117,color:target.kind==='heal'?'#b1efad':'#ffe998',tier:2},0.8);
      this.event('wind',target.x,target.y);
      enemy.anchor=null;
      return true;
    }
    const point=this.course(enemy,target,true);
    if (point && this.advance(enemy,point,speed*this.value('boss.run'),dt,true)) return true;
    enemy.anchor=null;
    return false;
  }

  enemyStrike(enemy) {
    const wind=enemy.wind;
    enemy.wind=null;
    const attack=this.attackBook[wind.type];
    const disrupted=enemy.disrupted>this.t;
    const multiplier=(disrupted?1.42+(enemy.disruptPower||0.35)*0.36:1);
    enemy.cds[wind.type]=this.t+attack.cd*multiplier*this.value('cast.enemyCooldown');
    enemy.next=this.t+(enemy.rank===5?1.04:enemy.rank===4?0.65:0.47)*multiplier*this.value('cast.enemyCooldown');
    this.lastAttack=this.t; this.lastEngaged=this.t;
    const color=enemy.rank===5?'#ff754d':'#f39a81';
    const damage=enemy.damage*attack.power;
    const area=(position,r)=> {
      for (const h of this.heroes) if (distance(h,position)<r+h.radius && this.clear(position,h)) this.queueDamage(h,enemy,damage);
      this.hitProps(enemy,damage,p=>distance(p,position)<r+p.radius&&this.clear(position,p));
      this.effect('danger',position,{radius:r,color,tier:enemy.rank>=4?1:0},0.40);
    };
    this.event('enemy',enemy.x,enemy.y);
    const b=this.barriers.find(v=>v.id===wind.barrier && v.hp>0);
    if (b) {
      b.hp-=damage*1.28;
      this.effect('burst',b,{radius:25,color:'#eeac74'},0.24);
      if (b.hp<=0) this.event('break',b.x,b.y);
      return;
    }
    if (attack.type==='ward') {
      enemy.ward=this.t+1.65;
      this.effect('bubble',enemy,{radius:enemy.radius+19,color:'#ffd08c'},1.5);
      for (const h of this.heroes) if (distance(enemy,h)<70 && this.clear(h,enemy)) this.queueDamage(h,enemy,damage);
      return;
    }
    if (attack.type==='bolt'||attack.type==='volley') {
      const offsets=attack.type==='volley' ? [-0.32,-0.15,0,0.15,0.32] : [0];
      for (const extra of offsets) this.projectiles.push({id:++this.uid,enemy:true,source:enemy.id,x:enemy.x,y:enemy.y,
        angle:wind.angle+extra,speed:attack.speed,damage,radius:8,expiry:this.t+attack.range/attack.speed,type:'bolt',color,tier:enemy.rank>=4?1:0});
      return;
    }
    if (attack.type==='arc') {
      this.effect('arc',enemy,{angle:wind.angle,spread:attack.angle,radius:attack.range,color},0.32);
      for (const h of this.heroes) if (distance(enemy,h)<attack.range+h.radius && this.clear(enemy,h,true) &&
        Math.abs(angleDifference(bearing(enemy,h),wind.angle))<attack.angle) this.queueDamage(h,enemy,damage);
      this.hitProps(enemy,damage,p=>distance(enemy,p)<attack.range+p.radius && this.clear(enemy,p,true) &&
        Math.abs(angleDifference(bearing(enemy,p),wind.angle))<attack.angle);
      if (attack.dash) {
        const end=traceLine(enemy,polar(enemy,wind.angle,attack.dash),(x,y)=>this.walkable(x,y,Math.min(enemy.radius,30),true)).point;
        this.move(enemy,end.x-enemy.x,end.y-enemy.y,true);
      }
      return;
    }
    area(wind,attack.radius);
    if (attack.type==='rain') {
      for (const h of this.heroes) if (h.status==='up' && distance(h,enemy)<430 && distance(h,wind)>attack.radius) {
        this.fields.push({id:++this.uid,kind:'rain',x:h.x,y:h.y,radius:attack.radius*0.78,until:this.t+0.85,next:this.t+0.63,
          interval:1,enemy:enemy.id,power:damage,color,tier:1});
      }
    }
    if (attack.linger) this.fields.push({id:++this.uid,kind:'pool',x:wind.x,y:wind.y,radius:attack.radius,
      until:this.t+attack.linger,next:this.t+0.72,interval:0.75,enemy:enemy.id,power:damage*0.56,color,tier:0});
  }

  updateProjectiles(dt) {
    const active=[];
    for (const p of this.projectiles) {
      if (this.t>=p.expiry) continue;
      const from={x:p.x,y:p.y};
      const advance=polar(p,p.angle,p.speed*dt);
      const end=p.type==='fireball'?{x:p.endX,y:p.endY}:null;
      const done=end && distance(from,end)<=p.speed*dt;
      const next=done?end:advance;
      const ray=traceLine(from,next,(x,y)=>this.pointWalkable(x,y,p.enemy));
      p.x=ray.point.x; p.y=ray.point.y;
      if (p.type==='fireball') {
        if (done || !ray.clear) {
          for (const e of this.enemies) if (e.hp>0 && distance(e,p)<p.radius+e.radius && this.clear(p,e)) this.hitEnemy(e,p.damage,this.heroes[p.hero]);
          this.hitProps(from,p.damage,prop=>distance(prop,p)<p.radius+prop.radius&&this.clear(p,prop));
          this.effect('burst',p,{radius:p.radius,color:p.color,tier:p.tier},0.64);
          if (p.tier>=1) this.fields.push({id:++this.uid,kind:'ember',x:p.x,y:p.y,radius:p.radius*0.72,until:this.t+0.85+p.tier*0.45,
            next:this.t+0.38,interval:0.42,hero:p.hero,power:p.damage*0.32,color:p.color,tier:p.tier});
          this.event('fire',p.x,p.y);
        } else active.push(p);
        continue;
      }
      if (p.enemy) {
        if (this.heroes.some(h=>h.kind===0 && h.status==='up' && h.guard>this.t && distance(h,p)<this.skill(h,1).range)) continue;
        const target=this.heroes.find(h=>h.status==='up' && segmentDistance(h,from,p)<h.radius+p.radius);
        const furniture=this.projectileFixture(p,from,target);
        if (furniture) {this.touchProp(furniture,from,p.damage);continue;}
        if (target) { this.queueDamage(target,this.enemies[p.source],p.damage); continue; }
        if (!ray.clear) {
          const b=this.barriers.find(b=>b.hp>0 && segmentDistance(p,b.a,b.b)<20);
          if (b) {b.hp-=p.damage; if (b.hp<=0) this.event('break',b.x,b.y);}
          continue;
        }
      } else {
        const targets=this.enemies.filter(e=>e.hp>0 && segmentDistance(e,from,p)<e.radius+p.radius && this.clear(from,e));
        targets.sort((a,b)=>distance(a,from)-distance(b,from));
        const furniture=this.projectileFixture(p,from,targets[0]);
        if (furniture) {this.touchProp(furniture,from,p.damage);continue;}
        if (targets.length) {
          this.hitEnemy(targets[0],p.damage,this.heroes[p.hero]); continue;
        }
        if (!ray.clear) continue;
      }
      active.push(p);
    }
    this.projectiles=active;
  }

  projectileFixture(projectile,from,target) {
    const max=target?distance(target,from):Infinity;
    return this.props.filter(v=>v.hp>0&&distance(from,v)<max&&this.clear(from,v)&&
      segmentDistance(v,from,projectile)<FIXTURE[v.type].radius+projectile.radius)
      .sort((a,b)=>distance(from,a)-distance(from,b))[0];
  }

  updateFields() {
    for (const field of this.fields) {
      if (field.next>this.t || field.until<this.t) continue;
      field.next=this.t+field.interval;
      if (field.enemy!==undefined) {
        for (const h of this.heroes) if (distance(h,field)<field.radius+h.radius && this.clear(field,h)) {
          this.queueDamage(h,this.enemies[field.enemy],field.power,true);
        }
      } else {
        for (const e of this.enemies) if (e.hp>0 && distance(e,field)<field.radius+e.radius && this.clear(field,e)) {
          this.hitEnemy(e,field.power,this.heroes[field.hero]);
        }
        this.hitProps(this.heroes[field.hero],field.power,p=>distance(p,field)<field.radius+p.radius&&this.clear(field,p));
        this.effect(field.kind==='hail'?'hail':'burst',field,{radius:field.radius,color:field.color,tier:field.tier},0.31);
      }
    }
  }

  attackCondition(hero) {return hero.afflictions.weak?.66:1;}

  applyAffliction(hero,key) {
    const curse=AFFLICTIONS[key];
    if(!curse) return;
    const active=hero.afflictions[key]>this.t;
    hero.afflictions[key]=this.t+curse.duration*(1-Math.min(.65,hero.kit.resist||0));
    if(!active) {
      if(key==='drain') hero.drainAt=this.t+.8;
      this.effect('number',hero,{text:curse.label,color:curse.color,dy:36},.86);
    }
  }

  updateTraps() {
    for(const trap of this.map.traps) {
      const trapped=this.activeTraps[trap.id];
      if(trapped!==undefined) {
        const captive=this.heroes[trapped];
        const occupied=this.trapRoster[trap.id].some(id=>this.enemies[id]?.hp>0);
        if(!occupied||captive.status==='fallen') {
          delete this.activeTraps[trap.id];
          delete this.trapRoster[trap.id];
          this.trapRetry[trap.id]=this.t+5;
          this.event('command',trap.x,trap.y,{text:occupied?'The trap releases the fallen hero.':'Trap cleared'});
        }
        continue;
      }
      const enemies=trap.enemies.map(id=>this.enemies[id]).filter(enemy=>enemy?.hp>0);
      if(!enemies.length||(this.trapRetry[trap.id]||0)>this.t) continue;
      const captive=this.heroes.find(h=>h.status==='up'&&insideTrap(trap,h,56));
      if(!captive) continue;
      this.activeTraps[trap.id]=captive.kind;
      this.trapRoster[trap.id]=[...new Set([...enemies.map(e=>e.id),...this.enemies.filter(e=>e.hp>0&&insideTrap(trap,e,30)).map(e=>e.id)])];
      captive.x=trap.x;captive.y=trap.y;
      for(const h of this.heroes) if(h!==captive&&insideTrap(trap,h,-20)&&!insideTrap(trap,h,32)) {
        const horizontal=Math.abs(h.x-trap.x)/trap.rx>Math.abs(h.y-trap.y)/trap.ry;
        const sign=horizontal?Math.sign(h.x-trap.x):Math.sign(h.y-trap.y);
        const safe=horizontal?{x:trap.x+sign*(trap.rx+22),y:h.y}:{x:h.x,y:trap.y+sign*(trap.ry+22)};
        if(this.walkable(safe.x,safe.y,h.radius)) {h.x=safe.x;h.y=safe.y;}
        else {h.x=trap.x+(h.kind-1.5)*19;h.y=trap.y+37;}
      }
      for(const enemy of enemies) if(!insideTrap(trap,enemy,34)) {
        enemy.x=enemy.home.x;enemy.y=enemy.home.y;enemy.path=null;enemy.directRoute=null;
      }
      this.event('command',trap.x,trap.y,{text:'Ambush! Defeat the enemies inside the room to release the barrier.'});
    }
  }

  startRematch(dungeon) {
    if(this.rematch||!rematchUnlocked(this.data,dungeon)) return null;
    const attempt=rematchCount(this.data,dungeon)+1;
    this.data.rematches={...this.data.rematches,[dungeon]:attempt};
    this.saved.rematches={...this.saved.rematches,[dungeon]:attempt};
    this.hooks.save?.(this.saved);
    return this.makeRematch(dungeon,attempt);
  }

  makeRematch(dungeon,attempt) {
    const arena=new Expedition({...this.data,dungeon,level:4,furthest:Math.max(this.data.furthest,dungeon),
      checkpoint:'camp0',realms:{},complete:false},this.seats,{...this.hooks,save:undefined});
    arena.homeExpedition=this;
    arena.rematch={dungeon,attempt,scale:attempt>=3?2:1,rewards:attempt<3,outcome:''};
    for(const id of Object.keys(this.seats)) this.command(id,{type:'cancel'});
    this.shops.clear();
    arena.setOnline([...this.online]);
    arena.t=this.t;arena.uid=this.uid;arena.serial=this.serial+1;
    arena.prepareRematch();
    return arena;
  }

  prepareRematch() {
    const room=this.map.rooms.at(-1);
    this.arenaLimits={x:room.x-room.rx*TILE+18,y:room.y-room.ry*TILE+18,w:room.rx*TILE*2-36,h:room.ry*TILE*2-36};
    const champion=this.enemies.find(foe=>foe.rank===5);
    for(const foe of this.enemies) {
      if(foe!==champion) {foe.hp=0;continue;}
      foe.maxHp*=this.rematch.scale;foe.damage*=this.rematch.scale;foe.hp=foe.maxHp;
    }
    for(const hero of this.heroes) {
      const [x,y]=SPAWN_OFFSETS[hero.kind];
      hero.x=room.x+x;hero.y=room.y-room.ry*TILE*.57+y;
    }
    this.opened=new Set(this.map.objects.map(object=>object.id));
    this.updateGates();
    this.scene='recover';this.sceneUntil=this.t+1.55;
    this.prompt=DUNGEONS[this.map.dungeon].boss+' · Rematch '+this.rematch.attempt;
  }

  finishRematch(success) {
    if(this.rematch.outcome) return;
    this.rematch.outcome=success?'victory':'defeat';
    this.scene='rematch-result';
    if(success&&this.rematch.rewards) {
      const home=this.homeExpedition,dungeon=this.rematch.dungeon;
      const xp=180+90*dungeon,coins=60+25*dungeon,parts=14+4*dungeon;
      const type=Object.keys(GEAR)[(dungeon*3+this.rematch.attempt)%Object.keys(GEAR).length];
      const tier=Math.min(30,5+dungeon*5+this.rematch.attempt);
      const item={id:++home.data.inventory.next,type,tier,enhance:0};
      home.data.inventory.items.push(item);home.data.inventory.revision++;
      home.awardXP(xp);home.data.coins+=coins;home.data.materials[dungeon]+=parts;
      home.saved.stats.xpEarned=Math.max(home.saved.stats.xpEarned||0,home.saved.xp)+xp;
      home.saved.xp+=xp;home.saved.coins+=coins;home.saved.materials[dungeon]+=parts;
      home.saved.inventory.next=Math.max(home.saved.inventory.next,item.id);
      home.saved.inventory.items.push({...item});home.saved.inventory.revision++;
      home.hooks.save?.(home.saved);
      this.rematch.reward={xp,coins,parts,material:dungeon,item};
    }
  }

  trialInteraction(player,hero,obj) {
    const root=obj.trial||obj.id, spec=this.map.encounters.find(trial=>trial.id===root);
    if(!spec||this.opened.has(root)) return;
    let trial=this.trials[root];
    if(obj.type==='trial') {
      if(trial) {this.event('command',hero.x,hero.y,{player,text:ENCOUNTER_TYPES[spec.kind][1]});return;}
      trial={id:root,player,x:spec.start.x,y:spec.start.y,deadline:this.t+8.5};
      this.trials[root]=trial;
      if(spec.kind==='hunt'||spec.kind==='wards') {
        const alive=spec.ids.map(id=>this.enemies[id]).filter(e=>e.hp>0);
        if(!alive.length&&(spec.kind==='hunt'||!spec.pillars.length)) {this.completeTrial(spec,hero);return;}
        const lead=alive[0];
        if(spec.kind==='hunt') {trial.target=lead.id;lead.ward=this.t+2;lead.hearing=this.t+10;}
        for(const e of alive) {e.alerted=true;e.hearing=this.t+5;}
      }
      this.event('command',hero.x,hero.y,{player,text:ENCOUNTER_TYPES[spec.kind][1]});
      return;
    }
    if(!trial) {this.event('command',hero.x,hero.y,{player,text:'Start the encounter at its rune.'});return;}
    if(obj.type==='trial-cache'&&this.t<=trial.deadline) this.completeTrial(spec,hero);
    if(obj.type==='trial-ward') {
      this.opened.add(obj.id);
      this.event('command',obj.x,obj.y,{player,text:'Ward pillar disabled'});
    }
  }

  completeTrial(spec,hero) {
    this.opened.add(spec.id);
    if(spec.kind==='timed') this.opened.add(spec.id+'-cache');
    for(const pillar of spec.pillars||[]) this.opened.add(pillar);
    delete this.trials[spec.id];
    this.drop(spec.end,35+this.map.dungeon*9,8+this.map.dungeon*2);
    this.lootGear({...spec.end,type:'chest'},2,hero);
    this.event('victory',spec.end.x,spec.end.y,{text:'Side encounter cleared'});
  }

  updateTrials(dt) {
    for(const spec of this.map.encounters) {
      const trial=this.trials[spec.id];
      if(!trial) continue;
      const nearby=this.heroes.find(h=>h.status==='up'&&distance(h,trial)<143&&this.clear(h,trial));
      if(spec.kind==='timed'&&this.t>trial.deadline) {
        delete this.trials[spec.id];
        this.event('command',spec.start.x,spec.start.y,{player:trial.player,text:'The cache resealed. Tap the start rune to retry.'});
      }
      if(spec.kind==='escort'&&nearby) {
        const target=distance(trial,spec.end);
        if(target<8) {this.completeTrial(spec,nearby);continue;}
        if(!this.enemies.some(e=>e.hp>0&&e.alerted&&distance(e,trial)<63&&this.clear(e,trial))) {
          const next=polar(trial,bearing(trial,spec.end),Math.min(target,dt*73));
          if(this.pointWalkable(next.x,next.y)) {trial.x=next.x;trial.y=next.y;}
        }
      }
      if(spec.kind==='hunt'||spec.kind==='wards') {
        const remaining=spec.ids.map(id=>this.enemies[id]).filter(e=>e.hp>0);
        const protectedByPillar=spec.kind==='wards'&&spec.pillars.some(id=>!this.opened.has(id));
        if(protectedByPillar) for(const e of remaining) e.ward=Math.max(e.ward,this.t+.22);
        if(!remaining.length&&!protectedByPillar) this.completeTrial(spec,nearby||this.hero(trial.player));
      }
    }
  }

  step(dt) {
    this.t+=dt;
    if (this.scene!=='play') {
      if (this.scene==='recover' && this.t>=this.sceneUntil) this.scene='play';
      return;
    }
    this.data.stats.time+=dt;
    for (const [id,claim] of this.dragClaim) if (claim.expires<this.t) this.dragClaim.delete(id);
    for(const h of this.heroes) {this.collectReadyPulses(h);this.updateHero(h,dt);}
    for(const cast of this.ultimateBursts.filter(cast=>cast.at<=this.t)) {
      if(this.rematch?.outcome) break;
      this.resolveUltimate(cast);
    }
    this.ultimateBursts=this.ultimateBursts.filter(cast=>cast.at>this.t);
    if(!this.rematch) this.updateTraps();
    if(this.rematch&&this.heroes.every(h=>h.status!=='up')) {this.finishRematch(false);return;}
    if (this.data.difficulty!=='Easy' && this.heroes.every(h=>h.status==='fallen')) { this.rollback(); return; }
    this.threatSlots.clear();
    for(const enemy of this.enemies) if(enemy.hp>0&&enemy.rank<4&&enemy.wind) {
      const kind=enemy.wind.target;
      this.threatSlots.set(kind,(this.threatSlots.get(kind)||0)+1);
    }
    for (const enemy of this.enemies) this.enemyBehavior(enemy,dt);
    if(this.rematch?.outcome) return;
    this.updateProjectiles(dt);
    this.updateFields();
    if(this.rematch?.outcome) return;
    this.fields=this.fields.filter(f=>f.until>this.t);
    this.effects=this.effects.filter(f=>f.until>this.t);
    this.barriers=this.barriers.filter(b=>b.until>this.t && b.hp>0);
    this.collectLoot(dt);
    if(!this.rematch) this.updateTrials(dt);
    this.surveyParty();
    for (const [id,objId] of this.shops) {
      const obj=this.map.objects.find(o=>o.id===objId);
      const hero=this.hero(id);
      if (!hero || hero.status!=='up' || distance(hero,obj)>this.value('party.reach')+20) this.shops.delete(id);
    }
    for (const hero of this.heroes) if (hero.status==='up'&&hero.walk>this.t) {
      const touching=new Set();
      for (const prop of this.props) {
        const fixture=FIXTURE[prop.type];
        if (fixture.hp&&prop.hp<=0 || distance(hero,prop)>fixture.radius+16 || !this.clear(hero,prop)) continue;
        touching.add(prop.id);
        if (!hero.fixtureContacts.has(prop.id)) this.touchProp(prop,hero);
      }
      hero.fixtureContacts=touching;
    }
  }

  surveyParty(force=false) {
    if(!force&&this.t<this.nextSurvey) return;
    this.nextSurvey=this.t+.12;
    for(const hero of this.heroes) if(hero.status==='up') {
      if(this.routeSurvey) surveyVisit(this.routeSurvey,this.survey,hero,this.opened,(a,b)=>this.clear(a,b));
      for(const room of this.map.rooms) if(!this.explored.has(room.i)&&distance(hero,room)<175&&this.clear(hero,room)) {
        this.explored.add(room.i);
      }
    }
  }

  mood() {
    const active=this.enemies.filter(e=>e.hp>0 && e.awake && e.alerted);
    if (active.some(e=>e.rank===5)) return 'boss';
    if (active.some(e=>e.wind) || active.length && (this.t-this.lastEngaged<5 || this.t-this.lastAttack<2.1)) return 'combat';
    if (this.t-this.lastHit<this.value('loot.chainTime')) return 'victory';
    if (active.length) return 'alert';
    return 'idle';
  }

  snapshot() {
    const r=n=>Math.round(n*10)/10;
    const visible=e=>this.heroes.some(h=>distance(e,h)<920);
    const select=(entries,limit)=>entries.filter(visible).slice(-limit);
    const enemies=this.enemies.filter(e=>e.hp>0&&visible(e));
    if (enemies.length>88) {
      const focus=this.heroes.filter(h=>h.owner);
      const proximity=e=>Math.min(...(focus.length?focus:this.heroes).map(h=>distance(e,h)));
      const ranks=new Map(enemies.map(e=>[e.id,proximity(e)]));
      const priority=e=>e.rank>=4?0:e.wind?1:2;
      enemies.sort((a,b)=>priority(a)-priority(b)||ranks.get(a.id)-ranks.get(b.id));
    }
    return {
      t:this.t,serial:this.serial,scene:this.scene,prompt:this.prompt, dungeon:this.map.dungeon,level:this.map.level,next:this.nextDungeon??null,
      density:this.map.density,seed:this.map.seed,chart:this.chart,traps:{...this.activeTraps},doorsMoving:{...this.doorMotion},gems:[...this.gems],inventoryRev:this.data.inventory.revision,bosses:this.data.bosses||[],rematches:this.data.rematches||{},
      rematch:this.rematch||null,clearedTraps:this.map.traps.filter(trap=>!trap.enemies.some(id=>this.enemies[id]?.hp>0)).map(trap=>trap.id),
      trials:Object.values(this.trials),pings:Object.values(this.pings).filter(p=>p.until>this.t),gearLocked:this.gearLocked,playerCount:this.online.size,tuning:this.tuning,difficulty:this.data.difficulty,furthest:this.data.furthest,complete:this.data.complete,
      xp:this.data.xp,xpEarned:this.data.stats.xpEarned,coins:this.data.coins,materials:this.data.materials,stats:this.data.stats,checkpoint:this.spawn.id,
      chain:this.t-this.lastHit<this.value('loot.chainTime')?this.chain:0, remaining:Math.max(0,this.value('loot.chainTime')-(this.t-this.lastHit)),mood:this.mood(),
      heroes:this.heroes.map(({kind,x,y,hp,maxHp,angle,status,until,walk,upgrades,cds,global,guard,channel,owner,leader,holding,revive,aimed,kit,itemCD,afflictions,hits,ultimateCD,ultimateCharge,readyPulses})=>(
        {kind,x:r(x),y:r(y),hp:r(hp),maxHp,angle:r(angle),status,until,walk,upgrades,cds,global,guard,channel,owner,leader,holding,revive,aimed,afflictions,hits,kit:{damage:kit.damage,range:kit.range,rate:kit.rate,armor:kit.armor,speed:kit.speed,resist:kit.resist,icons:kit.icons,moves:kit.moves,moveCounts:kit.moveCounts,light:kit.light},itemCD,ultimateCD,ultimateTier:this.ultimateTier(kind),
          ultimateStart:ultimateCharge?.since,...(readyPulses.length?{readyPulses}:{})})),
      enemies:enemies.slice(0,88).map(({id,x,y,hp,maxHp,awake,alerted,angle,walk,wind,ward,disrupted,anchor,recharges})=>(
        {id,x:r(x),y:r(y),hp:r(hp),maxHp,awake,alerted,angle:r(angle),walk,wind,ward,disrupted,anchor:anchor?.kind,recharges})),
      crowd:enemies.slice(88,308).map(e=>[e.id,Math.round(e.x),Math.round(e.y),r(e.angle),e.alerted?1:0]),
      projectiles:select(this.projectiles,48).map(({id,x,y,enemy,angle,type,tier,color})=>({id,x:r(x),y:r(y),enemy,angle:r(angle),type,tier,color})),
      effects:select(this.effects,40), fields:select(this.fields,20), barriers:select(this.barriers,12),
      loot:[...select(this.loot.filter(drop=>drop.kind>=-1),100),...select(this.loot.filter(drop=>drop.kind===-3),24),...select(this.loot.filter(drop=>drop.kind===-4),24),...this.loot.filter(drop=>drop.kind===-2&&visible(drop))],
      events:this.events.slice(-34), seats:this.seats, shops:Object.fromEntries(this.shops), opened:[...this.opened],discovered:[...this.discovered],
      cartReceipts:{...this.cartReceipts},
      explored:[...this.explored], survey:this.survey?surveyWrite(this.survey):'', gates:this.map.gates.map(g=>g.open), keys:[...this.keys],
      props:select(this.props,62).map(({id,x,y,hp,angle,motion})=>({id,x:r(x),y:r(y),hp,angle:r(angle),motion})),
      drag:[...this.dragClaim].map(([id,c])=>[id,c.kind,c.promoted])
    };
  }

  transfer() {
    if(this.rematch) return {rematch:this.rematch,home:this.homeExpedition.transfer(),t:this.t,serial:this.serial,uid:this.uid,
      hp:this.enemies.find(foe=>foe.rank===5).hp,heroes:this.heroes.map(({x,y,hp,status,until,hits,ultimateCD})=>({x,y,hp,status,until,hits,ultimateCD}))};
    this.recordRealm();
    return {data:this.data,saved:this.saved,seats:this.seats,t:this.t,serial:this.serial,uid:this.uid,next:this.nextDungeon??null,
      scene:this.scene,prompt:this.prompt,trials:this.trials,heroes:this.heroes.map(h=>({x:h.x,y:h.y,hp:h.hp,status:h.status,until:h.until,
        offset:h.offset,leader:h.leader,holding:h.holding,holdOwner:h.holdOwner,ultimateCD:h.ultimateCD})),map:[this.map.dungeon,this.map.level,this.spawn.id]};
  }

  static restore(packet,hooks) {
    if(packet.rematch&&packet.home) {
      const home=Expedition.restore(packet.home,hooks);
      const arena=home.makeRematch(packet.rematch.dungeon,packet.rematch.attempt);
      arena.rematch=packet.rematch;arena.uid=packet.uid;arena.serial=packet.serial;arena.t=packet.t;
      arena.enemies.find(foe=>foe.rank===5).hp=packet.hp;
      packet.heroes.forEach((hero,i)=>Object.assign(arena.heroes[i],hero));
      arena.scene=arena.rematch.outcome?'rematch-result':'play';
      return arena;
    }
    const world=new Expedition(packet.data,packet.seats,hooks);
    world.saved=structuredClone(packet.saved);
    world.t=packet.t; world.uid=packet.uid; world.serial=packet.serial;
    if (packet.scene==='world' || packet.scene==='win') {
      world.loadRealm(...packet.map);
      world.scene=packet.scene; world.prompt=packet.prompt; world.nextDungeon=packet.next;
    } else {
      packet.heroes.forEach((hero,i)=>Object.assign(world.heroes[i],hero));
      world.trials=structuredClone(packet.trials||{});
      world.sceneUntil=world.t+0.65;
    }
    return world;
  }
}

function aimTrace(origin,destination,mode,walkable) {
  const line=traceLine(origin,destination,walkable);
  if (line.clear || mode!=='hail' || !walkable(destination.x,destination.y)) return line;
  const angle=bearing(origin,destination)+PI/2;
  for (const offset of [-21,21]) {
    const edge=polar(destination,angle,offset);
    if (traceLine(origin,edge,walkable).clear && traceLine(edge,destination,walkable).clear) {
      return {clear:true,point:destination};
    }
  }
  return line;
}

function traceLine(a,b,walkable) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dy)/10));
  let x=a.x,y=a.y;
  for (let i=1;i<=count;i++) {
    const px=a.x+dx*i/count, py=a.y+dy*i/count;
    if (!walkable(px,py)) return {clear:false,point:{x,y}};
    x=px; y=py;
  }
  return {clear:true,point:{x,y}};
}

function findPath(world,a,b,enemy,radius) {
  const tiles=world.map;
  const beginX=Math.floor(a.x/TILE), beginY=Math.floor(a.y/TILE);
  const targetX=Math.floor(b.x/TILE),targetY=Math.floor(b.y/TILE);
  const key=(x,y)=>y*tiles.width+x;
  const dist=(x,y)=>Math.abs(targetX-x)+Math.abs(targetY-y);
  const steps=[], open=[{x:beginX,y:beginY,score:dist(beginX,beginY),cost:0,parent:null}];
  const costs=new Map([[key(beginX,beginY),0]]);
  const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
  let candidate=open[0], count=0;
  while (open.length && count++<620) {
    let best=0;
    for (let i=1;i<open.length;i++) if (open[i].score<open[best].score) best=i;
    const current=open[best];
    open[best]=open[open.length-1]; open.pop();
    if (dist(current.x,current.y)<dist(candidate.x,candidate.y)) candidate=current;
    if (current.x===targetX && current.y===targetY) break;
    for (const [dx,dy] of dirs) {
      const x=current.x+dx,y=current.y+dy,f=key(x,y), next=center(x,y);
      if (!tiles.floor(x,y) || costs.has(f) && costs.get(f)<=current.cost+1 || !world.walkable(next.x,next.y,radius,enemy,true)) continue;
      const cost=current.cost+1;
      costs.set(f,cost);
      open.push({x,y,score:cost+1.04*dist(x,y),cost,parent:current});
    }
  }
  while (candidate?.parent) {
    steps.push(center(candidate.x,candidate.y));
    candidate=candidate.parent;
  }
  return steps.reverse();
}
