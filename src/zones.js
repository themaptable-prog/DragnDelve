'use strict';

const ZONE_SIDES=['left','right'];
const ZONE_MODES=['portrait','landscape'];
const ZONE_MIN_WIDTH=0.11;
const ZONE_MIN_HEIGHT=0.13;
const DEFAULT_ZONES={
  portrait:{left:{x:0,y:0.22,w:0.30,h:0.78},right:{x:0.70,y:0.22,w:0.30,h:0.78}},
  landscape:{left:{x:0,y:0.16,w:0.27,h:0.84},right:{x:0.73,y:0.16,w:0.27,h:0.84}}
};

const zoneMode=bounds=>bounds.width>=bounds.height?'landscape':'portrait';
const zoneSide=x=>x<0.5?'left':'right';
function fitZone(box,side) {
  const start=side==='left'?0:0.5;
  const w=clamp(box.w,ZONE_MIN_WIDTH,0.5);
  const h=clamp(box.h,ZONE_MIN_HEIGHT,1);
  return {x:clamp(box.x,start,start+0.5-w), y:clamp(box.y,0,1-h), w,h};
}
function sanitizeZones(layout) {
  return Object.fromEntries(ZONE_MODES.map(mode=>[mode,Object.fromEntries(ZONE_SIDES.map(side=>{
    const box=layout?.[mode]?.[side];
    return [side,fitZone(box&&[box.x,box.y,box.w,box.h].every(Number.isFinite)?box:DEFAULT_ZONES[mode][side],side)];
  }))]));
}
function controlRole(side,mirrored) {
  return (side==='left')!==mirrored?'move':'action';
}
function zoneRoleAt(layout,mirrored,bounds,x,y) {
  if (!bounds.width||!bounds.height) return 'world';
  const nx=(x-bounds.left)/bounds.width,ny=(y-bounds.top)/bounds.height;
  const side=zoneSide(nx);
  const box=(layout||DEFAULT_ZONES)[zoneMode(bounds)][side];
  if (nx<box.x||nx>box.x+box.w||ny<box.y||ny>box.y+box.h) return 'world';
  return controlRole(side,mirrored);
}
function setZoneStyle(node,box,role) {
  node.style.left=box.x*100+'%';
  node.style.top=box.y*100+'%';
  node.style.width=box.w*100+'%';
  node.style.height=box.h*100+'%';
  node.dataset.zoneRole=role;
}

function dragControlZone(box,side,mode,start,point) {
  const dx=point.x-start.x,dy=point.y-start.y;
  const low=side==='left'?0:0.5,high=low+0.5;
  if (mode==='move') return fitZone({...box,x:box.x+dx,y:box.y+dy},side);
  if (mode==='grow') return {...box,w:clamp(box.w+dx,ZONE_MIN_WIDTH,high-box.x),h:clamp(box.h+dy,ZONE_MIN_HEIGHT,1-box.y)};
  if (mode==='trim') {
    const x=clamp(box.x+dx,low,box.x+box.w-ZONE_MIN_WIDTH);
    const y=clamp(box.y+dy,0,box.y+box.h-ZONE_MIN_HEIGHT);
    return {x,y,w:box.x+box.w-x,h:box.y+box.h-y};
  }
  const x=clamp(Math.min(start.x,point.x),low,high-ZONE_MIN_WIDTH);
  const y=clamp(Math.min(start.y,point.y),0,1-ZONE_MIN_HEIGHT);
  return fitZone({x,y,w:clamp(Math.max(start.x,point.x)-x,ZONE_MIN_WIDTH,high-x),
    h:clamp(Math.max(start.y,point.y)-y,ZONE_MIN_HEIGHT,1-y)},side);
}

class ZoneEditor {
  constructor(stage,api) {
    this.stage=stage;this.api=api;this.drag=null;this.working=null;
    this.boxes=Object.fromEntries(ZONE_SIDES.map(side=>[side,document.getElementById('edit-zone-'+side)]));
    stage.addEventListener('pointerdown',e=>this.down(e));
    stage.addEventListener('pointermove',e=>this.move(e));
    stage.addEventListener('pointerup',e=>this.end(e,true));
    stage.addEventListener('pointercancel',e=>this.end(e,false));
    stage.addEventListener('lostpointercapture',e=>this.end(e,false));
    stage.addEventListener('keydown',e=>this.key(e));
  }
  get open() { return this.working!==null; }
  start() {
    this.working=sanitizeZones(this.api.read());
    this.drag=null;
    this.stage.hidden=false;
    this.paint();
    this.boxes.left?.focus({preventScroll:true});
  }
  finish(save) {
    if (!this.open) return;
    if (save) this.api.commit(sanitizeZones(this.working));
    this.working=null;this.drag=null;this.stage.hidden=true;
    this.api.closed();
  }
  reset() {
    if (!this.open) return;
    this.working[this.mode]=sanitizeZones(DEFAULT_ZONES)[this.mode];
    this.drag=null;this.paint();
  }
  paint() {
    if (!this.open) return;
    this.mode=zoneMode(this.stage.getBoundingClientRect());
    for (const side of ZONE_SIDES) {
      const role=controlRole(side,this.api.mirrored());
      const name=role==='move'?'Movement':'Attack';
      const node=this.boxes[side];
      setZoneStyle(node,this.working[this.mode][side],role);
      node.querySelector('span').textContent=name;
      node.setAttribute('aria-label',name+' zone');
    }
    document.getElementById('zoneOrientation').textContent=this.mode==='landscape'?'Landscape':'Portrait';
  }
  point(e) {
    const r=this.stage.getBoundingClientRect();
    return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};
  }
  down(e) {
    if (!this.open||this.drag||e.button!==0||e.target.closest('.zone-toolbar')) return;
    e.preventDefault();
    const box=e.target.closest('[data-zone-side]');
    const point=this.point(e),side=box?.dataset.zoneSide||zoneSide(point.x);
    this.drag={id:e.pointerId,side,start:point,at:{...this.working[this.mode][side]},
      mode:box?(e.target.dataset.grip||'move'):'draw',orientation:this.mode};
    this.stage.setPointerCapture?.(e.pointerId);
  }
  move(e) {
    const drag=this.drag;
    if (drag?.id!==e.pointerId||drag.orientation!==this.mode) return;
    const point=this.point(e);
    if (drag.mode==='draw'&&Math.hypot(point.x-drag.start.x,point.y-drag.start.y)<0.026) return;
    this.working[this.mode][drag.side]=dragControlZone(drag.at,drag.side,drag.mode,drag.start,point);
    this.paint();
  }
  end(e,keep) {
    const drag=this.drag;
    if (drag?.id!==e.pointerId) return;
    if (keep) this.move(e);
    else this.working[drag.orientation][drag.side]=drag.at;
    this.drag=null;this.paint();
  }
  key(e) {
    const side=e.target.dataset.zoneSide;
    const offset={ArrowUp:[0,-0.018],ArrowRight:[0.018,0],ArrowDown:[0,0.018],ArrowLeft:[-0.018,0]}[e.key];
    if (!this.open||!side||!offset) return;
    e.preventDefault();e.stopPropagation();
    const box=this.working[this.mode][side];
    this.working[this.mode][side]=dragControlZone(box,side,e.shiftKey?'grow':'move',{x:0,y:0},{x:offset[0],y:offset[1]});
    this.paint();
  }
}
