import { W,H,OBSTACLES } from './map.js';

export const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
export const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
export const angleTo = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);

function collision(x,y,tx,ty,r) {
  for (const o of OBSTACLES) {
    const rx=o.rx+r, ry=o.ry+r;
    if (Math.min(x,tx)>o.x+rx || Math.max(x,tx)<o.x-rx || Math.min(y,ty)>o.y+ry || Math.max(y,ty)<o.y-ry) continue;
    const ax=(x-o.x)/rx, ay=(y-o.y)/ry, bx=(tx-x)/rx, by=(ty-y)/ry;
    const t=clamp(-(ax*bx+ay*by)/(bx*bx+by*by||1),0,1);
    if ((ax+bx*t)**2+(ay+by*t)**2<1) return true;
  }
  return false;
}

export function passable(x,y,r=13) { return x>=r && x<=W-r && y>=r && y<=H-r && !collision(x,y,x,y,r); }
export function clearLine(a,b,r=13) { return !collision(a.x,a.y,b.x,b.y,r); }

const spacing=43, cols=Math.floor(W/spacing), rows=Math.floor(H/spacing);
const grid=Array.from({length:cols*rows},(_,i)=>({i,x:(i%cols+.5)*spacing,y:(Math.floor(i/cols)+.5)*spacing,links:[]}));
for (const n of grid) {
  if (!passable(n.x,n.y,18)) continue;
  n.open=true;
  const col=n.i%cols;
  for (const dy of [-1,0,1]) for (const dx of [-1,0,1]) {
    if ((!dx&&!dy)||col+dx<0||col+dx>=cols) continue;
    const b=grid[n.i+dy*cols+dx];
    if (b&&passable(b.x,b.y,18)&&clearLine(n,b,18)) n.links.push(b.i);
  }
}
function nodeAt(p,reachableRadius=null) {
  const col=clamp(Math.floor(p.x/spacing),0,cols-1), row=clamp(Math.floor(p.y/spacing),0,rows-1);
  let best, dx=Infinity;
  for (let y=Math.max(0,row-3);y<=Math.min(rows-1,row+3);y++) for (let x=Math.max(0,col-3);x<=Math.min(cols-1,col+3);x++) {
    const n=grid[y*cols+x];
    if (!n.open) continue;
    const d=distance(p,n);
    if (d<dx && (reachableRadius===null || clearLine(p,n,reachableRadius))) { best=n; dx=d; }
  }
  return best;
}

export function nearestGround(x,y,r=13) {
  const p={x:clamp(x,r+1,W-r-1),y:clamp(y,r+1,H-r-1)};
  return passable(p.x,p.y,r) ? p : nodeAt(p) || p;
}

export function route(from,to,r=13) {
  if (clearLine(from,to,r)) return [to];
  const a=nodeAt(from,r),b=nodeAt(to,r);
  if (!a||!b) return [];
  const cost=new Float32Array(grid.length).fill(Infinity), priority=new Float32Array(grid.length).fill(Infinity);
  const previous=new Int32Array(grid.length).fill(-1), queue=[a.i], open=new Uint8Array(grid.length);
  cost[a.i]=0; priority[a.i]=distance(a,b); open[a.i]=1;
  while (queue.length) {
    let best=0;
    for (let i=1;i<queue.length;i++) if (priority[queue[i]]<priority[queue[best]]) best=i;
    const id=queue[best]; queue[best]=queue.at(-1); queue.pop(); open[id]=0;
    if (id===b.i) {
      const full=[to];
      for (let i=id;i!==-1;i=previous[i]) full.push(grid[i]);
      const path=[];
      for (let i=full.length-1,anchor=from;i>=0;) {
        let next=i;
        for (let j=0;j<i;j++) if (clearLine(anchor,full[j],r)) { next=j; break; }
        anchor=full[next]; path.push(anchor); i=next-1;
      }
      return path;
    }
    for (const next of grid[id].links) {
      const weight=cost[id]+distance(grid[id],grid[next]);
      if (weight>=cost[next]) continue;
      previous[next]=id; cost[next]=weight; priority[next]=weight+distance(grid[next],b);
      if (!open[next]) { open[next]=1; queue.push(next); }
    }
  }
  return [];
}

export function moveOnGround(e,dx,dy) {
  const r=Math.min(e.r,16);
  const x=clamp(e.x+dx,r,W-r),y=clamp(e.y+dy,r,H-r);
  const px=e.x,py=e.y;
  if (!collision(e.x,e.y,x,y,r)) { e.x=x; e.y=y; }
  else {
    if (!collision(e.x,e.y,x,e.y,r)) e.x=x;
    if (!collision(e.x,e.y,e.x,y,r)) e.y=y;
  }
  return Math.hypot(e.x-px,e.y-py);
}

export function dashEndpoint(entity,angle,length) {
  const point={x:entity.x,y:entity.y,r:entity.r};
  const dx=Math.cos(angle)*length/12,dy=Math.sin(angle)*length/12;
  for (let i=0;i<12;i++) if (moveOnGround(point,dx,dy)<.5) break;
  return point;
}
