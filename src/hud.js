'use strict';

const HUD_GROUPS = [
  ['hudTools','Menu and map',1,0,76,36],
  ['hudWallet','Gold and XP',1,0.08,100,26],
  ['partyHud','Party',0,0.10,248,45],
  ['miniMap','Mini-map',0,0.22,156,150],
  ['chainHud','XP chain',0.50,0.24,166,34],
  ['bossHud','Boss health',0.50,0.35,224,33],
  ['toast','Notifications',0.50,0.66,169,32],
  ['heroPick','Hero picker',0.50,0.56,192,75],
  ['objectHint','Interaction prompt',0.50,0.86,149,31],
  ['aimHint','Aim prompt',0.50,0.77,123,31],
  ['skillsHud','Main powers',0.50,1,237,44],
  ['itemMoves','Reserve powers',0.50,0.88,282,52],
  ['majorMoves','Major powers',0.02,0.70,112,48],
  ['combat-extra1','Group 1',0.98,0.56,120,52],
  ['combat-extra2','Group 2',0.02,0.52,120,52],
  ['combat-extra3','Group 3',0.98,0.40,120,52],
  ['combat-extra4','Group 4',0.02,0.35,120,52]
];
const HUD_EDGE=8;
function cleanHudLayout(value) {
  return Object.fromEntries(ZONE_MODES.map(mode=>[mode,Object.fromEntries(HUD_GROUPS.flatMap(([id])=>{
    const point=value?.[mode]?.[id];
    return point&&Number.isFinite(point.x)&&Number.isFinite(point.y)?
      [[id,{x:clamp(point.x,0,1),y:clamp(point.y,0,1)}]]:[];
  }))]));
}
function hudTravel(frame,size) {
  return {x:Math.max(0,frame.width-size.width-HUD_EDGE*2),y:Math.max(0,frame.height-size.height-HUD_EDGE*2)};
}
function hudPixels(anchor,frame,size) {
  const travel=hudTravel(frame,size);
  return {x:HUD_EDGE+travel.x*anchor.x,y:HUD_EDGE+travel.y*anchor.y};
}
function hudAnchor(left,top,frame,size) {
  const travel=hudTravel(frame,size);
  return {x:travel.x?clamp((left-HUD_EDGE)/travel.x,0,1):0,y:travel.y?clamp((top-HUD_EDGE)/travel.y,0,1):0};
}

class DelveHud {
  constructor(root) {
    this.root=root;
    this.nodes=new Map(HUD_GROUPS.map(([id])=>[id,document.getElementById(id)]));
    this.offsets=new Map();
    this.dock=document.getElementById('desktopPowerBar');
    this.defaults=new Map(HUD_GROUPS.filter(([id])=>this.nodes.get(id)?.classList.contains('combat-group'))
      .map(([id,,x,y])=>[id,{x,y}]));
    this.drag=null;
  }
  opacity(background,content) {
    this.root.style.setProperty('--hud-bg',background*100+'%');
    this.root.style.setProperty('--hud-opacity',String(content));
  }
  paint(layout) {
    const frame=this.root.getBoundingClientRect();
    if (!frame.width||!frame.height) return;
    const positions=layout[zoneMode(frame)];
    const dockHeight=this.dock.offsetHeight;
    if(dockHeight!==this.dockHeight) {
      this.dockHeight=dockHeight;
      this.root.style.setProperty('--desktop-dock-height',dockHeight+'px');
    }
    for (const [id,node] of this.nodes) {
      const previous=this.offsets.get(id);
      const anchor=dockHeight&&node.parentElement===this.dock?null:positions[id]||this.defaults.get(id);
      if (!anchor) {
        if (previous) {node.style.translate='';this.offsets.delete(id);}
        continue;
      }
      const box=node.getBoundingClientRect();
      if (!box.width||!box.height) continue;
      const at=hudPixels(anchor,frame,box);
      const x=at.x+frame.left-box.left+(previous?.x||0),y=at.y+frame.top-box.top+(previous?.y||0);
      if (previous&&Math.abs(x-previous.x)<0.5&&Math.abs(y-previous.y)<0.5) continue;
      node.style.translate=x+'px '+y+'px';
      this.offsets.set(id,{x,y});
    }
  }
  preview(stage,canvas,orientation,draft,groups=HUD_GROUPS) {
    this.groups=groups;
    this.stage=stage;
    this.editorMode=orientation;
    this.draft=draft;
    this.drag=null;
    const screen=this.root.getBoundingClientRect(), edit=stage.getBoundingClientRect();
    const sx=screen.width?edit.width/screen.width:0.82,sy=screen.height?edit.height/screen.height:0.82;
    for (const [id,label,x,y,w,h] of groups) {
      const card=stage.querySelector('[data-hud-group="'+id+'"]');
      const box=this.nodes.get(id).getBoundingClientRect();
      card.style.width=Math.min(edit.width-16,Math.max(68,(box.width||w)*sx))+'px';
      card.style.height=Math.min(edit.height-16,Math.max(25,Math.min(id==='miniMap'?115:76,(box.height||h)*sy)))+'px';
      const actual=box.width&&box.height&&screen.width&&screen.height&&zoneMode(screen)===orientation?
        hudAnchor(box.left-screen.left,box.top-screen.top,screen,box):{x,y};
      card.defaultAnchor=draft[orientation][id]||actual;
      this.place(card,card.defaultAnchor);
    }
    if (canvas?.width&&canvas?.height&&screen.width) {
      const backdrop=stage.querySelector('canvas');
      backdrop.width=Math.max(1,Math.round(edit.width));
      backdrop.height=Math.max(1,Math.round(edit.height));
      backdrop.getContext('2d').drawImage(canvas,0,0,backdrop.width,backdrop.height);
    }
    stage.addEventListener('pointerdown',e=>this.down(e));
    stage.addEventListener('pointermove',e=>this.move(e));
    stage.addEventListener('pointerup',e=>this.end(e,false));
    stage.addEventListener('pointercancel',e=>this.end(e,true));
    stage.addEventListener('lostpointercapture',e=>this.end(e,true));
    stage.addEventListener('keydown',e=>this.key(e));
  }
  place(card,anchor) {
    const at=hudPixels(anchor,this.stage.getBoundingClientRect(),card.getBoundingClientRect());
    card.style.left=at.x+'px';card.style.top=at.y+'px';
  }
  focus(id) {
    let selected;
    for (const [key] of this.groups) {
      const card=this.stage.querySelector('[data-hud-group="'+key+'"]');
      card.classList.toggle('selected',key===id);
      if (key===id) selected=card;
    }
    selected?.focus({preventScroll:true});
  }
  down(e) {
    const card=e.target.closest('[data-hud-group]');
    if (!card||this.drag||e.button!==0) return;
    e.preventDefault();
    const box=card.getBoundingClientRect(),id=card.dataset.hudGroup;
    this.drag={pointer:e.pointerId,card,id,dx:e.clientX-box.left,dy:e.clientY-box.top,
      before:this.draft[this.editorMode][id]};
    this.stage.setPointerCapture?.(e.pointerId);
    this.focus(id);
  }
  move(e) {
    const drag=this.drag;
    if (drag?.pointer!==e.pointerId) return;
    const stage=this.stage.getBoundingClientRect(),box=drag.card.getBoundingClientRect();
    const anchor=hudAnchor(e.clientX-stage.left-drag.dx,e.clientY-stage.top-drag.dy,stage,box);
    this.draft[this.editorMode][drag.id]=anchor;
    this.place(drag.card,anchor);
  }
  end(e,cancelled) {
    const drag=this.drag;
    if (drag?.pointer!==e.pointerId) return;
    if (cancelled) {
      if (drag.before) this.draft[this.editorMode][drag.id]=drag.before;
      else delete this.draft[this.editorMode][drag.id];
      this.place(drag.card,drag.before||drag.card.defaultAnchor);
    } else this.move(e);
    this.drag=null;
  }
  key(e) {
    const id=e.target.dataset.hudGroup;
    const shift={ArrowUp:[0,-0.03],ArrowRight:[0.03,0],ArrowDown:[0,0.03],ArrowLeft:[-0.03,0]}[e.key];
    if (!id||!shift) return;
    e.preventDefault();e.stopPropagation();
    const before=this.draft[this.editorMode][id]||e.target.defaultAnchor;
    const anchor={x:clamp(before.x+shift[0],0,1),y:clamp(before.y+shift[1],0,1)};
    this.draft[this.editorMode][id]=anchor;
    this.place(e.target,anchor);
  }
}
