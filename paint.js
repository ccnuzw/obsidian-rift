import { W,H,BASE,CAMPS,OBSTACLES } from './map.js';
import { BLUE,RED,WILD,SWEEP_HALF_ANGLE } from './data.js';
import { clamp,clearLine,distance } from './navigation.js';
import { drawTerrain,drawRiverCurrent,CLIFFS,behindCliff } from './terrain.js';
import { drawChampion,drawMinion,drawMonster,drawStructure,drawProjectile,drawCombatEffect } from './figures.js';
import { BattleLighting } from './lighting.js';
import { BattleShroud } from './shroud.js';
import { SCOUT_RADIUS } from './vision.js';
import { pendingWarning,withinFootprint } from './combat-geometry.js';

const colors=['#78e6e6','#ff9589','#e9c483'];
const outlines=['#0d4251','#64282a','#4d391e'];
const TAU=Math.PI*2;
function circle(c,x,y,r,stroke,width=1,fill=null) {
  c.beginPath();c.arc(x,y,r,0,TAU);
  if (fill) {c.fillStyle=fill;c.fill();}
  if (stroke) {c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
}
function line(c,x,y,tx,ty,tint,width=1) {
  c.strokeStyle=tint;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);c.stroke();
}
function turretLock(c,t,p,time,seen,reduce) {
  const {target,from,at}=t.charge, tracked=target===p;
  const progress=clamp((time-from)/(at-from),0,1);
  const r=target.r+5, tint=t.team===RED?'#ffd0a5':'#a1f3db';
  c.save();
  if (seen(t)) {
    c.setLineDash([5,7]);
    line(c,t.x,t.y-64,target.x,target.y-target.r,t.team===RED?'#f6a18ea0':'#88e3cea0',tracked?2:1.2);
    c.setLineDash([]);
  }
  circle(c,target.x,target.y,r,'#201a20',tracked?5:3,'#24162233');
  c.beginPath();c.arc(target.x,target.y,r,-Math.PI/2,-Math.PI/2+TAU*(reduce?1:Math.max(.1,progress)));
  c.strokeStyle=tint;c.lineWidth=tracked?2.6:1.6;c.stroke();
  if (tracked) {
    for (const side of [-1,1]) {
      const x=target.x+side*(r+8);
      c.beginPath();c.moveTo(x,target.y-4);c.lineTo(x-side*4,target.y);c.lineTo(x,target.y+4);c.stroke();
    }
  }
  c.restore();
}
function focusReticle(c,target) {
  const {x,y,r}=target;
  c.save();c.lineCap='round';c.lineJoin='round';
  c.beginPath();
  for (const s of [-1,1]) {
    c.moveTo(x+s*(r+9),y-7);c.lineTo(x+s*(r+3),y);c.lineTo(x+s*(r+9),y+7);
  }
  c.strokeStyle='#211920';c.lineWidth=5;c.stroke();
  c.strokeStyle='#ffe0a6';c.lineWidth=2.2;c.stroke();
  c.restore();
}
function eventMarker(c,mark,r,width) {
  const {x,y,team}=mark;
  circle(c,x,y,r,'#142029',width*2,'#14202975');
  circle(c,x,y,r,colors[team],width);
  c.beginPath();c.moveTo(x,y-r*.53);c.lineTo(x+r*.53,y);c.lineTo(x,y+r*.53);c.lineTo(x-r*.53,y);c.closePath();
  c.fillStyle='#ffedbf';c.fill();
}
function label(c,text,x,y,color='#f7f4e4') {
  c.textAlign='center';c.font='600 12px system-ui,sans-serif';c.lineWidth=3.5;c.strokeStyle='#11191b';
  c.strokeText(text,x,y);c.fillStyle=color;c.fillText(text,x,y);
}
function bar(c,e) {
  const structure=e.kind==='core'||e.kind==='tower';
  const w=e.kind==='core'?74:e.kind==='tower'?62:e.kind==='monster'?48:e.vanguard?36:22;
  const y=e.y-(e.kind==='core'?108:e.kind==='tower'?81:e.kind==='monster'||e.vanguard?48:24);
  const height=structure?5.5:3.5;
  if (structure||e.kind==='monster'||e.vanguard||e.hp!==e.max) {
    c.fillStyle='#091318eb';c.fillRect(e.x-w/2-1,y-1,w+2,height+2);
    c.fillStyle=outlines[e.team];c.fillRect(e.x-w/2,y,w,height);
    c.fillStyle=colors[e.team];c.fillRect(e.x-w/2,y,w*e.hp/e.max,height);
    if (e.shield) {c.fillStyle='#f7edba';c.fillRect(e.x-w/2,y,Math.min(w,e.shield/e.max*w),1.5);}
  }
  if (e.vanguard) label(c,'镜渊先锋',e.x,y-4);
}

function unitPlate(c,box,level,scale) {
  const {unit:e,x,y,focused}=box,w=box.w/scale,l=-w/2;
  const tint=colors[e.team],ink='#0e1b21f5';
  c.save();c.translate(x,y);c.scale(scale,scale);
  c.fillStyle=ink;c.fillRect(l,-10,w,20);
  c.strokeStyle=e.controlled||focused?'#f2ce90':outlines[e.team];c.lineWidth=1;
  c.strokeRect(l+.5,-9.5,w-1,19);
  c.fillStyle=outlines[e.team];c.fillRect(l+2,5,w-4,3);
  c.fillStyle=tint;c.fillRect(l+2,5,(w-4)*e.hp/e.max,3);
  if (e.shield) {
    c.fillStyle='#fff2c7';c.fillRect(l+2,4,Math.min(1,e.shield/e.max)*(w-4),1);
  }
  const gx=l+7;
  c.beginPath();
  if (e.boss) c.arc(gx,-2.5,3,0,TAU);
  else if (e.team===BLUE) {c.moveTo(gx,-6);c.lineTo(gx+4,0);c.lineTo(gx-4,0);c.closePath();}
  else {c.moveTo(gx,-6);c.lineTo(gx+3.4,-2.5);c.lineTo(gx,1);c.lineTo(gx-3.4,-2.5);c.closePath();}
  c.fillStyle=tint;c.fill();
  c.textBaseline='middle';c.textAlign='left';c.font='600 11.5px system-ui,sans-serif';
  c.fillStyle='#f8f1dc';c.fillText(e.name,l+13,-2);
  if (e.controlled) {
    c.font='700 9px system-ui,sans-serif';c.textAlign='right';c.fillStyle='#f2ce90';c.fillText(level,w/2-4,-2);
  }
  c.restore();
}

const warningStyles=[
  {edge:'#9df1e7',fill:'#4cb6ae22',dark:'#163c45',dash:[]},
  {edge:'#ff9984',fill:'#db5c462a',dark:'#471e25',dash:[10,5]},
  {edge:'#ffcd83',fill:'#d78c3e28',dark:'#483022',dash:[3,5]},
];
const coverMasks=new WeakMap();
function clipCover(c,area) {
  if (!area.cover) return;
  let masks=coverMasks.get(area);
  if (!masks) {
    masks=[];
    const {x,y,radius,range}=area,extent=range?Math.hypot(range,radius):radius;
    for (const o of OBSTACLES) {
      if (Math.hypot(Math.max(0,Math.abs(o.x-x)-o.rx),Math.max(0,Math.abs(o.y-y)-o.ry))>extent) continue;
      const dx=(x-o.x)/o.rx,dy=(y-o.y)/o.ry,d=Math.hypot(dx,dy);
      const mask=new Path2D();masks.push(mask);
      if (d<1) break;
      const heading=Math.atan2(dy,dx),spread=Math.acos(1/d);
      const start=heading-spread,end=heading+spread;
      // Tangents extend the near edge of each ellipse into its line-of-sight shadow.
      const from=Math.atan2(o.y+Math.sin(end)*o.ry-y,o.x+Math.cos(end)*o.rx-x);
      const to=Math.atan2(o.y+Math.sin(start)*o.ry-y,o.x+Math.cos(start)*o.rx-x);
      const reach=extent+2*Math.max(o.rx,o.ry)+20;
      mask.rect(x-reach-1,y-reach-1,2*reach+2,2*reach+2);
      mask.moveTo(o.x+Math.cos(start)*o.rx,o.y+Math.sin(start)*o.ry);
      mask.ellipse(o.x,o.y,o.rx,o.ry,0,start,end);
      mask.arc(x,y,reach,from,to);
      mask.closePath();
    }
    coverMasks.set(area,masks);
  }
  for (const mask of masks) c.clip(mask,'evenodd');
}
function traceFootprint(c,{form,x,y,angle,radius,range}) {
  c.beginPath();
  if (form==='line') {
    const dx=Math.cos(angle),dy=Math.sin(angle),nx=-dy*radius,ny=dx*radius;
    c.moveTo(x+nx,y+ny);c.lineTo(x+dx*range+nx,y+dy*range+ny);
    c.lineTo(x+dx*range-nx,y+dy*range-ny);c.lineTo(x-nx,y-ny);
  } else if (form==='sweep') {
    c.moveTo(x,y);c.arc(x,y,radius,angle-SWEEP_HALF_ANGLE,angle+SWEEP_HALF_ANGLE);
  } else c.arc(x,y,radius,0,TAU);
  c.closePath();
}
function drawFootprint(c,area,style,fill=true) {
  traceFootprint(c,area);
  if (fill) {c.fillStyle=style.fill;c.fill();}
  c.lineJoin='round';c.lineWidth=4;c.strokeStyle=style.dark;c.stroke();
  c.setLineDash(style.dash);c.lineWidth=1.8;c.strokeStyle=style.edge;c.stroke();c.setLineDash([]);
}
function drawWarning(c,{job,team,priority},time,reduced) {
  const {area}=job,{x,y,radius:r}=area,style=warningStyles[team];
  const hostile=priority>0;
  c.save();
  c.globalAlpha*=priority===2?1:hostile?.76:.46;
  clipCover(c,area);
  drawFootprint(c,area,style,priority===2);
  if (hostile&&area.form==='circle') {
    const progress=clamp((time-job.warnAt)/(job.at-job.warnAt),0,1);
    if (!reduced&&progress>0) {
      const angle=-Math.PI/2;
      c.beginPath();c.arc(x,y,r-5,angle,angle+TAU*progress);
      c.strokeStyle=style.edge;c.lineWidth=2.4;c.stroke();
    }
    // Inward teeth identify danger even without color or the animated progress arc.
    for (let i=0;i<4;i++) {
      c.save();c.translate(x,y);c.rotate(i*TAU*.25);
      c.beginPath();c.moveTo(r-1,-4);c.lineTo(r-8,0);c.lineTo(r-1,4);
      c.strokeStyle=style.edge;c.lineWidth=1.6;c.stroke();c.restore();
    }
  }
  c.restore();
}

const warningSites=[[0,1],[1,1],[-1,1],[0,1.4],[1,0],[-1,0],[0,-1],[1,-1],[-1,-1],[0,-1.4],[0,0]];
const orderWarnings=(a,b)=>a.priority-b.priority||b.job.at-a.job.at;

const numberLanes=[0,1,-1,2,-2],numberRows=[0,-1,1,-2];
const overlapsLabel=(x,y,w,h,box)=>Math.abs(x-box.x)<(w+box.w)/2&&Math.abs(y-box.y)<(h+box.h)/2;
// Test nearby offsets first; keep horizontal order deterministic at equal distances.
const plateSites=[0,-1,1,-2,2,-3,3,-4,4,-5,5,-6,6].flatMap(row=>[0,-1,1,-2,2].map(col=>[col,row]))
  .sort(([a,b],[c,d])=>2*a*a+b*b-2*c*c-d*d);

let cliffMasks;
function clipBehindCliffs(c,anchor) {
  let clipped=false;
  for (let i=0;i<CLIFFS.length;i++) {
    if (!behindCliff(anchor,CLIFFS[i])) continue;
    if (!clipped) {c.save();clipped=true;}
    c.clip(cliffMasks[i],'evenodd');
  }
  return clipped;
}

export class Painter {
  constructor(canvas,map,terrain,{revealOnEnd=true}={}) {
    this.canvas=canvas; this.ctx=canvas.getContext('2d',{alpha:false});
    this.mini=map.getContext('2d',{alpha:false});
    this.revealOnEnd=revealOnEnd;
    if (!terrain) {
      terrain=document.createElement('canvas');terrain.width=W*1.25;terrain.height=H*1.25;
      const background=terrain.getContext('2d',{alpha:false});background.scale(1.25,1.25);drawTerrain(background);
    }
    this.terrain=terrain;
    this.miniGround=document.createElement('canvas');
    this.miniGround.width=map.width;this.miniGround.height=map.height;
    const miniBackground=this.miniGround.getContext('2d',{alpha:false});
    miniBackground.drawImage(this.terrain,0,0,map.width,map.height);
    miniBackground.fillStyle='#0e201d72';miniBackground.fillRect(0,0,map.width,map.height);
    miniBackground.scale(map.width/W,map.height/H);
    for (const camp of CAMPS) circle(miniBackground,camp.x,camp.y,camp.boss?28:14,'#d8b87990',6);
    cliffMasks??=CLIFFS.map(({x,y,silhouette})=>{
      const path=new Path2D();
      path.rect(-W,-H,3*W,3*H);
      path.moveTo(x+silhouette[0].x,y+silhouette[0].y);
      for (let i=1;i<silhouette.length;i++) path.lineTo(x+silhouette[i].x,y+silhouette[i].y);
      path.closePath();
      return path;
    });
    this.sorted=[];
    this.plates=[];
    this.lighting=new BattleLighting();
    this.shroud=new BattleShroud();
    this.nameplates=[];
    this.nameplatePool=[];
    this.plateUnits=[];
    this.damageLabels=[];
    this.warnings=[];
    this.warningPool=[];
    this.warningLabels=[];
    this.mediaMotion=matchMedia('(prefers-reduced-motion: reduce)');
    this.settings={};
    this.cam={x:BASE[0].x,y:BASE[0].y,zoom:1,vw:0,vh:0,left:0,top:0};
    new ResizeObserver(()=>this.resize()).observe(canvas);
    this.resize();
  }
  releaseMatch() {
    this.shroud.reset();
    this.sorted.length=this.plates.length=this.plateUnits.length=this.nameplates.length=this.warnings.length=0;
    for (const box of this.nameplatePool) box.unit=null;
    for (const warning of this.warningPool) warning.job=null;
  }
  resize() {
    const {width,height}=this.canvas.getBoundingClientRect();
    const dpr=Math.min(this.settings.quality==='efficient'?1:2,devicePixelRatio||1);
    if (width===this.width&&height===this.height&&dpr===this.dpr) return;
    this.canvas.width=Math.max(1,Math.round(width*dpr));this.canvas.height=Math.max(1,Math.round(height*dpr));
    this.width=width;this.height=height;this.dpr=dpr;this.dirty=true;
  }
  get reduced() { return this.mediaMotion.matches || this.settings.motion===false; }
  fit(game,dt,snap=false,bookmark=null) {
    const {cam,width,height}=this;
    const wide=this.settings.wide;
    const zoom=wide?clamp(width/1050,.51,1.19):clamp(width/830,.66,1.48);
    cam.zoom=game.riverDrill?Math.min(zoom,width/(wide?580:480),height/(wide?375:305)):zoom;
    cam.vw=width/cam.zoom;cam.vh=height/cam.zoom;
    const p=game.player;
    const river=CAMPS[2];
    const focus=bookmark??(game.phase==='ended'?(game.riverDrill?river:BASE[1-game.winner]):p);
    // Keep both entrances in-frame at the river, but give control back to the
    // follow camera as the player leaves. Bookmarks always take precedence.
    const nearby=focus===p&&game.riverDrill?clamp((300-distance(p,river))/130,0,1):0;
    const pull=nearby*nearby*(3-2*nearby)*.85;
    const look=focus===p?1-pull:0;
    const x=focus.x+(river.x-focus.x)*pull+Math.cos(p.face)*42*look;
    const y=focus.y+(river.y-focus.y)*pull+Math.sin(p.face)*34*look;
    const targetX=cam.vw>=W?W*.5:clamp(x,cam.vw*.5,W-cam.vw*.5);
    const targetY=cam.vh>=H?(H-cam.vh)*.5+cam.vh*.54:clamp(y,cam.vh*.54,H-cam.vh*.46);
    const ease=snap||this.reduced?1:1-Math.exp(-Math.max(0,dt)*8.7);
    cam.x+=(targetX-cam.x)*ease;cam.y+=(targetY-cam.y)*ease;
    cam.left=cam.x-cam.vw*.5;cam.top=cam.y-cam.vh*.54;
  }
  world(clientX,clientY) {
    const b=this.canvas.getBoundingClientRect(),c=this.cam;
    return {x:c.left+(clientX-b.left)*c.vw/b.width,y:c.top+(clientY-b.top)*c.vh/b.height};
  }
  draw(game,dt,snap=false,aim=null,bookmark=null) {
    if (!this.width||!this.height) return;
    this.fit(game,dt,snap||this.dirty,bookmark);
    this.dirty=false;
    const c=this.ctx;
    const {left,top,vw,vh}=this.cam;
    const scaleX=this.canvas.width/vw,scaleY=this.canvas.height/vh,p=game.player;
    const reduce=this.reduced;
    const time=game.time;
    const x0=Math.max(0,left),y0=Math.max(0,top),x1=Math.min(W,left+vw),y1=Math.min(H,top+vh);
    if (left<0||top<0||left+vw>W||top+vh>H) {
      c.setTransform(1,0,0,1,0,0);
      c.fillStyle='#0d2525';c.fillRect(0,0,this.canvas.width,this.canvas.height);
    }
    c.setTransform(scaleX,0,0,scaleY,-left*scaleX,-top*scaleY);
    if (x1>x0&&y1>y0) {
      const texture=this.terrain, sx=texture.width/W,sy=texture.height/H, dw=x1-x0,dh=y1-y0;
      c.drawImage(texture,x0*sx,y0*sy,dw*sx,dh*sy,x0,y0,dw,dh);
    }
    const onView=(e,space=124)=>e.x>=left-space && e.y>=top-space && e.x<left+vw+space && e.y<top+vh+space;
    const detail=this.settings.quality!=='efficient';
    if (detail&&!reduce) drawRiverCurrent(c,time,onView);
    this.lighting.surface(c,game,onView,reduce,detail);
    if (detail) this.lighting.atmosphere(c,time,onView,reduce);
    const showAll=this.revealOnEnd&&game.phase==='ended';
    const focus=showAll?null:game.focusTarget;
    const seen=point=>showAll||game.groundVisible(BLUE,point);
    if (!showAll&&x1>x0&&y1>y0) {
      this.shroud.update(game,BLUE);
      this.shroud.draw(c,x0,y0,x1-x0,y1-y0);
    }
    const scout=game.activeScout;
    if (scout&&onView(scout,SCOUT_RADIUS)) this.drawScout(c,scout,time,reduce);
    if (p.hp&&game.phase==='playing') {
      if (game.riverDrill&&onView(p.home)) {
        circle(c,p.home.x,p.home.y,40,'#b7dfb56b',1.25,'#79bb9830');
        label(c,'补给',p.home.x,p.home.y+41,'#c4ebbf');
      }
      if (this.settings.ranges!==false && !aim) {
        c.setLineDash([4,5]);circle(c,p.x,p.y,p.range,'#b0f6ee45',1.2);c.setLineDash([]);
      }
      if (aim && !aim.cancel) this.drawAim(c,game,aim);
      if (game.target?.hp&&game.visible(BLUE,game.target)&&seen(game.target)) circle(c,game.target.x,game.target.y,game.target.r+9,colors[game.target.team],1.7,'#fb9f6526');
      if (focus&&onView(focus)) focusReticle(c,focus);
      if (game.intent) circle(c,game.intent.x,game.intent.y,8,'#c7fbea9c',1.2);
      for (const t of game.structures[RED]) if (t.hp&&onView(t,210)&&distance(t,p)<t.range+p.r+96&&seen(t)) {
        const locked=t.charge?.target===p;
        const threatened=locked||game.turretTarget(t,p);
        c.save();c.setLineDash(locked?[]:[7,6]);
        circle(c,t.x,t.y,t.range+p.r,locked?'#ffc0a0c4':threatened?'#fcaa8d98':'#f8cc9259',threatened?2:1.3);
        c.restore();
      }
    }
    const warnings=this.warnings;warnings.length=0;
    if (game.phase!=='ended') {
      for (const team of game.structures) for (const t of team) {
        const target=t.charge?.target;
        if (t.hp&&target?.hp&&target.life===t.charge.life&&onView(target)&&
            (target===p||(seen(t)&&seen(target)&&game.visible(BLUE,target)))) turretLock(c,t,p,time,seen,reduce);
      }
      for (const job of game.casts) {
        const {area,source}=job;
        if (!pendingWarning(job,time)||!onView(area,area.range?Math.hypot(area.range,area.radius):area.radius)) continue;
        const threat=source.team!==BLUE&&p.hp>0&&withinFootprint(area,p);
        if (source.team!==BLUE&&!threat&&!seen(area)) continue;
        this.queueWarning(job,source.team,threat?2:source.team===BLUE?0:1,
          source.team!==BLUE||source.controlled&&job.i===2?job.skill.name:'');
      }
      for (const e of game.neutral) {
        const pulse=e.pulse;
        if (!pulse||!e.hp||time>=pulse.at||!onView(pulse,pulse.area.radius)) continue;
        const threat=p.hp>0&&withinFootprint(pulse.area,p);
        if (threat||seen(pulse)) this.queueWarning(pulse,WILD,threat?2:1,'守卫震击');
      }
      warnings.sort(orderWarnings);
      for (const warning of warnings) drawWarning(c,warning,time,reduce);
    }
    for (const f of game.fx) {
      if (f.kind==='fallen'&&onView(f,65)&&(f.team===BLUE||seen(f))) {
        const clipped=clipBehindCliffs(c,f);
        drawCombatEffect(c,f,reduce);
        if (clipped) c.restore();
      }
    }
    const sorted=this.sorted; sorted.length=0;
    for (const e of game.entities) if (onView(e) && (e.hp || e.kind==='tower'||e.kind==='monster')) sorted.push(e);
    sorted.sort((a,b)=>a.y-b.y);
    const overlays=this.plates;overlays.length=0;
    for (const e of sorted) {
      if (!showAll&&(e.kind==='hero'?!game.visible(BLUE,e):e.team!==BLUE&&!seen(e))) continue;
      if (!e.hp&&e.boss&&!game.riverDrill) {
        label(c,`镜渊守卫 · ${Math.max(0,Math.ceil(e.respawn-time))} 秒`,e.x,e.y-29,'#e8c488');
        continue;
      }
      const clipped=clipBehindCliffs(c,e);
      if (e.kind==='tower'||e.kind==='core') drawStructure(c,e,reduce?0:time,game.protected(e));
      else if (e.kind==='monster') {if (e.hp) drawMonster(c,e,time,reduce);}
      else if (e.kind==='hero') {
        c.save();
        if (e.reveal<=time&&game.brush(e)>=0) c.globalAlpha=.72;
        if (game.buff[e.team]>time) circle(c,e.x,e.y,26,'#fbe5aab0',2,'#c8af4a26');
        drawChampion(c,e,time,reduce);
        c.restore();
      } else if (e.hp) drawMinion(c,e,time,reduce);
      if (clipped) c.restore();
      if (e.hp) overlays.push(e);
    }
    if (detail) this.lighting.highlights(c,game,onView,reduce,seen);
    for (const b of game.projectiles) if (onView(b)&&seen(b)) drawProjectile(c,b,reduce);
    for (const f of game.fx) {
      if (f.kind==='number'||f.kind==='fallen') continue;
      const point=f.area||f;
      if (!onView(point,f.area?.range||f.area?.radius||220)||(!seen(point)&&(f.kind!=='mark'||f.team!==BLUE)&&!(f.area&&withinFootprint(f.area,p)))) continue;
      if (f.area) {
        c.save();clipCover(c,f.area);
        if (f.age<.16) {
          c.save();c.globalAlpha*=(f.team===BLUE?.34:.68)*(1-f.age/.16);drawFootprint(c,f.area,warningStyles[f.team],false);c.restore();
        }
        drawCombatEffect(c,f,reduce);c.restore();
      } else drawCombatEffect(c,f,reduce);
    }
    for (const e of overlays) if (e.kind!=='hero'&&!e.boss) bar(c,e);
    this.drawNameplates(c,overlays,game,focus);
    const warningCount=this.drawWarningLabels(c,overlays);
    this.drawDamageLabels(c,game.fx,warningCount,reduce,seen);
    c.setTransform(1,0,0,1,0,0);
    this.lighting.frame(c,this.canvas.width,this.canvas.height,p.hp/p.max);
    if (bookmark) {
      c.save();c.setTransform(scaleX,0,0,scaleY,-left*scaleX,-top*scaleY);
      eventMarker(c,bookmark,21,2);
      c.restore();
    }
  }
  drawNameplates(c,entities,game,focus) {
    const {left,top,vw,vh,zoom}=this.cam,scale=1/Math.min(1.2,zoom);
    const units=this.plateUnits,boxes=this.nameplates,h=20*scale,gap=3*scale;
    units.length=boxes.length=0;
    const {player}=game,boss=game.neutral[2];
    // Allocate display space to the player, their selected opponent and the objective first.
    if (entities.includes(player)) units.push(player);
    if (focus&&entities.includes(focus)) units.push(focus);
    if (entities.includes(boss)) units.push(boss);
    for (const e of entities) if (e.kind==='hero'&&e!==player&&e!==focus) units.push(e);
    for (const e of units) {
      const ax=e.x,ay=e.y-(e.boss?72:51),y0=ay-4-h/2;
      const w=(e.boss?68:e.controlled?55:44)*scale;
      if (ax+e.r<left||ax-e.r>left+vw||ay>top+vh||e.y<top||w+2*gap>vw||h+2*gap>vh) continue;
      place: for (const [col,row] of plateSites) {
        const x=clamp(ax+col*w*.76,left+w/2+gap,left+vw-w/2-gap);
        const y=clamp(y0+row*(h+gap),top+h/2+gap,top+vh-h/2-gap);
        for (const box of boxes) if (overlapsLabel(x,y,w+2*gap,h+2*gap,box)) continue place;
        for (const u of units) {
          if (Math.abs(x-u.x)<w/2+u.r*.9&&y+h/2>u.y-(u.boss?69:48)&&y-h/2<u.y+5) continue place;
        }
        const i=boxes.length,box=this.nameplatePool[i]??(this.nameplatePool[i]={});
        box.x=x;box.y=y;box.w=w;box.h=h;box.unit=e;box.focused=e===focus;box.ay=ay;
        boxes.push(box);break place;
      }
    }
    for (const {x,y,w,unit,ay} of boxes) {
      const startX=clamp(unit.x,x-w/2+gap,x+w/2-gap),startY=clamp(ay,y-h/2,y+h/2);
      if (Math.abs(startX-unit.x)+Math.abs(startY-ay)>6*scale) {
        line(c,startX,startY,unit.x,ay,'#0d1a21d9',2.6*scale);
        line(c,startX,startY,unit.x,ay,colors[unit.team],.9*scale);
      }
    }
    for (const box of boxes) unitPlate(c,box,game.level,scale);
  }

  queueWarning(job,team,priority,title) {
    const i=this.warnings.length;
    const warning=this.warningPool[i]??(this.warningPool[i]={});
    warning.job=job;warning.team=team;warning.priority=priority;warning.title=title;
    this.warnings.push(warning);
  }
  drawWarningLabels(c,entities) {
    const {left,top,vw,vh}=this.cam,boxes=this.warningLabels,list=this.warnings;
    if (!list.length) return 0;
    let used=0;
    c.save();c.font='700 12px system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';
    for (let i=list.length-1;i>=0&&used<3;i--) {
      const {job,team,title}=list[i];
      if (!title) continue;
      const text=job.tick?`${title} ${job.tick}/3`:title;
      const {x,y,radius:r}=job.area,w=Math.ceil(c.measureText(text).width)+14,h=19;
      const dx=Math.max(w*.67,r*.57),dy=Math.min(86,r*.64);
      for (const [sx,sy] of warningSites) {
        const tx=x+sx*dx,ty=y+sy*dy;
        if (tx-w/2-6<left||tx+w/2+6>left+vw||ty-h/2-6<top||ty+h/2+6>top+vh) continue;
        if (job.area.cover&&!clearLine(job.area,{x:tx,y:ty},0)) continue;
        let clear=true;
        for (const box of this.nameplates) if (overlapsLabel(tx,ty,w+6,h+6,box)) {clear=false;break;}
        for (let j=0;j<entities.length&&clear;j++) {
          const e=entities[j];
          if (e.kind==='hero'||e.boss) clear=Math.abs(tx-e.x)>=w/2+e.r+3||Math.abs(ty-e.y+(e.boss?30:23))>=h/2+(e.boss?32:25);
        }
        for (let j=0;j<used&&clear;j++) clear=!overlapsLabel(tx,ty,w+6,h+6,boxes[j]);
        if (!clear) continue;
        const box=boxes[used]??(boxes[used]={});used++;
        box.x=tx;box.y=ty;box.w=w;box.h=h;
        const style=warningStyles[team];
        c.fillStyle='#131f24ee';c.fillRect(tx-w/2,ty-h/2,w,h);
        c.fillStyle=style.edge;c.fillRect(tx-w/2,ty-h/2,2,h);c.fillText(text,tx+1,ty+.5);
        break;
      }
    }
    c.restore();
    return used;
  }
  drawDamageLabels(c,effects,warningCount,reduced,seen) {
    const boxes=this.damageLabels,{left,top,vw,vh}=this.cam;
    let used=0;
    for (let i=effects.length-1;i>=0&&used<14;i--) {
      const f=effects[i];
      if (f.kind!=='number'||f.age>=f.life||f.x<left-10||f.x>left+vw+10||f.y<top||f.y>top+vh+60||!seen(f)) continue;
      const age=f.age/f.life,lift=reduced?0:14*age*(2-age);
      const w=f.text.length*f.size*(f.blocked?1:.73)+8,h=f.size+4;
      const y0=f.y-42-lift;
      let drawn=false;
      for (const row of numberRows) {
        if (drawn) break;
        const y=y0+row*23;
        if (y-h*.5<top||y+h*.5>top+vh) continue;
        for (const lane of numberLanes) {
          const x=f.x+lane*38;
          if (x-w*.5<left||x+w*.5>left+vw) continue;
          let open=true;
          for (const box of this.nameplates) if (overlapsLabel(x,y,w,h,box)) {open=false;break;}
          for (let j=0;j<warningCount&&open;j++) open=!overlapsLabel(x,y,w,h,this.warningLabels[j]);
          for (let j=0;j<used&&open;j++) open=!overlapsLabel(x,y,w,h,boxes[j]);
          if (!open) continue;
          const box=boxes[used]??(boxes[used]={});used++;
          box.x=x;box.y=y;box.w=w;box.h=h;
          c.save();c.translate(x-f.x,y-f.y);drawCombatEffect(c,f,reduced);c.restore();
          drawn=true;break;
        }
      }
    }
  }

  drawScout(c,scout,time,reduced) {
    const {x,y}=scout;
    const height=reduced?23:23+Math.sin(time*3)*3;
    c.setLineDash([7,6]);circle(c,x,y,SCOUT_RADIUS,'#b5e7ba78',1.5);c.setLineDash([]);
    circle(c,x,y,17,'#bdf4cb94',1.4,'#17422f86');
    line(c,x,y-5,x,y-height,'#c8f8c3aa',1.8);
    c.fillStyle='#cbf3ba';c.beginPath();c.moveTo(x,y-height-9);c.lineTo(x+8,y-height);c.lineTo(x,y-height+8);c.lineTo(x-8,y-height);c.closePath();c.fill();
    label(c,'侦察符',x,y+25,'#c9f5cc');
  }
  drawAim(c,game,{skill,point,index}) {
    const p=game.player,area=game.previewSkill(index,point),style=warningStyles[BLUE];
    c.save();
    if (skill.mode==='dash') {
      c.setLineDash([5,5]);line(c,p.x,p.y,area.x,area.y,style.edge,2);c.setLineDash([]);
    } else if (skill.range&&area.form==='circle') circle(c,p.x,p.y,skill.range,'#c0d8d353',1);
    clipCover(c,area);
    drawFootprint(c,area,style);
    c.restore();
  }
  drawMini(game,bookmark=null) {
    const c=this.mini, w=c.canvas.width,h=c.canvas.height, sx=w/W,sy=h/H;
    const {cam}=this;
    c.setTransform(1,0,0,1,0,0);c.drawImage(this.miniGround,0,0);
    c.setTransform(sx,0,0,sy,0,0);
    const showAll=this.revealOnEnd&&game.phase==='ended';
    if (!showAll) {this.shroud.update(game,BLUE);this.shroud.draw(c,0,0,W,H);}
    for (const e of game.entities) {
      if (!e.hp || !showAll&&!game.visible(BLUE,e)) continue;
      const color=colors[e.team];
      if (e.kind==='core') {c.fillStyle=color;c.fillRect(e.x-21,e.y-21,42,42);}
      else if (e.kind==='tower') {c.fillStyle=color;c.fillRect(e.x-13,e.y-13,26,26);}
      else if (e.vanguard) {
        c.beginPath();c.moveTo(e.x,e.y-23);c.lineTo(e.x+20,e.y);c.lineTo(e.x,e.y+23);c.lineTo(e.x-20,e.y);c.closePath();
        c.fillStyle=color;c.fill();c.lineWidth=5;c.strokeStyle='#fff0bf';c.stroke();
      } else {
        const r=e.controlled?25:e.kind==='hero'?17:e.boss?20:e.kind==='monster'?10:7;
        circle(c,e.x,e.y,r,'#101a1d',e.controlled?7:2.8,e.controlled?'#fff5ca':color);
      }
    }
    const scout=game.activeScout;
    if (scout) {
      circle(c,scout.x,scout.y,SCOUT_RADIUS,'#a8e9a88c',5);
      circle(c,scout.x,scout.y,18,'#223925',5,'#defab4');
    }
    const order=game.activeOrder;
    if (order) {
      const {x,y}=order.point;
      circle(c,x,y,33,'#fce3ac',9,'#43281c');
      c.fillStyle='#ffe9a9';c.beginPath();c.moveTo(x,y-17);c.lineTo(x+14,y);c.lineTo(x,y+17);c.lineTo(x-14,y);c.fill();
    }
    c.strokeStyle='#f6efd975';c.lineWidth=7;
    c.strokeRect(cam.left,cam.top,cam.vw,cam.vh);
    if (bookmark) eventMarker(c,bookmark,36,8);
  }
}
