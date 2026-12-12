// Original, local-space figure art. Entity positions always identify their ground contact.
const TAU = Math.PI * 2;
const INK = '#101e25';
const BONE = '#e3d9b8';
const COPPER = '#b58c61';
const TEAMS = [
  { light:'#e0f3d5', bright:'#78cbb6', mid:'#338f8c', dark:'#204f55', cloth:'#21464c' },
  { light:'#ffe4bd', bright:'#e59a79', mid:'#bf665b', dark:'#683e45', cloth:'#542e3d' },
  { light:'#fff0c0', bright:'#cdb782', mid:'#92885b', dark:'#55573e', cloth:'#383f39' },
];
const HERO = [
  { light:'#d5f7ff', mid:'#83c9e6', dark:'#345a79' },
  { light:'#ffe0a1', mid:'#e6a366', dark:'#9c4e3b' },
  { light:'#f0dcff', mid:'#c29ce7', dark:'#68528e' },
  { light:'#c5f4cf', mid:'#79b89c', dark:'#355b56' },
  { light:'#defce7', mid:'#a4dfc5', dark:'#8e526b' },
];
const geometry = new Map();
const motion = new WeakMap();
const figureLayers = new WeakMap();

// Cache only rigid artwork; limbs, weapons and combat cues still use live poses.
function figureLayer(c, art, palette, x, y, w, h) {
  let layers = figureLayers.get(art);
  if (!layers) { layers = new WeakMap(); figureLayers.set(art, layers); }
  let tile = layers.get(palette);
  if (!tile) {
    tile = document.createElement('canvas');
    tile.width = w * 3; tile.height = h * 3;
    const ctx = tile.getContext('2d');
    ctx.setTransform(3, 0, 0, 3, -x * 3, -y * 3);
    ctx.lineJoin = ctx.lineCap = 'round';
    art(ctx, palette);
    layers.set(palette, tile);
  }
  c.drawImage(tile, x, y, w, h);
}

function torso(c, art, faction) {
  figureLayer(c, art, faction, -20, -53, 40, 54);
}

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const teamPaint = team => TEAMS[team] || TEAMS[2];

// Travel in world units per cycle, then reach, foot clearance, body lean and settle depth.
const GAITS = [
  [46, 5.4, 3.3, .10, 1.8], // 凌刃: long, even steps
  [37, 4.5, 2.8, .065, .9], // 绯羽: short steps, bow held close
  [50, 3.1, 1.8, .035, .55], // 星鸢: quiet footing under the robe
  [56, 5.0, 2.4, .08, 2.9], // 墨守: heavy heel strike and recovery
  [40, 6.2, 4.1, .15, 1.4], // 冥月: low, quick sprint
];

function heroGait(a, e, t, reduce) {
  a.reachX=a.reachY=a.clearance=a.liftPhase=a.arm=a.run=a.lean=a.bank=0;
  if (reduce||e.moveHeading===undefined||a.dash) return;
  const age=Math.max(0,t-e.movedAt);
  if (age>=.21) return;
  const [cycle,reach,lift,lean,weight]=GAITS[e.type];
  const u=clamp((age-.026)/.184),settle=4*u*(1-u);
  const strength=(1-u)**2*(.3+.7*clamp((t-e.moveFrom)/.09));
  const theta=e.walk*TAU/cycle,sin=Math.sin(theta),cos=Math.cos(theta);
  const dx=Math.cos(e.moveHeading),dy=Math.sin(e.moveHeading);
  const facing=Math.cos(e.face)<-.05?-1:1;
  a.reachX=dx*facing*reach*sin*strength;
  a.reachY=dy*reach*.62*sin*strength;
  a.clearance=lift*strength;
  a.liftPhase=cos;
  const free=1-Math.max(a.cast,Math.abs(a.swing))*.8;
  a.run=strength*free;
  a.arm=sin*a.run;
  a.lean=dx*lean*a.run;
  a.bank=(e.turnBank??0)*clamp(1-(t-(e.turnAt??-1))/.15)**2*a.run*.16;
  a.cloth+=.12*a.run+.08*a.arm;
  a.bob+=(.75-1.75*Math.abs(cos))*strength+settle*weight;
}

function path(c, data, fill, stroke = INK, width = .85) {
  let p = geometry.get(data);
  if (!p) { p = new Path2D(data); geometry.set(data, p); }
  if (fill) { c.fillStyle = fill; c.fill(p); }
  if (stroke && width) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(p); }
}

function ellipse(c, x, y, rx, ry, fill, stroke, width = 1) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}

function line(c, x1, y1, x2, y2, color, width = 1) {
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}

function shadow(c, rx, ry = rx * .3) {
  ellipse(c, 1, 1.5, rx + 3, ry + 1.5, '#0a15192b');
  ellipse(c, 0, 1, rx, ry, '#07151b70');
  ellipse(c, -1, .5, rx * .68, ry * .65, '#06121640');
}

function jewel(c, x, y, w, h, paint) {
  c.save(); c.translate(x, y); c.scale(w, h);
  path(c, 'M0 -1 L.7 -.25 L.46 .58 L0 1 L-.55 .43 L-.7 -.25 Z', paint.mid, INK, .065);
  path(c, 'M0 -1 L0 .17 L-.7 -.25 Z', paint.light, null);
  path(c, 'M0 -1 L.7 -.25 L0 .17 Z', paint.bright || paint.mid, null);
  path(c, 'M0 .17 L.46 .58 L0 1 L-.55 .43 Z', paint.dark, null);
  path(c, 'M0 .17 L.7 -.25 L.46 .58 L0 1 Z', paint.mid, null);
  path(c, 'M-.7 -.25 L0 .17 L.7 -.25 M0 -.84 L0 .17 L0 .83', null, paint.light, .045);
  c.restore();
}

function glint(c, x, y, size, color) {
  c.save(); c.translate(x, y); c.scale(size, size);
  path(c, 'M0 -1 L.15 -.16 L.8 0 L.15 .16 L0 1 L-.15 .16 L-.8 0 L-.15 -.16 Z', color, null);
  c.restore();
}

function animation(e, t, reduce) {
  let a = motion.get(e);
  if (!a) {
    a = {};
    motion.set(e, a);
  }
  const moving = reduce||e.kind==='hero' ? 0 : clamp(1 - (t - (e.movedAt ?? -10)) / .13);
  a.stride = moving ? Math.sin((e.walk || 0) * (e.boss ? .12 : .24)) * moving : 0;
  a.cloth = reduce ? 0 : Math.sin(t * 3.2 + (e.type || 0)) * .035 + a.stride * .065;
  a.bob = reduce ? 0 : -Math.abs(a.stride) * 1.1 + Math.sin(t * 2.8 + (e.type || 0)) * .28;
  const remaining = Math.max(0, e.attack || 0);
  const progress = 1 - clamp(remaining / (e.rate || .8));
  const simpleAttack=remaining&&e.kind!=='hero';
  a.hit = simpleAttack ? Math.sin(clamp(progress / .65) * Math.PI) : 0;
  a.swing = simpleAttack ? progress < .15 ? -progress / .15 : progress < .4 ? -1 + (progress - .15) * 8 : 1 - (progress - .4) / .6 : 0;
  a.release = 0;
  if (e.swing) {
    a.hit = 0;
    a.swing = -clamp(1 - (e.swing.at - t) / e.swing.lead);
  } else if (e.kind === 'hero' && e.swingAt !== undefined && remaining) {
    const elapsed = Math.max(0, t - e.swingAt);
    a.hit = 1 - clamp(elapsed / .21);
    a.swing = 1 - clamp(elapsed / .29);
    a.release = 1 - clamp(elapsed / .18);
  }
  a.cast = a.draw = a.follow = a.pulse = a.dash = 0;
  a.ultimate = a.ward = false;
  const pose = e.castPose;
  if (pose && !e.swing && !(e.swingAt > pose.from)) {
    const elapsed = pose.release === null ? 0 : t - pose.release;
    const tail = pose.mode === 'dash' ? .23 : pose.index === 2 ? .38 : .27;
    const strength = clamp(1 - elapsed / tail);
    const scale = reduce ? .34 : 1;
    if (pose.release === null) {
      a.cast = .38 + .62 * clamp((t - pose.from) / pose.windup);
      a.draw = a.cast * scale;
    } else if (strength > 0) {
      a.cast = strength;
      a.follow = strength * strength * scale;
      a.pulse = clamp(1 - elapsed / (reduce ? .14 : .20));
      if (pose.mode === 'dash') a.dash = a.follow;
    }
    a.ward = pose.mode === 'ward';
    a.ultimate = pose.index === 2;
  }
  if (reduce) { a.hit *= .3; a.swing *= .28; }
  if (e.kind==='hero') heroGait(a,e,t,reduce);
  return a;
}

function boot(c, x, a, side, paint, large = false) {
  const lift=Math.max(0,side*a.liftPhase)*a.clearance;
  c.save(); c.translate(x+side*a.reachX,side*a.reachY-lift); c.rotate(side*a.reachX*-.022);
  figureLayer(c, large ? heavyBoot : lightBoot, paint, -6, -18, 15, 21);
  c.restore();
}

function heavyBoot(c, paint) {
  path(c, 'M-4.3 -16 L3.5 -16 L4.4 -10 L3.9 -5 L7 -2 L7 1 L-5 1 L-5 -3 L-4 -9 Z', paint.dark);
  path(c, 'M-3 -14 L2.7 -14 L3 -10 L1.8 -5 L-3 -4 Z', paint.mid, null);
  path(c, 'M-3.4 -13 L-.7 -15 L2.8 -13 L2 -9 L-1 -8 L-3.8 -10 Z', paint.light, INK, .5);
  line(c, -3, -2, 5, -2, COPPER, 1);
}

function lightBoot(c, paint) {
  path(c, 'M-2.8 -15 L2.5 -15 L3 -10 L1.7 -5 L4.9 -1 L4.5 1 L-3.5 1 L-4 -2 L-3 -7 Z', '#243744');
  path(c, 'M-2 -11 L2 -11 L1 -5 L-2.6 -3 Z', paint.dark, null);
  path(c, 'M-2.5 -12 L.2 -13 L2.4 -11 L1.1 -8 L-2 -8 Z', paint.mid, INK, .45);
  line(c, -2, -2, 3, -2, COPPER, .75);
}

function head(c, skin = '#dbb6a0') {
  path(c, 'M-4.5 -40 Q0 -44 4.6 -40 L4.5 -34 L1 -30 L-3.6 -33 Z', skin);
  path(c, 'M-4 -39 L-.7 -40 L-.7 -32 L-3.4 -34 Z', '#a27876', null);
  path(c, 'M.4 -39 L3 -38 L4 -35 L1 -34 L2 -36 Z', '#f1d3ad', null);
  line(c, 1, -37, 3.5, -37.2, '#24303d', 1);
  line(c, 2.2, -36.7, 3.1, -36.8, '#f5e8bf', .5);
  line(c, 1.4, -32.9, 3, -33.2, '#805c62', .6);
}

// Fixed local geometry only: the path cache never receives time- or entity-generated keys.
function weaponWake(c, a, length, color, reduce) {
  if (a.release <= 0) return;
  c.save(); c.globalAlpha *= a.release * (reduce ? .25 : .58);
  c.beginPath(); c.moveTo(-2, -5);
  c.bezierCurveTo(-length * .42, -length * .48, -length * .38, -length * .9, 0, -length);
  c.bezierCurveTo(-length * .17, -length * .69, -length * .13, -length * .33, 2, -5);
  c.closePath(); c.fillStyle = color; c.fill();
  line(c, -length * .16, -length * .56, 0, -length, '#f8e6b5', .65);
  c.restore();
}

function castEdge(c, a, color, reversed=false) {
  if (!a.pulse) return;
  c.save(); c.globalAlpha *= a.pulse * .7;
  if (reversed) c.rotate(Math.PI);
  line(c, 0, -6, 0, a.ultimate ? -27 : -19, color, a.ultimate ? 2.2 : 1.3);
  glint(c, 0, a.ultimate ? -27 : -19, 2.8, color);
  c.restore();
}

function arrivalCue(c,p,faction,reduce) {
  if (p<0||p>=1) return;
  const strength=1-p;
  const r=reduce?23:15+p*17;
  c.save();c.globalAlpha*=strength;
  ellipse(c,0,2,r,r*.37,'#78aa9b2e',faction.bright,1.35);
  ellipse(c,0,2,r*.77,r*.26,null,'#e6c78f',.85);
  if (!reduce) {
    const height=47*strength;
    path(c,'M-10 0 L-5 -1 L5 -1 L10 0 L4 1 L-4 1 Z','#e8f2d4',null);
    c.globalAlpha*=.56;
    line(c,-r*.61,-height*.59,-r*.61,1,faction.bright,1.4);
    line(c,r*.4,-height*.77,r*.4,-2,faction.light,1.25);
    line(c,r*.68,-height*.38,r*.68,4,faction.bright,1);
  }
  c.restore();
}

function castCue(c, e, a, faction, reduce) {
  if (!a.cast) return;
  const paint = HERO[e.type];
  c.save(); c.globalAlpha *= .65 * a.cast;
  if (a.dash || e.type === 4) {
    path(c, 'M-17 1 L-10 5 L-4 3 M7 5 L14 3 L18 0', null, paint.light, 1.2);
  } else if (a.ultimate || a.ward) {
    const r = a.ultimate ? 27 : 22;
    ellipse(c, 0, 1, r, r * .31, null, faction.bright, 1);
    ellipse(c, 0, 1, r - 4, r * .23, null, paint.light, .7);
    for (const side of [-1, 1]) glint(c, side * (r - 1), 0, 3, paint.light);
    if (a.ultimate && !reduce) glint(c, 0, -7, 3.5, '#f6dfaf');
  }
  c.restore();
}

function duelist(c, e, a, faction) {
  c.save(); c.translate(-7, -31); c.rotate(a.cloth);
  path(c, 'M-1 -2 Q-10 2 -8 18 L-13 25 L-1 22 L4 11 Z', '#243f54');
  path(c, 'M-1 0 Q-6 9 -6 18 L-9 21 L-3 19 L3 5 Z', '#5d95ac', null);
  path(c, 'M-8 17 L-12 23 L-2 21', null, '#cbb987', .7);
  c.restore();
  boot(c,-5,a,1,HERO[0]);boot(c,5,a,-1,HERO[0]);
  torso(c,duelistTorso,faction);
  c.save(); c.translate(7 + a.follow * 3, -26 - a.draw * 5 - (a.ultimate ? a.follow * 6 : 0));
  c.rotate(-.2 + a.swing * 1.05 - a.draw * .95 + a.follow * (a.ultimate ? -.5 : a.dash ? .64 : 1.36) + a.run*.38 - a.arm*.19);
  path(c, 'M-2 -1 Q-1 6 4 8 L7 4 L3 0 L2 -4 Z', '#c6d7dc');
  ellipse(c, 5, 6, 2.3, 2.5, '#d6b29b', INK, .6);
  c.translate(5, 6); c.rotate(.24);
  weaponWake(c, a, 35, HERO[0].mid, a.swing < .3);
  path(c, 'M-1 4 L1 4 L1 -2 L-1 -2 Z', '#6f5544');
  path(c, 'M-6 -3 L-3 -5 L0 -3 L4 -5 L7 -3 L1 -1 L-1 -1 Z', '#c7b588');
  path(c, 'M-1.8 -4 L-2.8 -23 L0 -34 L3 -23 L1.7 -4 Z', '#c2e9ed');
  path(c, 'M0 -33 L.1 -5 L1.7 -4 L3 -23 Z', '#6496b6', null);
  line(c, -.4, -29, -.4, -8, '#f0fff5', .8);
  jewel(c, 0, -3.4, 1.8, 2.4, faction);
  castEdge(c,a,HERO[0].light);
  c.restore();
}

function duelistTorso(c, faction) {
  path(c, 'M-8 -29 L1 -33 L8 -28 L7 -16 L11 -9 L2 -12 L-2 -8 L-10 -12 L-7 -19 Z', '#4c829a');
  path(c, 'M0 -30 L5 -28 L5 -17 L1 -13 L-2 -17 Z', '#c6dce1');
  path(c, 'M-8 -28 L-4 -28 L-4 -18 L-8 -13 Z', '#263f58', null);
  path(c, 'M-9 -30 L-3 -32 L0 -28 L-5 -24 L-11 -25 Z', '#b3d6df');
  path(c, 'M3 -31 L8 -29 L11 -24 L4 -24 Z', '#6a9ead');
  line(c, -8, -17, 7, -17, '#b9a77e', 2.1);
  path(c, 'M-1 -17 L4 -17 L4 -7 L1 -9 L-1 -6 Z', faction.mid);
  path(c, 'M-6 -23 L-4 -21 L-4 -19 M2 -25 L4 -23 L3 -20', null, '#e6c993', .6);
  line(c, -8, -29, -4, -30, '#f0d7a2', .8);
  head(c);
  path(c, 'M-5 -34 L-6 -41 L-2 -46 L5 -44 L7 -39 L3 -40 L1 -37 L-1 -40 L-4 -35 Z', '#d9e9e7');
  path(c, 'M-3 -43 L2 -45 L5 -42 L0 -42 L-3 -38 Z', '#f7fbef', null);
  path(c, 'M-6 -40 L-9 -36 L-7 -31 L-4 -35 Z', '#82b6cc');
  path(c, 'M-5 -40 L-7 -43 L-5 -44 L-3 -41 Z', '#c0a777', INK, .5);
  line(c, -4.5, -42, -2, -43, '#f0d9a8', .7);
  path(c, 'M-6 -29 Q-10 -20 -5 -17 L-2 -21 L-4 -27 Z', '#abc8ce');
  ellipse(c, -3, -19, 2.4, 2.3, '#cba68f', INK, .6);
}

function archer(c, e, a, faction) {
  c.save(); c.translate(-5, -32); c.rotate(a.cloth * 1.25);
  path(c, 'M0 -1 Q-11 -1 -11 9 L-19 12 L-11 16 L-14 20 L-3 16 L4 4 Z', '#944c3a');
  path(c, 'M-4 2 Q-8 4 -9 8 L-15 10 L-7 12 L-10 16 L-2 11 Z', '#e2a66a', null);
  line(c, -14, 10, -8, 12, '#edc78d', .7);
  c.restore();
  c.save(); c.translate(-6, -26); c.rotate(-.3);
  path(c, 'M-3 2 L-3 -14 L3 -14 L3 2 Z', '#5d4038');
  line(c, -2, -14, -4, -23, BONE, 1);
  line(c, 1, -14, 0, -24, BONE, 1);
  path(c, 'M-4 -23 L-8 -21 L-5 -18 Z M0 -24 L-3 -22 L0 -19 Z', '#bd744e', null);
  c.restore();
  boot(c,-4,a,1,HERO[1]);boot(c,4,a,-1,HERO[1]);
  torso(c,archerTorso,faction);
  const draw = Math.max(0, -a.swing, a.draw, a.follow * (a.dash ? 0 : .25));
  c.save(); c.translate(5 + a.follow * 2, -27 - (a.ultimate ? (a.draw + a.follow) * 4 : 0));
  c.rotate(a.swing * -.18 - (a.ultimate ? (a.draw + a.follow) * .55 : 0) + a.dash * .9 + a.run*.25 + a.arm*.11);
  path(c, 'M-1 -2 L3 -2 L10 1 L10 4 L6 5 L0 2 Z', '#d7ad8c');
  path(c, 'M0 -2 L4 -1 L4 3 L0 2 Z', '#bd8a56');
  ellipse(c, 10, 2, 2, 2.2, '#edc59f', INK, .65);
  if (a.release > 0 || a.pulse > 0 && !a.dash) {
    c.save(); c.globalAlpha *= Math.max(a.release, a.pulse) * .65;
    line(c, 14, 2, 24 + a.pulse * 7, 2, '#f4d798', 1.6);
    glint(c, 18, 2, 3, '#fff2cf'); c.restore();
  }
  c.translate(12, 2); c.rotate(-.08);
  path(c, 'M-1 -21 Q11 -15 8 -5 L5 0 L8 6 Q11 16 -1 22 L2 15 Q7 10 3 2 L1 0 L3 -3 Q7 -12 2 -16 Z', '#c6965c');
  path(c, 'M-1 -21 L3 -19 L1 -15 L-2 -16 Z M-1 22 L3 19 L1 15 L-2 16 Z', '#e9c991');
  const string=-5-draw*8+a.release*2;
  c.beginPath(); c.moveTo(-1, -20); c.lineTo(string, 0); c.lineTo(-1, 21);
  c.strokeStyle = '#eddfb1'; c.lineWidth = .65; c.stroke();
  line(c, string-4, 0, 11, 0, '#e8dbb6', .85);
  path(c, 'M11 0 L7 -2 L8 0 L7 2 Z', '#e6f5df', null);
  c.restore();
  c.save(); c.translate(-draw * 5, -(a.draw + a.follow) * 2);
  path(c, 'M-6 -26 Q-13 -20 -5 -19 L5 -24 L3 -27 L-5 -23 Z', '#cf9c78');
  path(c, 'M-7 -25 L-9 -22 L-5 -20 L-2 -22 Z', '#a8794d');
  line(c, -7, -24, -3, -22, '#edcc9e', .7);
  c.restore();
}

function archerTorso(c, faction) {
  path(c, 'M-6 -29 L2 -32 L7 -28 L5 -19 L8 -12 L2 -14 L-1 -10 L-7 -14 L-6 -21 Z', '#694a42');
  path(c, 'M-3 -28 L2 -29 L5 -24 L3 -18 L-4 -19 Z', '#b8744b');
  path(c, 'M-8 -30 L-4 -32 L0 -29 L-3 -25 L-9 -26 Z', '#e3ac69');
  line(c, -6, -17, 6, -17, '#d7b27c', 2);
  path(c, 'M-2 -17 L2 -17 L3 -10 L0 -12 L-3 -10 Z', faction.mid);
  path(c, 'M-4 -23 L0 -21 L3 -24 M-3 -15 L0 -14 L2 -16', null, '#e7c48e', .65);
  head(c, '#e4bc9c');
  path(c, 'M-5 -34 Q-8 -45 0 -45 Q8 -44 6 -37 L3 -41 L-1 -39 L-5 -34 Z', '#a8543e');
  path(c, 'M-5 -39 Q-8 -31 -4 -29 L-7 -25 L-5 -23 L-2 -29 L-3 -37 Z', '#b76c43');
  path(c, 'M-1 -44 Q3 -51 8 -50 L4 -44 L10 -46 L7 -41 L2 -41 Z', '#eac78b');
  line(c, 1, -43, 6, -48, '#83543f', .6);
  path(c, 'M-5 -34 L4 -35 L3 -31 L-2 -30 Z', '#653b37');
}

function mage(c, e, a, faction, t, reduce) {
  c.save(); c.translate(-5, -33); c.rotate(a.cloth * .9);
  path(c, 'M-2 0 Q-12 6 -12 17 L-16 23 L-6 20 L1 9 Z', '#40344d');
  line(c, -11, 18, -14, 21, '#cfb686', .8);
  c.restore();
  boot(c,-4,a,1,HERO[2]);boot(c,4,a,-1,HERO[2]);
  c.save(); c.translate(-1, -25); c.rotate(a.cloth * .45);
  path(c, 'M-3 -9 Q-7 1 -10 17 L-16 22 L-8 24 L-2 20 L3 23 L12 22 L9 14 L8 -4 Z', '#514467');
  path(c, 'M-1 -3 L4 -3 L5 12 L9 20 L1 18 L-7 22 L-4 11 Z', '#9276b1');
  path(c, 'M-1 -1 L2 -3 L3 13 L0 17 L-2 13 Z', '#e2cfa7');
  path(c, 'M-10 17 L-8 22 L-4 20 M4 19 L9 21', null, '#c4a977', 1);
  path(c, 'M-6 11 L-2 8 M5 8 L8 12 M-9 18 L-6 16', null, '#b59bc0', .55);
  c.restore();
  torso(c,mageTorso,faction);
  c.save(); c.translate(-7, -27); c.rotate(-.1 - a.draw * .8 - a.follow * .56);
  path(c, 'M0 -2 L-5 0 L-8 10 L-3 8 L1 3 Z', '#8e76a9');
  path(c, 'M-7 8 L-9 7 L-11 11 L-6 12 L-3 9 Z', '#d9b7b2');
  if (a.cast) {
    c.globalAlpha *= .55 + a.cast * .45;
    jewel(c, -10, 3, 3, 5, HERO[2]);
  }
  c.restore();
  c.save(); c.translate(6 + a.follow * 3, -27 - a.draw * 4);
  c.rotate(.1 + a.swing * .15 - a.draw * .38 + a.follow * (a.ward ? -.5 : .72) - a.arm*.17);
  path(c, 'M0 -3 L5 -1 L7 7 L3 6 L0 2 Z', '#957aac');
  ellipse(c, 6, 5, 2, 2.6, '#d6b6b1', INK, .65);
  line(c, 9, 10, 9, -21, INK, 3);
  line(c, 8.7, 10, 8.7, -21, '#c1a879', 1.6);
  c.translate(9, -22);
  if (a.release > 0 || a.cast > 0) {
    c.save(); c.globalAlpha *= Math.max(a.release, a.cast) * .6;
    ellipse(c, 0, 0, 12, 5, null, '#e9d39f', .7);
    glint(c, 0, 0, 8, HERO[2].light); c.restore();
    if (a.ultimate) {
      c.save(); c.rotate(.8);
      ellipse(c, 0, 0, 13.5, 4.6, null, HERO[2].light, 1.15);
      c.restore();
    }
  }
  ellipse(c, 0, 0, 7.3, 7.3, null, '#a485b6', 1.3);
  c.save(); c.rotate(reduce ? -.4 : t * .7);
  ellipse(c, 0, 0, 10.5, 3.4, null, '#ddc798', .9);
  jewel(c, 10, 0, 1.6, 2.6, HERO[2]);
  c.restore();
  jewel(c, 0, 0, 4, 6, HERO[2]);
  glint(c, -3, -4, 1.8, '#fff0da');
  c.restore();
}

function mageTorso(c, faction) {
  path(c, 'M-6 -31 L1 -34 L7 -30 L7 -23 L-1 -19 L-8 -25 Z', '#6a5791');
  path(c, 'M-6 -30 L-3 -31 L-1 -24 L-5 -22 Z M3 -31 L6 -29 L5 -24 L2 -23 Z', '#b4a4d0', null);
  line(c, -6, -20, 6, -20, COPPER, 1.8);
  jewel(c, 0, -20, 2.7, 3.3, faction);
  head(c, '#d6b6b1');
  path(c, 'M-5 -35 Q-9 -43 -2 -46 Q6 -47 7 -40 L7 -29 L3 -32 L3 -40 L0 -42 L-3 -37 Z', '#b7a4d0');
  path(c, 'M-5 -41 L-6 -33 L-3 -30 L-4 -38 L0 -42 Z', '#ded1e4', null);
  path(c, 'M-5 -42 L-6 -47 L-2 -44 L0 -49 L2 -44 L6 -47 L5 -41 L0 -43 Z', '#d6bb80');
  jewel(c, 0, -44, 1.8, 2.8, HERO[2]);
  line(c, -5, -42, -2, -44, '#f1dba8', .7);
  path(c, 'M-5 -35 L-7 -32 L-6 -29 L-5 -31 Z', '#d9bf86', null);
}

function sentinel(c, e, a, faction) {
  c.save(); c.translate(0, -32); c.rotate(a.cloth * .4);
  path(c, 'M-10 0 L8 -2 L13 19 L10 27 L0 22 L-10 27 L-14 16 Z', '#263f42');
  path(c, 'M-9 21 L-9 25 L-2 22 M4 24 L9 25 L11 19', null, '#ad9e72', .8);
  c.restore();
  boot(c,-6,a,1,HERO[3],true);boot(c,6,a,-1,HERO[3],true);
  torso(c,sentinelTorso,faction);
  c.save(); c.translate(11 + a.follow * 4, -27 - (a.ultimate ? a.draw * 4 : 0));
  c.rotate(a.swing * .65 - a.draw * .9 + a.follow * (a.ultimate ? 1.48 : a.ward ? -.2 : .4));
  path(c, 'M-1 -1 L4 -1 L6 7 L2 9 L-1 5 Z', '#688e7b');
  ellipse(c, 4, 8, 3, 2.7, '#445e55', INK, .8);
  line(c, 6, 13, 6, -16, INK, 4);
  line(c, 5.5, 13, 5.5, -16, '#b39c72', 2.3);
  weaponWake(c, a, 28, HERO[3].mid, a.swing < .3);
  path(c, 'M-3 -20 L3 -24 L13 -21 L15 -14 L9 -11 L-1 -14 Z', '#608c7b');
  path(c, 'M-3 -20 L3 -24 L13 -21 L7 -18 Z', '#b7c6a0');
  path(c, 'M7 -18 L13 -21 L15 -14 L9 -11 Z', '#355a55');
  jewel(c, 7, -17, 2.4, 3.1, faction);
  if (a.pulse&&a.ultimate) {
    c.save();c.globalAlpha *= a.pulse * .8;
    path(c, 'M-5 -22 L3 -27 L15 -24 L18 -13', null, '#f9e5b0', 1.4);
    c.restore();
  }
  c.restore();
  c.save(); c.translate(-10 + a.follow * (a.ultimate ? 3 : 9), -24 - (a.ward ? a.follow * 5 : 0));
  c.rotate(-.12 - a.follow * (a.ward ? .24 : .77) + a.arm*.12);
  path(c, 'M-9 -9 L0 -13 L9 -8 L8 8 L0 17 L-8 9 Z', '#9e8c64', INK, 1.2);
  path(c, 'M-6 -7 L0 -10 L6 -7 L5 7 L0 12 L-5 7 Z', '#345e59');
  path(c, 'M0 -10 L0 12 L-5 7 L-6 -7 Z', '#578c78', null);
  path(c, 'M0 -6 L4 0 L0 7 L-4 0 Z', faction.mid);
  path(c, 'M0 -6 L0 0 L-4 0 Z', faction.light, null);
  if (a.pulse&&a.ward) {
    c.save();c.globalAlpha *= a.pulse * .78;
    path(c, 'M-11 -10 L0 -16 L11 -9 L10 9 L0 20 L-10 10 Z', null, '#f9e5b0', 1.25);
    c.restore();
  }
  line(c, -5, -7, -4, 5, '#b6c4a1', .8);
  path(c, 'M-4 -2 L-2 -3 L-2 1 M2 -3 L4 -2 L3 2 M-2 8 L0 9 L2 7', null, '#d7c68f', .55);
  line(c, -7, -6, -6, 4, '#f0d9a5', .8);
  c.restore();
}

function sentinelTorso(c, faction) {
  path(c, 'M-11 -31 L-3 -35 L8 -33 L12 -25 L8 -14 L-8 -14 L-12 -23 Z', '#426b62');
  path(c, 'M-7 -29 L0 -33 L7 -29 L6 -21 L0 -17 L-7 -22 Z', '#83ac8d');
  path(c, 'M0 -32 L0 -18 L6 -21 L7 -29 Z', '#4f8474', null);
  path(c, 'M-10 -18 L0 -16 L10 -18 L9 -12 L1 -10 L-10 -12 Z', '#ae9670');
  path(c, 'M-3 -14 L3 -14 L5 -5 L0 -8 L-5 -5 Z', faction.mid);
  jewel(c, 0, -26, 3.2, 4.2, faction);
  path(c, 'M-13 -34 L-6 -35 L-4 -28 L-12 -24 L-17 -28 Z', '#7ba18b');
  path(c, 'M8 -35 L13 -34 L17 -27 L10 -25 L5 -30 Z', '#5e8b79');
  path(c, 'M-15 -31 L-7 -32 M8 -32 L13 -30', null, '#b6c7a0', 1.3);
  path(c, 'M-6 -26 L-3 -25 L-3 -22 M3 -26 L5 -25 L4 -22 M-5 -15 L-2 -14 M4 -14 L7 -15', null, '#d0bc89', .65);
  path(c, 'M-6 -34 L-7 -42 L-3 -47 L4 -47 L8 -42 L6 -34 L1 -31 Z', '#3d625e');
  path(c, 'M-6 -42 L-9 -46 L-8 -39 L-5 -36 M6 -43 L10 -46 L9 -39 L6 -36', '#b09a70');
  path(c, 'M-4 -42 L0 -45 L4 -42 L4 -35 L0 -32 L-4 -35 Z', '#749988');
  path(c, 'M-5 -39 L5 -39 L4 -36 L-4 -36 Z', '#142f34');
  line(c, -3.6, -38, -1, -37.8, '#c6ffe4', 1);
  line(c, 1.1, -37.8, 3.8, -38, '#c6ffe4', 1);
  line(c, 0, -43, 0, -34, '#bfaa7d', 1.1);
}

function assassin(c, e, a, faction) {
  c.save(); c.translate(-4, -33); c.rotate(a.cloth * 1.6);
  path(c, 'M0 -1 Q-10 4 -11 14 L-20 18 L-12 20 L-5 15 L1 7 Z', '#79485b');
  path(c, 'M-1 2 Q-13 9 -18 8 L-25 11 L-17 12 L-7 10 L2 4 Z', '#bc8992');
  path(c, 'M-17 9 L-23 11 M-15 16 L-19 18', null, '#e3c1a0', .6);
  c.restore();
  boot(c,-3.5,a,1,HERO[4]);boot(c,4.5,a,-1,HERO[4]);
  torso(c,assassinTorso,faction);
  c.save(); c.translate(-9, -17 - a.follow * 3);
  c.rotate(-.75 - a.swing * .7 + a.follow * (a.ultimate ? 2.4 : a.dash ? .86 : 1.16) - a.run*.33 + a.arm*.23);
  ellipse(c, 0, 0, 2.1, 2.4, '#d4b2ac', INK, .65);
  line(c, -3, 0, 3, 0, '#b9a981', 1.8);
  weaponWake(c, a, 22, HERO[4].mid, a.swing < .3);
  path(c, 'M-1 1 Q-8 12 -2 21 L2 16 L2 4 Z', '#b7e1cd');
  path(c, 'M-1 2 Q-5 12 -2 20 L0 13 Z', '#efffe5', null);
  castEdge(c,a,HERO[4].light,true);
  c.restore();
  c.save(); c.translate(6 + a.follow * 4, -27); c.rotate(.45 + a.swing * .9 + a.follow * (a.ultimate ? -1.95 : a.dash ? .6 : 1.25) + a.run*.47 - a.arm*.23);
  path(c, 'M-2 -2 L2 -2 L5 4 L3 8 L0 5 Z', '#af8090');
  ellipse(c, 4, 6, 2.2, 2.5, '#d4b2ac', INK, .65);
  c.translate(4, 6);
  line(c, -4, -1, 3, -1, '#b9a981', 1.8);
  weaponWake(c, a, 25, HERO[4].mid, a.swing < .3);
  path(c, 'M-1 -2 L-2 -16 L1 -23 Q7 -15 2 -3 Z', '#c0ecd6');
  path(c, 'M1 -22 L0 -3 L2 -3 Q6 -15 1 -22 Z', '#72aaa2', null);
  line(c, -.6, -16, -.4, -5, '#f1ffe6', .8);
  castEdge(c,a,HERO[4].light);
  c.restore();
}

function assassinTorso(c, faction) {
  path(c, 'M-6 -28 L2 -32 L7 -27 L4 -18 L8 -10 L2 -13 L-3 -8 L-8 -11 L-5 -19 Z', '#3d3449');
  path(c, 'M-5 -28 L-1 -30 L3 -27 L1 -22 L-5 -20 Z', '#b47a8a');
  path(c, 'M2 -28 L6 -26 L4 -19 L1 -20 Z', '#748a87');
  line(c, -5, -17, 6, -17, '#b6a484', 1.6);
  path(c, 'M1 -17 L4 -17 L7 -8 L3 -10 Z', faction.mid);
  path(c, 'M-3 -24 L0 -22 L2 -25 M-2 -14 L0 -13 L2 -15', null, '#dfbea2', .6);
  head(c, '#d8b2b1');
  path(c, 'M-5 -34 Q-9 -42 -3 -45 Q4 -48 7 -40 L3 -42 L0 -38 L-2 -34 L-4 -31 Z', '#b87b91');
  path(c, 'M-4 -42 L0 -45 L4 -43 L-1 -40 L-4 -35 Z', '#dbabc0', null);
  path(c, 'M-3 -43 L0 -44 L1 -42 L-2 -40 Z', '#c8aa7c', INK, .4);
  path(c, 'M-5 -35 L4 -35 L3 -31 L-1 -30 Z', '#39494c');
  line(c, -4, -35, 3.4, -35.7, '#b6d8c8', .8);
  path(c, 'M-6 -28 L-10 -23 L-11 -17 L-7 -17 L-4 -23 Z', '#a67788');
}

function championAura(c, e, t, reduce, faction, front) {
  if (e.recall && !front) {
    c.save();
    const spin = reduce ? 0 : t * .7;
    ellipse(c, 0, 0, 25, 9, '#88d5c610', faction.mid, 1.1);
    ellipse(c, 0, 0, 20, 6.7, null, faction.light, .6);
    for (let i = 0; i < 4; i++) {
      const a = spin + i * TAU / 4;
      const x = Math.cos(a) * 23, y = Math.sin(a) * 7;
      jewel(c, x, y - (reduce ? 6 : 6 + Math.sin(t * 3 + i) * 3), 2.3, 4.2, faction);
    }
    c.restore();
  }
  if (e.shield > 0) {
    c.save(); c.globalAlpha *= front ? .47 : .24;
    c.beginPath();
    c.ellipse(0, -24, 21, 30, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
    c.strokeStyle = faction.light; c.lineWidth = front ? 1 : 2; c.stroke();
    if (front) {
      path(c, 'M-12 -33 L-6 -38 L0 -34 L0 -26 L-6 -22 L-12 -26 Z M0 -34 L6 -38 L12 -33 L12 -26 L6 -22 L0 -26', null, faction.bright, .65);
      glint(c, 17, -37, 2.4, faction.light);
    }
    c.restore();
  }
}

function championBody(c,e,a,faction,time,reduce) {
  if (e.type===0) duelist(c,e,a,faction);
  else if (e.type===1) archer(c,e,a,faction);
  else if (e.type===2) mage(c,e,a,faction,time,reduce);
  else if (e.type===3) sentinel(c,e,a,faction);
  else assassin(c,e,a,faction);
}

const fallenPose={hit:0,cast:0,swing:0,cloth:0,release:0,draw:0,follow:0,pulse:0,dash:0,ultimate:false,ward:false,reachX:0,reachY:0,liftPhase:0,clearance:0,arm:0,run:0};
function fallenChampion(c,f,p,faction,reduce) {
  const fade=1-clamp((p-.34)/.66);
  c.globalAlpha*=fade;
  if (reduce) {
    ellipse(c,0,2,18,6,'#122728a8',faction.mid,1);
    path(c,'M-8 -1 L-2 -7 L0 -2 L-3 1 Z M1 3 L4 -1 L8 2 L2 7 Z',faction.light,INK,.8);
    return;
  }
  const t=clamp(p*2),fall=t*t;
  const side=Math.cos(f.angle??f.face)>=0?1:-1;
  shadow(c,15+9*fall,5);
  c.save();c.translate(side*fall*5,3*fall);c.rotate(side*fall*1.38);
  c.scale(Math.cos(f.face)<-.05?-1:1,1-.29*fall);
  championBody(c,f,fallenPose,faction,0,true);
  c.restore();
  if (p>.26) {
    c.globalAlpha*=clamp((p-.26)*4)*.75;
    glint(c,-4,-5-13*p,4.5,faction.light);
    glint(c,7,-7-26*p,3.1,'#e7c18b');
    glint(c,15*side,-3-18*p,2.6,faction.bright);
  }
}

export function drawChampion(c, e, gameTime, reduceMotion = false) {
  if (e.hp <= 0) return;
  const type=e.type;
  const faction = teamPaint(e.team);
  const a = animation(e, gameTime, reduceMotion);
  c.save(); c.translate(e.x, e.y); c.lineJoin = 'round'; c.lineCap = 'round';
  shadow(c, type === 3 ? 18 : 14, type === 3 ? 6.5 : 5);
  const entry=(gameTime-(e.arrivedAt??-1))/.58;
  arrivalCue(c,entry,faction,reduceMotion);
  castCue(c, e, a, faction, reduceMotion);
  championAura(c, e, gameTime, reduceMotion, faction, false);
  // The small heraldic ground notch identifies allegiance without recoloring the hero.
  path(c, 'M-5 3 L0 5 L5 3 L0 8 Z', faction.dark, null);
  line(c, -4, 3.4, 0, 5.2, faction.bright, 1);
  const recoil=e.flash>0&&!reduceMotion?Math.sin(clamp(1-e.flash/.20)*Math.PI)*4.6:0;
  const face=a.draw ? e.castPose.face : e.face||0;
  const away=e.hurtAngle||0,step=Math.cos(face),lift=!reduceMotion&&entry>=0&&entry<.24?6*(1-entry/.24)**2:0;
  c.translate(step*(a.hit*2.8+a.follow*2-a.draw*1.5)+Math.cos(away)*recoil,a.bob+Math.sin(away)*recoil*.55-lift+a.dash*4);
  c.rotate(a.lean+a.bank+Math.cos(away)*recoil*.016);
  c.scale(step<-.05?-1:1,1);
  c.rotate(reduceMotion?0:-a.hit*.025+a.dash*.24);
  championBody(c,e,a,faction,gameTime,reduceMotion);
  if (e.flash > 0) {
    c.globalAlpha *= clamp(e.flash * 2.4, 0, .5);
    path(c, 'M-7 -32 L0 -36 L8 -29 L6 -14 L-6 -13 Z', '#fff0db', null);
    glint(c, 5, -26, 6, '#fff9da');
  }
  c.restore();
  if (e.shield > 0) {
    c.save(); c.translate(e.x, e.y);
    championAura(c, e, gameTime, reduceMotion, faction, true);
    c.restore();
  }
}

function siegeMinion(c, a, faction) {
  shadow(c, 17, 6);
  path(c, 'M-15 -12 L-11 -21 L8 -23 L17 -15 L12 -4 L-10 -4 Z', '#344b4b');
  path(c, 'M-11 -21 L2 -25 L13 -21 L8 -14 L-6 -13 Z', '#61756b');
  path(c, 'M-11 -13 L-4 -11 L-4 -3 L-12 -4 Z M7 -12 L14 -15 L12 -5 L6 -3 Z', faction.dark);
  ellipse(c, -10, -3, 4, 5, '#293738', INK, 1);
  ellipse(c, 10, -3, 4, 5, '#293738', INK, 1);
  ellipse(c, -10, -3, 2, 2.7, '#b59c70', INK, .6);
  ellipse(c, 10, -3, 2, 2.7, '#b59c70', INK, .6);
  path(c, 'M-7 -18 L-6 -27 L2 -31 L8 -26 L7 -19 L0 -15 Z', faction.mid);
  path(c, 'M-6 -27 L2 -31 L8 -26 L0 -23 Z', faction.light);
  jewel(c, 0, -23, 3.1, 4.4, faction);
  c.save(); c.translate(7 - a.hit * 2, -23); c.rotate(-.25 - a.cast * .2);
  path(c, 'M-2 -4 L13 -4 L16 -1 L16 4 L0 5 L-3 1 Z', '#8c977a');
  path(c, 'M1 -3 L13 -3 L13 0 L1 1 Z', '#c4ba91', null);
  ellipse(c, 15, 0, 2.2, 4.1, faction.dark, COPPER, .8);
  ellipse(c, 15, 0, 1, 2.6, faction.light);
  c.restore();
  path(c, 'M-12 -26 L-12 -9 L-19 -12 L-20 -23 Z', faction.cloth);
  line(c, -12, -27, -12, -8, COPPER, 1.2);
}

export function drawMinion(c, e, gameTime, reduceMotion = false) {
  if (e.hp <= 0) return;
  const faction = teamPaint(e.team);
  const a = animation(e, gameTime, reduceMotion);
  c.save(); c.translate(e.x, e.y); c.lineCap = 'round'; c.lineJoin = 'round';
  c.scale(Math.cos(e.face || 0) < -.05 ? -1 : 1, 1);
  if (e.vanguard) {
    shadow(c,21,7);
    path(c,'M-22 -10 L-15 -22 L-6 -19 L14 -20 L22 -11 L16 -2 L-17 -2 Z',faction.dark,INK,1.4);
    path(c,'M-20 -11 L-13 -14 L14 -14 L20 -11 L13 -4 L-15 -4 Z','#607169','#c4aa78',1);
    ellipse(c,-13,-5,4,5,'#263943',COPPER,1);
    ellipse(c,13,-5,4,5,'#263943',COPPER,1);
    path(c,'M-17 -15 L-14 -28 L-7 -34 L-4 -20 L5 -22 L10 -34 L15 -28 L16 -15 L1 -9 Z',faction.mid,INK,1.25);
    path(c,'M-16 -16 L-13 -26 L-8 -31 L-7 -21 L-12 -17 Z M7 -23 L10 -31 L13 -27 L14 -18 L10 -17 Z',faction.bright);
    c.save();c.translate(-a.hit*3,-24);
    jewel(c,0,-3,8,15,{...faction,light:'#fff0bf',mid:'#d0a36c'});
    c.restore();
    path(c,'M-8 -15 L0 -10 L8 -15 L7 -11 L0 -6 L-7 -11 Z','#e5c484','#2b4042',.8);
  } else if (e.siege) {
    siegeMinion(c, a, faction);
  } else {
    shadow(c, 10, 3.7);
    c.translate(0, a.bob * .65);
    path(c, 'M-6 -21 L5 -22 L8 -7 L2 -8 L-4 -5 L-9 -8 Z', faction.cloth);
    c.save(); c.translate(-3.6, a.stride * 1.6);
    path(c, 'M-2 -10 L2 -10 L2 -2 L4 0 L-3 0 Z', '#66766d');
    c.restore();
    c.save(); c.translate(3.6, -a.stride * 1.6);
    path(c, 'M-2 -10 L2 -10 L2 -2 L4 0 L-3 0 Z', '#66766d');
    c.restore();
    path(c, 'M-6 -19 L0 -23 L6 -19 L5 -10 L0 -8 L-6 -11 Z', faction.mid);
    path(c, 'M-5 -19 L0 -21 L4 -19 L2 -14 L-4 -14 Z', '#9ba793');
    line(c, -5, -11, 5, -11, COPPER, 1.5);
    path(c, 'M-6 -23 L-5 -29 L0 -32 L6 -28 L5 -22 L0 -19 Z', '#819a8c');
    path(c, 'M0 -31 L5 -28 L5 -23 L0 -21 Z', '#4d6965', null);
    path(c, 'M-5 -26 L5 -26 L4 -23 L-4 -23 Z', '#1e353b');
    line(c, -3, -24.7, 2.8, -24.7, faction.light, .9);
    path(c, 'M-1 -30 L-2 -35 L2 -33 L2 -29 Z', faction.mid);
    if (e.ranged) {
      path(c, 'M-6 -19 L-9 -16 L-7 -11 L-3 -14 Z', '#99aa94');
      c.save(); c.translate(7, -17); c.rotate(-.12 - a.hit * .4);
      line(c, 0, 11, 0, -14, INK, 3);
      line(c, -.3, 11, -.3, -14, COPPER, 1.5);
      path(c, 'M-4 -14 L0 -19 L4 -14 L2 -9 L-2 -9 Z', faction.mid);
      jewel(c, 0, -14, 2.8, 4.4, faction);
      ellipse(c, -1, 0, 2.1, 2.2, '#9ba793', INK, .6);
      c.restore();
    } else {
      path(c, 'M-9 -20 L-3 -21 L-2 -10 L-7 -6 L-11 -11 Z', '#a99770');
      path(c, 'M-8 -18 L-5 -19 L-5 -11 L-7 -9 L-9 -12 Z', faction.dark);
      line(c, -7, -17, -7, -11, faction.bright, .8);
      c.save(); c.translate(7, -15); c.rotate(.3 + a.swing * .8);
      ellipse(c, 0, 1, 2.1, 2.4, '#95a48f', INK, .6);
      line(c, -3, -2, 3, -2, COPPER, 1.6);
      path(c, 'M-1 -3 L-1.8 -15 L0 -20 L2 -15 L1 -3 Z', '#ccd7c1');
      path(c, 'M0 -19 L0 -3 L1 -3 L2 -15 Z', '#688d90', null);
      c.restore();
    }
  }
  if (e.flash > 0) {
    c.globalAlpha *= clamp(e.flash * 2, 0, .45);
    glint(c, 0, e.siege ? -21 : -17, 9, '#fff3d2');
  }
  c.restore();
}

function beastLeg(c, x, y, step, large) {
  c.save(); c.translate(x, y + step); c.scale(large ? 1.3 : 1, large ? 1.3 : 1);
  path(c, 'M-4 -12 L3 -11 L4 -5 L1 -1 L3 1 L-6 1 L-7 -2 L-4 -5 Z', '#364d4d');
  path(c, 'M-4 -9 L0 -8 L-1 -3 L-5 -1 Z', '#648078', null);
  path(c, 'M-6 -1 L-5 2 L-2 1 L-1 -1 L1 1 L3 0', null, '#cbbd91', 1.2);
  c.restore();
}

export function drawMonster(c, e, gameTime, reduceMotion = false) {
  if (e.hp <= 0) return;
  const a = animation(e, gameTime, reduceMotion);
  const boss = !!e.boss;
  c.save(); c.translate(e.x, e.y); c.lineJoin = 'round'; c.lineCap = 'round';
  shadow(c, boss ? 35 : 23, boss ? 11 : 7);
  c.scale(Math.cos(e.face || 0) < -.05 ? -1 : 1, 1);
  if (boss) c.scale(1.32, 1.32);
  c.translate(a.hit * 2, a.bob * .65);
  path(c, 'M-17 -24 Q-31 -30 -33 -17 Q-31 -20 -27 -17 L-22 -11 L-17 -16 Z', '#476662');
  path(c, 'M-31 -21 L-35 -24 L-34 -17 L-29 -14 Z', '#9a9b78');
  beastLeg(c, -12, -1, a.stride * 2, false);
  beastLeg(c, 12, -2, -a.stride * 2, false);
  path(c, 'M-22 -19 Q-23 -37 -7 -39 Q10 -42 22 -28 L20 -12 L8 -7 L-10 -9 Z', '#3a5554', INK, 1.1);
  path(c, 'M-22 -24 Q-20 -37 -6 -39 L-8 -26 L-16 -17 Z', '#637c6d');
  path(c, 'M-6 -39 L8 -37 L16 -29 L5 -22 L-8 -26 Z', '#77917b');
  path(c, 'M-8 -26 L5 -22 L3 -9 L-10 -10 L-16 -17 Z', '#4a6c62');
  path(c, 'M5 -22 L16 -29 L22 -25 L20 -13 L3 -9 Z', '#2d494a');
  path(c, 'M-19 -24 L-10 -21 L-8 -26 M-10 -21 L-10 -12 M4 -32 L5 -22 L14 -18', null, '#a2ac85', .85);
  jewel(c, -9, -38, 5, boss ? 13 : 9, TEAMS[0]);
  jewel(c, 1, -40, boss ? 6 : 4.5, boss ? 18 : 11, TEAMS[0]);
  jewel(c, 10, -33, 4.5, boss ? 12 : 8, TEAMS[0]);
  path(c, 'M13 -27 L22 -30 L30 -24 L32 -16 L27 -10 L17 -13 L12 -19 Z', '#63786b');
  path(c, 'M22 -29 L29 -24 L27 -19 L19 -20 Z', '#91a088', null);
  path(c, 'M16 -27 L14 -36 L8 -40 L8 -45 L13 -42 L17 -36 L18 -45 L22 -49 L22 -43 L20 -35 L22 -29 Z', '#c1b68c');
  path(c, 'M26 -27 L28 -35 L34 -39 L35 -44 L30 -42 L25 -36 L24 -28 Z', '#a79e7b');
  path(c, 'M25 -22 L31 -21 L29 -18 L24 -18 Z', '#172f32');
  line(c, 25, -20.4, 29, -20.6, boss ? '#ffd58b' : '#d9efb0', 1.3);
  path(c, 'M29 -15 L34 -14 L32 -10 L28 -11 Z', '#293e40');
  path(c, 'M20 -14 L22 -7 L26 -9 L25 -15 Z', '#c9c4a3');
  beastLeg(c, -13, 1, -a.stride * 2, boss);
  beastLeg(c, 12, 2, a.stride * 2, boss);
  if (boss) {
    path(c, 'M-22 -19 L-27 -13 L-20 -15 L-23 -9 L-16 -12 Z', '#a79973');
    path(c, 'M-8 -31 L0 -34 L8 -30 L7 -22 L0 -18 L-8 -23 Z', '#8b805e');
    jewel(c, 0, -27, 5.2, 7.1, TEAMS[2]);
    line(c, -6, -29, 0, -31, '#dbca94', 1);
  }
  if (e.flash > 0) {
    c.globalAlpha *= clamp(e.flash * 2.5, 0, .5);
    glint(c, 10, -25, 12, '#fff4c9');
  }
  c.restore();
}

function stoneBase(c, large, faction) {
  const scale = large ? 1.35 : 1;
  c.save(); c.scale(scale, scale);
  shadow(c, 28, 10);
  path(c, 'M-26 -7 L-18 -17 L12 -20 L27 -9 L27 -3 L10 7 L-16 5 L-26 0 Z', '#354849', INK, 1.1);
  path(c, 'M-26 -7 L-11 -15 L13 -17 L27 -9 L10 0 L-15 -1 Z', '#65756a');
  path(c, 'M-26 -7 L-15 -1 L-16 5 L-26 0 Z', '#4a5e57', null);
  path(c, 'M10 0 L27 -9 L27 -3 L10 7 Z', '#253f42', null);
  path(c, 'M-17 -8 L-8 -14 L9 -15 L18 -8 L8 -2 L-9 -3 Z', '#8c9279');
  line(c, -20, -6, -13, -3, '#adab86', .9);
  line(c, 12, 2, 22, -3, faction.dark, 1.6);
  c.restore();
}

function ruinedStructure(c, core, faction) {
  stoneBase(c, core, faction);
  path(c, 'M-14 -12 L-12 -29 L-7 -24 L-2 -31 L3 -22 L9 -24 L12 -12 L2 -6 Z', '#4c625a', INK, 1.1);
  path(c, 'M-12 -29 L-7 -24 L-2 -31 L3 -22 L-2 -16 L-10 -19 Z', '#798371');
  path(c, 'M-25 -5 L-29 -13 L-23 -17 L-17 -10 L-18 -4 Z M17 -6 L19 -17 L27 -15 L30 -8 L23 -2 Z', '#68796a');
  path(c, 'M-5 -11 L-7 -17 L-1 -20 L5 -16 L4 -10 Z', faction.dark);
  path(c, 'M-6 -17 L-1 -20 L3 -16 L-1 -14 Z', faction.mid, null);
  line(c, -9, -24, -5, -19, '#b0a989', .7);
}

function tower(c, e, t, faction) {
  stoneBase(c, false, faction);
  path(c, 'M-14 -17 L-12 -52 L-8 -61 L8 -61 L13 -50 L15 -18 L5 -11 L-6 -11 Z', '#3b5955', INK, 1.15);
  path(c, 'M-12 -51 L-7 -58 L-3 -53 L-4 -17 L-10 -14 Z', '#7d8c75');
  path(c, 'M-3 -54 L5 -57 L9 -50 L10 -18 L2 -13 L-4 -17 Z', '#57766a');
  path(c, 'M10 -49 L13 -47 L15 -18 L10 -15 Z', '#29464a', null);
  path(c, 'M-20 -15 L-17 -39 L-12 -43 L-10 -18 L-14 -12 Z M12 -43 L18 -38 L21 -15 L15 -11 L11 -18 Z', '#526c5e');
  path(c, 'M-17 -37 L-14 -40 L-13 -19 L-17 -16 Z M15 -36 L17 -34 L19 -17 L16 -15 Z', '#8c9274', null);
  path(c, 'M-13 -25 L-3 -21 L12 -26 L13 -21 L-3 -16 L-13 -20 Z', '#b19666');
  path(c, 'M-16 -54 L-17 -61 L-10 -67 L11 -67 L18 -60 L16 -53 L4 -48 L-6 -48 Z', '#9b936f');
  path(c, 'M-17 -61 L-8 -66 L11 -67 L18 -60 L5 -55 L-6 -56 Z', '#beb28a');
  path(c, 'M-16 -54 L-6 -50 L5 -49 L16 -54 L16 -58 L5 -53 L-6 -54 L-16 -58 Z', '#4f6e61');
  path(c, 'M-13 -60 L-15 -72 L-11 -76 L-8 -64 M11 -64 L14 -75 L18 -71 L16 -60', '#668575', INK, .9);
  jewel(c, 1, -64, 8, 14, faction);
  path(c, 'M-7 -54 L-5 -62 L-2 -58 L0 -52 L4 -53 L8 -60 L10 -59 L8 -52 L1 -49 Z', '#ad976c');
  jewel(c, 0, -35, 3.8, 6, faction);
  line(c, -7, -47, -7, -32, '#b3b18b', .7);
  line(c, 5, -44, 5, -39, '#87a88c', .7);
  if (e.charge) {
    ellipse(c, 1, -64, 13, 16, null, faction.bright, 1.4);
    glint(c, 1, -65, 10, faction.light);
  }
  if (e.attack > 0) {
    c.save(); c.globalAlpha *= .65 * clamp(e.attack / (e.rate || 1));
    ellipse(c, 1, -64, 11, 14, faction.bright);
    glint(c, 1, -65, 12, faction.light);
    c.restore();
  } else {
    glint(c, -1, -69, 2.2, faction.light);
  }
  if (e.hp / e.max < .5) {
    path(c, 'M-5 -48 L-2 -43 L-6 -38 L-2 -32 L-3 -24 M10 -29 L6 -26 L8 -22', null, '#182f34', 1.4);
    line(c, -3, -42, -1, -39, '#b9b18a', .65);
  }
}

function core(c, e, t, protectedCore, faction) {
  stoneBase(c, true, faction);
  path(c, 'M-24 -14 L-22 -27 L-12 -34 L12 -35 L25 -27 L26 -15 L12 -5 L-10 -6 Z', '#405e57', INK, 1.2);
  path(c, 'M-22 -27 L-10 -34 L12 -35 L25 -27 L10 -19 L-10 -19 Z', '#91a086');
  path(c, 'M10 -19 L25 -27 L26 -15 L12 -5 Z', '#29484b', null);
  path(c, 'M-22 -27 L-10 -19 L-10 -6 L-24 -14 Z', '#638172', null);
  path(c, 'M-20 -19 L-10 -13 L10 -12 L23 -19 M-20 -15 L-10 -9', null, COPPER, 1.35);
  ellipse(c, 0, -28, 15, 6, '#223f45', '#c0a774', 1.6);
  ellipse(c, 0, -28, 10, 3.8, faction.dark, faction.mid, 1);
  path(c, 'M-20 -22 Q-32 -44 -22 -64 L-17 -69 L-17 -56 Q-23 -41 -13 -27 Z', '#54776b', INK, 1.15);
  path(c, 'M-23 -60 Q-29 -42 -19 -26 L-16 -27 Q-23 -42 -20 -57 Z', '#a7b08e', null);
  path(c, 'M18 -24 Q32 -45 23 -65 L18 -70 L18 -56 Q25 -41 12 -27 Z', '#3b605b', INK, 1.15);
  path(c, 'M22 -60 Q29 -43 18 -27 L15 -27 Q25 -44 19 -59 Z', '#8b9c7d', null);
  path(c, 'M-23 -61 L-23 -69 L-18 -75 L-14 -68 L-17 -60 Z M16 -61 L15 -68 L20 -75 L24 -69 L24 -61 Z', '#b6a475');
  jewel(c, -19, -67, 3.3, 5.8, faction);
  jewel(c, 20, -67, 3.3, 5.8, faction);
  const float = Math.sin(t * 1.65) * 1.6;
  c.save(); c.translate(0, -64 + float);
  // A substantial faceted prism, not a glowing flat circle.
  c.save(); c.globalAlpha *= .16;
  ellipse(c, 0, 0, 23, 30, faction.mid);
  c.restore();
  jewel(c, 0, 0, 16, 29, faction);
  path(c, 'M-11 -7 L0 -25 L11 -7 L0 -1 Z', null, faction.light, .7);
  path(c, 'M-5 -30 L0 -35 L5 -30 L0 -27 Z M-4 30 L0 35 L4 30 L0 27 Z', '#baa67c');
  c.save(); c.rotate(-.22);
  c.beginPath(); c.ellipse(0, 1, 26, 8, 0, Math.PI, TAU);
  c.strokeStyle = COPPER; c.lineWidth = 1.6; c.stroke();
  c.beginPath(); c.ellipse(0, 1, 26, 8, 0, 0, Math.PI);
  c.strokeStyle = '#dacb9d'; c.lineWidth = 1.1; c.stroke();
  jewel(c, 25, 1, 2.5, 4, faction);
  c.restore();
  glint(c, -5, -17, 3, '#fff7d9');
  if (protectedCore) {
    c.save(); c.globalAlpha *= .55;
    ellipse(c, 0, 0, 24, 34, null, faction.mid, 1);
    path(c, 'M-19 -19 L-9 -29 L9 -29 L19 -19 L22 5 L10 24 L-10 24 L-22 5 Z', null, faction.light, .75);
    path(c, 'M-19 -19 L-9 -10 L-10 8 L-22 5 M19 -19 L9 -10 L10 8 L22 5 M-9 -10 L9 -10 M-10 8 L10 8', null, faction.bright, .7);
    c.restore();
  }
  if (e.charge) {
    ellipse(c, 0, 0, 25, 33, null, faction.bright, 1.4);
    glint(c, 0, 0, 10, faction.light);
  }
  if (e.attack > 0) glint(c, 0, 0, 11, faction.light);
  c.restore();
  if (e.hp / e.max < .5) {
    path(c, 'M-8 -29 L-4 -25 L-7 -21 L-4 -16 L-6 -8 M17 -23 L13 -19 L15 -13', null, '#193335', 1.5);
  }
}

export function drawStructure(c, e, gameTime, protectedCore = false) {
  const faction = teamPaint(e.team);
  c.save(); c.translate(e.x, e.y); c.lineJoin = 'round'; c.lineCap = 'round';
  if (e.hp <= 0) ruinedStructure(c, e.kind === 'core', faction);
  else if (e.kind === 'core') core(c, e, gameTime, protectedCore, faction);
  else tower(c, e, gameTime, faction);
  if (e.flash > 0 && e.hp > 0) {
    c.globalAlpha *= clamp(e.flash * 2, 0, .5);
    glint(c, 0, e.kind === 'core' ? -64 : -43, 17, '#fff0cb');
  }
  c.restore();
}

function projectileHeight(e) {
  if (!e) return 16;
  if (e.kind === 'core') return 64;
  if (e.kind === 'tower') return 64;
  if (e.kind === 'hero') return 25;
  if (e.kind === 'monster') return e.boss ? 33 : 23;
  return e.siege ? 25 : 18;
}

export function drawProjectile(c, b, reduceMotion = false) {
  const source = b.source, target = b.target;
  if (!source || !target) return;
  const faction = teamPaint(source.team);
  const type = source.kind === 'hero' ? source.type : -1;
  const progress=b.travel/(b.travel+Math.hypot(target.x-b.x,target.y-b.y)||1);
  const height = projectileHeight(source) * (1 - progress) + projectileHeight(target) * progress + (source.siege ? Math.sin(progress * Math.PI) * 22 : 0);
  const angle = Math.atan2(target.y - projectileHeight(target) - (b.y - height), target.x - b.x);
  c.save(); c.translate(b.x, b.y);
  ellipse(c, 2, 2, source.siege ? 6 : 3, source.siege ? 2 : 1, '#071b2340');
  c.translate(0, -height); c.rotate(angle); c.lineJoin = 'round'; c.lineCap = 'round';
  if (!reduceMotion) {
    c.save(); c.globalAlpha *= .3;
    line(c, -33, -.6, -14, 0, faction.bright, 1.4);
    line(c, -25, -3, -11, -1.7, '#dac391', .55);
    line(c, -31, 2.6, -20, 1.8, faction.light, .6);
    c.restore();
  }
  if (b.structure) {
    path(c, 'M13 0 L1 -7 L-13 -3 L-21 0 L-13 3 L1 7 Z', faction.mid, INK, 1);
    path(c, 'M11 0 L0 -4 L-12 0 L0 4 Z', faction.light, faction.bright, 1);
    line(c, -12, 0, 1, 0, '#fff7de', 1.5);
  } else if (type === 1 || source.kind === 'minion' && source.ranged && !source.siege) {
    line(c, -23, 0, 2, 0, '#281f2470', 3);
    line(c, -19, 0, 3, 0, '#e5d2a6', 1.25);
    path(c, 'M7 0 L-1 -3.2 L.3 0 L-1 3.2 Z', type === 1 ? '#fff2c4' : faction.light, INK, .6);
    path(c, 'M-14 0 L-20 -4 L-19 0 L-20 4 Z', type === 1 ? '#cf8255' : faction.mid, INK, .4);
    line(c, -19, -3, -15, -1, '#efcb8e', .55);
  } else if (type === 4) {
    path(c, 'M8 0 Q-2 -10 -9 -1 Q-3 -4 0 0 Q-3 4 -9 1 Q-2 10 8 0 Z', HERO[4].light, '#6d9e93', .7);
    path(c, 'M7 0 Q0 -3 -5 -1 L0 0 L-5 1 Q0 3 7 0 Z', '#4f7c7a', null);
    line(c, -18, 0, -6, 0, '#b9efd568', 1.5);
  } else if (type === 0) {
    path(c, 'M9 0 L-6 -4 L-3 0 L-6 4 Z', HERO[0].light, '#6aadc8', .75);
    line(c, -19, 0, -4, 0, '#a6e9ff91', 2.4);
    line(c, -13, 0, -2, 0, '#f1fff5', .7);
  } else {
    const paint = type === 2 ? HERO[2] : type === 3 ? HERO[3] : faction;
    c.save(); c.globalAlpha *= .14;
    ellipse(c, -4, 0, 14, 6, paint.mid); c.restore();
    path(c, 'M-22 0 Q-7 -6 7 0 Q-7 6 -22 0 Z', paint.mid, null);
    line(c, -17, 0, -4, 0, '#e9d7ac', .7);
    c.save(); c.rotate(Math.PI / 2);
    jewel(c, 0, 0, source.siege ? 6 : 4, source.siege ? 9 : 7, paint);
    c.restore();
    if (type === 2) ellipse(c, 0, 0, 8, 3.5, null, '#d7c6a1', .6);
    glint(c, 2, -1.5, source.siege ? 4 : 2.7, paint.light);
  }
  c.restore();
}

function effectRing(c, radius, color, alpha, width = 1.5, squish = .76) {
  c.save(); c.globalAlpha *= alpha;
  ellipse(c, 0, 0, radius, radius * squish, null, color, width);
  c.restore();
}

function effectShards(c, radius, spread, color, count = 7, phase = 0) {
  c.save(); c.fillStyle = color;
  for (let i = 0; i < count; i++) {
    c.save(); c.rotate(i * TAU / count + phase);
    c.beginPath(); c.moveTo(radius - spread, 0); c.lineTo(radius, -2.1); c.lineTo(radius + spread * .5, 0); c.lineTo(radius, 2.1); c.closePath(); c.fill();
    c.restore();
  }
  c.restore();
}

function slashEffect(c, p, size, color, reduced, sharp) {
  c.save(); c.scale(1, .8);
  const sweep = reduced ? 0 : (p - .5) * .55;
  c.rotate(sweep);
  c.globalAlpha *= (1 - p) * .8;
  c.beginPath();
  c.moveTo(size * .24, -size * .72);
  c.bezierCurveTo(size * 1.12, -size * .65, size * 1.18, size * .43, size * .27, size * .76);
  c.bezierCurveTo(size * .89, size * .34, size * .83, -size * .33, size * .24, -size * .72);
  c.closePath(); c.fillStyle = color; c.fill();
  c.globalAlpha *= .75;
  c.beginPath(); c.moveTo(size * .4, -size * .62);
  c.bezierCurveTo(size * 1.09, -size * .35, size * 1.06, size * .4, size * .4, size * .68);
  c.strokeStyle = '#f4ffe7'; c.lineWidth = sharp ? 1.5 : 1; c.stroke();
  if (!reduced) {
    c.globalAlpha *= .75;
    for (let i = 0; i < 4; i++) {
      const angle = -.7 + i * .43;
      const r = size * (.75 + p * .3);
      const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
      line(c, x, y, x + size * .07 * (1 - p), y + (i - 1.5) * 2, i & 1 ? '#e3c48a' : color, .75);
    }
  }
  c.restore();
}

function beamEffect(c, f, p, size, color, reduced, dash) {
  const dx = f.tx == null ? Math.cos(f.angle || 0) * size * 2 : f.tx - f.x;
  const dy = f.ty == null ? Math.sin(f.angle || 0) * size * 2 : f.ty - f.y;
  const length = Math.hypot(dx, dy);
  c.rotate(Math.atan2(dy, dx));
  const half = Math.min(dash ? 12 : 9, size * .22) * (reduced ? .65 : 1 - p * .65);
  c.globalAlpha *= (1 - p) * .65;
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(length * .45, -half * 1.9, length, 0); c.quadraticCurveTo(length * .45, half * 1.9, 0, 0); c.fillStyle = color; c.fill();
  line(c, 0, 0, length, 0, '#eaffdd', dash ? .9 : 1.8);
  if (dash) {
    line(c, length * .12, -half * 1.5, length * .8, -half * .6, color, .8);
    line(c, length * .21, half * 1.7, length * .9, half * .4, color, .8);
    for (let i = 1; i <= 3; i++) {
      const x = length * (i / 4);
      line(c, x - 4, -half * .8, x + 2, 0, '#efffe3', .65);
    }
  } else {
    if (!reduced) {
      c.save(); c.translate(length, 0); c.scale(1, .55);
      effectShards(c, 9 + p * 7, 3 * (1 - p), '#e6ce98', 4, .4);
      c.restore();
    }
    glint(c, length, 0, 7 * (1 - p) + 2, '#efffe3');
  }
}

export function drawCombatEffect(c, f, reduceMotion = false) {
  const p = clamp((f.age || 0) / (f.life || .5));
  if (p >= 1) return;
  const faction = teamPaint(f.team);
  const color = f.tint || faction.bright;
  const size = Math.max(1, f.size || 40);
  const ease = 1 - (1 - p) * (1 - p);
  c.save(); c.translate(f.x, f.y); c.lineCap = 'round'; c.lineJoin = 'round';
  if (f.kind==='fallen') {
    fallenChampion(c,f,p,faction,reduceMotion);
  } else if (f.kind === 'number') {
    c.globalAlpha *= Math.min(1, (1 - p) * 4);
    const scale = reduceMotion ? 1 : 1 + Math.max(0, 1 - p * 6) * .14;
    c.scale(scale, scale);
    c.font = `700 ${size}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.strokeStyle = '#11252a'; c.lineWidth = 3; c.strokeText(String(f.text == null ? '' : f.text), 0, 0);
    c.fillStyle = f.blocked?'#bde6fb':f.team === 0 ? '#ffb9a7' : '#fff2c2'; c.fillText(String(f.text == null ? '' : f.text), 0, 0);
  } else if (f.kind === 'contact') {
    c.translate(0,-18);c.rotate(f.angle||0);c.globalAlpha*=1-p;
    if (f.blocked) {
      const r=size*.56;
      c.scale(r,r);
      path(c,'M0 -1 L.77 -.6 L.65 .38 L0 1 L-.65 .38 L-.77 -.6 Z','#65b7e25e','#d1eeff',.12);
    } else {
      const r=size*(reduceMotion?.68:.47+ease*.44)*(f.heavy?1.24:1);
      glint(c,0,0,r,'#fff5d4');
      if (!reduceMotion) {
        line(c,-r*.65,.8,r*1.42,0,color,f.heavy?2.3:1.25);
        line(c,r*.62,-r*.28,r*1.1,-r*.59,color,1);
        line(c,r*.59,r*.32,r*1.02,r*.7,color,1);
      }
    }
  } else if (f.kind === 'mark') {
    const r = size * (reduceMotion ? 1 : 1.28 - ease * .28);
    c.globalAlpha *= (1 - p) * .85;
    ellipse(c, 0, 0, r, r * .5, null, color, 1.1);
    // Broken cardinal marks preserve the targeted footprint even against busy stone.
    c.save(); c.scale(1, .5);
    for (let i = 0; i < 4; i++) {
      c.save(); c.rotate(i * Math.PI / 2);
      line(c, r * .84, 0, r * .98, 0, '#f0d8a1', 2);
      c.restore();
    }
    c.restore();
    c.save(); c.scale(r, r * .5);
    path(c, 'M-1.27 -.24 L-.93 0 L-1.27 .24 M1.27 -.24 L.93 0 L1.27 .24 M-.24 -1.27 L0 -.93 L.24 -1.27 M-.24 1.27 L0 .93 L.24 1.27', null, faction.light, .08);
    c.restore();
  } else if (f.kind === 'arc' || f.kind === 'slash') {
    c.rotate(f.angle || 0);
    slashEffect(c, p, size, color, reduceMotion, f.kind === 'slash');
  } else if (f.kind === 'beam' || f.kind === 'dash') {
    beamEffect(c, f, p, size, color, reduceMotion, f.kind === 'dash');
  } else if (f.kind === 'rain') {
    c.globalAlpha *= (1 - p) * .85;
    const count=reduceMotion?4:12;
    for (let j=0;j<count;j++) {
      const a=j*2.39996+f.tick*.92,r=size*Math.sqrt((j+.5)/count)*.86;
      const x=Math.cos(a)*r,y=Math.sin(a)*r;
      const lift=reduceMotion?13:12+24*(1-p)*(1+(j%3)*.25);
      line(c,x-lift*.28,y-lift,x,y,color,1.45);
      line(c,x-lift*.07,y-lift*.23,x,y,'#fff1c2',1.15);
      if (!reduceMotion&&j%3===0) ellipse(c,x,y,3+p*9,1+p*3,null,faction.light,.75);
    }
  } else if (f.kind === 'guardian') {
    const r = size * .7;
    c.globalAlpha *= (1 - p) * .8;
    ellipse(c, 0, 0, r, r * .38, null, color, 1.6);
    c.save(); c.translate(0, -r * .38); c.scale(r * .55, r * .63);
    path(c, 'M0 -1 L.9 -.62 L.72 .37 L0 1 L-.72 .37 L-.9 -.62 Z', '#a4eec816', color, .045);
    path(c, 'M0 -.75 L.62 -.46 L.49 .25 L0 .72 L-.49 .25 L-.62 -.46 Z M0 -.75 L0 .72 M-.62 -.46 L0 -.2 L.62 -.46', null, '#ddffe1', .023);
    c.restore();
    if (!reduceMotion) {
      effectShards(c, r * (.7 + p * .3), 5 * (1 - p), color, 6, Math.PI / 6);
    }
  } else if (f.kind === 'pulse') {
    const r = size * (reduceMotion ? .9 : .48 + ease * .52);
    c.save(); c.globalAlpha *= (1 - p) * .08;
    ellipse(c, 0, 0, r, r * .76, color);
    c.restore();
    effectRing(c, r, color, (1 - p) * .72, 1.6);
    effectRing(c, r * .87, faction.light, (1 - p) * .42, .65);
    if (!reduceMotion) {
      c.save(); c.scale(1, .76); c.globalAlpha *= (1 - p) * .7;
      effectShards(c, r * .94, 3.5, faction.light, 8, Math.PI / 8);
      c.restore();
    }
  } else if (f.kind === 'nova') {
    const r = size * (reduceMotion ? .9 : .4 + ease * .6);
    effectRing(c, r, color, (1 - p) * .75, 2);
    effectRing(c, r * .75, faction.light, (1 - p) * .45, .7);
    c.save(); c.scale(1, .76); c.globalAlpha *= (1 - p) * .55;
    effectShards(c, r * .8, size * (reduceMotion ? .15 : .32 * (1 - p)), color, 10, f.angle || -.12);
    c.restore();
    c.globalAlpha *= (1 - p) * .75;
    for (let i = 0; i < 5; i++) {
      const a = i * TAU / 5 + .3;
      const x = Math.cos(a) * r * .61, y = Math.sin(a) * r * .43;
      c.save(); c.translate(x, y); c.rotate(.3 + a * .12);
      jewel(c, 0, -(reduceMotion ? 6 : 10 * (1 - p)), 3.2, 12 * (1 - p) + 3, faction);
      c.restore();
    }
    glint(c, 0, -8, size * .2 * (1 - p), '#f4ffe5');
    if (!reduceMotion) {
      c.save(); c.globalAlpha *= .55;
      for (let i = 0; i < 6; i++) {
        const angle = i * TAU / 6 + .2;
        const x = Math.cos(angle) * r * .68, y = Math.sin(angle) * r * .43;
        line(c, x, y - 8 - p * 15, x + 2, y - 3 - p * 12, '#e8cf97', .85);
      }
      c.restore();
    }
  } else if (f.kind === 'burst') {
    const r = size * (reduceMotion ? .7 : .22 + ease * .73);
    effectRing(c, r, color, (1 - p) * .55, 1.2, .82);
    c.globalAlpha *= (1 - p) * .85;
    c.save(); c.scale(1, .85);
    effectShards(c, r * .7, size * .24 * (1 - p), color, 7, f.angle || .2);
    c.restore();
    glint(c, 0, -6, size * (reduceMotion ? .18 : .34) * (1 - p), '#fff3cf');
    line(c, -size * .22 * (1 - p), -6, size * .22 * (1 - p), -6, '#fff8e3', 1.1);
  }
  c.restore();
}
