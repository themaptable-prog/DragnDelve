'use strict';

const TAP_GAP=235;
const HOLD_TIME=205;
const TOUCH_SLOP=10;

class DelveInput {
  constructor(canvas,view,api) {
    this.canvas=canvas; this.view=view; this.api=api;
    this.points=new Map();
    this.taps={};
    this.keys=new Set();
    this.keySkills=new Map();
    this.buttonSkills=new Map();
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
    window.addEventListener('keydown',e=>this.keydown(e));
    window.addEventListener('keyup',e=>this.keyup(e));
    window.addEventListener('blur',()=>this.reset());
    document.addEventListener('visibilitychange',()=>{if(document.hidden) this.reset();});
  }

  context() { return this.api.context(); }
  send(type,data={}) { this.api.send({type,...data}); }

  zone(x,y) {
    const r=this.canvas.getBoundingClientRect();
    if (y<r.top+r.height*(1-(this.api.zoneSize()||0.25))) return 'world';
    const left=x<r.left+r.width/2;
    return left!==this.api.mirrored()?'move':'action';
  }

  down(e) {
    const state=this.context();
    if (!state || e.button!==0 || this.points.size>=2) return;
    e.preventDefault();
    this.api.unlock();
    const now=performance.now(), zone=this.zone(e.clientX,e.clientY);
    const target=this.view.hitAt(e.clientX,e.clientY,state.state,state.map,state.kind);
    const hit=target?.type==='fixture'&&zone!=='world'?null:target;
    const actionArmed=this.armed>now && zone!=='move' && hit?.type!=='companion';
    const prior=this.taps.companion;
    const heroDrag=!actionArmed&&hit?.type==='companion'&&prior?.target===hit.kind&&now-prior.at<TAP_GAP;
    let role=zone;
    if (heroDrag) role='companion';
    else if (actionArmed) role='special';
    else if (zone==='world'&&e.pointerType==='mouse'&&!hit) role='mouse';
    if ([...this.points.values()].some(p=>p.role===role || this.actionRole(p.role)&&this.actionRole(role))) return;
    const p={id:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,now,role,base:zone,hit,mode:'still',max:0,
      direct:zone==='world',sent:0,device:e.pointerType};
    const moveTap=this.taps.move;
    p.pick=role==='move'&&!hit&&moveTap&&now-moveTap.at<TAP_GAP&&Math.hypot(moveTap.x-p.x,moveTap.y-p.y)<70;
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
      p.mode='special';
      this.updateSpecial(p,state,now);
      return;
    }
    if ((role==='move'||role==='action')&&!hit&&!p.pick) {
      const mate=[...this.points.values()].find(q=>q!==p && ((q.role==='move'&&role==='action') || (q.role==='action'&&role==='move')) &&
        q.mode==='still' && !q.hit && !q.pick && q.max<TOUCH_SLOP && now-q.now<110);
      if (mate) this.pair={a:mate,b:p,at:now};
    }
  }

  actionRole(name) {
    return ['action','special','companion','mouse'].includes(name);
  }

  motion(e) {
    this.mouse={x:e.clientX,y:e.clientY,valid:true};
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
    if (p.mode==='companion') this.send('dragEnd');
    this.points.delete(p.id);
    if (p.role==='move') this.move(0,0,false,true);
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
    if (a.released && b.released && a.max<TOUCH_SLOP && b.max<TOUCH_SLOP && age<320) {
      this.pair=null;
      this.points.delete(a.id);this.points.delete(b.id);
      this.taps.action=null;this.taps.move=null;
      if (this.taps.both && pair.at-this.taps.both.at<TAP_GAP) {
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
    const moved=Math.max(a.max,b.max)>TOUCH_SLOP;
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
      if (p.pick&&p.mode==='still'&&now-p.now>=HOLD_TIME&&p.max<=TOUCH_SLOP) {
        p.mode='heroPick';this.taps.move=null;this.api.select?.(true);return;
      }
      if (p.max>TOUCH_SLOP) {
        p.mode='move';
        this.taps.move=null;
      } else if (now-p.now>HOLD_TIME) {
        p.mode='hold';
        this.taps.move=null;
      }
      return;
    }
    if (p.role==='special') {this.updateSpecial(p,c,now);return;}
    if (p.role!=='action'&&p.role!=='mouse') return;
    const hero=c.hero;
    if (!hero) return;
    if (p.mode==='still'&&p.max>TOUCH_SLOP) {
      p.mode='aim';p.slot=0;this.taps.action=null; p.firstAim=now;
    }
    if (p.mode==='still'&&now-p.now>HOLD_TIME) {
      this.taps.action=null; p.slot=1;
      const mode=HEROES[hero.kind].skills[1].mode;
      if (mode==='barrier') p.mode='barrier';
      else {
        const duration=HEROES[hero.kind].skills[1].duration;
        this.send('cast',{slot:1,channel:!!duration});
        p.mode=duration?'channel':'done';
      }
    }
    if (p.mode==='aim'||p.mode==='barrier') {
      const point=this.aim(p,hero,p.slot);
      this.preview={slot:p.slot,point};
      if (p.mode==='aim'&&hero.kind===1 && now-p.firstAim>162 && now-p.now>185) {
        p.mode='channel';this.send('cast',{slot:0,...point,channel:true});p.sent=now;
      }
    } else if (p.mode==='channel'&&now-p.sent>35&&hero.kind===1&&p.slot===0) {
      this.send('aim',{slot:0,...this.aim(p,hero,0)});p.sent=now;
    }
  }

  updateSpecial(p,c,now) {
    const hero=c.hero;
    if (!hero) return;
    if (HEROES[hero.kind].skills[p.slot].mode==='disrupt') return;
    const point=this.aim(p,hero,p.slot);
    if (p.mode==='special') {
      this.preview={slot:p.slot,point};
      if (p.slot===2&&hero.kind===2 && now-p.now>(p.max>TOUCH_SLOP?85:145)) {
        p.mode='channel'; this.send('cast',{slot:2,...point,channel:true});p.sent=now;
      }
    } else if (p.mode==='channel'&&now-p.sent>35) {
      this.send('aim',{slot:2,...point});p.sent=now;
    }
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
    const skill=skillStats(hero,slot);
    const dx=p.x-p.x0,dy=p.y-p.y0;
    const stroke=Math.hypot(dx,dy);
    const angle=stroke>5?Math.atan2(dy,dx):hero.angle;
    const reach=quick?(skill.range||150):p.mode==='barrier'&&stroke<8 ? 104 :
      clamp(stroke/(this.view.camera.scale||1)*1.85+44,50,skill.range);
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
    if (p.role!=='move'&&p.role!=='action') return;
    const last=this.taps[p.role];
    if (last && p.now-last.at<TAP_GAP && Math.hypot(last.x-p.x,last.y-p.y)<70) {
      this.taps[p.role]=null;
      if (p.role==='move') this.send('switch');
      else {this.armed=now+5500;this.armedSlot=2;this.api.arm(true,2);}
    } else if (!p.released || p.released<now+5) this.taps[p.role]={at:now,x:p.x,y:p.y};
  }

  finish(p,now) {
    if (!this.points.has(p.id)) return;
    const c=this.context();
    this.points.delete(p.id);
    if (p.mode==='chord') return;
    if (!c) return;
    if (p.role==='companion') {
      this.send('dragEnd');this.preview=null;return;
    }
    if (p.mode==='heroPick') {
      const kind=this.heroDirection(p);
      if (kind!==undefined) this.send('switch',{hero:kind});
      this.api.select?.(false);
      return;
    }
    if (p.role==='move'&&(p.mode==='move'||p.mode==='hold'||p.max>TOUCH_SLOP)) {
      this.move(0,0,false,true);return;
    }
    if (p.mode==='channel') {
      this.send('end',{slot:p.slot});this.preview=null;
      if (p.role==='special') this.api.arm(false);
      return;
    }
    if (p.role==='special') {
      const skill=HEROES[c.hero.kind].skills[p.slot];
      const point=skill.mode==='disrupt'?{}:this.aim(p,c.hero,p.slot);
      this.send('cast',{slot:p.slot,...point});this.preview=null;this.api.arm(false);return;
    }
    if (p.mode==='aim'||p.mode==='barrier'||p.max>TOUCH_SLOP&&this.actionRole(p.role)) {
      const slot=p.mode==='barrier'?1:0;
      const quick=now-p.now<181&&p.max<104;
      const point=this.aim(p,c.hero,slot,quick);
      this.send('cast',{slot,...point,quick});this.preview=null;return;
    }
    if (p.mode==='still'&&p.max<=TOUCH_SLOP) this.tap(p,now);
  }

  heroDirection(p) {
    const dx=p.x-p.x0,dy=p.y-p.y0;
    if (Math.hypot(dx,dy)<23) return undefined;
    return Math.abs(dx)>Math.abs(dy)?dx>0?1:3:dy<0?0:2;
  }

  keydown(e) {
    if (e.altKey||e.metaKey||e.ctrlKey) return;
    const key=e.key.toLowerCase();
    if (key==='escape') {this.api.escape();return;}
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (key==='m') { if (this.api.map()) e.preventDefault();return; }
    if (e.target.tagName==='BUTTON') return;
    const c=this.context();
    if (!c) return;
    const keys=['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright','e','1','2','3','m','q','r','f',' '];
    if (!keys.includes(key)) return;
    e.preventDefault();
    if (e.repeat) return;
    this.api.unlock();
    this.keys.add(key);
    if (key==='e') this.send('interact');
    if (key==='q') this.send('switch');
    if (key==='r') this.send('rally');
    if (key==='f') this.api.full();
    if (['1','2','3',' '].includes(key)) {
      const slot=key===' '?0:+key-1;
      const point=this.mouse.valid?this.view.screenPoint(this.mouse.x,this.mouse.y):null;
      const skill=HEROES[c.hero.kind].skills[slot];
      this.send('cast',{slot,...(point||{}),channel:!!skill.duration,quick:key===' '});
      this.keySkills.set(key,slot);
    }
  }

  keyup(e) {
    const key=e.key.toLowerCase();
    this.keys.delete(key);
    if (!this.keySkills.has(key)) return;
    this.send('end',{slot:this.keySkills.get(key)});
    this.keySkills.delete(key);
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
    if (Math.abs(x)+Math.abs(y)===0 && !hold && !force && !previous.x&&!previous.y&&!previous.hold) return;
    this.nextMove=now+36;
    this.lastVector={x,y,hold};
    this.send('move',this.lastVector);
  }

  tick(now) {
    const c=this.context();
    if (!c) return;
    this.checkPair(now);
    for (const p of [...this.points.values()]) if (!p.released&&!this.paired(p)) this.updatePoint(p,now);
    for (const role of ['move','action','both']) {
      const first=this.taps[role];
      if (first && now-first.at>=TAP_GAP) {
        if (role==='both'&&this.pair?.at-first.at<TAP_GAP || [...this.points.values()].some(p=>p.role===role&&p.mode==='still'&&p.now-first.at<TAP_GAP&&Math.hypot(p.x-first.x,p.y-first.y)<70)) continue;
        this.taps[role]=null;
        if (role==='move') this.send('interact');
        if (role==='action') this.send('cast',{slot:0,quick:true});
        if (role==='both') this.api.party();
      }
    }
    if (this.armed && this.armed<=now) {this.armed=0;this.api.arm(false);}
    let x=(+(this.keys.has('d')||this.keys.has('arrowright')))- (+(this.keys.has('a')||this.keys.has('arrowleft')));
    let y=(+(this.keys.has('s')||this.keys.has('arrowdown')))- (+(this.keys.has('w')||this.keys.has('arrowup')));
    let hold=false;
    const walking=[...this.points.values()].find(p=>p.role==='move'&&p.mode!=='chord'&&!p.released&&!this.paired(p));
    if (walking) {
      if (walking.mode==='move') {
        const dx=walking.x-walking.x0,dy=walking.y-walking.y0,d=Math.hypot(dx,dy);
        const strength=clamp((d-5)/47,0,1);
        if (d>0) { x=dx/d*strength; y=dy/d*strength; }
      } else if (walking.mode==='hold') hold=true;
    }
    const length=Math.max(1,Math.hypot(x,y));
    this.move(x/length,y/length,hold);
    if (this.mouse.valid && this.keySkills.size && now>(this.keyAimAt||0)) {
      this.keyAimAt=now+57;
      const slot=[...this.keySkills.values()].at(-1);
      this.send('aim',{slot,...this.view.screenPoint(this.mouse.x,this.mouse.y)});
    }
  }

  reset(notify=true) {
    if (notify&&(this.points.size||this.keys.size||this.lastVector.x||this.lastVector.y||this.lastVector.hold||this.buttonSkills.size)) this.send('cancel');
    this.points.clear();this.keys.clear();this.keySkills.clear();this.buttonSkills.clear();
    this.lastVector={x:0,y:0,hold:false};this.taps={};this.armed=0;this.preview=null;this.pair=null;
    this.armedSlot=2;
    this.api.arm(false);
    this.api.select?.(false);
  }
}
