import { W, H, BASE, LANES, CAMPS, OBSTACLES, BUSHES } from './map.js';

const TAU = Math.PI * 2;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function ellipse(ctx, x, y, rx, ry, fill, stroke = null, width = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function poly(ctx, points, fill, stroke = null, width = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function line(ctx, x, y, xx, yy, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(xx, yy);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function ground(ctx) {
  const earth = ctx.createLinearGradient(0, 0, W, H);
  earth.addColorStop(0, '#566252');
  earth.addColorStop(.24, '#3a5145');
  earth.addColorStop(.6, '#294642');
  earth.addColorStop(1, '#1c373b');
  ctx.fillStyle = earth;
  ctx.fillRect(0, 0, W, H);

  const random = rng(918273);
  for (let i = 0; i < 90; i += 1) {
    const x = random() * W, y = random() * H, r = 45 + random() * 160;
    const patch = ctx.createRadialGradient(x, y, 0, x, y, r);
    patch.addColorStop(0, i % 3 ? '#69816a25' : '#102e343b');
    patch.addColorStop(1, '#27463c00');
    ctx.fillStyle = patch;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Buried foundations stay flush with the earth; only map obstacles carry height.
  for (let i = 0; i < 380; i += 1) {
    const x = random() * W, y = random() * H;
    const rx = 6 + random() * 23, ry = 3 + random() * 9;
    poly(ctx, [
      { x: x - rx, y }, { x: x - rx * .7, y: y - ry },
      { x: x + rx * .65, y: y - ry * .8 }, { x: x + rx, y: y + ry * .3 },
      { x: x + rx * .5, y: y + ry }, { x: x - rx * .8, y: y + ry * .7 },
    ], i % 4 ? '#a5ab8112' : '#162f322c', '#c1b58c0c', .8);
  }
  for (let i = 0; i < 2400; i += 1) {
    const x = random() * W, y = random() * H, s = .6 + random() * 3;
    ellipse(ctx, x, y, s * 1.6, s * .45, ['#b4b78a27', '#18372f40', '#77916a24'][i % 3]);
  }
  // Rain-darkened depressions and fine mineral seams, not raised paving.
  for (let i = 0; i < 48; i += 1) {
    const x = random() * W, y = random() * H;
    ellipse(ctx, x, y, 9 + random() * 28, 2 + random() * 6, '#183d3c40');
    line(ctx, x - 7, y + 1, x + 11, y, '#b2b58d19', .7);
  }
}

function river(ctx) {
  const left = [
    { x: 720, y: 0 }, { x: 755, y: 150 }, { x: 720, y: 315 },
    { x: 758, y: 470 }, { x: 730, y: 600 }, { x: 766, y: 735 },
    { x: 730, y: 900 }, { x: 756, y: 1050 }, { x: 720, y: 1200 },
  ];
  const right = left.map((p, i) => ({ x: p.x + 330 + Math.sin(i * 1.8) * 38, y: p.y }));
  const shape = [...left, ...right.slice().reverse()];
  poly(ctx, shape, '#12454b');
  ctx.save();
  ctx.clip();
  const depth = ctx.createLinearGradient(714, 0, 1100, 0);
  depth.addColorStop(0, '#528f79');
  depth.addColorStop(.12, '#2f786e');
  depth.addColorStop(.36, '#1a555b');
  depth.addColorStop(.62, '#17444f');
  depth.addColorStop(.88, '#286a66');
  depth.addColorStop(1, '#699a7c');
  ctx.fillStyle = depth;
  ctx.fillRect(680, 0, 470, H);

  const light = ctx.createRadialGradient(824, 65, 0, 824, 65, 540);
  light.addColorStop(0, '#d2ba7c66');
  light.addColorStop(.38, '#94b38a2c');
  light.addColorStop(1, '#6cac9d00');
  ctx.fillStyle = light;
  ctx.fillRect(680, 0, 470, H);
  const random = rng(481516);
  // Submerged shelves disappear into the blue channel.
  for (let i = 0; i < 72; i += 1) {
    const x = 740 + random() * 335, y = random() * H, r = 8 + random() * 30;
    ellipse(ctx, x, y, r, r * .3, i % 2 ? '#b0c28a0b' : '#12394319');
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 125; i += 1) {
    const x = 725 + random() * 350, y = random() * H;
    const w = 12 + random() * 39, h = 4 + random() * 10;
    ctx.strokeStyle = i % 4 ? '#a5d1aa1c' : '#d6ce9b29';
    ctx.lineWidth = .6 + random() * .65;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.bezierCurveTo(x - w * .3, y - h, x + w * .1, y + h, x + w, y - 2);
    if (i % 3 === 0) {
      ctx.moveTo(x + w * .1, y);
      ctx.quadraticCurveTo(x + w * .3, y + h * 1.7, x + w * .85, y + h);
    }
    ctx.stroke();
  }
  // Fragmented sky reflections are clipped to the water, including the broad glare.
  for (let i = 0; i < 90; i += 1) {
    const y = random() * H, x = 806 + Math.sin(y * .011) * 34 + random() * 92;
    const w = 3 + random() * 25;
    line(ctx, x - w, y, x + w, y - random() * 1.5, i % 5 ? '#b8c5a51a' : '#e6cf933d', .7 + random());
  }
  ctx.restore();

  for (const bank of [left, right]) {
    ctx.beginPath();
    ctx.moveTo(bank[0].x, bank[0].y);
    for (let i = 1; i < bank.length; i += 1) ctx.lineTo(bank[i].x, bank[i].y);
    ctx.strokeStyle = '#203e3c'; ctx.lineWidth = 13; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.strokeStyle = '#84927650'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = '#bfd0a52b'; ctx.lineWidth = 1; ctx.stroke();
    for (let i = 1; i < bank.length; i += 1) {
      const a = bank[i - 1], b = bank[i];
      for (let t = .12; t < 1; t += .14) {
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        ellipse(ctx, x, y, 3 + random() * 6, 2 + random() * 2, '#6f8970', '#263f39', .7);
      }
    }
  }
}

function routeStroke(ctx, route, width, color) {
  ctx.beginPath();
  ctx.moveTo(route[0].x, route[0].y);
  for (let i = 1; i < route.length; i += 1) ctx.lineTo(route[i].x, route[i].y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}

function roadClip(ctx, route, halfWidth) {
  const sides = [[], []];
  for (let i = 0; i < route.length; i += 1) {
    const p = route[i], a = route[Math.max(0, i - 1)], b = route[Math.min(route.length - 1, i + 1)];
    const incoming = Math.atan2(p.y - a.y, p.x - a.x);
    const outgoing = Math.atan2(b.y - p.y, b.x - p.x);
    const angle = i === 0 ? outgoing : i === route.length - 1 ? incoming : incoming + Math.atan2(Math.sin(outgoing - incoming), Math.cos(outgoing - incoming)) * .5;
    const miter = i === 0 || i === route.length - 1 ? halfWidth : halfWidth / Math.cos(angle - incoming);
    const nx = -Math.sin(angle) * miter, ny = Math.cos(angle) * miter;
    sides[0].push({ x: p.x + nx, y: p.y + ny });
    sides[1].push({ x: p.x - nx, y: p.y - ny });
  }
  poly(ctx, sides[0].concat(sides[1].reverse()), null);
  ctx.clip();
}

function road(ctx, route, seed) {
  routeStroke(ctx, route, 133, '#152f303d');
  routeStroke(ctx, route, 119, '#384e43');
  routeStroke(ctx, route, 111, '#8a967763');
  routeStroke(ctx, route, 103, '#53685b');
  const random = rng(seed);
  const stones = ['#71806a', '#647762', '#7a866e', '#586f60', '#858b72', '#6c7e6a', '#5e7467'];
  ctx.save();
  roadClip(ctx, route, 50);
  for (let j = 1; j < route.length; j += 1) {
    const a = route[j - 1], b = route[j], length = Math.hypot(b.x - a.x, b.y - a.y);
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    for (let row = 0; row < 4; row += 1) {
      const y = -48 + row * 24;
      for (let x = -24 + (row % 2) * 17; x < length + 24;) {
        const w = 23 + random() * 28, chip = 1 + random() * 3;
        poly(ctx, [
          { x: x + chip, y: y + 1 }, { x: x + w - 3, y: y + random() * 2 },
          { x: x + w - 1, y: y + 17 + random() * 4 }, { x: x + w - 6, y: y + 23 },
          { x: x + 2, y: y + 22 }, { x, y: y + 7 },
        ], stones[(random() * stones.length) | 0], '#364e45', .9);
        line(ctx, x + chip + 1, y + 2, x + w - 5, y + 1.5, '#c4c29a60', .8);
        if (random() < .24) {
          line(ctx, x + w * .6, y + 2, x + w * .46, y + 9, '#344e456d', .8);
          line(ctx, x + w * .46, y + 9, x + w * .6, y + 14, '#344e456d', .65);
        }
        if (random() < .28) ellipse(ctx, x + w * .5, y + 17, w * .3, 3, '#2b5b4c28');
        if (random() < .12) ellipse(ctx, x + w * .6, y + 12, w * .25, 2.4, '#c2c8a22b');
        x += w + .8;
      }
    }
    // Narrow brass processional joints are inlay, never lane barriers.
    for (let x = 105; x < length - 40; x += 187) {
      line(ctx, x, -48, x, 48, '#b7a16b7d', 1.4);
      for (const y of [-40, 40]) poly(ctx, [{ x: x - 4, y }, { x, y: y - 5 }, { x: x + 4, y }, { x, y: y + 5 }], '#c5b17b9c');
    }
    ctx.restore();
  }
  ctx.restore();
}

const currents=Array.from({length:48},(_,i)=>{
  const y=25+(i*91.7)%1150,x=783+(i*47.3)%246;
  const bank=CAMPS[2];
  const inArena=Math.hypot((x-bank.x)/200,(y-bank.y)/151)<1;
  const onBridge=Math.abs(y-208)<74||Math.abs(y-992)<74;
  const inRock=OBSTACLES.some(o=>Math.hypot((x-o.x)/(o.rx+37),(y-o.y)/(o.ry+24))<1);
  return inArena||onBridge||inRock?null:{x,y,width:9+i%7*3,phase:i*2.39996};
}).filter(Boolean);

export function drawRiverCurrent(ctx,time,onView) {
  ctx.save();ctx.lineCap='round';
  for (const w of currents) {
    if (!onView(w,38)) continue;
    const phase=time*.96+w.phase,y=w.y+Math.sin(phase*.58)*6,drift=Math.sin(phase)*5;
    ctx.globalAlpha=.16+.18*(.5+.5*Math.cos(phase));
    ctx.strokeStyle='#a1ccae';ctx.lineWidth=.85;
    ctx.beginPath();ctx.moveTo(w.x+drift-w.width,y);
    ctx.bezierCurveTo(w.x+drift-w.width*.41,y-3,w.x+drift+w.width*.57,y+2,w.x+drift+w.width,y-1);
    ctx.stroke();
  }
  ctx.restore();
}

function bridge(ctx, x, y, angle) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = '#102f3245'; ctx.fillRect(-204, -48, 408, 106);
  const deck = ctx.createLinearGradient(0, -48, 0, 48);
  deck.addColorStop(0, '#a1a383'); deck.addColorStop(.22, '#7b8a70'); deck.addColorStop(1, '#5b7366');
  ctx.fillStyle = deck; ctx.fillRect(-198, -46, 396, 92);
  for (let i = -192; i < 198; i += 31) {
    line(ctx, i, -44, i - 4, 44, '#3b5549', 1.3);
    line(ctx, i + 2, -42, i - 2, 42, '#c0b98c40', .8);
    line(ctx, i + 4, i % 2 ? -13 : 17, i + 27, i % 2 ? -13 : 17, '#4b6553', .8);
  }
  for (const yy of [-46, 46]) {
    line(ctx, -201, yy, 201, yy, '#344e46', 5);
    line(ctx, -198, yy - 1, 198, yy - 1, '#baab7a', 1.7);
    for (const xx of [-182, -92, 92, 182]) {
      poly(ctx, [{ x: xx - 6, y: yy }, { x: xx, y: yy - 4 }, { x: xx + 6, y: yy }, { x: xx, y: yy + 4 }], '#c1aa70');
      ellipse(ctx,xx,yy+1,9,3,'#c9bb8a35');
    }
  }
  ellipse(ctx, 0, 0, 25, 24, null, '#c1ad7373', 1.3);
  poly(ctx, [{ x: 0, y: -18 }, { x: 13, y: 0 }, { x: 0, y: 18 }, { x: -13, y: 0 }], '#365d5140', '#c2b3808c', 1);
  ctx.restore();
}

function frond(ctx, x, y, r, angle, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.strokeStyle = color; ctx.lineWidth = .8;
  ctx.beginPath(); ctx.moveTo(0, 2); ctx.quadraticCurveTo(-r * .1, -r * .5, r * .3, -r); ctx.stroke();
  for (let i = 1; i < 6; i += 1) {
    const t = i / 6, yy = -r * t, spread = r * .3 * (1 - t * .7);
    ctx.beginPath(); ctx.moveTo(r * .2 * t - spread, yy - r * .16);
    ctx.quadraticCurveTo(r * .1 * t, yy, r * .2 * t + spread, yy - r * .13); ctx.stroke();
  }
  ctx.restore();
}

function vegetation(ctx) {
  const random = rng(9987);
  for (let i = 0; i < 540; i += 1) {
    const x = 35 + random() * (W - 70), y = 35 + random() * (H - 70);
    if (x > 695 && x < 1110) continue;
    let clear = true;
    for (const route of LANES) {
      for (let j = 1; j < route.length; j += 1) {
        const a = route[j - 1], b = route[j], dx = b.x - a.x, dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
        if (Math.hypot(x - a.x - dx * t, y - a.y - dy * t) < 76) clear = false;
      }
    }
    for (const c of CAMPS) if (Math.hypot(x - c.x, y - c.y) < (c.boss ? 200 : 125)) clear = false;
    for (const b of BUSHES) if (((x - b.x) / (b.rx + 14)) ** 2 + ((y - b.y) / (b.ry + 14)) ** 2 < 1) clear = false;
    if (!clear) continue;
    const r = 5 + random() * 10;
    ellipse(ctx, x, y + 1, r * .8, r * .3, '#143e3430');
    frond(ctx, x, y, r, (random() - .5) * 1.9, i % 4 ? '#9aa87850' : '#c6bb805b');
    if (i % 5 === 0) frond(ctx, x + 3, y, r * .8, .9, '#91ac7559');
  }
}

function tree(ctx, x, y, r, seed) {
  const random = rng(seed);
  ellipse(ctx, x + 5, y + 7, r * 1.1, r * .55, '#0b292d6b');
  ctx.strokeStyle = '#3f5140'; ctx.lineWidth = r * .15;
  ctx.beginPath(); ctx.moveTo(x + 2, y + r * .3); ctx.quadraticCurveTo(x - 5, y - r * .4, x + 4, y - r); ctx.stroke();
  for (let k = 0; k < 7; k += 1) {
    const angle = k * 2.4, radius = r * (.25 + random() * .35);
    const xx = x + Math.cos(angle) * radius, yy = y - r * .45 + Math.sin(angle) * radius * .65;
    const rr = r * (.38 + random() * .2);
    ellipse(ctx, xx, yy + 3, rr, rr * .65, '#173d36');
    ellipse(ctx, xx - 2, yy - 2, rr * .94, rr * .61, ['#41664c', '#567954', '#355d48', '#6b855b'][k % 4]);
    for (let j = 0; j < 9; j += 1) {
      const a = random() * TAU, d = Math.sqrt(random());
      ellipse(ctx, xx + Math.cos(a) * rr * d, yy + Math.sin(a) * rr * .48 * d - 2, 1.7 + random() * 3, .9 + random(), '#bdc28b37');
    }
  }
}

const cliffSides=16,halfCliff=cliffSides/2;
export const CLIFFS=OBSTACLES.map(({x,y,rx,ry},index)=>{
  const random=rng(2100+index),rise=Math.min(37,ry*.56);
  const rim=Array.from({length:cliffSides},(_,i)=>{
    const angle=i*TAU/cliffSides;
    return {x:Math.cos(angle)*rx*.98,y:Math.sin(angle)*ry*(.93+random()*.05)};
  });
  const crown=rim.map((p,i)=>({x:p.x,y:p.y*.88-rise+(i%3-1)*3}));
  const silhouette=[crown[0],...rim.slice(0,halfCliff+1),...crown.slice(halfCliff)];
  const top=y+Math.min(...crown.map(p=>p.y));
  return {x,y,rx,ry,rise,rim,crown,silhouette,top};
});

// Depth comes from the front ledge under the unit, not the projected cap.
export function behindCliff({x,y},cliff,reach=40) {
  const dx=x-cliff.x,dy=y-cliff.y;
  if (Math.abs(dx)>cliff.rx+reach||y+10<cliff.top||dy>cliff.ry) return false;
  const {rim}=cliff;
  if (Math.abs(dx)>=rim[0].x) return dy<0;
  for (let i=1;i<=halfCliff;i++) {
    const a=rim[i-1],b=rim[i];
    if (dx>=b.x) return dy<a.y+(b.y-a.y)*(a.x-dx)/(a.x-b.x);
  }
  return false;
}

function rockCluster(ctx, cliff, index) {
  const {x,y,rx,ry,rise,rim,crown,silhouette}=cliff;
  const random=rng(2419+index);
  const masonry=index===3||index===4;
  const stoneTones=['#29414a','#314d50','#3c5959','#425957','#567263','#48665d','#667c68','#607766'];
  ctx.save();ctx.translate(x,y);
  ellipse(ctx,5,8,rx*1.05,ry*1.03,'#102d3463');
  ellipse(ctx,0,0,rx,ry,'#344e4a','#a8b2a278',1.4);
  poly(ctx,silhouette);
  ctx.clip();
  for(let i=0;i<halfCliff;i++) {
    const a=rim[i],b=rim[i+1],u=crown[i],v=crown[i+1];
    const face=stoneTones[i];
    poly(ctx,[u,v,b,a],face,'#203942',1.3);
    if (masonry) {
      for (const t of [.28,.61,.84]) {
        const ay=u.y+(a.y-u.y)*t,by=v.y+(b.y-v.y)*t;
        line(ctx,u.x,ay,v.x,by,'#20373d',2.4);
        line(ctx,u.x,ay-1,v.x,by-1,'#a0ad8878',.9);
      }
    } else {
      // Broken seams and slanted facets indicate bedrock, not another stone platform.
      const f=.28+random()*.44,xx=u.x+(v.x-u.x)*f;
      const edge={x:xx,y:u.y+(v.y-u.y)*f},foot={x:xx,y:a.y+(b.y-a.y)*f};
      const notch={x:xx+(v.x-u.x)*.16,y:edge.y+(foot.y-edge.y)*.54};
      poly(ctx,[u,edge,notch,foot,a],'#132e384a');
      line(ctx,edge.x,edge.y,notch.x,notch.y,'#1f373e',1.4);
      line(ctx,notch.x,notch.y,foot.x,foot.y,'#1f373e',1.4);
      const seamY=foot.y-(foot.y-edge.y)*.29;
      line(ctx,foot.x,seamY,v.x,v.y+(b.y-v.y)*.64,'#abc2a155',1.25);
    }
  }
  const stone=ctx.createLinearGradient(-rx,-ry-rise,rx,ry-rise);
  stone.addColorStop(0,'#a4ae92');stone.addColorStop(.38,'#708a75');stone.addColorStop(1,'#435c58');
  const ridge={x:-rx*.19,y:-rise-ry*.17};
  poly(ctx,crown,stone,'#bbc5a380',1.35);
  poly(ctx,[crown[9],crown[10],crown[11],crown[12],ridge,crown[7]],'#c2be943e');
  poly(ctx,[crown[1],crown[2],crown[3],crown[4],ridge],'#29545545');
  for(const i of [1,3,6,9,13,15]) {
    const p=crown[i],joint={x:.66*p.x+.34*ridge.x,y:.66*p.y+.34*ridge.y+((i%3)-1)*4};
    line(ctx,p.x,p.y,joint.x,joint.y,'#34545091',1.25);
    line(ctx,joint.x,joint.y,ridge.x,ridge.y,'#34545057',.9);
  }
  for (const i of [5,7,9,10,12]) {
    const p=crown[i],q=crown[i+1];
    const inner=(a,b,f)=>({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f});
    const m=inner(p,q,.63),n=inner(m,ridge,.32);
    poly(ctx,[inner(p,q,.2),m,inner(m,n,.64),n,inner(p,ridge,.26)],masonry?'#9ba57943':'#536f467d');
    line(ctx,m.x,m.y,n.x,n.y,'#aeb48268',.9);
  }
  for(let i=0;i<43;i++) {
    const a=random()*TAU,d=.45+random()*.47;
    ellipse(ctx,Math.cos(a)*rx*d,Math.sin(a)*ry*d*.85-rise,1+random()*3.2,.7+random()*1.2,i%3?'#ced19c50':'#2f504771');
  }
  if (index===0||index===7) pavilion(ctx,rx*.06,-rise+ry*.14,.64);
  else if (index===2||index===5) fountain(ctx,0,-rise+7,.66);
  else if (masonry) {
    ctx.translate(0,-rise+10);ctx.scale(.66,.66);gateFragment(ctx,index===3?-.1:.1);
  } else tree(ctx,-rx*.14,-rise+6,Math.min(rx,ry)*.46,2176+index);
  ctx.restore();
}

function pavilion(ctx, x, y, scale) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ellipse(ctx, 8, 16, 57, 23, '#15332f70');
  poly(ctx, [{ x: -47, y: -4 }, { x: 30, y: -11 }, { x: 43, y: 12 }, { x: -41, y: 22 }], '#485c4c', '#a9ad7a', 1.2);
  poly(ctx, [{ x: -36, y: 12 }, { x: -34, y: -39 }, { x: -21, y: -40 }, { x: -22, y: 13 }], '#a0a584', '#465f4f', 1);
  poly(ctx, [{ x: 21, y: 10 }, { x: 21, y: -36 }, { x: 33, y: -35 }, { x: 35, y: 9 }], '#637b5f', '#38574b', 1);
  line(ctx, -27, -33, -27, 6, '#c8bf8d88', 1);
  poly(ctx, [{ x: -57, y: -34 }, { x: -35, y: -41 }, { x: -9, y: -61 }, { x: 15, y: -52 }, { x: 39, y: -37 }, { x: 54, y: -38 }, { x: 42, y: -24 }, { x: -41, y: -21 }], '#42695a', '#a6aa7c', 1.5);
  poly(ctx, [{ x: -57, y: -34 }, { x: -36, y: -37 }, { x: -9, y: -56 }, { x: 8, y: -52 }, { x: -17, y: -30 }], '#819777');
  for (let i = -33; i < 37; i += 9) line(ctx, -8, -54, i, -26, '#bec08c4d', .8);
  line(ctx, -43, -21, 40, -24, '#263f39', 4);
  line(ctx, -42, -23, 40, -26, '#baa66f', 1.3);
  // The missing ridge and exposed rafters distinguish the ruin from an active tower.
  poly(ctx, [{ x: 9, y: -57 }, { x: 24, y: -45 }, { x: 18, y: -40 }, { x: 4, y: -49 }], '#2e4d43');
  line(ctx, 13, -53, 26, -46, '#d1bf86', 1.2);
  ctx.restore();
}

function fountain(ctx, x, y, scale) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ellipse(ctx, 0, 7, 59, 34, '#2c4942', '#b3ab7b', 2);
  ellipse(ctx, 0, 1, 54, 29, '#6f8267', '#c3b884', 1.5);
  const water = ctx.createLinearGradient(0, -26, 0, 25);
  water.addColorStop(0, '#143f49'); water.addColorStop(1, '#5b9f83');
  ellipse(ctx, 0, 0, 43, 22, water, '#283f39', 3);
  ellipse(ctx, -4, 1, 29, 12, null, '#a2c6a277', 1);
  ellipse(ctx, -4, 1, 17, 6, null, '#c2d5ac70', .8);
  poly(ctx, [{ x: -10, y: 0 }, { x: -9, y: -29 }, { x: 7, y: -31 }, { x: 12, y: -2 }], '#839a7a', '#bfd0a277', 1);
  ellipse(ctx, 0, -29, 22, 9, '#a7ac7e', '#d2c48d', 1);
  ellipse(ctx, 0, -31, 16, 5, '#477f6c', '#526d51', 1);
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#afcfb078'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(side * 11, -29); ctx.quadraticCurveTo(side * 27, -23, side * 27, 0); ctx.stroke();
    ellipse(ctx, side * 27, 0, 6, 2, null, '#c3d2a36e', .8);
  }
  ctx.restore();
}

function gateFragment(ctx, tilt) {
  ctx.save(); ctx.rotate(tilt);
  poly(ctx, [{ x: -22, y: 20 }, { x: -23, y: -38 }, { x: -13, y: -49 }, { x: 4, y: -44 }, { x: 7, y: 15 }], '#718a70', '#a8b28a', 1);
  poly(ctx, [{ x: -12, y: -43 }, { x: 4, y: -44 }, { x: 7, y: 15 }, { x: -7, y: 18 }], '#3b6054');
  poly(ctx, [{ x: -29, y: 17 }, { x: 12, y: 14 }, { x: 18, y: 25 }, { x: -29, y: 28 }], '#738b6b', '#b6b78a', 1);
  line(ctx, -18, -32, -15, 7, '#c6b17c', 1.2);
  for (let y = -24; y < 10; y += 12) line(ctx, -22, y, 5, y - 2, '#2d4e43a0', .8);
  poly(ctx, [{ x: -24, y: -38 }, { x: -23, y: -48 }, { x: 4, y: -58 }, { x: 31, y: -51 }, { x: 22, y: -43 }, { x: 9, y: -45 }], '#a4a782', '#c8ba83', 1);
  ctx.restore();
}

function bush(ctx, b, seed) {
  const random = rng(seed);
  ctx.save();
  ellipse(ctx,b.x,b.y,b.rx,b.ry,'#294c37a6','#a2b5797a',1.1);
  ellipse(ctx,b.x,b.y,b.rx*.88,b.ry*.75,'#40633742');
  // Broad reed silhouettes make the exact concealment footprint distinct from low ferns.
  const reeds = [];
  for (let i = 0; i < 84; i += 1) {
    const a = random() * TAU, d = Math.sqrt(random()) * .94;
    reeds.push({ x: b.x + Math.cos(a) * b.rx * d, y: b.y + Math.sin(a) * b.ry * d, h: 9 + random() * 17, bend: (random() - .5) * 13 });
  }
  reeds.sort((a, bb) => a.y - bb.y);
  for (let i = 0; i < reeds.length; i += 1) {
    const p = reeds[i];
    ctx.beginPath(); ctx.moveTo(p.x - 2.7, p.y + 2);
    ctx.quadraticCurveTo(p.x - 4, p.y - p.h * .5, p.x + p.bend, p.y - p.h);
    ctx.quadraticCurveTo(p.x + 3, p.y - p.h * .5, p.x + 2.7, p.y + 2);
    ctx.fillStyle = ['#607e4e', '#74945c', '#456f4b', '#8e9d63', '#3a6348'][i % 5]; ctx.fill();
    if (i % 4 === 0) line(ctx, p.x, p.y, p.x + p.bend * .7, p.y - p.h * .8, '#c5c08469', .7);
    if (i % 9 === 0) {
      line(ctx, p.x + 1, p.y, p.x + 3, p.y - p.h - 3, '#c4b67a', .7);
      ellipse(ctx, p.x + 3, p.y - p.h - 3, 1.3, 3.6, '#c5b383');
    }
  }
  ctx.restore();
}

function plazaInlay(ctx, rx, ry, seed) {
  const random = rng(seed);
  ctx.save(); ellipse(ctx, 0, 0, rx, ry, null); ctx.clip();
  for (let y = -ry; y < ry; y += 25) {
    for (let x = -rx - 30 + (Math.round(y / 25) % 2) * 22; x < rx; x += 44) {
      poly(ctx, [{ x: x + 1, y: y + 1 }, { x: x + 43, y: y + 1 }, { x: x + 42, y: y + 24 }, { x: x + 2, y: y + 24 }], random() < .5 ? '#b2b49417' : '#284e4521', '#2d514147', .8);
      if (random() < .18) line(ctx, x + 24, y + 2, x + 19, y + 11, '#244a4160', .7);
    }
  }
  ellipse(ctx, 0, 0, rx * .9, ry * .9, null, '#c6b7846b', 1);
  ellipse(ctx, 0, 0, rx * .6, ry * .6, null, '#c6b7845c', 1);
  ctx.restore();
}

function campPlaza(ctx, c, index) {
  const r = 108;
  ctx.save(); ctx.translate(c.x, c.y);
  ellipse(ctx, 0, 5, r + 3, r * .72 + 2, '#24433a66');
  ellipse(ctx, 0, 0, r, r * .72, '#70836a', '#344e42', 5);
  ellipse(ctx, 0, -1, r - 9, r * .72 - 8, '#657c63', '#b1ac7c', 1.2);
  plazaInlay(ctx, r - 15, r * .72 - 14, 150 + index);
  const accent = index === 0 ? '#8cb695' : '#b88f68';
  for (let i = 0; i < 8; i += 1) {
    const a = i * TAU / 8, x = Math.cos(a) * (r - 17), y = Math.sin(a) * (r * .72 - 15);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    poly(ctx, [{ x: -6, y: 0 }, { x: 0, y: -4 }, { x: 6, y: 0 }, { x: 0, y: 4 }], accent, '#3b5947', .8);
    ctx.restore();
  }
  // Mineral seals are shallow, leaving the camp's actual fighting space empty.
  ellipse(ctx, 0, 0, 30, 21, '#436e5838', '#b8ac7b6b', 1.4);
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 22, 0); ctx.bezierCurveTo(side * 7, -18, side * 8, 8, 0, 17);
    ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
}

function centralArena(ctx) {
  const {x,y}=CAMPS[2],rx=175,ry=126;
  ctx.save();ctx.translate(x,y);
  const edge=Array.from({length:12},(_,i)=>{
    const a=(i+.5)*TAU/12;
    return {x:Math.cos(a)*rx,y:Math.sin(a)*ry};
  });
  const tier=(scale,down)=>edge.map(p=>({x:p.x*scale,y:p.y*scale+down}));
  const shadow=ctx.createRadialGradient(8,19,78,8,19,207);
  shadow.addColorStop(0,'#0c25366b');shadow.addColorStop(1,'#0c253600');
  ellipse(ctx,8,19,217,158,shadow);
  poly(ctx,tier(1.055,13),'#27474b','#6f86777c',1.15);
  poly(ctx,tier(1.045,6),'#496762','#2c4c48',2);
  for(let i=0;i<edge.length;i++) {
    const a=edge[i],b=edge[(i+1)%edge.length];
    poly(ctx,[a,b,{x:b.x*1.04,y:b.y*1.04+9},{x:a.x*1.04,y:a.y*1.04+9}],i<6?'#314a50':'#617d74','#28494a',1);
  }
  const stone=ctx.createLinearGradient(-rx,-ry,rx,ry);
  stone.addColorStop(0,'#a1a48a');stone.addColorStop(.41,'#767f72');stone.addColorStop(1,'#485d62');
  poly(ctx,edge,stone,'#c2af7c',2.2);
  ctx.save();ctx.clip();
  plazaInlay(ctx,rx,ry,912);
  const tide=ctx.createRadialGradient(0,0,16,0,0,135);
  tide.addColorStop(0,'#26445262');tide.addColorStop(.63,'#395c6960');tide.addColorStop(1,'#2d4d5900');
  ellipse(ctx,0,0,164,115,tide);

  // The compass and four brazen approach markers are flush with the combat floor.
  ctx.save();ctx.scale(1,.74);
  ellipse(ctx,0,0,126,126,null,'#253f4c',5);
  ellipse(ctx,0,0,129,129,null,'#dbc19599',1.4);
  ellipse(ctx,0,0,121,121,null,'#bc9d6a80',1);
  ellipse(ctx,0,0,76,76,'#304d546b','#ccb2828c',1.35);
  ellipse(ctx,0,0,63,63,null,'#243f49',2);
  for(let i=0;i<24;i++) {
    ctx.save();ctx.rotate(i*TAU/24);
    const major=i%6===0;
    line(ctx,0,-117,0,major?-104:-111,major?'#daca9e':'#c3b38c7d',major?2:1);
    if(major) {
      poly(ctx,[{x:0,y:-96},{x:8,y:-66},{x:0,y:-75},{x:-8,y:-66}],'#bda97b','#36565b',1.2);
      poly(ctx,[{x:0,y:-94},{x:0,y:-75},{x:-7,y:-68}],'#686b51');
    }
    ctx.restore();
  }
  for (const a of [-.21,Math.PI-.21]) {
    ctx.beginPath();ctx.arc(0,0,42,a,a+2.35);
    ctx.strokeStyle='#d3bb824f';ctx.lineWidth=1.5;ctx.stroke();
  }
  poly(ctx,[{x:0,y:-29},{x:17,y:0},{x:0,y:29},{x:-17,y:0}],'#6b8c8064','#d2ba877d',1.3);
  ctx.restore();
  ctx.restore();
  for(const side of [-1,1]) {
    ctx.save();ctx.translate(side*(rx-9),0);ctx.scale(side,1);
    poly(ctx,[{x:-18,y:-25},{x:6,y:-20},{x:22,y:-12},{x:22,y:12},{x:6,y:20},{x:-18,y:25}],'#596f67','#384f4d',1.4);
    for(const n of [1,10,19])line(ctx,n,-20+(n/3),n,20-(n/3),'#c4b18494',1.25);
    ctx.restore();
  }
  ctx.restore();
}

function basePlaza(ctx, base, team) {
  ctx.save(); ctx.translate(base.x, base.y); ctx.rotate(-.45);
  ellipse(ctx, 0, 6, 135, 98, '#1636335e');
  const stone = ctx.createLinearGradient(-100, -80, 100, 80);
  stone.addColorStop(0, '#9aa083'); stone.addColorStop(1, '#526d60');
  ellipse(ctx, 0, 0, 128, 92, stone, '#344f43', 5);
  ellipse(ctx, 0, 0, 116, 82, '#67836a', '#c3b582', 1.5);
  plazaInlay(ctx, 110, 76, 43 + team);
  const color = team === 0 ? '#9ac5a1' : '#d1a17b';
  for (let i = 0; i < 8; i += 1) {
    const a = i * TAU / 8;
    ctx.save(); ctx.translate(Math.cos(a) * 117, Math.sin(a) * 82); ctx.rotate(a);
    poly(ctx, [{ x: -5, y: 0 }, { x: 0, y: -8 }, { x: 5, y: 0 }, { x: 0, y: 8 }], color, '#4a6750', .8);
    ctx.restore();
  }
  ellipse(ctx, 0, 0, 72, 51, null, '#b2b88770', 1.4);
  ellipse(ctx, 0, 0, 59, 42, null, '#c3b37c66', 1);
  ctx.restore();
}

function atmosphere(ctx) {
  const sun = ctx.createLinearGradient(0, 0, W, H);
  sun.addColorStop(0, '#f0c77f19'); sun.addColorStop(.4, '#a6bb8305');
  sun.addColorStop(.68, '#163d4800'); sun.addColorStop(1, '#102a4321');
  ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);
  // A restrained edge vignette keeps traversable ground visible in the blue shadows.
  const edge = ctx.createRadialGradient(W * .5, H * .5, 480, W * .5, H * .5, 1100);
  edge.addColorStop(0, '#102c3500'); edge.addColorStop(1, '#0e253725');
  ctx.fillStyle = edge; ctx.fillRect(0, 0, W, H);
}

export function drawTerrain(ctx) {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ground(ctx);
  vegetation(ctx);
  river(ctx);
  road(ctx, LANES[0], 4441);
  road(ctx, LANES[1], 4442);
  // Decks follow the actual processional lane crossings; no decorative false routes.
  bridge(ctx, 900, 208, -.1);
  bridge(ctx, 900, 992, -.1);
  centralArena(ctx);
  campPlaza(ctx, CAMPS[0], 0);
  campPlaza(ctx, CAMPS[1], 1);
  basePlaza(ctx, BASE[0], 0);
  basePlaza(ctx, BASE[1], 1);
  CLIFFS.forEach((cliff,i)=>rockCluster(ctx,cliff,i));
  BUSHES.forEach((b, i) => bush(ctx, b, 3100 + i));
  atmosphere(ctx);
  ctx.restore();
}
