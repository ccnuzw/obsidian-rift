import { BASE,CAMPS,W,H } from './map.js';

const palettes=[['#86fff0','#278c87'],['#ffc18e','#c6593b'],['#ffe6a7','#aa763d'],['#c2dfff','#7476ce']];
const anchors=[{...BASE[0],r:155,team:0},{...BASE[1],r:155,team:1},{...CAMPS[2],r:220,team:2}];
const TAU=Math.PI*2;

function bloom([core,edge]) {
  const tile=document.createElement('canvas');tile.width=tile.height=128;
  const ctx=tile.getContext('2d');
  const fill=ctx.createRadialGradient(64,64,0,64,64,64);
  fill.addColorStop(0,core+'b4');fill.addColorStop(.23,core+'60');fill.addColorStop(.58,edge+'36');fill.addColorStop(1,edge+'00');
  ctx.fillStyle=fill;ctx.fillRect(0,0,128,128);
  return tile;
}

export class BattleLighting {
  constructor() {
    this.tiles=palettes.map(bloom);
    this.motes=Array.from({length:108},(_,i)=>({x:(i*641.7)%W,y:(i*387.23)%H,phase:i*2.3999}));
  }
  surface(ctx,game,onView,reduced,detail) {
    const time=game.time;
    ctx.save();
    ctx.globalCompositeOperation='screen';
    for (const a of anchors) if (onView(a,a.r)) {
      ctx.globalAlpha=a.team===2?.48:.44;
      ctx.drawImage(this.tiles[a.team],a.x-a.r,a.y-a.r*.66,a.r*2,a.r*1.32);
    }
    if (detail) {
      for (const e of game.entities) {
        if (!e.hp||!onView(e,84)) continue;
        const r=e.kind==='core'?110:e.kind==='tower'?66:e.kind==='hero'&&e.casting>0?51:0;
        if (!r||e.kind==='hero'&&!game.visible(0,e)) continue;
        ctx.globalAlpha=(e.kind==='hero'?.59:.40)+(reduced?0:Math.sin(time*3+e.x)*.05);
        ctx.drawImage(this.tiles[e.team],e.x-r,e.y-r*.76,r*2,r*1.52);
      }
    }
    ctx.restore();
  }
  atmosphere(ctx,time,onView,reduced) {
    if (reduced) return;
    ctx.save();ctx.globalCompositeOperation='screen';
    ctx.fillStyle='#f6d794';ctx.beginPath();
    for (const p of this.motes) {
      if (!onView(p,40)) continue;
      const x=p.x+Math.sin(time*.43+p.phase)*27,y=p.y+Math.cos(time*.29+p.phase)*21;
      const r=.5+Math.max(0,Math.cos(time*1.25+p.phase))*.9;
      ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,TAU);
    }
    ctx.globalAlpha=.35;ctx.fill();ctx.restore();
  }
  highlights(ctx,game,onView,reduced,visible) {
    ctx.save();ctx.globalCompositeOperation='screen';
    for (const f of game.fx) {
      if (!onView(f,160)||!visible(f)||!['nova','guardian','burst','dash','pulse'].includes(f.kind)) continue;
      const t=f.age/f.life,r=Math.min(181,52+f.size*.58)*(reduced?1:.7+.45*t);
      ctx.globalAlpha=(1-t)**2*(reduced?.3:.74);
      ctx.drawImage(this.tiles[f.team]||this.tiles[3],f.x-r,f.y-r*.75,r*2,r*1.5);
    }
    ctx.restore();
  }
  frame(ctx,w,h,health) {
    if (w!==this.width||h!==this.height) {
      this.width=w;this.height=h;
      this.grade=ctx.createRadialGradient(w*.49,h*.46,Math.min(w,h)*.28,w*.49,h*.46,Math.hypot(w,h)*.53);
      this.grade.addColorStop(0,'#0b162200');this.grade.addColorStop(.69,'#091a2b27');this.grade.addColorStop(1,'#06152293');
      this.danger=ctx.createRadialGradient(w*.5,h*.5,Math.min(w,h)*.23,w*.5,h*.5,Math.hypot(w,h)*.51);
      this.danger.addColorStop(0,'#d4261b00');this.danger.addColorStop(1,'#d4261bba');
    }
    ctx.fillStyle=this.grade;ctx.fillRect(0,0,w,h);
    if (health>0&&health<.3) {
      ctx.globalAlpha=(.3-health)*2.7;
      ctx.fillStyle=this.danger;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1;
    }
  }
}
