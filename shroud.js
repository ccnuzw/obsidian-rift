import { W,H } from './map.js';
import { visionRadius,SCOUT_RADIUS } from './vision.js';

const WIDTH=450,HEIGHT=300;
export class BattleShroud {
  constructor() {
    this.map=document.createElement('canvas');
    this.map.width=WIDTH;this.map.height=HEIGHT;
    this.ctx=this.map.getContext('2d');
    this.stamp=document.createElement('canvas');
    this.stamp.width=this.stamp.height=96;
    const ctx=this.stamp.getContext('2d');
    const fade=ctx.createRadialGradient(48,48,41,48,48,48);
    fade.addColorStop(0,'#000');fade.addColorStop(1,'#0000');
    ctx.fillStyle=fade;ctx.fillRect(0,0,96,96);
  }
  reset() {
    this.game=this.scout=null;
  }
  update(game,team) {
    const scout=team===0?game.activeScout:null;
    if (this.game===game&&this.team===team&&this.scout===scout&&this.next>game.time) return;
    this.game=game;this.team=team;this.scout=scout;this.next=game.time+.072;
    const ctx=this.ctx;
    ctx.globalCompositeOperation='source-over';
    ctx.clearRect(0,0,WIDTH,HEIGHT);
    ctx.fillStyle='#071c2ac4';ctx.fillRect(0,0,WIDTH,HEIGHT);
    ctx.globalCompositeOperation='destination-out';
    for (const e of game.entities) if (e.team===team&&e.hp>0) {
      const r=visionRadius(e);
      if (r) this.light(e,r);
    }
    if (scout) this.light(scout,SCOUT_RADIUS);
    ctx.globalCompositeOperation='source-over';
  }
  light({x,y},radius) {
    // The last few pixels soften the stylized fog; the invisible-unit rule uses the full radius.
    const sx=WIDTH/W,sy=HEIGHT/H;
    this.ctx.drawImage(this.stamp,(x-radius)*sx,(y-radius)*sy,2*radius*sx,2*radius*sy);
  }
  draw(ctx,x,y,w,h) {
    ctx.drawImage(this.map,x*WIDTH/W,y*HEIGHT/H,w*WIDTH/W,h*HEIGHT/H,x,y,w,h);
  }
}
