'use strict';

const AUTO_DOUBLE_TAP=300;
const autoPowers=hero=>[...availableActions(hero),...(hero.ultimateTier?['ultimate']:[])];
function autoCooldown(hero,power) {
  const item=itemAction(power);
  return (power==='ultimate'?hero.ultimateCD:item?hero.itemCD?.[item]:hero.cds?.[power])||0;
}

class DelveInput {
  constructor(canvas,view,api,{listenWindow=true}={}) {
    this.canvas=canvas; this.view=view; this.api=api;
    this.points=new Map();
    this.taps={};
    this.keys=new Map();
    this.keySkills=new Map();
    this.mouseSkills=new Map();
    this.buttonSkills=new Map();
    this.mousePresses=new Map();
    this.mouseTaps=new Map();
    this.repeatHeld=new Map();
    this.autoByHero=new Map();
    this.cursorMove=null;
    this.lastTouchAim=null;
    this.focused=true;
    this.nextMove=0;
    this.lastVector={x:0,y:0,hold:false};
    this.armed=0;
    this.preview=null;
    this.mouse={x:0,y:0,valid:false};
    this.pair=null;
    canvas.addEventListener('pointerdown',e=>this.down(e));
    canvas.addEventListener('pointermove',e=>this.motion(e));
    canvas.addEventListener('pointerup',e=>this.up(e));
    canvas.addEventListener('pointercancel',e=>this.cancelPoint(e));
    canvas.addEventListener('lostpointercapture',e=>this.cancelPoint(e));
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    if (listenWindow) {
      canvas.addEventListener('mousedown',e=>this.mouseDown(e));
      canvas.addEventListener('auxclick',e=>e.preventDefault());
      window.addEventListener('mouseup',e=>this.mouseUp(e));
      window.addEventListener('mousemove',e=>{
        if(!e.sourceCapabilities?.firesTouchEvents&&(e.target===canvas||this.mousePresses.size||this.mouseSkills.size)) {
          this.mouse={x:e.clientX,y:e.clientY,valid:true};
        }
        for(const press of this.mousePresses.values()) press.max=Math.max(press.max,Math.hypot(e.clientX-press.x0,e.clientY-press.y0));
      });
      window.addEventListener('keydown',e=>this.keydown(e));
      window.addEventListener('keyup',e=>this.keyup(e));
      window.addEventListener('blur',()=>{this.focused=false;this.reset();});
      window.addEventListener('focus',()=>{this.focused=true;});
      document.addEventListener('visibilitychange',()=>{if(document.hidden) this.reset();});
    }
  }

  context() { return this.api.context(); }
  send(type,data={}) { this.api.send({type,...data}); }
  touch(key) { return tuned(this.api.touchTuning?.(),'touch.'+key); }
  bindings(kind) { return this.api.bindings?.(kind)||DEFAULT_BINDINGS; }
  combatTiming() { return this.api.combatTiming?.(); }
  execute(slot,options={}) {
    const item=itemAction(slot);
    if(slot==='ultimate') return;
    if(item) this.send('itemCast',{move:item,x:options.x,y:options.y});
    else this.send('cast',{slot,...options});
  }
  clearAbility() {
    this.armed=0;this.taps.action=null;this.armedSlot=null;
    if (this.preview?.slot!==undefined) this.preview=null;
    this.api.arm(false);
  }

  zone(x,y) {
    if (this.api.zoneFor) return this.api.zoneFor(x,y);
    return zoneRoleAt(this.api.zones?.(),!!this.api.mirrored(),this.canvas.getBoundingClientRect(),x,y);
  }

  down(e) {
    if(this.api.desktop&&e.pointerType==='mouse') return;
    const state=this.context();
    if (!state || e.button!==0 || this.points.size>=2) return;
    e.preventDefault();
    this.api.unlock();
    const now=performance.now(), zone=this.zone(e.clientX,e.clientY);
    const target=this.view.hitAt(e.clientX,e.clientY,state.state,state.map,state.kind,this.api.touchTuning?.());
    const hit=target?.type==='fixture'&&zone!=='world'?null:target;
    const actionArmed=this.armed>now && zone!=='move' && (this.combatTiming()||hit?.type!=='companion'||itemAction(this.armedSlot));
    const prior=this.taps.companion;
    const heroDrag=!actionArmed&&hit?.type==='companion'&&prior?.target===hit.kind&&now-prior.at<this.touch('tapGap');
    let role=zone;
    if (heroDrag) role='companion';
    else if (actionArmed) role='special';
    else if (zone==='world'&&e.pointerType==='mouse'&&!hit) role='mouse';
    if ([...this.points.values()].some(p=>p.role===role || this.actionRole(p.role)&&this.actionRole(role))) return;
    const p={id:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,now,role,base:zone,hit,mode:'still',max:0,
      direct:zone==='world',sent:0,device:e.pointerType,heroKind:state.kind};
    const moveTap=this.taps.move;
    p.pick=role==='move'&&!hit&&moveTap&&now-moveTap.at<this.touch('tapGap')&&Math.hypot(moveTap.x-p.x,moveTap.y-p.y)<70;
    const timing=this.combatTiming();
    if (role==='action'&&timing) {
      const first=this.taps.action;
      if(first) {
        this.taps.action=null;
        if(now-first.at<=this.tapWindow(first.count)&&Math.hypot(first.x-p.x,first.y-p.y)<70) p.prefix=first.count;
        else this.resolveTaps(first.count,state.kind);
      }
    } else if (role==='action'&&!hit&&this.taps.action) {
      const first=this.taps.action;
      this.taps.action=null;
      p.prefix=now-first.at<this.touch('tapGap')&&Math.hypot(first.x-p.x,first.y-p.y)<70;
      if (!p.prefix) this.quickCast(this.bindings(state.kind).tap);
    }
    this.points.set(p.id,p);
    this.canvas.setPointerCapture?.(e.pointerId);
    if (role==='companion') {
      this.taps.companion=null;
      this.taps.move=null; this.taps.action=null;
      p.mode='companion';
      this.updateCompanion(p,now,true);
      return;
    }
    if (role==='special') {
      this.armed=0;
      p.slot=this.armedSlot??2;
      if(p.slot==='ultimate') {if(!this.beginCharge(p,now,state)) {p.mode='done';this.api.arm(false);}}
      else {p.mode='aim';p.started=now;this.updateAim(p,state,now);}
      return;
    }
    if ((role==='move'||role==='action')&&!hit&&!p.pick&&!p.prefix) {
      const mate=[...this.points.values()].find(q=>q!==p && ((q.role==='move'&&role==='action') || (q.role==='action'&&role==='move')) &&
        q.mode==='still' && !q.hit && !q.pick && !q.prefix && q.max<this.touch('slop') && now-q.now<110);
      if (mate) this.pair={a:mate,b:p,at:now};
    }
  }

  actionRole(name) {
    return ['action','special','companion','mouse'].includes(name);
  }

  motion(e) {
    if(!this.api.desktop||e.pointerType==='mouse') this.mouse={x:e.clientX,y:e.clientY,valid:true};
    const p=this.points.get(e.pointerId);
    if (!p || p.released) return;
    e.preventDefault();
    const now=performance.now();
    p.x=e.clientX; p.y=e.clientY;
    p.max=Math.max(p.max,Math.hypot(p.x-p.x0,p.y-p.y0));
    if (this.paired(p)) {
      this.checkPair(now);
      if (this.paired(p)||p.mode==='chord') return;
    }
    if(this.combatTiming()&&this.actionRole(p.role)&&p.role!=='companion') this.api.trace?.(p,false,now);
    this.updatePoint(p,now);
  }

  up(e) {
    const p=this.points.get(e.pointerId);
    if (!p || p.released) return;
    e.preventDefault();
    p.x=e.clientX; p.y=e.clientY;
    const now=performance.now();
    p.max=Math.max(p.max,Math.hypot(p.x-p.x0,p.y-p.y0));
    if (this.paired(p)) {
      p.released=now;
      this.checkPair(now);
      if (this.paired(p) || !this.points.has(p.id)) return;
      if (p.mode==='chord') { this.points.delete(p.id); return; }
    }
    this.finish(p,now);
  }

  cancelPoint(e) {
    const p=this.points.get(e.pointerId);
    if (!p || p.released) return;
    if (this.paired(p)) {
      const other=p===this.pair.a?this.pair.b:this.pair.a;
      this.pair=null;
      if (other.released) this.finish(other,performance.now());
    }
    if (p.mode==='channel') this.send('end',{slot:p.slot});
    if (p.mode==='charge'||p.mode==='chargePending') this.send('ultimate-cancel');
    if (p.mode==='companion') this.send('dragEnd');
    this.points.delete(p.id);
    this.repeatHeld.delete('touch:'+p.id);
    if (p.role==='move') this.move(0,0,false,true);
    if (p.role==='special') this.api.arm(false);
    if (p.mode==='charge') this.api.charge?.(null);
    if (p.mode==='heroPick') this.api.select?.(false);
    this.preview=null;
  }

  paired(p) { return this.pair && (this.pair.a===p||this.pair.b===p); }

  checkPair(now) {
    const pair=this.pair;
    if (!pair) return;
    const {a,b,at}=pair;
    const age=now-at;
    const dy1=a.y-a.y0,dy2=b.y-b.y0;
    const dx1=a.x-a.x0,dx2=b.x-b.x0;
    if (a.released && b.released && a.max<this.touch('slop') && b.max<this.touch('slop') && age<320) {
      this.pair=null;
      this.points.delete(a.id);this.points.delete(b.id);
      this.taps.action=null;this.taps.move=null;
      if (this.taps.both && pair.at-this.taps.both.at<this.touch('tapGap')) {
        this.taps.both=null;this.api.map();
      } else this.taps.both={at:now};
      return;
    }
    if (age>=112 && Math.abs(dy1)>39 && Math.abs(dy2)>39 && dy1*dy2>0 &&
        Math.abs(dy1)>Math.abs(dx1)*1.35 && Math.abs(dy2)>Math.abs(dx2)*1.35) {
      this.pair=null;
      a.mode=b.mode='chord';
      this.taps.action=null;this.taps.move=null;this.taps.both=null;
      this.send(dy1<0?'rally':'holdParty');
      for (const p of [a,b]) if (p.released) this.points.delete(p.id);
      return;
    }
    const moved=Math.max(a.max,b.max)>this.touch('slop');
    if (moved && !pair.moved) pair.moved=now;
    if (moved&&(age<106 || Math.abs(dx1)>22&&Math.abs(dx1)>Math.abs(dy1)*0.8 ||
      Math.abs(dx2)>22&&Math.abs(dx2)>Math.abs(dy2)*0.8 || now-pair.moved>140) ||
      age>358 || a.released&&now-a.released>105 || b.released&&now-b.released>105 || a.released&&b.released) {
      this.pair=null;
      for (const p of [a,b]) {
        if (p.released) this.finish(p,now);
        else this.updatePoint(p,now);
      }
    }
  }

  updatePoint(p,now) {
    const c=this.context();
    if (!c || p.mode==='chord') return;
    if (p.role==='companion') {this.updateCompanion(p,now);return;}
    if (p.role==='move') {
      if (p.mode==='heroPick') {
        this.api.select?.(true,this.heroDirection(p));return;
      }
      if (p.pick&&p.mode==='still'&&now-p.now>=this.touch('hold')&&p.max<=this.touch('slop')) {
        p.mode='heroPick';this.taps.move=null;this.api.select?.(true);return;
      }
      if (p.max>this.touch('slop')) {
        p.mode='move';
        this.taps.move=null;
      } else if (now-p.now>this.touch('hold')) {
        p.mode='hold';
        this.taps.move=null;
      }
      return;
    }
    if (!this.actionRole(p.role)||p.heroKind!==c.kind) return;
    if(this.combatTiming()&&(p.role==='action'||p.role==='special')) {
      this.updateCombatStroke(p,c,now);return;
    }
    if (p.mode==='still') {
      const bindings=p.role==='mouse'?DEFAULT_BINDINGS:this.bindings(c.kind);
      const drag=p.max>this.touch('slop');
      if (!drag&&now-p.now<this.touch('hold')) return;
      const plain=drag?'drag':'hold';
      const prefixed=drag?'tapDrag':'tapHold';
      const isPrefix=p.prefix&&bindings[prefixed]!==undefined;
      this.startAction(p,c,now,bindings[isPrefix?prefixed:plain],isPrefix?prefixed:plain);
    }
    this.updateAim(p,c,now);
  }

  tapWindow(count) {
    const timing=this.combatTiming();
    return [timing.second,timing.third,timing.fourth][count-1];
  }

  ready(slot) {
    this.armed=performance.now()+5500;
    this.armedSlot=slot;this.taps.action=null;
    this.api.arm(true,slot);
  }

  shortcut(slot) {
    const c=this.context();
    const skill=c&&actionInfo(c.hero,slot,c.state.tuning);
    if(!skill||slot==='ultimate'&&!c.hero.ultimateTier) return;
    this.api.unlock();
    if(this.armed>performance.now()&&this.armedSlot===slot) {this.clearAbility();return;}
    if(skill.target!=='Instant'||this.api.readyPreference?.(c.kind,slot)) this.ready(slot);
    else {this.clearAbility();this.execute(slot,{quick:true});}
  }

  resolveTaps(count,kind) {
    this.quickCast(this.bindings(kind)[gesturePath(count,'tap')]);
  }

  sequenceContinues(count,lookup) {
    return TOUCH_PATHS.some(path=>lookup(path.id)!==undefined&&
      (path.count>count||path.count===count&&path.end!=='tap'));
  }

  finishTap(p,now) {
    const count=(p.prefix||0)+1, bindings=this.bindings(p.heroKind);
    if(count>3) return;
    if(this.sequenceContinues(count,id=>bindings[id])) this.taps.action={count,at:now,x:p.x,y:p.y};
    else this.resolveTaps(count,p.heroKind);
  }

  strokePath(p,now,finishing) {
    const timing=this.combatTiming(),count=p.prefix||0,age=now-p.now;
    if(!count) return null;
    if(p.max>=timing.motion) {
      const end=strokeGesture(timing,age,p.max);
      if(!finishing&&end==='flick') return null;
      return gesturePath(count,end);
    }
    if(age>=Math.max(timing.tapMax+25,timing.hold)) return gesturePath(count,'hold');
    return null;
  }

  beginCharge(p,now,c,waitForHold=false) {
    if(!c.hero.ultimateTier||c.hero.ultimateCD>c.state.t||c.hero.global>c.state.t||c.hero.channel) return false;
    this.api.arm(false);
    p.slot='ultimate';p.mode=waitForHold?'chargePending':'charge';p.started=now;
    this.taps.action=null;this.send('ultimate-start');
    return true;
  }

  updateCombatStroke(p,c,now,finishing=false) {
    if((p.mode==='autoAim'||p.mode==='still'&&!p.prefix)&&p.role==='action'&&this.autoState(c.kind).enabled&&p.max>=this.combatTiming().motion) {
      p.mode='autoAim';
      this.lastTouchAim={kind:c.kind,touch:finishing?{...p}:p};
      return;
    }
    if(p.mode==='still') {
      const bindings=this.bindings(c.kind);
      const gesture=this.strokePath(p,now,finishing);
      const slot=gesture?bindings[gesture]:undefined;
      if(slot!==undefined) {
        p.gesture=gesture;
        const mode=this.api.touchRepeat?.(c.kind,slot)||'press';
        if(mode!=='press'&&slot!=='ultimate'&&GESTURE_META[gesture].end!=='flick'&&!(finishing&&mode==='hold')) {
          this.startRepeat({kind:c.kind,power:slot,touch:p},mode,'touch:'+p.id);
          p.slot=slot;p.mode='repeat';
        } else this.startAction(p,c,now,slot,gesture);
      }
    }
    if(p.mode==='charge') {
      if(now-(p.sent||0)>200) {p.sent=now;this.send('ultimate-keep');}
      this.api.charge?.(now-p.started);
    } else if(!finishing) this.updateAim(p,c,now);
  }

  finishCombatStroke(p,c,now) {
    const timing=this.combatTiming(),age=now-p.now;
    this.updateCombatStroke(p,c,now,true);
    this.api.trace?.(p,true,now);
    this.repeatHeld.delete('touch:'+p.id);
    if(p.mode==='repeat'&&p.max>=timing.motion) this.lastTouchAim={kind:c.kind,touch:{...p}};
    if(p.mode==='charge') {
      this.send('ultimate-release',{radius:this.api.ultimateRadius?.(c.hero)});this.api.charge?.(null);
    } else if(p.mode==='channel') this.send('end',{slot:p.slot});
    else if(p.mode==='aim') {
      const skill=actionInfo(c.hero,p.slot,c.state.tuning);
      if(!skill) return;
      const quick=GESTURE_META[p.gesture]?.end==='flick';
      const point=p.role==='special'&&p.max<timing.motion&&skill.target!=='Instant'&&skill.target!=='Charge'?
        this.view.screenPoint(p.x,p.y):this.aim(p,c.hero,p.slot,quick);
      if(skill.target!=='Instant'&&p.max>=timing.motion) this.lastTouchAim={kind:c.kind,touch:{...p}};
      this.execute(p.slot,{...(skill.target==='Instant'?{}:point),quick});
    } else if(p.mode==='still'&&p.max<timing.motion&&age<=timing.tapMax) {
      if(p.hit&&!p.prefix) this.tap(p,now);
      else this.finishTap(p,now);
    }
    if(p.role==='special') this.api.arm(false);
    this.preview=null;
  }

  startAction(p,c,now,slot,gesture) {
    this.taps.action=null;
    if (slot===undefined) {p.mode='done';return;}
    const skill=actionInfo(c.hero,slot,c.state.tuning);
    if(!skill) {p.mode='done';return;}
    if(slot==='ultimate') {if(!this.beginCharge(p,now,c)) p.mode='done';return;}
    p.slot=slot;p.gesture=gesture;p.started=now;
    const instantHold=(gesture==='hold'||GESTURE_META[gesture]?.end==='hold')&&skill.target==='Instant';
    if (instantHold) {
      this.execute(slot,{channel:!!skill.duration});
      p.mode=skill.duration?'channel':'done';
      return;
    }
    p.mode='aim';
    this.api.preview?.(slot);
  }

  updateAim(p,c,now) {
    if (p.mode!=='aim'&&p.mode!=='channel') return;
    const skill=actionInfo(c.hero,p.slot,c.state.tuning);
    if(!skill) return;
    if (p.mode==='channel') {
      if (['beam','arrows'].includes(skill.mode)&&now-p.sent>35) {
        this.send('aim',{slot:p.slot,...this.aim(p,c.hero,p.slot)});p.sent=now;
      }
      return;
    }
    const point=this.aim(p,c.hero,p.slot);
    if(p.max>this.touch('slop')) this.lastTouchAim={kind:c.kind,touch:{...p}};
    if (skill.mode!=='disrupt') this.preview={slot:p.slot,point};
    const wait=skill.mode==='beam'?(p.max>this.touch('slop')?85:145):162;
    if (skill.duration&&now-p.started>=wait) {
      this.send('cast',{slot:p.slot,...point,channel:true});p.sent=now;p.mode='channel';
    }
  }

  quickCast(slot,point={}) {
    if (slot!==undefined) this.execute(slot,{quick:true,...point});
  }

  updateCompanion(p,now,force=false) {
    if (!force&&now-p.sent<40) return;
    const c=this.context();
    if (!c) return;
    const target=c.state.heroes[p.hit.kind];
    const point=!p.max&&target?{x:target.x,y:target.y}:this.view.screenPoint(p.x,p.y);
    const own=c.kind===p.hit.kind;
    this.preview=own?null:{companion:p.hit.kind,point};
    this.send('drag',{hero:p.hit.kind,...point});
    p.sent=now;
  }

  aim(p,hero,slot,quick=false) {
    if (p.direct || p.device==='mouse' && p.role==='mouse') {
      return this.view.screenPoint(p.x,p.y);
    }
    const skill=actionInfo(hero,slot,this.context()?.state.tuning);
    const dx=p.x-p.x0,dy=p.y-p.y0;
    const stroke=Math.hypot(dx,dy);
    const angle=stroke>5?Math.atan2(dy,dx):hero.angle;
    const reach=quick?(skill.range||150):skill.mode==='barrier'&&stroke<8 ? Math.min(104,skill.range) :
      clamp(stroke/(this.view.camera.scale||1)*this.touch('aim')+44,50,skill.range);
    return polar(hero,angle,reach);
  }

  tap(p,now) {
    if (p.hit?.type==='object') {
      this.send('interact',{id:p.hit.id});return;
    }
    if (p.hit?.type==='companion') {
      this.taps.companion={at:now,target:p.hit.kind};return;
    }
    if (p.hit?.type==='fixture') {
      this.send('touchProp',{prop:p.hit.id});return;
    }
    if (p.role==='mouse') {
      const c=this.context();
      if (c) this.send('cast',{slot:0,...this.view.screenPoint(p.x,p.y),quick:true});
      return;
    }
    if (p.role==='action') {
      const bindings=this.bindings(p.heroKind);
      if (p.prefix) {
        if (bindings.doubleAim!==undefined) {
          this.armed=now+5500;this.armedSlot=bindings.doubleAim;this.api.arm(true,this.armedSlot);
        } else this.quickCast(bindings.double??bindings.tap);
      } else if (SECOND_TOUCH_GESTURES.some(key=>bindings[key]!==undefined)) {
        this.taps.action={at:now,x:p.x,y:p.y};
      } else this.quickCast(bindings.tap);
      return;
    }
    if (p.role!=='move') return;
    const last=this.taps[p.role];
    if (last && p.now-last.at<this.touch('tapGap') && Math.hypot(last.x-p.x,last.y-p.y)<70) {
      this.taps[p.role]=null;
      this.send('switch');
    } else if (!p.released || p.released<now+5) this.taps[p.role]={at:now,x:p.x,y:p.y};
  }

  finish(p,now) {
    if (!this.points.has(p.id)) return;
    const c=this.context();
    this.points.delete(p.id);
    if (p.mode==='chord'||!c) return;
    if (this.actionRole(p.role)&&p.role!=='companion'&&p.heroKind!==c.kind) return;
    if (p.role==='companion') {
      this.send('dragEnd');this.preview=null;return;
    }
    if (p.mode==='heroPick') {
      const kind=this.heroDirection(p);
      if (kind!==undefined) this.send('switch',{hero:kind});
      this.api.select?.(false);
      return;
    }
    if (p.role==='move'&&(p.mode==='move'||p.mode==='hold'||p.max>this.touch('slop'))) {
      this.move(0,0,false,true);return;
    }
    if(this.combatTiming()&&(p.role==='action'||p.role==='special')) {
      this.finishCombatStroke(p,c,now);return;
    }
    if (p.mode==='channel') {
      this.send('end',{slot:p.slot});this.preview=null;
      if (p.role==='special') this.api.arm(false);
      return;
    }
    if (p.mode==='still'&&this.actionRole(p.role)&&(p.max>this.touch('slop')||now-p.now>=this.touch('hold'))) {
      this.updatePoint(p,now);
      if (p.mode==='channel') {this.send('end',{slot:p.slot});this.preview=null;return;}
    }
    if (p.mode==='aim') {
      const skill=actionInfo(c.hero,p.slot,c.state.tuning);
      if(!skill) return;
      const quick=p.role!=='special'&&p.gesture==='drag'&&now-p.now<181&&p.max<104;
      const point=skill.mode==='disrupt'?{}:this.aim(p,c.hero,p.slot,quick);
      this.execute(p.slot,{...point,quick});this.preview=null;
      if (p.role==='special') this.api.arm(false);
      return;
    }
    if (p.mode==='still'&&p.max<=this.touch('slop')) this.tap(p,now);
  }

  heroDirection(p) {
    const dx=p.x-p.x0,dy=p.y-p.y0;
    if (Math.hypot(dx,dy)<this.touch('picker')) return undefined;
    return Math.abs(dx)>Math.abs(dy)?dx>0?1:3:dy<0?0:2;
  }

  desktopStart(store,key,slot,c) {
    const skill=actionInfo(c.hero,slot,c.state.tuning);
    if(!skill||store.has(key)) return;
    this.api.unlock();
    if(slot==='ultimate') {
      const now=performance.now(), press={slot,heroKind:c.kind,sent:now};
      if(this.beginCharge(press,now,c)) store.set(key,press);
    } else {
      const point=!this.mouse.valid?{}:this.view.screenPoint(this.mouse.x,this.mouse.y);
      this.execute(slot,{...point,channel:!!skill.duration,quick:false});
      if(skill.duration) store.set(key,{slot,heroKind:c.kind});
    }
  }

  desktopEnd(store,key) {
    const press=store.get(key);
    if(!press) return;
    store.delete(key);
    const c=this.context();
    if(!c||c.kind!==press.heroKind) return;
    if(press.slot==='ultimate') {
      this.send('ultimate-release',{radius:this.api.ultimateRadius?.(c.hero)});this.api.charge?.(null);
    } else this.send('end',{slot:press.slot});
  }

  desktopPoint() {
    return this.mouse.valid?this.view.screenPoint(this.mouse.x,this.mouse.y):null;
  }

  desktopAction(binding,key,c,store,point=this.desktopPoint()) {
    if(!binding) return;
    const {target,mode,power}=binding;
    if(DESKTOP_NAV.has(target)) {this.desktopNav(target);return;}
    if(target.startsWith('direction:')) {this.keys.set(key,target.slice(10));return;}
    if(target==='cursor') {
      if(mode==='toggle'&&this.cursorMove?.key===key&&this.cursorMove.mode==='toggle') this.cursorMove=null;
      else this.cursorMove={key,kind:c.kind,mode,point:mode==='press'?point:null};
      return;
    }
    if(target==='auto') {this.pressAuto(c);return;}
    if(['interact','switch','rally'].includes(target)) {this.send(target);return;}
    if(target==='fullscreen') {this.api.full();return;}
    if(target==='ping') {this.api.ping?.(point);return;}
    if(power===undefined||power===null) return;
    this.clearAbility();
    if(mode==='press') this.desktopStart(store,key,power,c);
    else this.startRepeat({kind:c.kind,power},mode,key);
  }

  mouseDown(e) {
    if(e.sourceCapabilities?.firesTouchEvents||!this.api.desktop||e.button<0||e.button>2) return;
    const c=this.context();
    if(!c) return;
    e.preventDefault();
    this.canvas.focus?.({preventScroll:true});
    this.mouse={x:e.clientX,y:e.clientY,valid:true};
    this.lastTouchAim=null;
    const button=e.button,key=mouseSource(button,'tap');
    if(button===0&&this.armed>performance.now()) {
      const slot=this.armedSlot;this.clearAbility();this.desktopStart(this.mouseSkills,key,slot,c);return;
    }
    const bindings=this.api.desktop(c.hero);
    const lookup=id=>bindings[mouseSource(button,id)];
    if(!this.sequenceContinues(1,lookup)) {
      this.desktopAction(bindings[key],key,c,this.mouseSkills);return;
    }
    const now=performance.now(),pending=this.mouseTaps.get(button);
    this.mouseTaps.delete(button);
    let prefix=0;
    if(pending&&pending.heroKind===c.kind) {
      if(now-pending.at<=this.tapWindow(pending.count)&&Math.hypot(e.clientX-pending.x,e.clientY-pending.y)<70) prefix=pending.count;
      else {this.mouseTaps.set(button,pending);this.resolveMouseTaps(button,c);}
    }
    this.mousePresses.set(button,{button,x0:e.clientX,y0:e.clientY,now,prefix,max:0,heroKind:c.kind});
  }

  resolveMouseTaps(button,c) {
    const pending=this.mouseTaps.get(button);
    this.mouseTaps.delete(button);
    if(!pending||pending.heroKind!==c.kind) return;
    const key=mouseSource(button,gesturePath(pending.count,'tap'));
    const binding=this.api.desktop(c.hero)[key];
    this.mouseAction(binding,key,c,true,this.view.screenPoint(pending.x,pending.y));
  }

  mouseAction(binding,key,c,released=false,point=this.desktopPoint()) {
    if(!binding) return;
    if(released&&binding.mode==='press'&&binding.power!==undefined&&binding.power!==null) {
      this.clearAbility();
      if(binding.power!=='ultimate') this.execute(binding.power,{...(point||{}),quick:false});
      else {
        const now=performance.now(),charge={kind:c.kind,sent:now,single:true};
        if(this.beginCharge(charge,now,c)) this.autoCharge=charge;
      }
      return;
    }
    this.desktopAction(binding,key,c,this.mouseSkills,point);
    if(released&&binding.mode==='hold') this.releaseDesktop(this.mouseSkills,key);
  }

  updateMousePress(p,c,now,released=false) {
    if(p.heroKind!==c.kind||p.key) return;
    if(this.mouse.valid) p.max=Math.max(p.max,Math.hypot(this.mouse.x-p.x0,this.mouse.y-p.y0));
    const bindings=this.api.desktop(c.hero), timing=this.combatTiming();
    if(!timing) return;
    const lookup=id=>bindings[mouseSource(p.button,id)];
    const path=this.strokePath(p,now,released);
    let binding=path&&lookup(path), selected=path;
    if(!binding&&!released&&p.max<timing.motion&&now-p.now>=Math.max(timing.tapMax+25,timing.hold)&&p.prefix<3) {
      const candidate=gesturePath(p.prefix+1,'tap'), direct=lookup(candidate);
      if(direct&&(direct.mode!=='press'||direct.power==='ultimate'||actionInfo(c.hero,direct.power,c.state.tuning)?.duration)) {
        selected=candidate;binding=direct;
      }
    }
    if(binding) {
      if(!released&&GESTURE_META[selected].end==='drag'&&binding.mode==='press'&&!actionInfo(c.hero,binding.power,c.state.tuning)?.duration) return;
      p.key=mouseSource(p.button,selected);
      this.mouseAction(binding,p.key,c,released);
    } else if(released&&p.max<timing.motion&&now-p.now<=timing.tapMax&&p.prefix<3) {
      const count=p.prefix+1;
      this.mouseTaps.set(p.button,{count,at:now,x:this.mouse.x,y:this.mouse.y,heroKind:c.kind});
      if(!this.sequenceContinues(count,lookup)) this.resolveMouseTaps(p.button,c);
    }
  }

  mouseUp(e) {
    if(e.sourceCapabilities?.firesTouchEvents) return;
    const button=e.button,p=this.mousePresses.get(button),c=this.context();
    if(this.api.desktop&&(p||!e.target||e.target===this.canvas)) this.mouse={x:e.clientX,y:e.clientY,valid:true};
    if(p&&c) this.updateMousePress(p,c,performance.now(),true);
    this.mousePresses.delete(button);
    this.releaseDesktop(this.mouseSkills,p?.key||mouseSource(button,'tap'));
  }

  desktopNav(target) {
    if(target==='back') {this.api.escape();return true;}
    if(target==='character'||target==='inventory') return this.api.inventory?.(target);
    if(target==='full-map') return this.api.fullMap?.();
    if(target==='map-cycle') return this.api.map?.();
    return this.api.menuScroll?.(target==='page-up'?-1:1);
  }

  keydown(e) {
    if(e.altKey||e.metaKey||e.ctrlKey) return;
    const key=e.key.toLowerCase();
    const c=this.context();
    const source=e.composedPath?.()[0]||e.target;
    const binding=(c?this.api.desktop?.(c.hero):this.api.desktopMenus?.())?.[key];
    const target=binding?.target;
    if(key==='tab'&&this.api.gameUI?.()) e.preventDefault();
    if(target!=='back'&&(source?.isContentEditable||/INPUT|SELECT|TEXTAREA/.test(source?.tagName||''))) return;
    if(DESKTOP_NAV.has(target)) {
      if((!e.repeat||target.startsWith('page-'))&&this.desktopNav(target)) e.preventDefault();
      return;
    }
    if(!c||!binding) return;
    e.preventDefault();
    if(e.repeat) return;
    this.api.unlock();
    this.lastTouchAim=null;
    this.desktopAction(binding,e.code||key,c,this.keySkills);
  }

  releaseDesktop(store,key) {
    this.repeatHeld.delete(key);
    this.keys.delete(key);
    if(this.cursorMove?.key===key&&this.cursorMove.mode==='hold') this.cursorMove=null;
    this.desktopEnd(store,key);
  }

  keyup(e) {
    this.releaseDesktop(this.keySkills,e.code||e.key.toLowerCase());
  }

  autoState(kind) {
    if(!this.autoByHero.has(kind)) this.autoByHero.set(kind,{enabled:false,selected:new Map(),index:0,tapAt:null,burst:null});
    return this.autoByHero.get(kind);
  }

  pressAuto(c,now=performance.now()) {
    const state=this.autoState(c.kind);
    if(state.tapAt!==null&&now-state.tapAt<=AUTO_DOUBLE_TAP) {
      state.tapAt=null;state.enabled=true;
      if(!state.burst) {
        this.clearAbility();
        const {hero}=c;
        state.burst=new Set(autoPowers(hero).filter(power=>autoCooldown(hero,power)<=c.state.t&&
          hero.channel?.slot!==power&&(power!=='ultimate'||hero.ultimateStart===undefined)));
      }
    } else {
      this.finishAutoTap(c.kind,now);
      state.tapAt=now;
    }
  }

  finishAutoTap(kind,now) {
    const state=this.autoState(kind);
    if(state.tapAt===null||now-state.tapAt<=AUTO_DOUBLE_TAP) return;
    state.tapAt=null;state.enabled=!state.enabled;state.burst=null;
    if(state.enabled) this.clearAbility();
  }

  cancelAutoPass(kind) {
    const state=this.autoByHero.get(kind);
    if(state) {state.tapAt=null;state.burst=null;}
  }

  setAutoPower(kind,power,enabled,entry={kind,power}) {
    const state=this.autoState(kind);
    if(enabled) state.selected.set(power,entry);
    else state.selected.delete(power);
  }

  startRepeat(entry,mode,key) {
    if(mode==='hold') this.repeatHeld.set(key,entry);
    else if(mode==='toggle') {
      const state=this.autoState(entry.kind);
      if(entry.touch?.max) this.lastTouchAim={kind:entry.kind,touch:entry.touch};
      this.setAutoPower(entry.kind,entry.power,!state.selected.has(entry.power));
      if(state.selected.has(entry.power)) state.enabled=true;
    }
  }

  autoEntries(c) {
    const {kind,hero}=c, available=autoPowers(hero);
    const state=this.autoState(kind);
    if(state.burst) return [...state.burst].filter(power=>available.includes(power)).map(power=>({kind,power}));
    const selected=state.enabled?[...state.selected.values()]:[];
    return [...new Map([...selected,...this.repeatHeld.values()].filter(e=>e.kind===kind&&available.includes(e.power)).map(e=>[e.power,e])).values()];
  }

  autoPoint(entry,c) {
    const touch=entry.touch||(this.lastTouchAim?.kind===c.kind?this.lastTouchAim.touch:null);
    const point=touch?this.aim(touch,c.hero,entry.power):this.desktopPoint();
    if(!point) return {};
    if(!c.map) return point;
    return {x:clamp(point.x,1,c.map.width*TILE-1),y:clamp(point.y,1,c.map.height*TILE-1)};
  }

  tickAuto(now,c) {
    if(!this.api.desktop||!this.focused) return;
    this.finishAutoTap(c.kind,now);
    const track=this.autoState(c.kind), burst=track.burst;
    if(c.hero.status!=='up') {
      track.burst=null;this.autoCharge=null;this.autoChannel=null;this.api.charge?.(null);
      return;
    }
    const entries=this.autoEntries(c), hero=c.hero, time=c.state.t;
    const current=power=>entries.find(e=>e.power===power);
    if(this.autoCharge) {
      const charge=this.autoCharge;
      if(charge.kind!==c.kind||(charge.burst?!burst:!charge.single&&!current('ultimate'))) {
        this.send('ultimate-cancel');this.api.charge?.(null);this.autoCharge=null;
      } else if(now-charge.started>=ULTIMATE_BASE*1000+145) {
        this.send('ultimate-release',{radius:this.api.ultimateRadius?.(hero)});
        this.api.charge?.(null);this.autoCharge=null;this.nextAuto=now+180;
      } else {
        if(now-charge.sent>200) {charge.sent=now;this.send('ultimate-keep');}
        this.api.charge?.(now-charge.started);
      }
      return;
    }
    if(this.autoChannel&&this.autoChannel.kind===c.kind&&hero.channel?.slot===this.autoChannel.power) {
      const entry=burst?this.autoChannel:this.autoChannel.burst?null:current(this.autoChannel.power);
      if(!entry) {
        this.send('end',{slot:this.autoChannel.power});this.autoChannel=null;
      } else if(now-(this.autoAimAt||0)>56) {
        this.autoAimAt=now;this.send('aim',{slot:entry.power,...this.autoPoint(entry,c)});
      }
      return;
    }
    if(hero.channel||hero.ultimateStart!==undefined||hero.global>time||now<(this.nextAuto||0)) return;
    this.autoChannel=null;
    if(!entries.length) {track.burst=null;return;}
    for(let offset=0;offset<entries.length;offset++) {
      const index=burst?offset:(track.index+offset)%entries.length, entry=entries[index], power=entry.power;
      if(autoCooldown(hero,power)>time) {burst?.delete(power);continue;}
      const skill=actionInfo(hero,power,c.state.tuning);
      const point=this.autoPoint(entry,c);
      if(!skill||this.api.canAutoAim?.(skill,c,point)===false) {burst?.delete(power);continue;}
      if(!burst) track.index=(index+1)%entries.length;
      this.nextAuto=now+120;
      if(power==='ultimate') {
        const charge={kind:c.kind,sent:now,burst:!!burst};
        if(this.beginCharge(charge,now,c)) {this.autoCharge=charge;burst?.delete(power);}
      } else {
        this.execute(power,{...point,channel:!!skill.duration&&!burst,quick:false});
        if(skill.duration) this.autoChannel={kind:c.kind,power,burst:!!burst};
        burst?.delete(power);
      }
      return;
    }
    track.burst=null;
  }

  actionButton(e,slot) {
    if(itemAction(slot)) {
      if(e.button!==0||!this.context()) return;
      e.preventDefault();
      this.api.unlock();
      const now=performance.now();
      if(this.armed>now&&this.armedSlot===slot) {this.clearAbility();return;}
      if(needsItemAim(itemAction(slot))) {
        this.armed=now+5500;this.armedSlot=slot;this.taps.action=null;this.api.arm(true,slot);
      } else {this.clearAbility();this.execute(slot);}
    } else this.buttonDown(e,slot);
  }

  buttonDown(e,slot) {
    if (e.button!==0) return;
    const c=this.context();
    if (!c) return;
    e.preventDefault();
    this.api.unlock();
    if (slot===2) { this.armed=this.armed&&this.armedSlot===slot?0:performance.now()+5500;this.armedSlot=slot;this.api.arm(!!this.armed,slot);return; }
    if (slot===1 && HEROES[c.hero.kind].skills[1].mode==='barrier') {
      this.armed=performance.now()+5500;
      this.armedSlot=slot;
      this.api.arm(true,slot);
      return;
    }
    const skill=HEROES[c.hero.kind].skills[slot];
    this.send('cast',{slot,channel:slot===1&&!!skill.duration,quick:slot===0});
    this.buttonSkills.set(e.pointerId,slot);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  buttonUp(e) {
    const slot=this.buttonSkills.get(e.pointerId);
    if (slot===undefined) return;
    this.buttonSkills.delete(e.pointerId);
    if (slot===1) this.send('end',{slot});
  }

  move(x,y,hold=false,force=false) {
    const now=performance.now();
    const previous=this.lastVector;
    if (!force && now<this.nextMove) return;
    if (Math.abs(x)+Math.abs(y)===0 && !hold && !force && !previous.x&&!previous.y&&!previous.hold&&!previous.target) return;
    this.nextMove=now+36;
    this.lastVector={x,y,hold};
    this.send('move',this.lastVector);
  }

  tick(now) {
    const c=this.context();
    if (!c) return;
    this.checkPair(now);
    for(const p of this.mousePresses.values()) this.updateMousePress(p,c,now);
    for(const [button,p] of this.mouseTaps) if(now-p.at>=this.tapWindow(p.count)) this.resolveMouseTaps(button,c);
    if(this.combatTiming()&&this.taps.action&&now-this.taps.action.at>=this.tapWindow(this.taps.action.count)) {
      const first=this.taps.action;
      this.taps.action=null;
      this.resolveTaps(first.count,c.kind);
    }
    for (const p of [...this.points.values()]) if (!p.released&&!this.paired(p)) this.updatePoint(p,now);
    for (const role of this.combatTiming()?['move','both']:['move','action','both']) {
      const first=this.taps[role];
      if (first && now-first.at>=this.touch('tapGap')) {
        if (role==='both'&&this.pair?.at-first.at<this.touch('tapGap') || [...this.points.values()].some(p=>p.role===role&&p.mode==='still'&&p.now-first.at<this.touch('tapGap')&&Math.hypot(p.x-first.x,p.y-first.y)<70)) continue;
        this.taps[role]=null;
        if (role==='move') this.send('interact');
        if (role==='action') this.quickCast(this.bindings(c.kind).tap);
        if (role==='both') this.api.party();
      }
    }
    if (this.armed && this.armed<=now) {this.armed=0;this.api.arm(false);}
    const directions=new Set(this.keys.values());
    let x=+directions.has('right')-(+directions.has('left'));
    let y=+directions.has('down')-(+directions.has('up'));
    let hold=false;
    const walking=[...this.points.values()].find(p=>p.role==='move'&&p.mode!=='chord'&&!p.released&&!this.paired(p));
    if (walking) {
      if (walking.mode==='move') {
        const dx=walking.x-walking.x0,dy=walking.y-walking.y0,d=Math.hypot(dx,dy);
        const strength=clamp((d-this.touch('slop')/2)/this.touch('walk'),0,1);
        if (d>0) { x=dx/d*strength; y=dy/d*strength; }
      } else if (walking.mode==='hold') hold=true;
    }
    const length=Math.max(1,Math.hypot(x,y));
    if(x||y) this.cursorMove=null;
    const movement=this.cursorMove;
    const target=movement?.kind===c.kind&&(movement.mode==='press'?movement.point:this.desktopPoint());
    if(target&&distance(c.hero,target)>3&&now>=this.nextMove&&!movement.sent) {
      this.nextMove=now+36;
      this.lastVector={x:0,y:0,hold:false,target:true};
      const map=c.map;
      const x=map?clamp(target.x,1,map.width*TILE-1):target.x;
      const y=map?clamp(target.y,1,map.height*TILE-1):target.y;
      this.send('moveTarget',{x,y,fixed:movement.mode==='press'});
      if(movement.mode==='press') movement.sent=true;
    } else if(!target||distance(c.hero,target)<=3) {
      if(target&&movement.mode==='press') this.cursorMove=null;
      this.move(x/length,y/length,hold);
    }
    const held=[...this.keySkills.values(),...this.mouseSkills.values()].filter(press=>press.heroKind===c.kind);
    for(const press of held) if(press.slot==='ultimate') {
      if(now-press.sent>200) {press.sent=now;this.send('ultimate-keep');}
      this.api.charge?.(now-press.started);
    }
    const channel=held.find(press=>press.slot===c.hero.channel?.slot);
    if(this.mouse.valid&&channel&&now>(this.keyAimAt||0)) {
      this.keyAimAt=now+57;
      this.send('aim',{slot:channel.slot,...this.view.screenPoint(this.mouse.x,this.mouse.y)});
    }
    this.tickAuto(now,c);
  }

  reset(notify=true) {
    if (notify&&(this.points.size||this.keys.size||this.lastVector.x||this.lastVector.y||this.lastVector.hold||this.buttonSkills.size||this.keySkills.size||this.mouseSkills.size||this.cursorMove||this.autoCharge||this.autoChannel||this.lastVector.target)) this.send('cancel');
    this.mousePresses.clear();this.mouseTaps.clear();this.repeatHeld.clear();
    for(const kind of this.autoByHero.keys()) this.cancelAutoPass(kind);
    this.cursorMove=null;this.autoCharge=null;this.autoChannel=null;this.nextAuto=0;this.lastTouchAim=null;
    this.points.clear();this.keys.clear();this.keySkills.clear();this.mouseSkills.clear();this.buttonSkills.clear();
    this.lastVector={x:0,y:0,hold:false};this.taps={};this.armed=0;this.preview=null;this.pair=null;
    this.armedSlot=null;
    this.api.arm(false);
    this.api.select?.(false);
    this.api.charge?.(null);
  }
}
