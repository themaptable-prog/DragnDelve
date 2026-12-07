'use strict';

const SPRITES = {
  warrior:[
    '.....hhhhh.....','....hhhhhhh....','....hsssssh....','....hse ses....','.....sssss.....',
    '...oammmaao....','..oammmmmmao...','..oammmmmaao.hh','..oamammmaao.hh','...oammmaao..h.',
    '....oaaaao..hh.','....ohoho...h..','...ooh.hoo.....','...ooo.ooo.....'],
  ranger:[
    '......aaa......','.....aaaaa.....','....aahhhaa....','....ahsssha....','....aheses.....',
    '.....asss......','....aammma.....','...aammmaa..h..','..aaammmaa..h..','..aaammaaa.h.h.',
    '...aaaaoa..h.h.','....oaoa...h...','....oo.oo......','...ooo.ooo.....'],
  wizard:[
    '........a......','.......aa......','......aaa......','.....amaaa.....','....aaaaaaa....',
    '...aaaaaaaaa...','.....sssss...h.','.....se es..hhh','....oasssa...h.','...oammmma..hh.',
    '...oammmmaa..h.','..oaammmmaao.h.','..oaammaaaao.h.','...oooooooo..h.'],
  priest:[
    '.....haah......','....haaaah.....','....hahahh.....','....hsessh.....','.....sss.......',
    '..ooaamaaao....','..oaammmaao....','..oahmhmhao.hhh','..oaammmaao.hhh',
    '...oammmaoo..h.','....oaaaao...h.','....oaoao....h.','...oo...oo.....','...ooo.ooo.....'],
  guard:[
    '.....hhhh......','....hmmmh......','....hmmmh......','....hes eh.....','.....ooo.......',
    '...aammaaao....','..aammmmmaao..h','..aamammmmmo..h','..hhmaaaamoo.hh','...hamaamao..h.',
    '....oammao...h.','....ohoho......','...ooh.hoo.....','...ooo.ooo.....'],
  mage:[
    '.......a.......','......aa.......','.....aaaa......','....aaaaaa.....','...aaamaaah....',
    '.....hesh....h.','.....heo....hhh','....oama......h','...oammmao....h','...oammaaao...h',
    '..oammmmaao...h','..oaamaaaaao..h','..oaaaaaaaoo..h','...ooooooo.....'],
  archer:[
    '.....aaaa......','....aammaa.....','....ammers.....','....asese......','.....ssa.......',
    '....ammmaa..h..','...aammaoo.h.h.','...aamamao.h.h.','..aammmaoo.h.h.','..aaaaaaoo..h..',
    '....ooao....h..','....o.oo.......','...oo..oo......','...oo..oo......'],
  husk:[
    '......hmm......','.....ammma.....','....aammmma....','....ahesaha....','...oamsesmao...',
    '..oaammmmmaao..','.oaaammhmmaaao.','.oaaaaamaaaaao.','.oammaaoaammao.','.ohaaaooaaahao.',
    '..oaaao.oaaao..','..oamo...oamo..','..oamo...oamo..','...oo.....oo...'],
  rat:[
    '........a......','.......aa......','....aaaam......','...aammmm......','...aammmme.....',
    '...aammmmmmh...','..oaammmmmao...','.o.oaammmmao...','o...oammmoo....','.....o..oo.....'],
  bat:[
    'aa...........aa','amaa.......aama','ammma.....ammma','aammma.o.ammmma','..aammmoammaa..',
    '...oomeseoo....','....oamamo.....','.....oaoo......','......oo.......'],
  spider:[
    '.a...o...o...a.','..am.a...a.ma..','...amamamama...','.aamaememaamaa.',
    'a..aammaaaa..a.','..aammmmmaa....','.a.aammaaa.a...','a...oaaaao..a..','.a...o.o...a...'],
  ooze:[
    '......mm.......','....ammmma.....','...aammmmmaa...','..aammemmaaa...','..aammmmmema...',
    '.aaammmmmmaaa..','.aaaaaammmmaaa.','oaamaaaaaaaaaao','ooaaaaaaaaaaooo','.ooooo..ooooo..'],
  wisp:[
    '.......m.......','......hmm......','.....hmmmh.....','.....mhehm.....','....mheaehm....',
    '...mmhhaahmm...','....mhhmhhm....','.....mmmmm.....','.......mm......','......m........'],
  drake:[
    '....h..h.......','....maaaah.....','...ahammaaa....','...amemaameh...','...aaaammmaah..',
    '..aaammaaaao...','..oaammaaa.o...','.oaamaaamo.....','aa..oao..o.....','....oo...oo....'],
  dragon:[
    'a.................a','aa...............aa','amaa....h.h....aama','ammmaa..hah..aammma',
    'aammmaaoamaoaammmaa','.aammaamamamammaa.','..oamaaememeaamao..','...oammamamaamo...',
    '...oaaamhmmaao....','..aaaammhmaaaaa...','..oamaamhmaamao...','.ooaammhmmmaaao...',
    '..oaammammaaao....','...oaaooaaoo......','..oaaao.oaao......','..oao...oao.......',
    '.oa.oo...o.oo.....','..oo..............']
};

const HERO_PALETTES = [
  {a:'#9e303d',m:'#ed6355',h:'#efc0a1'}, {a:'#417843',m:'#92b85e',h:'#dcb875'},
  {a:'#3157a4',m:'#6aa5ff',h:'#b5e2f9'}, {a:'#a27432',m:'#efc55e',h:'#fff0b8'}
];
const ENEMY_PALETTES = [
  {a:'#5f3f45',m:'#9e6559',h:'#aa9a94'}, {a:'#32505a',m:'#68938e',h:'#98bec6'},
  {a:'#455d3b',m:'#82955b',h:'#c8bc81'}, {a:'#754433',m:'#b76c4c',h:'#d4a082'},
  {a:'#74405b',m:'#be6574',h:'#e6b789'}
];

class DungeonView {
  constructor(canvas) {
    this.canvas=canvas; this.ctx=canvas.getContext('2d',{alpha:false});
    this.lightCanvas=document.createElement('canvas'); this.lctx=this.lightCanvas.getContext('2d');
    this.sprites=new Map();
    this.camera={x:0,y:0,scale:1};
    this.visual=new Map();
    this.sceneKey='';
    this.lit=new Map();
    this.indicators=new Map();
  }

  resize() {
    const rect=this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.w=rect.width; this.h=rect.height;
    this.pixel=Math.min(1,Math.max(0.72,this.w/1300+0.5));
    const width=Math.round(this.w*this.pixel),height=Math.round(this.h*this.pixel);
    if (width!==this.canvas.width || height!==this.canvas.height) {
      this.canvas.width=this.lightCanvas.width=width;
      this.canvas.height=this.lightCanvas.height=height;
    }
    this.camera.scale=clamp(Math.min(this.w/455,this.h/570),0.64,1.42);
  }

  screenPoint(x,y) {
    const r=this.canvas.getBoundingClientRect();
    return {x:this.camera.x+(x-r.left-this.w/2)/this.camera.scale,
      y:this.camera.y+(y-r.top-this.h*0.46)/this.camera.scale};
  }

  position(entity) {
    return this.visual.get(entity.kind!==undefined?'h'+entity.kind:'e'+entity.id) || entity;
  }

  worldView(state,map,local,preview,dt) {
    if (!this.w) return;
    this.tuning=state.tuning;
    const key=state.serial+':'+state.dungeon+':'+state.level;
    const newScene=key!==this.sceneKey;
    if (newScene) { this.sceneKey=key; this.visual.clear(); this.lit.clear(); }
    const hero=state.heroes[local] || state.heroes[0];
    const smoothing=1-Math.exp(-dt*21);
    const enemies=[...state.enemies,...(state.crowd||[]).map(([id,x,y,angle,alerted])=>({id,x,y,angle,alerted}))];
    for (const entity of [...state.heroes,...enemies]) {
      const id=entity.kind!==undefined?'h'+entity.kind:'e'+entity.id;
      const prev=this.visual.get(id);
      if (!prev || distance(prev,entity)>245) this.visual.set(id,{x:entity.x,y:entity.y});
      else {prev.x+=(entity.x-prev.x)*smoothing;prev.y+=(entity.y-prev.y)*smoothing;}
    }
    const focus=this.position(hero);
    if(newScene) this.indicators.clear();
    if (newScene || distance(this.camera,focus)>360) {this.camera.x=focus.x;this.camera.y=focus.y;}
    else {const move=1-Math.exp(-dt*14);this.camera.x+=(focus.x-this.camera.x)*move;this.camera.y+=(focus.y-this.camera.y)*move;}
    const c=this.ctx;
    const light=this.lctx;
    c.setTransform(1,0,0,1,0,0);
    c.globalCompositeOperation='source-over';c.fillStyle='#000';c.fillRect(0,0,this.canvas.width,this.canvas.height);
    light.setTransform(1,0,0,1,0,0);light.globalCompositeOperation='source-over';
    light.fillStyle='#000';light.fillRect(0,0,this.lightCanvas.width,this.lightCanvas.height);
    this.transform(c);
    const reachX=this.w/2/this.camera.scale+TILE*1.5,reachY=this.h*0.55/this.camera.scale+TILE*1.5;
    const bounds=[this.camera.x-reachX,this.camera.y-reachY,this.camera.x+reachX,this.camera.y+reachY];
    this.terrain(map,bounds);
    const visible=(entry,margin=30)=>entry.x>=bounds[0]-margin&&entry.x<=bounds[2]+margin&&entry.y>=bounds[1]-margin&&entry.y<=bounds[3]+margin;
    const open=new Set(state.opened);
    const sources=[];
    const time=state.t;
    const clear=(x,y)=>realmPoint(map,x,y,state.gates,open,undefined,state.traps);
    const seen=(a,b)=>traceLine(a,b,clear).clear;
    for (const entry of state.props) if (visible(entry,65)) {
      const base=map.props[entry.id], interaction=mechanicFixture(entry,base,state,open);
      this.fixture(c,entry,base,time,map.theme,interaction?.used);
    }
    for (let i=0;i<map.torches.length;i++) {
      const prop=map.torches[i];
      if (!visible(prop,220)) continue;
      const ignition=(prop.type==='candle'?210:315)*tuned(this.tuning,'env.torchRange');
      const isLit=state.heroes.some(h=>h.status==='up' && distance(h,prop)<ignition && seen(h,prop));
      const previous=this.lit.get(i)||0;
      const amount=previous+((isLit?1:0)-previous)*Math.min(dt*(isLit?15:5),1);
      this.lit.set(i,amount);
      this.prop(c,prop,amount,time,map.theme.light);
      if (amount>0.03) sources.push({...prop,radius:(prop.type==='candle'?122:prop.type==='hearth'?245:190),color:map.theme.light,strength:amount*0.67});
    }
    for (const obj of map.objects) if (visible(obj,190)) {
      if (obj.type==='door'||obj.type==='secret') continue;
      if(obj.type.startsWith('trial')) {
        if(open.has(obj.id)||state.rematch) continue;
        const active=state.trials.some(trial=>trial.id===(obj.trial||obj.id));
        const color=obj.type==='trial-ward'?'#d59df1':obj.type==='trial-cache'?'#f3c473':'#8bdac9';
        const pulse=(Math.sin(time*4+obj.y)+1)*.5;
        c.fillStyle='#29262a';c.fillRect(obj.x-13,obj.y-6,26,12);
        c.fillStyle=color;c.fillRect(obj.x-7,obj.y-8,14,active?8:4);
        c.fillRect(obj.x-3,obj.y-13-pulse*3,6,6);
        sources.push({...obj,radius:active?112:68,color,strength:.40+pulse*.16});
        continue;
      }
      if(obj.type==='chart') {
        c.fillStyle='#58432f';c.fillRect(obj.x-15,obj.y-22,30,24);
        c.fillStyle='#e8c58d';c.fillRect(obj.x-11,obj.y-19,22,16);
        c.fillStyle='#805d43';c.fillRect(obj.x-8,obj.y-16,13,2);c.fillRect(obj.x-8,obj.y-10,6,2);
        if(open.has(obj.id)){c.fillStyle='#98694b';c.fillRect(obj.x+3,obj.y-8,5,4);}
        continue;
      }
      this.object(c,obj,open.has(obj.id),time,obj.id===state.checkpoint,map.theme);
      if (obj.type!=='chest') sources.push({...obj,radius:obj.type==='checkpoint'?194:140,
        color:obj.type==='shop'?'#d3a0ff':obj.type==='exit'?'#ffce7c':'#91deed',strength:0.69});
    }
    for (const anchor of map.anchors) if (visible(anchor,160)) {
      const enemy=state.enemies.find(e=>e.id===anchor.guardian);
      const ready=enemy && (enemy.recharges?.[anchor.kind]||0)<time;
      const color=anchor.kind==='heal'?'#8cdb93':'#f4cb68';
      this.anchor(c,anchor,color,ready,time);
      if (ready) sources.push({...anchor,radius:131,color,strength:0.58});
    }
    for (let i=0;i<map.gates.length;i++) if (!state.gates[i]) this.gate(c,map.gates[i],time);
    for (const door of map.doors) this.ironDoor(c,door,open.has(door.id),state.keys.includes(door.key));
    for(const door of map.secrets) if(visible(door,75)) {
      const until=state.doorsMoving?.[door.id]||0, opened=open.has(door.id);
      if(opened&&until<=time) continue;
      const progress=opened?clamp(1-(until-time)/.72,0,1):0;
      const wall=door.x0-7*door.side+48*door.side*Math.min(.22,progress);
      const height=door.h*(1-Math.max(0,progress-.18)/.82);
      c.fillStyle=map.theme.wall;c.fillRect(wall,door.y0,door.w,height);
      c.fillStyle='#514749';c.fillRect(wall+(door.side<0?door.w-2:0),door.y0,2,height);
    }
    if(state.rematch) {
      const room=map.rooms.at(-1);
      c.save();c.strokeStyle='#bf8d62';c.lineWidth=3;c.setLineDash([7,9]);
      c.strokeRect(room.x-room.rx*TILE+18,room.y-room.ry*TILE+18,room.rx*TILE*2-36,room.ry*TILE*2-36);
      c.restore();
    }
    for(const trap of state.rematch?[]:map.traps) if(visible(trap,410)) {
      if(state.traps?.[trap.id]===undefined) {
        if(state.clearedTraps?.includes(trap.id)) continue;
        c.save();c.strokeStyle='#92718e';c.globalAlpha=.57;c.lineWidth=3;c.setLineDash([5,13]);
        for(const wall of trap.walls) {
          c.beginPath();c.moveTo(wall.x+4,wall.y+4);c.lineTo(wall.x+wall.w-4,wall.y+wall.h-4);c.stroke();
        }
        c.restore();continue;
      }
      for(const wall of trap.walls) {
        const glow=.68+Math.sin(time*8+wall.x)*.14;
        c.globalAlpha=glow;c.fillStyle='#d887ef';c.fillRect(wall.x,wall.y,wall.w,wall.h);c.globalAlpha=1;
        for(let i=0;i<wall.w;i+=24) c.fillRect(wall.x+i,wall.y-2,5,3);
      }
      const captive=this.position(state.heroes[state.traps[trap.id]]);
      if(captive) sources.push({...captive,radius:220,color:'#e2a8fc',strength:.43});
    }
    for(const trial of state.trials) {
      if(!visible(trial)||map.encounters.find(spec=>spec.id===trial.id)?.kind!=='escort') continue;
      const y=trial.y+Math.sin(time*7)*5;
      c.fillStyle='#eaffc9';c.fillRect(trial.x-5,y-5,10,10);
      c.fillStyle='#8ee4a2';c.fillRect(trial.x-8,y-2,16,4);
      sources.push({x:trial.x,y,radius:136,color:'#a7e8a6',strength:.62});
    }
    for (const b of state.barriers) if (visible(b,130)) this.barrier(c,b);
    for(const gem of map.gems) if(visible(gem)&&!state.gems.includes(gem.id)&&state.heroes.some(h=>distance(h,gem)<310&&seen(h,gem))) {
      const bob=Math.sin(time*5+gem.x)*2;
      c.fillStyle='#8af4f1';c.fillRect(gem.x-3,gem.y-7+bob,6,11);
      c.fillStyle='#e2ffec';c.fillRect(gem.x-5,gem.y-4+bob,10,4);
      sources.push({...gem,radius:60,color:'#8af4f1',strength:.53});
    }
    for (const field of state.fields) if (visible(field,180)) this.field(c,field,time);
    for (const item of state.loot) if (visible(item)) {
      this.drop(c,item,time);
      if(item.kind===-4) sources.push({...item,radius:33+item.size*5,color:'#81e9a5',strength:.52});
    }
    const entities=[...enemies.filter(e=>visible(e,75)).map(e=>({entry:e,hero:false})),
      ...state.heroes.filter(e=>visible(e,75)).map(e=>({entry:e,hero:true}))].sort((a,b)=>a.entry.y-b.entry.y);
    for (const enemy of state.enemies) if (enemy.wind && visible(enemy,425)) this.telegraph(c,enemy,time,map.enemies[enemy.id].affliction);
    for (const {hero:isHero,entry} of entities) {
      if (isHero) this.hero(c,entry,local===entry.kind,time,state.drag);
      else this.enemy(c,entry,map.enemies[entry.id],map.dungeon,time);
    }
    for (const member of state.heroes) if (visible(member,255)) {
      if (member.status==='up') {
        const spot=this.position(member);
        sources.push({...spot,radius:((member.kind===2?225:208)+(member.kit.light||0))*tuned(this.tuning,'env.heroLight')*(this.lightSettings?.hero||1),
          color:HEROES[member.kind].light,strength:member.kind===local?0.97:0.74});
        this.aura(c,member,time);
        if(member.channel?.slot===1&&(member.kind===2||member.kind===3)) {
          const skill=skillStats(member,1,this.tuning),boost=this.lightSettings?.attack||1;
          sources.push({...spot,radius:Math.min(330,skill.range)*Math.sqrt(boost),color:HEROES[member.kind].light,strength:.56*boost});
        }
        if(member.ultimateStart!==undefined) {
          const source={...spot,color:ULTIMATE_DATA[member.kind].color,radius:90,hero:member.kind,stage:1,phase:'charge',start:time-.36,until:time+.45};
          this.ultimateEffect(c,source,time);
          sources.push({...source,radius:144,strength:.43});
        }
      }
    }
    for (const p of state.projectiles) if (visible(p,95)) {
      this.projectile(c,p);
      const magical=p.type==='fireball';
      const boost=this.lightSettings?.attack||1;
      sources.push({...p,radius:(magical?160:52+(p.tier||0)*13)*Math.sqrt(boost),color:p.color,
        strength:(magical?.78:p.enemy?.18:.34)*boost});
    }
    for (const e of state.effects) if (e.kind!=='number' && time>=e.start && visible(e,e.kind==='ultimate'?e.radius:245)) {
      this.effect(c,e,time);
      if(e.kind==='target'||e.kind==='coin-toss') continue;
      const boost=this.lightSettings?.attack||1;
      const magical=['beam','bubble','disrupt','fire','burst','ultimate','rune'].includes(e.kind);
      const decay=clamp((e.until-time)/(e.until-e.start),0,1);
      const radius=clamp((e.radius||e.width*4||75)*(magical?.63:.44)+36,52,magical?265:150)*Math.sqrt(boost);
      const strength=decay*(magical?.83:.42)*boost;
      const points=e.x2?[.18,.5,.82]:[0];
      for(const f of points) sources.push({x:e.x+(e.x2?(e.x2-e.x)*f:0),y:e.y+(e.y2?(e.y2-e.y)*f:0),radius,color:e.color,strength});
    }
    for(const {hero:isHero,entry} of entities) {
      if(isHero) this.heroLabel(c,entry,local===entry.kind,time);
      else if(entry.alerted) this.enemySignal(c,entry,map.enemies[entry.id],time,true);
    }
    for(const e of state.effects) if(e.kind==='number'&&visible(e)) this.effect(c,e,time);
    this.transform(light);
    light.globalCompositeOperation='lighter';
    sources.sort((a,b)=>b.strength-a.strength);
    const brightness=tuned(this.tuning,'env.lightPower');
    this.hoverLights=sources.slice(0,25).map(source=>({...source,strength:Math.min(1,source.strength*brightness)}));
    for(const source of this.hoverLights) this.castLight(light,source,clear);
    c.setTransform(1,0,0,1,0,0);
    c.globalCompositeOperation='multiply';c.drawImage(this.lightCanvas,0,0);
    c.globalCompositeOperation='source-over';
    this.transform(c);
    for(const {hero:isHero,entry} of entities) {
      if(!isHero&&state.heroes.some(h=>h.status==='up'&&distance(h,entry)<530&&seen(h,entry))) {
        this.enemySignal(c,entry,map.enemies[entry.id],time,false);
      }
    }
    if(this.cooldownFeedback?.enabled) for(const hero of state.heroes) {
      if(hero.status==='up'&&visible(hero)) this.cooldownPulse(c,hero,time);
    }
    for(const trial of state.trials) if(Number.isInteger(trial.target)) {
      const foe=state.enemies.find(entry=>entry.id===trial.target);
      if(foe&&visible(foe)&&seen(hero,foe)) {
        const spot=this.position(foe);
        c.save();c.strokeStyle='#eac079';c.lineWidth=2;c.beginPath();
        c.arc(spot.x,spot.y,20+2*Math.sin(time*5),0,PI*2);c.stroke();c.restore();
      }
    }
    for(const ping of state.pings) if(visible(ping)) {
      const colors={go:'#8bdfa8',danger:'#ff938c',loot:'#f5ce84',help:'#c5a7ff'};
      c.save();c.strokeStyle=colors[ping.kind];c.lineWidth=2.6;
      c.globalAlpha=.69+Math.sin(time*7)*.22;c.beginPath();c.arc(ping.x,ping.y,15+3*Math.sin(time*7),0,PI*2);c.stroke();c.restore();
    }
    if(state.waypoint&&visible(state.waypoint)) {
      const {x,y}=state.waypoint;
      c.save();c.strokeStyle='#9edefd';c.lineWidth=2.4;c.beginPath();
      c.moveTo(x,y-12);c.lineTo(x+12,y);c.lineTo(x,y+12);c.lineTo(x-12,y);c.closePath();c.stroke();c.restore();
    }
    if (preview && hero.status==='up') this.preview(c,hero,preview,(x,y)=>!!clear(x,y));
    this.partyIndicators(c,state.heroes,local,time);
  }

  partyIndicators(c,heroes,local,time) {
    const w=this.w,h=this.h, scale=this.camera.scale, inset=19;
    const cx=w/2,cy=h*.46, placed=[];
    for(const hero of heroes) if(hero.kind!==local) {
      const pos=this.position(hero), dx=(pos.x-this.camera.x)*scale,dy=(pos.y-this.camera.y)*scale;
      const x=cx+dx,y=cy+dy;
      const overshoot=Math.max(-x,x-w,-y,y-h);
      const old=this.indicators.get(hero.kind);
      if(overshoot<-8) {
        if(old) {old.onscreen=true;if(overshoot<-70&&time-old.start>3) old.rearm=true;}
        continue;
      }
      if(overshoot<4) continue;
      const range=Math.hypot(dx,dy)/scale;
      const prior=old||{start:-10,notified:0,onscreen:true,rearm:true};
      if(!old||prior.onscreen&&(prior.rearm||range>prior.notified+175)) {
        prior.start=time;prior.notified=range;prior.rearm=false;
      } else if(range>prior.notified+310&&time-prior.start>2) {
        prior.start=time;prior.notified=range;
      }
      prior.onscreen=false;
      this.indicators.set(hero.kind,prior);
      const factor=Math.min(dx>0?(w-inset-cx)/dx:dx<0?(inset-cx)/dx:Infinity,
        dy>0?(h-inset-cy)/dy:dy<0?(inset-cy)/dy:Infinity);
      let px=cx+dx*factor,py=cy+dy*factor;
      const horizontal=px<inset+1||px>w-inset-1;
      for(const point of placed) if(Math.hypot(px-point.x,py-point.y)<28) {
        if(horizontal) py=clamp(py+(py<h/2?28:-28),inset,h-inset);
        else px=clamp(px+(px<w/2?28:-28),inset,w-inset);
      }
      placed.push({x:px,y:py});
      const angle=Math.atan2(dy,dx), age=time-prior.start;
      const pulse=age>=0&&age<.96&&!matchMedia('(prefers-reduced-motion: reduce)').matches?
        Math.max(0,Math.sin(age/.48*Math.PI*2))*8:0;
      const size=clamp(10-range/410,5.5,9.5);
      c.save();c.setTransform(this.pixel,0,0,this.pixel,0,0);
      c.translate(px+Math.cos(angle)*pulse,py+Math.sin(angle)*pulse);c.rotate(angle);
      c.beginPath();c.moveTo(-size*.45,-size);c.lineTo(size*.45,0);c.lineTo(-size*.45,size);
      c.lineJoin='round';c.lineCap='round';c.strokeStyle='#080c10';c.lineWidth=6;c.stroke();
      c.strokeStyle=HEROES[hero.kind].color;c.lineWidth=3;c.stroke();c.restore();
    }

  }

  transform(c) {
    const zoom=this.pixel*this.camera.scale;
    c.setTransform(zoom,0,0,zoom,this.w*this.pixel/2-this.camera.x*zoom,this.h*this.pixel*0.46-this.camera.y*zoom);
    c.imageSmoothingEnabled=false;
  }

  terrain(map,bounds) {
    const c=this.ctx;
    const rgb=value=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16));
    const floor=rgb(map.theme.floor);
    const wall=rgb(map.theme.wall);
    const xx=Math.floor(bounds[0]/TILE),yy=Math.floor(bounds[1]/TILE);
    for (let y=yy;y<=Math.ceil(bounds[3]/TILE);y++) {
      for (let x=xx;x<=Math.ceil(bounds[2]/TILE);x++) {
        const style=map.floor(x,y);
        if (!style) continue;
        const px=x*TILE,py=y*TILE,n=(Math.imul(x+37,73243)^Math.imul(y+61,91621))>>>0;
        const shift=(n%11)-6+(style-2)*4+(map.level-2)*2;
        c.fillStyle='rgb('+floor.map((v,i)=>v+shift+(i===map.level%3?4:0)).join(' ')+')';
        c.fillRect(px,py,TILE+0.5,TILE+0.5);
        c.fillStyle='#10131c45';
        c.fillRect(px,py+TILE-2,TILE,2);
        c.fillRect(px+(y%2?0:TILE-2),py,2,TILE);
        if ((n%11)<6) {
          c.fillStyle=map.theme.trim+'47';
          const ax=px+5+(n>>>3)%31, ay=py+6+(n>>>8)%31;
          if (map.dungeon===0) {c.fillRect(ax,ay,9,2);c.fillRect(ax+2,ay-3,2,8);}
          if (map.dungeon===1) {c.fillRect(ax,ay,15,2);c.fillRect(ax+5,ay+5,9,1);}
          if (map.dungeon===2) {c.fillRect(ax,ay,12,3);c.fillRect(ax+8,ay-7,3,9);c.fillRect(ax-3,ay+3,7,2);}
          if (map.dungeon===3) {c.fillRect(ax,ay,4,12);c.fillRect(ax+8,ay+1,3,10);}
          if (map.dungeon===4) {c.fillRect(ax,ay,3,9);c.fillRect(ax+3,ay+6,5,4);}
        }
        if (!map.floor(x,y-1)) {
          c.fillStyle='rgb('+wall.map(v=>v+15).join(' ')+')';c.fillRect(px,py,TILE,12);
          c.fillStyle=map.theme.wall;c.fillRect(px,py+12,TILE,11);
          c.fillStyle=map.theme.trim+'9e';c.fillRect(px,py+1,TILE,3);c.fillRect(px+(y%2?12:34),py+3,2,9);
          c.fillStyle='#11121b80';c.fillRect(px,py+23,TILE,4);
        }
        if (!map.floor(x-1,y)) {c.fillStyle=map.theme.wall;c.fillRect(px,py,9,TILE);c.fillStyle=map.theme.trim+'85';c.fillRect(px+3,py,2,TILE);}
        if (!map.floor(x+1,y)) {c.fillStyle=map.theme.wall;c.fillRect(px+39,py,9,TILE);c.fillStyle=map.theme.trim+'70';c.fillRect(px+43,py,2,TILE);}
        if (!map.floor(x,y+1)) {c.fillStyle=map.theme.wall;c.fillRect(px,py+39,TILE,9);c.fillStyle=map.theme.trim+'99';c.fillRect(px,py+42,TILE,2);}
      }
    }
  }

  castLight(c,source,clear) {
    const {x,y,radius,color}=source;
    if (source.strength<0.03) return;
    c.save();c.beginPath();
    const rays=radius>140?56:34;
    for (let i=0;i<=rays;i++) {
      const angle=i*PI*2/rays;
      const point=traceLine(source,polar(source,angle,radius),clear).point;
      if (i===0) c.moveTo(point.x,point.y); else c.lineTo(point.x,point.y);
    }
    c.closePath();c.clip();
    const gradient=c.createRadialGradient(x,y,2,x,y,radius);
    gradient.addColorStop(0,'#f7f2e7');
    gradient.addColorStop(0.32,color||'#c3cada');
    gradient.addColorStop(1,'#00000000');
    c.fillStyle=gradient;c.globalAlpha=source.strength;c.fillRect(x-radius,y-radius,radius*2,radius*2);
    c.restore();
  }

  sprite(key,palette) {
    const id=key+palette.a;
    if (this.sprites.has(id)) return this.sprites.get(id);
    const pattern=SPRITES[key]||SPRITES.guard;
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(...pattern.map(row=>row.length)); canvas.height=pattern.length;
    const c=canvas.getContext('2d');const colors={o:'#211f2c',a:palette.a,m:palette.m,h:palette.h,s:'#d3a889',e:'#fff0bf'};
    for (let y=0;y<pattern.length;y++) for (let x=0;x<pattern[y].length;x++) {
      if (!colors[pattern[y][x]]) continue;
      c.fillStyle=colors[pattern[y][x]];c.fillRect(x,y,1,1);
    }
    this.sprites.set(id,canvas);
    return canvas;
  }

  drawSprite(c,key,palette,position,size,flip,bob=0,down=false) {
    const sprite=this.sprite(key,palette);
    c.save();c.translate(Math.round(position.x),Math.round(position.y));
    c.fillStyle='#07101985';c.beginPath();c.ellipse(0,6,size*0.38,size*0.15,0,0,PI*2);c.fill();
    if (flip) c.scale(-1,1);
    if (down) c.rotate(-PI/2+0.12);
    c.drawImage(sprite,-size/2,-size*0.72+bob,size,size);
    c.restore();
  }

  hero(c,hero,local,t,drag) {
    const spot=this.position(hero);
    const type=HEROES[hero.kind];
    const worn=hero.kit?.icons||{};
    const gettingDragged=drag.some(d=>d[1]===hero.kind && !d[2]);
    if (local||gettingDragged) {
      c.strokeStyle=type.color;c.lineWidth=2.3;c.globalAlpha=gettingDragged?0.85:0.46;
      c.beginPath();c.ellipse(spot.x,spot.y+7,21,10,0,0,PI*2);c.stroke();c.globalAlpha=1;
    }
    this.drawSprite(c,type.name.toLowerCase(),HERO_PALETTES[hero.kind],spot,44,Math.cos(hero.angle)<0,
      hero.walk>t?Math.round(Math.sin(t*17+hero.kind)*2.3):Math.round(Math.sin(t*2+hero.kind)),hero.status!=='up');
    if(hero.status==='up') {
      const hand=Math.cos(hero.angle)<0?-1:1;
      const positions={weapon:[13*hand,-9,1.5],offhand:[-15*hand,-9,1.05],armor:[-6,-11,1.1],head:[-4,-25,1],feet:[-5,2,1.05]};
      for(const [slot,type] of Object.entries(worn)) {
        const [dx,dy,size]=positions[slot];
        this.itemSprite(c,type,spot.x+dx,spot.y+dy,size);
      }
    }
  }

  itemSprite(c,type,x,y,size) {
    gearPixels(type,(px,py,color)=>{c.fillStyle=color;c.fillRect(Math.round(x+px*size),Math.round(y+py*size),size+.38,size+.38);});
  }

  cooldownPulse(c,hero,t) {
    const times=(hero.readyPulses||[]).filter(([when,seconds])=>when<=t&&seconds>=this.cooldownFeedback.min);
    if(!times.length) return;
    const latest=times.at(-1)[0], age=t-latest;
    if(age>=.95) return;
    const count=times.filter(([when])=>latest-when<=.48).length;
    const {x,y}=this.position(hero);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const swell=reduced?0:Math.min(age*2,1)*11;
    c.save();c.translate(x,y-26);c.globalAlpha=Math.min(1,(.95-age)*2.1);
    c.strokeStyle=HEROES[hero.kind].light;c.fillStyle='#fff0bf';c.lineWidth=1.8;
    for(let ring=0;ring<Math.min(4,count);ring++) {
      const radius=11+swell+ring*6;
      c.beginPath();c.ellipse(0,3,radius,radius*.63,0,0,PI*2);c.stroke();
    }
    for(let i=0;i<(count===1?1:Math.min(count*4,16));i++) {
      const angle=-PI/2+i*PI*2/(count*4);
      const reach=18+swell+(count-1)*4,p=polar({x:0,y:0},angle,reach);
      const size=count===1?4:2.6;
      c.beginPath();c.moveTo(p.x,p.y-size);c.lineTo(p.x+size*.72,p.y);c.lineTo(p.x,p.y+size);
      c.lineTo(p.x-size*.72,p.y);c.closePath();c.fill();
    }
    c.restore();
  }

  heroLabel(c,hero,local,t) {
    const p=this.position(hero),type=HEROES[hero.kind];
    if (hero.status==='stunned') {
      for (let i=0;i<4;i++) {
        const a=t*3+i*PI/2;
        const x=p.x+Math.cos(a)*18,y=p.y-24+Math.sin(a)*6;
        c.fillStyle='#f7de88';c.fillRect(x-3,y-1,6,2);c.fillRect(x-1,y-3,2,6);
      }
    }
    if (hero.status==='fallen') {
      c.fillStyle='#dd9c88';c.font='bold 14px monospace';c.textAlign='center';
      c.fillText(hero.revive>0?Math.ceil(tuned(this.tuning,'party.revive')-hero.revive)+'s':'✚',p.x,p.y-24);
    } else if (hero.hp<hero.maxHp*0.99||local) {
      c.fillStyle='#0a101b';c.fillRect(p.x-17,p.y-36,34,4);
      c.fillStyle=type.color;c.fillRect(p.x-17,p.y-36,34*hero.hp/hero.maxHp,3);
    }
  }

  enemy(c,entry,base,dungeon,t) {
    if (!base) return;
    const p=this.position(entry);
    const size=[0,37,47,54,72,base.shape==='dragon'?143:103][base.rank];
    this.drawSprite(c,base.shape,ENEMY_PALETTES[dungeon],p,size,Math.cos(entry.angle)<0,
      entry.walk>t?Math.round(Math.sin(t*15+entry.id)*2.5):base.shape==='wisp'||base.shape==='bat'?Math.sin(t*5+entry.id)*5:0);
  }

  enemySignal(c,enemy,base,t,body) {
    if (!base) return;
    const p=this.position(enemy), size=[0,37,47,54,72,base.shape==='dragon'?143:103][base.rank];
    const flying=base.shape==='wisp'||base.shape==='bat'?Math.sin(t*5+enemy.id)*5:0;
    if(!body) {
      c.fillStyle=base.affliction?AFFLICTIONS[base.affliction].color:base.eyes;
      c.globalAlpha=enemy.alerted?0.95:0.31+Math.sin(t*3+enemy.id)*0.14;
      const s=base.rank>=4?4:2.4;
      c.fillRect(p.x-size*0.12,p.y-size*0.27+flying,s,s);
      c.fillRect(p.x+size*0.09,p.y-size*0.27+flying,s,s);
      c.globalAlpha=1;
    }
    if (body&&base.rank>=2&&enemy.alerted&&enemy.maxHp) {
      c.fillStyle='#150e1b';c.fillRect(p.x-size*0.4,p.y-size*0.78,size*0.8,4);
      c.fillStyle=base.rank>=4?'#e48654':'#d0a765';c.fillRect(p.x-size*0.4,p.y-size*0.78,size*0.8*enemy.hp/enemy.maxHp,3);
      if (base.rank>=3||base.key) {
        c.fillStyle=base.rank>=4?'#ffd7a0':'#ffdca6';c.font='bold 13px monospace';c.textAlign='center';
        c.fillText(base.key?'Keykeeper':base.rank>=4?base.name:base.rank===3?'Champion':'Elite',p.x,p.y-size*0.84-3);
      }
    }
  }

  prop(c,p,lit,t,color) {
    c.save();c.translate(p.x,p.y);
    const base=p.type==='hearth'?19:p.type==='brazier'?13:p.type==='hanging'?7:4;
    if (p.type==='hanging') {c.fillStyle='#867b64';c.fillRect(-1,-27,2,27);}
    c.fillStyle='#252632'; c.fillRect(-base-2,-4,base*2+4,9);
    c.fillStyle='#8a715d';c.fillRect(-base,0,base*2,4);
    c.fillRect(-2,4,4,9);
    if (lit>0.08) {
      c.globalAlpha=lit;
      const pulse=Math.sin(t*11+p.x*0.04);
      c.fillStyle=color;c.fillRect(-base*0.6,-7,base*1.2,8);c.fillRect(-2+pulse,-12-pulse*2,4,9);
      c.fillStyle='#fff5b8';c.fillRect(-2,-7,4,6);
      for(let i=0;i<2;i++) {
        const f=(t*0.9+i*0.50+p.y*0.038)%1;c.globalAlpha=(1-f)*lit;
        c.fillRect(Math.sin(f*5+i)*base*0.6,-9-f*24,2,2);
      }
    }
    c.restore();
  }

  object(c,o,opened,t,active,theme) {
    c.save();c.translate(o.x,o.y);
    if (o.type==='chest') {
      c.fillStyle='#392832';c.fillRect(-19,-10,38,25);
      c.fillStyle=opened?'#4d3940':'#a36a4d';c.fillRect(-17,opened?-1:-10,34,opened?10:20);
      c.fillStyle=opened?'#76604b':'#e3b565';c.fillRect(-12,-10,4,21);c.fillRect(8,-10,4,21);
      c.fillStyle='#ffe19c';c.fillRect(-3,-1,6,5);
      c.restore();return;
    }
    const color=o.type==='shop'?'#d5a2ed':o.type==='exit'||o.type==='back'?'#edc185':'#93e3eb';
    c.fillStyle=theme.wall;c.fillRect(-25,-13,50,29);
    c.fillStyle=theme.trim;c.fillRect(-19,10,38,4);
    c.strokeStyle=color;c.lineWidth=active?2.7:2;c.globalAlpha=0.68+Math.sin(t*3+o.y)*0.22;
    c.beginPath();c.ellipse(0,5,31,16,0,0,PI*2);c.stroke();
    c.globalAlpha=1;
    c.fillStyle='#222a3b';c.fillRect(-13,-31,26,37);
    c.fillStyle=color;c.fillRect(-13,-27,2,30);c.fillRect(11,-27,2,30);c.fillRect(-8,-30,16,2);
    c.save();c.translate(0,-11);c.rotate(PI/4);
    c.fillStyle=color;c.fillRect(-5,-5,10,10);
    c.fillStyle='#ecf4da';c.fillRect(-2,-2,4,4);
    c.restore();c.restore();
  }

  anchor(c,a,color,ready,t) {
    c.save();c.translate(a.x,a.y);c.globalAlpha=ready?0.8:0.26;
    c.strokeStyle=color;c.lineWidth=3;c.beginPath();c.arc(0,0,24+Math.sin(t*3)*3,0,PI*2);c.stroke();
    c.font='bold 25px monospace';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;
    c.fillText(a.kind==='heal'?'+':'ϟ',0,0);c.restore();
  }

  gate(c,g,t) {
    c.fillStyle='#2d243d';c.fillRect(g.x,g.y,g.w,g.h);
    c.fillStyle='#b09282';c.fillRect(g.x,g.y+5,g.w,4);c.fillRect(g.x,g.y+38,g.w,4);
    for (let i=7;i<g.w;i+=17) {
      c.fillStyle='#715665';c.fillRect(g.x+i,g.y+3,5,g.h-6);
      c.fillStyle='#e69c87';c.fillRect(g.x+i,g.y+21+Math.sin(t+i)*3,5,3);
    }
  }

  ironDoor(c,door,open,ready) {
    const {x,y,w,h}=door;
    c.fillStyle='#322d35';
    c.fillRect(x,y,w,h);
    if (open) {
      c.fillStyle='#4d4850';
      c.fillRect(x+8,y,w-16,h);
      c.fillStyle='#817467';
      c.fillRect(x+8,y,w-16,3);c.fillRect(x+8,y+h-3,w-16,3);
      return;
    }
    for (let offset=6;offset<w-4;offset+=12) {
      c.fillStyle=offset%5?'#63616a':'#77717a';
      c.fillRect(x+offset,y+2,7,h-4);
    }
    c.fillStyle='#a49886';
    c.fillRect(x,y+9,w,3);c.fillRect(x,y+h-10,w,3);
    c.fillStyle=ready?'#ffcf78':'#b88a58';c.fillRect(x+w/2-6,y+h/2-7,12,14);
    c.fillStyle='#2c2930';c.fillRect(x+w/2-1,y+h/2-4,3,8);
  }

  fixture(c,entry,base,t,theme,offered=false) {
    const type=base.type, active=Math.max(0,entry.motion-t), wobble=Math.sin(t*29+entry.id)*active;
    c.save();c.translate(entry.x,entry.y);
    if(type!=='fountain') c.rotate(entry.angle+wobble*(type==='curtain'?0.16:0.09));
    if (FIXTURE[type].hp&&entry.hp<=0) {
      c.fillStyle='#4a322e';
      for (let i=0;i<7;i++) {
        c.save();c.translate(Math.sin(i*2.4)*19,Math.cos(i*2.1)*14);c.rotate(i*0.66);
        c.fillRect(-3,-2,6+i,3);c.restore();
      }
    } else if (type==='carpet') {
      c.fillStyle='#3a2739';c.fillRect(-29,-39,58,78);
      c.fillStyle=theme.trim;c.fillRect(-26,-37,52,74);
      c.fillStyle='#602f50';c.fillRect(-22,-33,44,66);
      c.strokeStyle='#a76b73';c.lineWidth=2;
      for(let i=-22;i<=22;i+=22){c.beginPath();c.moveTo(-12,i);c.lineTo(0,i-7);c.lineTo(12,i);c.lineTo(0,i+7);c.closePath();c.stroke();}
      c.fillStyle='#a88768';for(let i=-22;i<23;i+=6){c.fillRect(i,-42+wobble*5,3,6);c.fillRect(i,38-wobble*5,3,6);}
    } else if (type==='curtain') {
      c.fillStyle='#8e7458';c.fillRect(-27,-19,54,4);
      for (let i=-24;i<24;i+=6) {
        c.fillStyle=i%4===0?'#673e5e':'#95556a';
        c.fillRect(i,-15,6,30+Math.sin(i*0.2+t*15)*active*8);
      }
      c.fillStyle='#ae8263';c.fillRect(-24,13,48,2);
    } else if (type==='fountain'||type==='pool') {
      const size=type==='pool'?39:25;
      c.fillStyle='#39454c';c.beginPath();c.ellipse(0,0,size+4,size*0.80+4,0,0,PI*2);c.fill();
      c.fillStyle='#487c89';c.beginPath();c.ellipse(0,0,size,size*0.80,0,0,PI*2);c.fill();
      c.fillStyle='#95c4c4';
      for (let i=-2;i<=2;i++) c.fillRect(-12+Math.sin(t*3+i*1.2)*size*0.38,i*size*0.22,11+(i+2)%3*3,1.5);
      if (type==='fountain') {
        c.fillStyle='#59737b';c.fillRect(-5,-17,10,19);c.fillStyle='#a5dce1';
        c.fillRect(-3,-22,6,10);c.fillRect(4,-14+Math.sin(t*9)*4,2,12);
        if(offered) {
          c.fillStyle='#e4bb74';c.fillRect(9,5,5,3);
          c.fillStyle='#fff1b2';c.fillRect(10,5,3,1);
        }
      }
    } else if (type==='chair'||type==='table') {
      const width=type==='chair'?22:44, depth=type==='chair'?24:32;
      c.fillStyle='#332627';c.fillRect(-width/2,-depth/2+5,width,depth);
      c.fillStyle='#9a6547';c.fillRect(-width/2,-depth/2,width,depth-5);
      c.fillStyle='#c09260';c.fillRect(-width/2,-depth/2,width,3);
      c.fillStyle='#633f35';c.fillRect(-width/2+3,-4,width-6,2);c.fillRect(-width/2+3,5,width-6,2);
      if(type==='chair'){c.fillStyle='#bf8260';c.fillRect(-width/2-2,-depth/2-6,width+4,6);}
      else {c.fillStyle='#ba9b67';c.fillRect(-13,-9,7,8);c.fillStyle='#75604d';c.fillRect(6,-6,8,9);}
    } else {
      c.fillStyle='#5b453f';c.fillRect(-12,-11,24,21);
      c.fillStyle='#ae8069';c.fillRect(-8,-14,16,4);c.fillRect(-11,-6,22,3);
      c.fillStyle='#d3a98a';c.fillRect(-6,-3,4,9);
    }
    c.restore();
  }

  barrier(c,b) {
    const d=distance(b.a,b.b);
    c.save();c.translate(b.x,b.y);c.rotate(bearing(b.a,b.b));c.translate(-d/2,0);
    c.fillStyle='#2c1d28';c.fillRect(-3,-11,d+6,24);
    for (let i=0;i<d;i+=9) {
      c.fillStyle=i%3?'#b97847':'#a46548';c.fillRect(i,-10,7,20);
      c.fillStyle='#eab272';c.fillRect(i,-10,6,3);
    }
    c.fillStyle=b.tier?'#87c77e':'#dfae72';c.fillRect(0,12,d*b.hp/b.maxHp,2);
    c.restore();
  }

  drop(c,item,t) {
    const y=item.y-3+Math.sin(t*4+item.id)*2;
    if(item.kind===-4) {
      if(item.until<=t) return;
      const radius=3+item.size*1.4;
      c.globalAlpha=Math.min(1,(item.until-t)*2);
      c.fillStyle='#5acc7f';c.beginPath();c.arc(item.x,y,radius,0,PI*2);c.fill();
      c.fillStyle='#f0ffba';c.fillRect(item.x-2,y-2,4,4);c.globalAlpha=1;return;
    }
    if(item.kind===-3&&item.item) {
      this.itemSprite(c,item.item.type,item.x-7,y-12,1.8);
      return;
    }
    if (item.kind===-2) {
      c.strokeStyle='#ffda79';c.lineWidth=3;c.beginPath();c.arc(item.x-4,y,4,0,PI*2);c.stroke();
      c.fillStyle='#fff0a5';c.fillRect(item.x,y-1,11,3);c.fillRect(item.x+7,y+1,3,4);
      return;
    }
    c.fillStyle=item.kind===-1?'#ffd879':MATERIAL_COLORS[item.kind];
    c.fillRect(item.x-3,y-3,6,6);
    c.fillStyle='#fff1c1';c.fillRect(item.x-2,y-3,2,2);
  }

  field(c,field,t) {
    c.save();
    c.fillStyle=field.color;c.globalAlpha=field.kind==='rain'?0.16:0.22;
    c.beginPath();c.arc(field.x,field.y,field.radius,0,PI*2);c.fill();
    c.globalAlpha=0.62;c.strokeStyle=field.color;c.lineWidth=1.8;c.setLineDash([5,5]);c.stroke();
    c.restore();
  }

  aura(c,hero,t) {
    const shield=hero.kind===2&&hero.channel?.slot===1;
    const chant=hero.kind===3&&hero.channel?.slot===1;
    const guard=hero.kind===0&&hero.guard>t;
    if (!shield&&!chant&&!guard) return;
    const p=this.position(hero),stats=skillStats(hero,1,this.tuning),color=HEROES[hero.kind].light;
    c.save();c.strokeStyle=color;c.fillStyle=color;
    c.globalAlpha=shield?0.085:0.06;c.beginPath();c.arc(p.x,p.y,stats.range,0,PI*2);c.fill();
    c.globalAlpha=0.48;c.lineWidth=2.5;c.stroke();
    c.setLineDash([3,14]);c.lineDashOffset=-t*12;
    c.beginPath();c.arc(p.x,p.y,stats.range-7,0,PI*2);c.stroke();c.setLineDash([]);
    for (let i=0;i<7+stats.tier*3;i++) {
      const pos=polar(p,t*0.5+i*2.399,stats.range*(0.65+(i%3)*0.12));
      c.fillRect(pos.x-2,pos.y-2,4,4);
    }
    c.restore();
  }

  projectile(c,p) {
    c.save();c.translate(p.x,p.y);c.rotate(p.angle);
    const length=p.type==='fireball'?27:p.type==='arrow'?16:15;
    c.fillStyle=p.color;c.fillRect(-length,-2,length+4,4);
    c.globalAlpha=0.4;c.fillRect(-length-6,-4,length+3,8);
    c.globalAlpha=1;c.fillStyle='#fff1bf'; c.fillRect(-3,-3,p.type==='fireball'?7:5,6);c.restore();
  }

  telegraph(c,e,t,affliction) {
    const a=tunedAttack(this.tuning,e.wind.type);
    const alpha=clamp((t-e.wind.start)/(e.wind.until-e.wind.start),0,1);
    const p=this.position(e);
    const curse=AFFLICTIONS[affliction];
    c.save();c.strokeStyle=curse?.color||'#ff926b';c.fillStyle=curse?.color||'#f04c4a';
    c.globalAlpha=0.37+alpha*0.49;c.lineWidth=2;c.setLineDash([5,5]);
    c.beginPath();
    if (a.type==='arc') {c.moveTo(p.x,p.y);c.arc(p.x,p.y,a.range,e.wind.angle-a.angle,e.wind.angle+a.angle);c.closePath();}
    else if (a.radius) {c.arc(e.wind.x,e.wind.y,a.radius,0,PI*2);}
    else {const end=polar(p,e.wind.angle,a.range);c.moveTo(p.x,p.y);c.lineTo(end.x,end.y);}
    c.stroke();c.setLineDash([]);c.globalAlpha=0.13+alpha*0.13;c.fill();
    c.restore();
  }

  effect(c,e,t) {
    if(t<e.start) return;
    const alpha=clamp((e.until-t)/(e.until-e.start),0,1);
    const travel=1-alpha;
    c.save();c.fillStyle=e.color;c.strokeStyle=e.color;c.globalAlpha=alpha;c.lineWidth=2+(e.tier||0);
    if(e.kind==='ultimate') {c.restore();this.ultimateEffect(c,e,t);return;}
    if (e.kind==='coin-toss') {
      c.globalAlpha=1;
      c.translate(e.x+(e.x2-e.x)*travel,e.y-12+(e.y2-e.y+12)*travel-Math.sin(PI*travel)*23);
      const width=1+5*Math.abs(Math.cos(travel*PI*3));
      c.fillRect(-width/2,-3,width,6);
    } else if (e.kind==='number') {
      c.font='bold 15px monospace';c.textAlign='center';c.lineWidth=3;c.strokeStyle='#191521';
      c.strokeText(e.text,e.x,e.y-(e.dy||13)-travel*27);c.fillText(e.text,e.x,e.y-(e.dy||13)-travel*27);
    } else if (e.kind==='arc') {
      c.beginPath();c.arc(e.x,e.y,e.radius*(0.71+travel*0.28),e.angle-e.spread,e.angle+e.spread);c.lineWidth=6+alpha*8;c.stroke();
      c.globalAlpha=alpha*0.42;c.lineWidth=3;c.beginPath();c.arc(e.x,e.y,e.radius*0.6,e.angle-e.spread,e.angle+e.spread);c.stroke();
    } else if (e.kind==='line'||e.kind==='beam') {
      const len=Math.hypot(e.x2-e.x,e.y2-e.y);
      c.translate(e.x,e.y);c.rotate(e.angle);
      c.globalAlpha=alpha*0.42;c.fillRect(0,-e.width*0.53,len,e.width*1.06);
      c.globalAlpha=alpha*0.9;
      for (let i=0;i<(e.kind==='beam'?3+(e.tier||0):2);i++) {
        c.beginPath();c.moveTo(0,0);
        for (let n=7;n<len;n+=12) c.lineTo(n,Math.sin(n*.038+t*19+i*2)*e.width*(0.20+i*0.09));
        c.lineTo(len,0);c.stroke();
      }
      c.fillStyle='#e0f5ff';c.fillRect(0,-2,len,4);
    } else if (e.kind==='square') {
      c.translate(e.x,e.y);c.rotate(e.angle);c.strokeRect(0,-e.radius/2,e.radius,e.radius);
      c.globalAlpha=alpha*.24;c.fillRect(0,-e.radius/2,e.radius,e.radius);
      for(let n=0;n<4+(e.tier||0)*2;n++) {
        const x=e.radius*(n+1)/8,y=(Math.sin(n*3)+0.1)*e.radius*0.32;
        c.fillRect(x+travel*19,y-travel*(n+2)*4,8-alpha*3,8-alpha*3);
      }
    } else if (e.kind==='hail') {
      for (let i=0;i<18+(e.tier||0)*5;i++) {
        const p=polar(e,i*2.399,Math.sqrt((i+1)/25)*e.radius);
        c.fillRect(p.x-travel*17,p.y-49+travel*48,3,11);
      }
    } else {
      const r=(e.radius||45)*(e.kind==='target'?1:0.45+travel*0.54);
      c.beginPath();c.arc(e.x,e.y,r,0,PI*2);c.stroke();
      if (e.kind!=='ripple') {c.globalAlpha=alpha*(e.kind==='danger'?0.4:0.18);c.fill();}
      c.globalAlpha=alpha*0.78;
      if (e.kind==='burst'||e.kind==='disrupt') for (let i=0;i<11+(e.tier||0)*7;i++) {
        const p=polar(e,i*2.399,(r*0.4+(i%7)*r*0.15)*travel+10);
        const size=2+(i%5)*0.75;c.fillRect(p.x,p.y,size,size);
      }
    }
    c.restore();
  }

  ultimateEffect(c,e,t) {
    const progress=clamp((t-e.start)/(e.until-e.start),0,1);
    const charge=e.phase==='charge',signal=e.phase==='signal',residue=e.phase==='residue';
    const faint=residue?.28:charge?.37:.76;
    const spread=signal?Math.max(.18,progress):residue?.94:Math.min(1,.22+progress*1.6);
    const radius=e.radius*spread;
    const total=charge?7:residue?21:16+e.stage*6;
    c.save();c.translate(e.x,e.y);c.strokeStyle=e.color;c.fillStyle=e.color;
    c.globalAlpha=(1-progress)*faint;c.lineWidth=charge?1.5:2+e.stage;
    for(let i=0;i<total;i++) {
      const angle=i*2.39996, arm=radius*Math.sqrt((i+1)/total);
      c.save();c.rotate(angle);c.translate(arm,0);
      c.beginPath();
      if(e.hero===0) {
        c.moveTo(-arm*.62,0);c.lineTo(-13,7);c.lineTo(0,-3);c.lineTo(19,-9);
      } else if(e.hero===1) {
        const fall=signal?26:Math.max(0,23-progress*52);
        c.moveTo(-fall-13,-12);c.lineTo(8,7);c.lineTo(1,7);c.moveTo(8,7);c.lineTo(7,0);
      } else if(e.hero===2) {
        c.rotate(t*.75+angle);c.moveTo(0,-13);c.lineTo(10,0);c.lineTo(0,13);c.lineTo(-10,0);c.closePath();
        c.moveTo(-5,-6);c.lineTo(4,6);
      } else {
        c.moveTo(-12,0);c.lineTo(12,0);c.moveTo(0,-12);c.lineTo(0,12);
        c.moveTo(16,0);c.arc(0,0,16,0,PI*2);
      }
      c.stroke();c.restore();
    }
    c.globalAlpha=(1-progress)*faint*.42;
    for(const ring of [1,.67]) {c.beginPath();c.arc(0,0,radius*ring,0,PI*2);c.stroke();}
    c.restore();
  }

  preview(c,hero,state,walkable) {
    const p=this.position(hero);
    if (state.companion!==undefined) {
      c.save();c.strokeStyle=HEROES[state.companion].light;c.lineWidth=2;c.globalAlpha=0.7;
      c.setLineDash([4,7]);c.beginPath();c.arc(p.x,p.y,tuned(this.tuning,'party.tether'),0,PI*2);c.stroke();c.setLineDash([]);
      if (state.point) {c.beginPath();c.moveTo(p.x,p.y);c.lineTo(state.point.x,state.point.y);c.stroke();}
      c.restore();return;
    }
    if (state.slot===undefined||!state.point) return;
    const stats=actionInfo(hero,state.slot,this.tuning), color=HEROES[hero.kind].light;
    if(!stats) return;
    const angle=distance(p,state.point)>5?bearing(p,state.point):hero.angle;
    const len=['fireball','hail','barrier'].includes(stats.mode)?Math.min(stats.range,distance(p,state.point)):stats.range;
    const point=aimTrace(p,polar(p,angle,len),stats.mode,walkable).point;
    c.save();c.strokeStyle=color;c.fillStyle=color;c.lineWidth=2;c.setLineDash([5,5]);
    c.globalAlpha=0.75;c.beginPath();
    if (stats.mode==='square') {
      c.translate(p.x,p.y);c.rotate(angle);c.rect(0,-stats.range/2,stats.range,stats.range);
    } else if (stats.mode==='sweep') {
      const spread=0.92+stats.stage*0.21;c.moveTo(p.x,p.y);c.arc(p.x,p.y,stats.range,angle-spread,angle+spread);c.closePath();
    } else if (stats.mode==='barrier') {
      const left=traceLine(point,polar(point,angle+PI/2,stats.width/2),walkable).point;
      const right=traceLine(point,polar(point,angle-PI/2,stats.width/2),walkable).point;
      c.moveTo(left.x,left.y);c.lineTo(right.x,right.y);
    } else if (stats.mode==='fireball'||stats.mode==='hail') {
      c.arc(point.x,point.y,stats.width,0,PI*2);
    } else if (stats.mode==='disrupt'||stats.mode==='shield'||stats.mode==='chant') {
      c.arc(p.x,p.y,stats.range,0,PI*2);
    } else {
      c.moveTo(p.x,p.y);c.lineTo(point.x,point.y);
    }
    c.stroke();c.globalAlpha=0.13;c.fill();c.restore();
  }

  inspectAt(x,y,state,map) {
    if(!this.hoverLights?.length) return null;
    const cursor=this.screenPoint(x,y), opened=new Set(state.opened), candidates=[];
    const add=(point,radius,name,description='',hit=point,door=null)=>{
      const d=distance(cursor,hit);
      if(d<=radius&&name) candidates.push({point,name,description,score:d/radius,door});
    };
    for(const hero of state.heroes) {
      const point=this.position(hero), type=HEROES[hero.kind];
      add(point,25,type.name,hero.status==='up'?(hero.owner?'Player':'Companion'):hero.status==='stunned'?'Stunned':'Fallen',
        {x:point.x,y:point.y-12});
    }
    for(const enemy of state.enemies) {
      const base=map.enemies[enemy.id],point=this.position(enemy);
      if(base) add(point,clamp((base.radius||21)+5,25,70),base.name,'',{x:point.x,y:point.y-9});
    }
    for(const obj of map.objects) {
      if(obj.type==='secret'||obj.type.startsWith('trial')&&(opened.has(obj.id)||state.rematch)) continue;
      const isDoor=obj.type==='door';
      const details={checkpoint:'Interact to save the expedition here.',shop:'Upgrade powers, trade materials, and enhance equipment.',
        chart:opened.has(obj.id)?'This floor is marked on the map.':'Interact to reveal this floor.',
        chest:opened.has(obj.id)?'Opened.':'Interact to open.',switch:'Interact to open the rune gate.'};
      const point=isDoor?{x:clamp(cursor.x,obj.x,obj.x+obj.w),y:clamp(cursor.y,obj.y,obj.y+obj.h)}:obj;
      const label=details[obj.type]||(isDoor?(opened.has(obj.id)?'Open':obj.key?'Requires a key or switch.':'Closed'):'');
      add(point,isDoor?12:29,obj.name,label,isDoor?point:{x:point.x,y:point.y-10},isDoor?obj.id:null);
    }
    for(const prop of state.props) {
      const type=map.props[prop.id]?.type, shape=FIXTURE[type];
      if(!shape) continue;
      const water=type==='fountain'||type==='pool';
      const name=type[0].toUpperCase()+type.slice(1);
      const fixture=mechanicFixture(prop,map.props[prop.id],state,opened);
      add(prop,shape.radius,shape.hp&&prop.hp<=0?'Broken '+name.toLowerCase():name,
        fixture?.details||(water?'Ripples when touched. Decorative.':''),type==='fountain'?{x:prop.x,y:prop.y-7}:prop);
    }
    const torchNames={candle:'Candle',hanging:'Hanging torch',hearth:'Hearth',brazier:'Brazier',wall:'Wall torch'};
    for(const torch of map.torches) add(torch,16,torchNames[torch.type]||'Torch','',{x:torch.x,y:torch.y-4});
    for(const item of state.loot) {
      const name=item.kind>=0?MATERIALS[item.kind]:({'-1':'Coins','-2':'Iron key','-4':'Healing orb'})[item.kind]||
        (item.item?gearName(item.item):'Equipment');
      add(item,14,name);
    }
    for(const gem of map.gems) if(!state.gems.includes(gem.id)) add(gem,13,'Gate gem');
    for(const anchor of map.anchors) add(anchor,25,anchor.kind==='heal'?'Healing anchor':'Recharge anchor','Empowers the floor guardian.');
    candidates.sort((a,b)=>a.score-b.score);
    return candidates.find(({point,door})=>this.hoverLights.some(source=>{
      const reach=1-distance(source,point)/source.radius;
      return reach*source.strength>.065&&
        traceLine(source,point,(px,py)=>realmPoint(map,px,py,state.gates,opened,door,state.traps)).clear;
    }))||null;
  }

  hitAt(x,y,state,map,kind,localTuning) {
    const spot=this.screenPoint(x,y);
    const reach=clamp(tuned(localTuning,'touch.reach')/this.camera.scale,22,150);
    const active=state.heroes[kind];
    const open=new Set(state.opened);
    const seam=active?.status==='up'&&map.secrets.find(door=>!open.has(door.id)&&distance(door,spot)<34&&
      distance(active,door)<=82&&Math.sign(active.x-door.x)===-door.side&&
      traceLine(active,door,(px,py)=>realmPoint(map,px,py,state.gates,open,door.id,state.traps)).clear);
    if(seam) return {type:'object',id:seam.id};
    const cpu=state.heroes.filter(h=>h.kind!==kind&&!h.owner&&h.status==='up'&&distance(this.position(h),spot)<reach);
    cpu.sort((a,b)=>distance(this.position(a),spot)-distance(this.position(b),spot));
    if (cpu.length) return {type:'companion',kind:cpu[0].kind,id:'hero'+cpu[0].kind};
    if (state.heroes[kind]?.status==='up') {
      const hero=state.heroes[kind];
      const within=o=>{
        const point=interactionPoint(map,o,hero);
        const secret=o.type==='secret';
        return (!secret||Math.sign(hero.x-o.x)===-o.side)&&distance(point,hero)<=(secret?82:tuned(state.tuning,'party.reach'))&&
          traceLine(hero,point,(x,y)=>realmPoint(map,x,y,state.gates,open,o.type==='door'||secret?o.id:undefined,state.traps)).clear;
      };
      const item=map.objects.filter(o=>distance(interactionPoint(map,o,spot),spot)<reach&&!open.has(o.id)&&within(o))
        .sort((a,b)=>distance(a,spot)-distance(b,spot))[0];
      if (item) return {type:'object',id:item.id};
      const prop=state.props.filter(o=>distance(o,spot)<Math.min(reach,FIXTURE[map.props[o.id].type].radius+12)&&
        (o.hp>0||FIXTURE[map.props[o.id].type].hp===0)&&within(o)).sort((a,b)=>distance(a,spot)-distance(b,spot))[0];
      if (prop) {
        const fixture=mechanicFixture(prop,map.props[prop.id],state,open);
        if(fixture&&!fixture.used) return {type:'object',id:fixture.id};
        return {type:'fixture',id:prop.id};
      }
    }
    return null;
  }
}
