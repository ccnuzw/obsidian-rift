import { BASE,BUSHES,CAMPS,lanePoint,laneProgress } from './map.js';
import { BLUE,RED,WILD,TEAM_NAMES,LANE_NAMES,HEROES,ITEMS,DIFFICULTIES,TIPS,GUARDIAN_PULSE } from './data.js';
import { angleTo,clamp,clearLine,distance,moveOnGround,nearestGround,passable,route } from './navigation.js';
import { ORDERS,ORDER_TIME,orderAnchor } from './tactics.js';
import { inSight,visionRadius,withinRadius,SCOUT_DURATION,SCOUT_COOLDOWN,SCOUT_RADIUS } from './vision.js';
import { pendingWarning,skillFootprint,withinFootprint } from './combat-geometry.js';

const live = e => e.hp>0;
const enemyOf = (e,t) => e.team!==t.team && !(e.team===WILD&&t.team===WILD);
const zeroWeight=()=>0;
const ROSTER = [[0,1,2,3,4],[1,3,4,2,0]];
const inEllipse = (e,b) => ((e.x-b.x)/b.rx)**2+((e.y-b.y)/b.ry)**2<1;
const within = (e,point,range) => distance(e,point)<=range+e.r;
export const RIVER_LIMIT=75;
export const RIVER_PREP_TIME=5;
const RIVER_ULTIMATE_DELAY=6;
const WAVE_PERIOD=12.5,VANGUARD_NOTICE=4;
const TURRET_WINDUP=.48;
const HERO_LOCK_RANGE=350;
const riverStarts=[[-151,0],[-114,-36],[-107,33]];
const escapeAngles=[0,.47,-.47,.94,-.94,Math.PI/2,-Math.PI/2];
const provoked=(t,team,time)=>t.underTower===team&&time<t.aggroUntil;

// Match the upright sprite as well as its ground anchor.
function pointerScore(e,x,y) {
  const height=e.kind==='core'?92:e.kind==='tower'?74:e.kind==='hero'?49:e.kind==='monster'?(e.boss?71:49):29;
  const bodyWidth=Math.max(14,Math.min(e.r+8,29));
  const dx=x-e.x,dy=y-e.y;
  const ground=(dx*dx+dy*dy)/(e.r+16)**2;
  const body=(dx/bodyWidth)**2+((dy-clamp(dy,-height,0))/12)**2;
  return Math.min(ground,body);
}
const towerOrder = [0,1];
function compact(list,keep) {
  let i=0;
  for (const object of list) if (keep(object)) list[i++]=object;
  list.length=i;
}
const availableBolt=b=>!b.done;
const availableEffect=f=>f.age<f.life;
const remainingUnit=e=>e.kind!=='minion'||live(e);

export class Game {
  constructor(pick = 0, options = {}) {
    this.phase='ready';
    this.time=0;
    this.wave=0;
    this.nextWave=.7;
    this.riverDrill=options.scenario==='river';
    this.riverEngagedAt=this.riverDrill&&!options.legacyRiver?null:0;
    this.riverUltimateDelay=options.legacyRiver?0:RIVER_ULTIMATE_DELAY;
    this.gold=this.riverDrill?1100:200;
    this.xp=0;
    this.level=this.riverDrill?3:1;
    this.score=[0,0];
    this.buff=[0,0];
    this.vanguard=[null,null];
    this.kda=[0,0,0];
    this.items=Array(ITEMS.length).fill(false);
    this.slotCount=0;
    this.entities=[];
    this.heroes=[[],[]];
    this.structures=[[],[]];
    this.neutral=[];
    this.projectiles=[];
    this.casts=[];
    this.feed=[];
    this.timeline=[];
    this.order=null;
    this.orderReady=0;
    this.scout=null;
    this.scoutReady=0;
    this.notices=[];
    this.fx=[];
    this.events=[];
    this.intent=null;
    this.target=null;
    this.focus=null;
    this.winner=null;
    this.difficulty=DIFFICULTIES[options.difficulty] || DIFFICULTIES[1];
    this.training=!!options.training&&!this.riverDrill;
    this.tutorial=0;
    this.stats={minions:0,monsters:0,towers:0,damage:0,earned:this.gold};
    for (const team of [BLUE,RED]) {
      const toward=t=>team===BLUE?t:1-t;
      if (!this.riverDrill) {
        this.structures[team].push(this.add('core',team,BASE[team],1900,{r:41,range:150,power:56,rate:1.1}));
        for (const lane of towerOrder) for (let tier=0;tier<2;tier++) {
          this.structures[team].push(this.add('tower',team,lanePoint(lane,toward([.16,.33][tier])),tier===1?770:940,{
            r:27,lane,tier,range:148,power:tier===1?62:75,rate:1.05,
          }));
        }
      }
      const roster=team===BLUE?[pick,...ROSTER[team].filter(i=>i!==pick)]:ROSTER[team];
      for (let slot=0;slot<3;slot++) {
        const type=roster[slot], lane=(slot+(team===RED?1:0))%2, data=HEROES[type];
        const [dx,dy]=riverStarts[slot];
        const center=CAMPS[2],side=team===BLUE?1:-1;
        const home=this.riverDrill?{x:center.x+dx*side,y:center.y+dy*side}:lanePoint(lane,toward(.043),[23,-23,33][slot]);
        const stats = {slot,type,lane,name:data.name,home,r:16,power:data.power,range:data.range,rate:data.rate,speed:data.speed,armor:data.armor,
          controlled:team===BLUE && slot===0,cooldowns:[0,0,0],face:this.riverDrill?(team===BLUE?0:Math.PI):(team===BLUE?-.60:2.54),shield:0,guard:0,slow:0,haste:0,leech:0,ward:0,amp:0,reduction:0,
          life:0,recall:0,heal:0,respawn:0,lastHit:-100,reveal:0,decision:0,casting:0};
        const e=this.add('hero',team,home,data.hp*(stats.controlled?1:.87),stats);
        this.heroes[team].push(e);
        if (stats.controlled) this.player=e;
        if (stats.controlled&&this.riverDrill) { e.max+=100;e.hp=e.max;e.power+=10; }
      }
    }
    for (const camp of CAMPS) {
      const e=this.add('monster',WILD,camp,camp.boss?1875:624,{r:camp.boss?37:23,rate:1.18,range:camp.boss?128:68,power:camp.boss?78:44,
        speed:camp.boss?99:84,home:{x:camp.x,y:camp.y},face:1.1,life:0,respawn:camp.boss?48:10,aggro:null});
      if (this.riverDrill) {
        if (camp.boss) e.nextPulse=1.6;
        else {e.hp=0;e.respawn=Infinity;}
      } else e.hp=0;
      this.neutral.push(e);
    }
  }

  add(kind,team,pos,hp,stats) {
    const e={kind,team,...pos,hp,max:hp,attack:0,flash:0,walk:0,...stats};
    this.entities.push(e); return e;
  }
  start() { if (this.phase==='ready') this.phase='playing'; }
  togglePause() {
    if (this.phase==='playing') this.phase='paused';
    else if (this.phase==='paused') this.phase='playing';
  }
  towers(team,lane) {
    let count=0;
    for (const e of this.structures[team]) if (e.kind==='tower'&&live(e)&&(lane===undefined||e.lane===lane)) count++;
    return count;
  }
  protected(e) {
    if (e.kind==='core') return this.towers(e.team,0)>0 && this.towers(e.team,1)>0;
    if (e.kind==='tower'&&e.tier===0) return live(this.structures[e.team][2+2*e.lane]);
    return false;
  }
  notice(text) { this.notices.push(text); }
  message(text,team,kind='kill',point) {
    this.feed.unshift({text,team,kind,time:this.time}); this.feed.length=Math.min(this.feed.length,5);
    if (point) this.record(text,team,kind,point);
  }
  record(text,team,kind,point) {
    if (this.timeline.length===48) this.timeline.shift();
    this.timeline.push({text,team,kind,time:this.time,x:point.x,y:point.y});
  }
  get activeOrder() {
    if (!this.order||this.time>=this.order.until) return null;
    return this.order.plan.id==='guardian'&&!live(this.neutral[2])?null:this.order;
  }
  orderIssue(id) {
    const plan=ORDERS.find(o=>o.id===id);
    if (this.phase!=='playing'||!plan) return '仅在对战中可下达指令';
    if (this.riverDrill&&id!=='guardian'&&id!=='auto') return '河心演练不分路';
    if (this.time<this.orderReady) return `指令冷却 ${Math.ceil(this.orderReady-this.time)} 秒`;
    if (id==='guardian'&&!live(this.neutral[2])) return '守卫尚未出现';
    if (id==='auto'&&!this.activeOrder) return this.riverDrill?'队友正在自由交战':'队友正在分路';
    return '';
  }
  issueOrder(id) {
    if (this.orderIssue(id)) return false;
    const plan=ORDERS.find(o=>o.id===id),freeFight=this.riverDrill&&id==='auto';
    const point=freeFight?this.player.home:orderAnchor(plan);
    this.order=id==='auto'?null:{plan,point,until:this.time+ORDER_TIME};
    this.orderReady=this.time+2;
    this.message(`队伍指令：${freeFight?'自由交战':plan.name}`,BLUE,'order',point);
    this.effect('mark',{x:point.x,y:point.y,team:BLUE,size:62,life:.85});
    this.event('ping');
    return true;
  }
  effect(kind,params) { this.fx.push({kind,age:0,...params}); }
  event(kind,point) { this.events.push(point ? {kind,x:point.x,y:point.y} : kind); }
  advanceTutorial(index) {
    if (this.training&&this.tutorial===index) {
      this.tutorial++;
      if (this.tutorial===TIPS.length) this.notice('演练目标全部完成，继续击破敌方水晶');
    }
  }
  chooseVanguardLane(lane) {
    const plan=this.vanguard[BLUE];
    if (this.phase!=='playing'||!plan||!towerOrder.includes(lane)) return false;
    if (plan.lane!==lane) {
      plan.lane=lane;
      this.notice(`先锋改走${LANE_NAMES[lane]}`);
      this.event('ping');
    }
    return true;
  }

  spawnWave() {
    const wave=++this.wave;
    const pressure=Math.min(22,Math.max(0,wave-3));
    for (const team of [BLUE,RED]) for (const lane of towerOrder) {
      const breakThrough=!this.towers(1-team,lane);
      for (let i=0;i<(breakThrough||wave%3===0?4:3);i++) {
        const d=[.088,.073,.057,.045][i], ranged=i===2, siege=i===3;
        const dir=team===BLUE?1:-1, progress=team===BLUE?d:1-d, offset=[-13,13,0,0][i];
        this.add('minion',team,lanePoint(lane,progress,offset), (siege?355:ranged?145:200)+pressure*(siege?22:12),{
          lane,offset,dir,progress,r:siege?15:ranged?9:10,speed:siege?104:119,range:siege?134:ranged?109:31,
          rate:siege?1.2:ranged?1.0:.78,power:(siege?47:ranged?24:27)+pressure*2,
          face:team===BLUE?-.6:2.54,ranged,siege,
        });
      }
    }
    for (const team of [BLUE,RED]) {
      const plan=this.vanguard[team];
      if (!plan||this.time<plan.at) continue;
      this.vanguard[team]=null;
      const {lane}=plan;
      const dir=team===BLUE?1:-1,progress=team===BLUE?.055:.945,offset=24*dir;
      const point=lanePoint(lane,progress,offset);
      this.add('minion',team,point,460+pressure*16,{
        lane,offset,dir,progress,r:17,speed:108,range:134,rate:1.24,power:34+pressure,
        face:team===BLUE?-.6:2.54,ranged:false,siege:true,vanguard:true,
      });
      this.message(`${TEAM_NAMES[team]}镜渊先锋已出动：${LANE_NAMES[lane]}`,team,'objective',point);
    }
  }

  brush(e) { return BUSHES.findIndex(b=>inEllipse(e,b)); }
  get activeScout() { return this.scout?.until>this.time?this.scout:null; }
  scoutIssue() {
    if (this.phase!=='playing') return '仅在对战中可放置';
    if (!live(this.player)) return '英雄复活后可放置';
    if (this.time<this.scoutReady) return `侦察符冷却 ${Math.ceil(this.scoutReady-this.time)} 秒`;
    return '';
  }
  deployScout() {
    if (this.scoutIssue()) return false;
    const {x,y}=this.player;
    this.scout={x,y,until:this.time+SCOUT_DURATION};this.scoutReady=this.time+SCOUT_COOLDOWN;
    this.message('苍蓝放置侦察符',BLUE,'order',this.scout);
    this.effect('pulse',{x,y,team:BLUE,tint:'#b7f5bc',size:SCOUT_RADIUS,life:.8});
    this.event('ping');
    return true;
  }
  groundVisible(team,point) {
    return inSight(this.entities,team,point,team===BLUE?this.activeScout:null);
  }
  visible(team,target) {
    if (target.team===team||target.kind==='tower'||target.kind==='core') return true;
    const scout=team===BLUE?this.activeScout:null;
    const brush=target.kind==='hero'&&!(target.reveal>this.time)?this.brush(target):-1;
    if (brush<0) return inSight(this.entities,team,target,scout);
    if (scout&&withinRadius(scout,target,SCOUT_RADIUS)) return true;
    for (const ally of this.entities) {
      if (ally.team!==team||!live(ally)||!visionRadius(ally)) continue;
      if (withinRadius(ally,target,52)) return true;
      if ((ally.kind==='hero'||ally.kind==='minion')&&inEllipse(ally,BUSHES[brush])&&withinRadius(ally,target,185)) return true;
    }
    return false;
  }
  nearest(self,range,weight=zeroWeight,{wild=false,structures=true}={}) {
    let best=null,score=Infinity;
    for (const e of this.entities) {
      if (!live(e)||!enemyOf(self,e)||(!wild&&e.team===WILD)||(!structures&&(e.kind==='core'||e.kind==='tower'))||this.protected(e)) continue;
      const d=distance(self,e)-e.r;
      if (d>range || !this.visible(self.team,e)) continue;
      const value=d+weight(e);
      if (value<score) {best=e;score=value;}
    }
    return best;
  }

  canFocus(target) {
    return !!target&&target.kind==='hero'&&target.team===RED&&live(target)&&live(this.player)&&
      within(target,this.player,HERO_LOCK_RANGE)&&this.visible(BLUE,target);
  }
  get focusTarget() {return this.canFocus(this.focus)?this.focus:null;}
  focusReach(target) {
    if (!within(target,this.player,this.player.range)) return 'far';
    return clearLine(this.player,target,0)?'ready':'cover';
  }
  focusHero(slot) {
    if (this.phase!=='playing'||!live(this.player)) return false;
    if (slot===-1) {this.focus=null;return true;}
    const hero=this.heroes[RED][slot];
    if (!this.canFocus(hero)) return false;
    this.focus=this.focus===hero?null:hero;
    if (this.target) {
      this.target=null;
      this.player.path=this.player.goal=null;
    }
    return true;
  }

  click(x,y,groundOnly=false) {
    const p=this.player;
    if (this.phase!=='playing'||!live(p)) return;
    if (p.recall) this.cancelRecall();
    let found=null,d=Infinity;
    if (!groundOnly) for (const e of this.entities) {
      if (!live(e)||!enemyOf(p,e)) continue;
      const n=pointerScore(e,x,y);
      if (n>=1||n>d||(n===d&&e.y<=found.y)||!this.visible(BLUE,e)) continue;
      if ((e.kind==='tower'||e.kind==='core')&&!this.groundVisible(BLUE,e)) continue;
      found=e;d=n;
    }
    if (found&&this.protected(found)) {
      this.notice(found.kind==='core'?'任一分路的两座塔都倒下后，才能攻击水晶':'先攻破这条路的外塔');
      return;
    }
    this.target=found;
    if (found) this.focus=null;
    this.intent=found?null:nearestGround(x,y,p.r);
    p.path=null; p.goal=null;
    this.effect('mark',{x,y,team:found?found.team:BLUE,size:28,life:.5});
  }

  get riverPreparing() { return this.riverEngagedAt===null; }

  step(dt,input={}) {
    if (this.phase!=='playing') return;
    this.time+=dt;
    if (this.riverPreparing&&this.time>=RIVER_PREP_TIME) this.riverEngagedAt=this.time;
    this.gold+=dt*7.2;
    this.stats.earned+=dt*7.2;
    if (!this.riverDrill&&this.time>=this.nextWave) { this.spawnWave();this.nextWave+=WAVE_PERIOD; }
    for (const e of this.entities) {
      if (this.phase!=='playing') break;
      e.flash=Math.max(0,e.flash-dt);e.attack=Math.max(0,e.attack-dt);
      if (e.kind==='hero') this.updateHero(e,dt,input);
      else if (e.kind==='monster') this.monster(e,dt);
      else if (e.kind==='minion'&&live(e)) this.minion(e,dt);
      if (e.swing && e.swing.at<=this.time && this.phase==='playing') this.resolveSwing(e);
    }
    for (const job of this.casts) {
      if (this.phase!=='playing') break;
      if (!job.done&&job.at<=this.time) { job.done=true; if (job.source.life===job.life) this.impact(job); }
    }
    for (const bolt of this.projectiles) {
      const {target,source}=bolt;
      if (!live(target)||target.life!==bolt.life||this.phase!=='playing') {bolt.done=true;continue;}
      const d=distance(bolt,target);
      if (d<=dt*bolt.speed+target.r*.40) {
        this.damage(target,bolt.power,source,'basic');bolt.done=true;
      } else {
        const delta=bolt.speed*dt;
        bolt.x+=(target.x-bolt.x)/d*delta;bolt.y+=(target.y-bolt.y)/d*delta;bolt.travel+=delta;
      }
    }
    if (this.phase==='playing') for (const team of this.structures) {
      for (const structure of team) if (live(structure)) this.turret(structure);
    }
    for (const f of this.fx) f.age+=dt;
    if (this.fx.length) compact(this.fx,availableEffect);
    if (this.projectiles.length) compact(this.projectiles,availableBolt);
    if (this.casts.length) compact(this.casts,availableBolt);
    compact(this.entities,remainingUnit);
    if (this.focus&&!this.focusTarget) this.focus=null;
    if (this.riverDrill&&this.phase==='playing'&&this.time>=RIVER_LIMIT) this.phase='ended';
  }

  get towerThreat() {
    const p=this.player;
    if (this.phase!=='playing'||!live(p)) return null;
    if (this.structures[RED].some(e=>live(e)&&e.charge?.target===p&&e.charge.life===p.life)) return 'charging';
    return this.projectiles.some(b=>b.structure&&b.target===p&&b.life===p.life)?'fired':null;
  }
  turretTarget(e,t) {
    return live(t)&&t.team!==e.team&&t.team!==WILD&&(t.kind==='hero'||t.kind==='minion')&&
      within(t,e,e.range)&&clearLine(e,t,0)&&this.visible(e.team,t);
  }
  turret(e) {
    if (e.attack) return;
    const {charge}=e;
    if (charge&&charge.target.life===charge.life&&this.turretTarget(e,charge.target)) {
      // Damaging a defender can redirect a minion lock, but never inherits its charge.
      if (charge.target.kind==='minion') {
        const attacker=this.heroes[charge.target.team].find(t=>provoked(t,e.team,this.time)&&this.turretTarget(e,t));
        if (attacker) {this.chargeTurret(e,attacker);return;}
      }
      if (this.time<charge.at) return;
      e.charge=null;
      e.attack=e.rate-TURRET_WINDUP;
      this.hit(e,charge.target);
      if (charge.target.controlled) this.event('towerShot',e);
      return;
    }
    e.charge=null;
    let best=null,score=Infinity;
    for (const t of this.entities) {
      if (!this.turretTarget(e,t)) continue;
      const weight=t.kind==='minion'?-180:provoked(t,e.team,this.time)?-355:0;
      const value=distance(e,t)-t.r+weight;
      if (value<score) { best=t;score=value; }
    }
    if (best) this.chargeTurret(e,best);
  }
  chargeTurret(e,target) {
    e.charge={target,life:target.life,from:this.time,at:this.time+TURRET_WINDUP};
    if (target.controlled) this.event('towerLock',e);
  }
  minion(e,dt) {
    const enemy=this.nearest(e,149,t=>(t.kind==='minion'?-33:0)+(t.lane!==undefined&&t.lane!==e.lane?120:0));
    if (enemy && clearLine(e,enemy,0)) {
      if (within(enemy,e,e.range)) this.strike(e,enemy);
      else this.navigate(e,enemy,dt);
      return;
    }
    const p=laneProgress(e.lane,e), lead=clamp(p+e.dir*.04,0,1);
    const next=lanePoint(e.lane,lead,e.offset);
    e.progress=lead;
    this.navigate(e,next,dt);
  }

  updateHero(e,dt,input) {
    e.casting=Math.max(0,e.casting-dt); e.guard=Math.max(0,e.guard-dt); e.slow=Math.max(0,e.slow-dt);e.heal=Math.max(0,e.heal-dt);
    if (!e.guard) e.shield=0;
    for (let i=0;i<3;i++) e.cooldowns[i]=Math.max(0,e.cooldowns[i]-dt);
    if (!live(e)) {
      e.respawn-=dt;
      if (e.respawn<=0) {this.atHome(e); if (e.controlled) this.notice('已复活，重返战场');}
      return;
    }
    const atSupply=this.riverDrill?distance(e,e.home)<40&&this.time-e.lastHit>5:distance(e,BASE[e.team])<130;
    if (atSupply) e.hp=Math.min(e.max,e.hp+dt*e.max*.31);
    else if (this.time-e.lastHit>5) e.hp=Math.min(e.max,e.hp+dt*e.max*.017);
    if (!e.controlled) {this.bot(e,dt);return;}
    const {x=0,y=0}=input,axis=Math.hypot(x,y);
    if (this.target&&(!live(this.target)||!this.visible(BLUE,this.target)||this.protected(this.target))) this.target=null;
    if (axis>.07) {
      this.target=this.intent=null; e.goal=e.path=null;
      if (e.recall) this.cancelRecall();
      if (e.casting<.24) this.direct(e,{x:e.x+x*120,y:e.y+y*120},dt,Math.min(1,axis));
    } else if (e.recall) {
      e.recall-=dt;
      if (e.recall<=0) { this.atHome(e,false);this.notice('已返回泉水'); }
      return;
    } else if (e.casting<.24 && this.target) {
      if (within(this.target,e,e.range)&&clearLine(e,this.target,0)) this.strike(e,this.target);
      else this.navigate(e,this.target,dt);
    } else if (e.casting<.24&&this.intent&&this.navigate(e,this.intent,dt)) this.intent=null;
    if (input.attack) this.basic();
    if (this.training&&distance(e,BASE[BLUE])>165) this.advanceTutorial(0);
  }
  atHome(e,full=true) {
    e.x=e.home.x;e.y=e.home.y;e.goal=e.path=null;e.respawn=e.recall=e.slow=e.shield=e.guard=0;e.retreat=false;
    e.evasion=e.guardianEvasion=null;
    if (full) { e.hp=e.max; e.tagged=-Infinity; e.lastHit=-Infinity; e.reveal=0; e.aggroUntil=0; }
    if (e.controlled) this.target=this.intent=this.focus=null;
    e.arrivedAt=this.time;
    e.castPose=null;e.movedAt=e.moveHeading=undefined;
    e.flash=0;
    if (e.controlled&&full) this.event('rejoin');
  }
  bot(e,dt) {
    if (this.riverPreparing) return;
    if (e.hp<e.max*(e.type===3?.22:.29)) e.retreat=true;
    if (e.hp>e.max*.88) e.retreat=false;
    if (e.retreat) {this.navigate(e,e.home,dt);return;}
    if (e.casting>.24) return;
    if (this.dodgeCast(e,dt)) return;
    const order=e.team===BLUE?this.activeOrder:null;
    if (order) {this.orderedBot(e,dt,order.plan);return;}
    if (this.riverDrill) { this.riverBot(e,dt);return; }
    const heroTarget=this.nearest(e,e.range+100,t=>t.kind==='hero'?-120:140,{structures:false});
    const push=this.nearest(e,e.range+100,t=>(t.kind==='hero'?-40:t.kind==='minion'?-15:0)+(t.lane!==undefined&&t.lane!==e.lane?70:0));
    const target=heroTarget?.kind==='hero'&&distance(heroTarget,e)<e.range+60 ? heroTarget : push;
    const unsafe=this.unguardedTower(e,e);
    if (this.time>=e.decision) {
      e.decision=this.time+1+e.slot*.25;
      const boss=this.neutral.find(t=>t.boss);
      e.goBoss=live(boss)&&e.slot===2&&e.hp>e.max*.70 && this.time>60 && !target && this.buff[e.team]<=this.time;
      if (e.slot===2 && this.time>65 && target?.lane!==undefined && distance(target,e)<195) e.lane=target.lane;
    }
    if (target && !unsafe) {
      this.fight(e,target,dt,{usePrimary:target.kind==='hero'||e.slot===2});
      return;
    }
    if (unsafe) {
      if (within(unsafe,e,unsafe.range+10)) this.navigate(e,e.home,dt);
      return;
    }
    const boss=this.neutral.find(t=>t.boss);
    if (e.goBoss&&live(boss)) {
      if (!this.dodgeGuardian(e,boss,dt)) this.fight(e,boss,dt,{usePrimary:false});
      return;
    }
    let near=e.lane;
    if (!this.towers(1-e.team,1-near)) near=1-near;
    const dir=e.team===BLUE?1:-1;
    const p=laneProgress(near,e);
    const next=lanePoint(near,clamp(p+dir*.09,.039,.961),[17,-18,8][e.slot]);
    if (dir*p>=dir*(dir===1?.955:.045)) this.navigate(e,BASE[1-e.team],dt);
    else this.navigate(e,next,dt);
  }
  riverBot(e,dt) {
    const boss=this.neutral[2];
    if (this.dodgeGuardian(e,boss,dt)) return;
    const enemy=this.nearest(e,260,t=>t.kind==='hero'?-100:0,{structures:false});
    const target=enemy||boss;
    this.fight(e,target,dt);
  }

  unguardedTower(e,point) {
    return this.structures[1-e.team].find(t=>live(t)&&distance(point,t)<t.range+t.r+40&&clearLine(t,point,0)
      && !this.entities.some(m=>m.kind==='minion'&&m.team===e.team&&live(m)&&within(m,t,t.range)));
  }

  fight(e,target,dt,{usePrimary=true,advance=true}={}) {
    if (e.swing) return;
    const rival=target.kind==='hero',d=distance(e,target),clear=clearLine(e,target,0);
    const skills=HEROES[e.type].skills;
    const inRange=clear&&d<=e.range+target.r;
    if (rival&&!e.cooldowns[1]&&e.casting<=.18) {
      const skill=skills[1];
      if (skill.mode==='ward'&&d<=skill.radius+65&&this.heroes[e.team].some(a=>live(a)&&!a.shield&&a.hp<a.max*.67&&within(a,e,skill.radius))
        &&this.cast(e,1,target)) return;
      if (skill.mode==='dash') {
        const escape=e.type===1&&d<94&&target.range<110;
        const engage=advance&&e.type!==1&&e.hp>e.max*.57&&!inRange&&d<skill.range+skill.radius*.5&&(e.type===0||target.hp<target.max*.48);
        if (escape||engage) {
          const aim=escape?this.evadePoint(e,target,125):target;
          if (aim) {
            const landing=skillFootprint(e,skill,aim,true),range=distance(landing,target);
            if ((escape?range>d+35:withinFootprint(landing,target))&&!this.unguardedTower(e,landing)&&this.cast(e,1,aim)) return;
          }
        }
      }
    }
    if (inRange) {
      const ultimate=skills[2];
      const ready=this.riverDrill?this.time>=this.riverEngagedAt+this.riverUltimateDelay:this.time>=66;
      if (rival&&ready&&!e.cooldowns[2]) {
        const area=skillFootprint(e,ultimate,target,true);
        const takeShot=e.hp<e.max*.78||(ultimate.mode==='dash'?target.hp<target.max*.35:
          this.heroes[target.team].some(h=>h!==target&&live(h)&&this.visible(e.team,h)&&withinFootprint(area,h)));
        if (takeShot&&withinFootprint(area,target)&&(ultimate.mode!=='dash'||!this.unguardedTower(e,area))&&this.cast(e,2,target)) return;
      }
      if (usePrimary&&target.kind!=='core'&&!e.cooldowns[0]&&this.cast(e,0,target)) return;
      this.strike(e,target);
    } else if (advance) this.navigate(e,target,dt);
  }

  evadePoint(e,origin,length,area) {
    const away=distance(e,origin)<1?angleTo(origin,e.home):angleTo(origin,e);
    for (const turn of escapeAngles) {
      const angle=away+turn,x=e.x+Math.cos(angle)*length,y=e.y+Math.sin(angle)*length;
      if (!passable(x,y,e.r)) continue;
      const point={x,y,r:e.r};
      if ((area&&withinFootprint(area,point))||!clearLine(e,point,e.r)||this.unguardedTower(e,point)) continue;
      return point;
    }
    return null;
  }

  dodgeCast(e,dt) {
    const delay=this.difficulty.reactionDelay;
    if (delay===null) return false;
    let job=e.evasion?.job;
    if (job&&pendingWarning(job,this.time)) {this.direct(e,e.evasion.point,dt);return true;}
    e.evasion=null;
    job=null;
    for (const cast of this.casts) {
      if (cast.source.team===e.team||this.time-cast.warnAt<delay||!pendingWarning(cast,this.time)||!withinFootprint(cast.area,e)) continue;
      if (!job||cast.at<job.at) job=cast;
    }
    if (!job) return false;
    const maxDistance=(job.at-this.time)*e.speed*(e.slow?.62:1);
    if (maxDistance<8) return false;
    const point=this.evadePoint(e,job.area,maxDistance,job.area);
    if (!point) return false;
    e.evasion={job,point};
    this.direct(e,point,dt);
    return true;
  }

  dodgeGuardian(e,boss,dt) {
    if (e.guardianEvasion?.pulse===boss?.pulse&&boss?.pulse) {
      this.direct(e,e.guardianEvasion.point,dt);return true;
    }
    e.guardianEvasion=null;
    const pulse=boss?.pulse;
    if (!pulse||!withinFootprint(pulse.area,e)) return false;
    const gap=GUARDIAN_PULSE.radius+e.r-distance(pulse,e);
    const point=this.evadePoint(e,pulse,gap+17,pulse.area);
    if (!point) return false;
    e.guardianEvasion={pulse,point};
    this.direct(e,point,dt);
    return true;
  }

  orderedBot(e,dt,plan) {
    if (plan.id==='defend') {
      const base=BASE[BLUE];
      const threat=this.nearest({...base,team:BLUE},260,t=>t.kind==='hero'?-100:0,{structures:false});
      if (threat) this.fight(e,threat,dt,{usePrimary:threat.kind==='hero'});
      else this.navigate(e,lanePoint(e.lane,.13,e.slot===1?-23:23),dt);
      return;
    }
    const boss=plan.id==='guardian'?this.neutral[2]:null;
    if (this.dodgeGuardian(e,boss,dt)) return;
    const threats=this.nearest(e,e.range,t=>t.kind==='hero'?-115:0,{structures:false});
    if (threats&&clearLine(e,threats,0)) {
      this.fight(e,threats,dt,{usePrimary:threats.kind==='hero',advance:false});return;
    }
    if (boss) {
      this.fight(e,boss,dt);
      return;
    }
    const next=this.structures[RED].find(t=>t.lane===plan.lane&&live(t)&&!this.protected(t));
    const goal=next??this.structures[RED][0];
    const wave=this.entities.some(m=>m.kind==='minion'&&m.team===BLUE&&m.lane===plan.lane&&live(m)&&within(m,goal,goal.range));
    if (wave&&within(goal,e,e.range)&&clearLine(e,goal,0)) {this.strike(e,goal);return;}
    const gate=laneProgress(plan.lane,goal),progress=laneProgress(plan.lane,e);
    const limit=wave?gate:Math.max(.40,gate-.12);
    this.navigate(e,lanePoint(plan.lane,Math.min(limit,progress+.07),e.slot===1?-21:21),dt);
  }

  monster(e,dt) {
    if (!live(e)) {
      if (this.time>=e.respawn) {
        e.x=e.home.x;e.y=e.home.y;e.hp=e.max;e.aggro=null;e.life++;
        if (e.boss) {e.pulse=null;e.nextPulse=this.time+1.6;}
        this.effect(e.boss?'guardian':'pulse',{x:e.x,y:e.y,team:WILD,size:e.boss?131:58,life:.95});
        if (e.boss) {this.message('镜渊守卫现身',WILD,'objective',e);this.event('guardian');}
      }
      return;
    }
    if (e.aggro&&(!live(e.aggro)||distance(e.aggro,e.home)>270||distance(e,e.home)>175)) e.aggro=null;
    if (e.boss&&e.pulse) {
      const pulse=e.pulse;
      if (!e.aggro) e.pulse=null;
      else if (this.time>=pulse.at) {
        e.pulse=null;
        this.effect('guardian',{x:pulse.x,y:pulse.y,area:pulse.area,team:WILD,size:GUARDIAN_PULSE.radius,life:.72});
        this.event('tremor',pulse);
        for (const team of this.heroes) for (const hero of team) {
          if (live(hero)&&withinFootprint(pulse.area,hero)) {
            this.damage(hero,GUARDIAN_PULSE.damage,e,'skill');
            hero.slow=Math.max(hero.slow,1.1);
          }
        }
      }
      return;
    }
    if (e.aggro) {
      if (e.boss&&this.time>=e.nextPulse&&within(e.aggro,e,GUARDIAN_PULSE.radius)) {
        const area={form:'circle',x:e.x,y:e.y,radius:GUARDIAN_PULSE.radius,cover:true};
        e.pulse={x:e.x,y:e.y,area,warnAt:this.time,at:this.time+GUARDIAN_PULSE.windup};
        e.nextPulse=this.time+GUARDIAN_PULSE.interval;
        this.event('guardianWarn',e);
        return;
      }
      if (within(e.aggro,e,e.range)&&clearLine(e,e.aggro,0)) this.strike(e,e.aggro);
      else this.navigate(e,e.aggro,dt);
    } else if (distance(e,e.home)>7) {
      this.navigate(e,e.home,dt);e.hp=Math.min(e.max,e.hp+dt*e.max*.35);
    } else e.hp=Math.min(e.max,e.hp+dt*e.max*.025);
  }

  direct(e,target,dt,amount=1) {
    const d=distance(e,target);
    if (d<1) return true;
    const move=Math.min(d,e.speed*dt*amount*(e.slow?.62:1)*(e.kind==='hero'&&this.buff[e.team]>this.time?1.095:1));
    const dx=(target.x-e.x)/d,dy=(target.y-e.y)/d;
    e.face=angleTo(e,target);
    const x=e.x,y=e.y;
    const advanced=moveOnGround(e,dx*move,dy*move);
    e.walk+=advanced;
    if (advanced>0) {
      if (e.kind==='hero') {
        const heading=Math.abs(advanced-move)<1e-7?e.face:Math.atan2(e.y-y,e.x-x);
        if (e.moveHeading===undefined||this.time-e.movedAt>.16) {
          e.moveFrom=this.time;e.turnAt=undefined;
        } else {
          let turn=heading-e.moveHeading;
          if (turn>Math.PI) turn-=2*Math.PI;
          if (turn<-Math.PI) turn+=2*Math.PI;
          if (Math.abs(turn)>.35) {e.turnAt=this.time;e.turnBank=clamp(turn,-1,1);}
        }
        e.moveHeading=heading;
      }
      e.movedAt=this.time;
    }
    return distance(e,target)<2.5;
  }
  navigate(e,goal,dt) {
    if (distance(e,goal)<5) return true;
    const radius=Math.min(e.r,16);
    if (clearLine(e,goal,radius)) { e.path=e.goal=null;return this.direct(e,goal,dt); }
    if ((!e.goal||distance(goal,e.goal)>78||!e.path?.length)&&this.time>=(e.pathAt??0)) {
      e.goal={x:goal.x,y:goal.y};e.path=route(e,nearestGround(goal.x,goal.y,radius),radius);e.pathAt=this.time+.36;
      e.waypoint=0;
    }
    if (!e.path?.length) return false;
    const way=e.path[e.waypoint];
    if (!way) {e.path=null;return false;}
    if (this.direct(e,way,dt)) e.waypoint++;
    return false;
  }

  strike(e,t) {
    if (e.attack||e.casting>.18||!live(t)||this.protected(t)||!clearLine(e,t,0)) return false;
    if (e.controlled&&this.riverPreparing) this.riverEngagedAt=this.time;
    e.face=angleTo(e,t);e.attack=e.rate*(1-(e.haste||0));
    if (e.kind==='hero') {
      const lead=Math.min(.19,e.attack*.28);
      e.swing={target:t,life:t.life,lead,at:this.time+lead};
      e.swingAt=this.time+lead;
      return true;
    }
    this.hit(e,t);
    return true;
  }
  resolveSwing(e) {
    const {target:t,life}=e.swing;
    e.swing=null;
    if (!live(e)||!live(t)||t.life!==life||!within(t,e,e.range)||this.protected(t)||!clearLine(e,t,0)||!this.visible(e.team,t)) {e.swingAt=undefined;return;}
    e.swingAt=this.time;
    this.hit(e,t);
  }
  hit(e,t) {
    e.face=angleTo(e,t);
    if (e.kind==='hero') e.reveal=this.time+1.2;
    let damage=e.power;
    if (e.kind==='hero'&&!e.controlled) damage*= (e.team===BLUE?this.difficulty.bluePower:this.difficulty.redPower)*(.78+Math.min(.64,this.time/500));
    if (e.range>=100) this.projectiles.push({x:e.x,y:e.y,source:e,target:t,life:t.life,power:damage,speed:e.kind==='hero'?710:490,travel:0,structure:e.kind==='tower'||e.kind==='core'});
    else {
      this.effect('arc',{x:e.x,y:e.y,angle:e.face,team:e.team,size:Math.min(79,e.range+10),life:.23});
      this.damage(t,damage,e,'basic');
    }
    if (e.kind==='hero' && (e.controlled || t.controlled)) this.event(e.type===1?'bow':e.range>=100?'bolt':'melee',e);
  }
  pick(e,range) {
    const locked=e.controlled?this.target:null;
    if (locked&&live(locked)&&!this.protected(locked)&&this.visible(e.team,locked)&&within(locked,e,range)) return locked;
    const enemy=this.nearest(e,range,zeroWeight);
    return enemy || this.nearest(e,range,zeroWeight,{wild:true});
  }
  basic() {
    const p=this.player;
    if (this.phase!=='playing'||!live(p)||p.attack||p.casting>.18) return;
    const locked=this.focusTarget;
    if (locked&&this.focusReach(locked)!=='ready') return;
    if (p.recall) this.cancelRecall();
    const t=locked||this.pick(p,p.range);
    if (t) this.strike(p,t);
    else {p.attack=.26;this.effect('arc',{x:p.x,y:p.y,angle:p.face,team:BLUE,size:43,life:.17});}
  }

  skill(i,aim) { return this.cast(this.player,i,aim); }
  previewSkill(i,point) {
    const p=this.player,skill=HEROES[p.type].skills[i];
    return skillFootprint(p,skill,point||this.focusTarget||this.pick(p,skill.range||skill.radius||80),!!point);
  }
  cast(e,i,aim) {
    const skill=HEROES[e.type].skills[i];
    if (!skill||this.phase!=='playing'||!live(e)||e.cooldowns[i]||e.casting>.18) return false;
    if (e.controlled&&i===2&&this.level<3) {this.notice('英雄升至 3 级后解锁绝技');return false;}
    if (e.controlled&&this.riverPreparing) this.riverEngagedAt=this.time;
    const picked=aim||(e.controlled&&this.focusTarget)||this.pick(e,skill.range||skill.radius||80);
    const face=picked&&distance(e,picked)>2?angleTo(e,picked):e.face;
    const area=skillFootprint(e,skill,picked,!!aim);
    if (e.controlled&&e.recall) this.cancelRecall();
    e.swing=null;e.swingAt=undefined;
    e.face=face;e.reveal=this.time+1.65;
    e.cooldowns[i]=(skill.cd+(e.controlled?0:this.difficulty.skillDelay))*(1-e.reduction);
    const level=e.controlled?this.level:this.riverDrill?3:clamp(1+Math.floor(this.time/33),1,8);
    const power=(skill.damage+(skill.damage?(level-1)*10:0))*(1+e.amp)*(e.controlled?1:(e.team===BLUE?this.difficulty.bluePower:this.difficulty.redPower)*.62);
    const pose={index:i,mode:skill.mode,face,from:this.time,release:null};
    const job={source:e,life:e.life,skill,i,power,x:e.x,y:e.y,area,face,pose};
    const warm=skill.mode==='nova'?i===2?.43:.20:skill.mode==='zone'?.22:0;
    pose.windup=warm;e.castPose=pose;
    e.casting=warm+.15;
    if (skill.mode==='zone') {
      for (let tick=0;tick<3;tick++) {
        const at=this.time+warm+tick*.57;
        this.casts.push({...job,power:power/3,at,warnAt:tick?at-.36:this.time,tick:tick+1});
      }
    } else if (warm) this.casts.push({...job,at:this.time+warm,warnAt:this.time});
    else this.impact(job);
    this.event(i===2?'ultimate':'skill',e);
    if (e.controlled) this.advanceTutorial(1);
    return true;
  }

  impact({source:e,skill,power,x,y,area,face,i,tick,pose}) {
    if (!live(e)) return;
    if (pose&&e.castPose===pose&&pose.release===null) pose.release=this.time;
    const {mode,radius,range,slow,shield,drain}=skill;
    const tint=HEROES[e.type].color;
    if (mode==='dash') {
      e.x=area.x;e.y=area.y;
      e.movedAt=e.moveHeading=undefined;
      e.path=e.goal=null;
      if (e.controlled) this.intent=null;
      if (shield) this.guard(e,shield,2.4);
      this.effect('dash',{x,y,tx:e.x,ty:e.y,angle:face,team:e.team,tint,size:24,life:.45});
      if (power) this.effect(i===2?'nova':'burst',{x:e.x,y:e.y,area,team:e.team,tint,size:radius,life:.48});
    } else if (mode==='ward') {
      this.effect('pulse',{x,y,area,team:e.team,tint,size:radius,life:.62});
      for (const a of this.heroes[e.team]) if (live(a)&&withinFootprint(area,a)) this.guard(a,shield,3.3);
    } else if (mode==='line') {
      this.effect('beam',{x,y,area,tx:x+Math.cos(face)*range,ty:y+Math.sin(face)*range,team:e.team,tint,size:radius,life:.38});
    } else if (mode==='sweep') {
      this.effect('slash',{x,y,area,angle:face,team:e.team,tint,size:range,life:.39});
    } else {
      this.effect(mode==='zone'?'rain':i===2?'nova':'burst',{x:area.x,y:area.y,area,team:e.team,tint,size:radius,tick,life:mode==='zone'?.32:i===2?.62:.40});
      if (mode==='zone') this.event('rain',area);
    }
    if (!power) return;
    for (const t of this.entities) {
      if (this.phase!=='playing') break;
      if (!live(t)||!enemyOf(e,t)||this.protected(t)||!withinFootprint(area,t)) continue;
      if (t.kind==='hero'&&slow) t.slow=Math.max(t.slow,slow);
      const amount=this.damage(t,power,e,'skill');
      if (drain&&t.kind==='hero') e.hp=Math.min(e.max,e.hp+amount*drain);
    }
  }
  guard(e,value,life) { e.shield=Math.max(e.shield,value); e.guard=Math.max(e.guard,life); }
  potion() {
    const p=this.player;
    if (this.phase!=='playing'||!live(p)||p.heal) return;
    if (p.hp>=p.max) {this.notice('生命值已满');return;}
    if (p.recall) this.cancelRecall();
    p.heal=24;p.hp=Math.min(p.max,p.hp+p.max*.30);
    this.effect('pulse',{x:p.x,y:p.y,team:BLUE,tint:'#96edb3',size:66,life:.66});this.event('heal');
  }
  recall() {
    const p=this.player;
    if (this.phase!=='playing'||!live(p)) return;
    if (this.riverDrill) {this.notice('河心演练无法回城，脱战后可回起点补给');return;}
    if (p.recall) {this.cancelRecall();return;}
    this.target=this.intent=this.focus=null;
    p.recall=3.3;
    this.event('recall',p);
  }
  cancelRecall() {this.player.recall=0;this.notice('回城已取消');}
  buy(i) {
    if (this.phase!=='playing'||this.items[i]||!ITEMS[i]||this.gold<ITEMS[i].cost||this.slotCount>=4) return false;
    this.gold-=ITEMS[i].cost;this.items[i]=true;this.slotCount++;
    this.applyItem(i,1);
    this.event('buy');this.notice(`已购买${ITEMS[i].name}`);this.advanceTutorial(3);return true;
  }
  sell(i) {
    if (this.phase!=='playing'||!this.items[i]) return false;
    this.gold+=Math.floor(ITEMS[i].cost*.65);this.items[i]=false;this.slotCount--;
    this.applyItem(i,-1);this.notice(`已出售${ITEMS[i].name}`);return true;
  }
  applyItem(i,direction) {
    const e=this.player;
    for (const [stat,value] of Object.entries(ITEMS[i].stats)) {
      e[stat]+=value*direction;
      if (stat==='max'&&live(e)) e.hp=clamp(e.hp+Math.max(0,value*direction),1,e.max);
    }
  }
  reward(gold,xp) {
    this.gold+=gold;this.stats.earned+=gold;this.xp+=xp;
    while (this.level<10&&this.xp>=this.level*90) {
      this.xp-=this.level*90;this.level++;
      this.player.max+=50;if(live(this.player))this.player.hp+=50;this.player.power+=5;
      this.event('level');this.notice(this.level===3?'升至 3 级，绝技已解锁':`升至 ${this.level} 级`);
    }
  }
  damage(e,value,source,kind='skill') {
    if (!live(e)||this.phase!=='playing'||this.protected(e)) return 0;
    let amount=value;
    if (source.team!==WILD&&this.buff[source.team]>this.time) amount*=1.18;
    if (e.kind==='tower'||e.kind==='core') {
      if (source.vanguard) amount*=1.75;
      const wave=this.entities.some(m=>m.kind==='minion'&&m.team===source.team&&live(m)&&within(m,e,e.range+30));
      if (!wave) {
        amount*=this.time>300?.47:.24;
        if (source.controlled&&this.time-(this.lastWarning??-10)>5) {this.lastWarning=this.time;this.notice('跟随己方小兵进塔，建筑会失去减伤');}
      }
    }
    if (e.kind==='hero') {
      if (e.recall&&e.controlled) this.cancelRecall();
      e.lastHit=this.time;e.reveal=this.time+1.05;
      if (source.controlled) e.tagged=this.time;
      if (source.kind==='hero') {
        const tower=this.structures[e.team].find(t=>live(t)&&within(source,t,t.range+2));
        if (tower) {source.underTower=e.team;source.aggroUntil=this.time+2.2;}
      }
      amount*=1-(kind==='basic'?e.armor:e.ward);
      if (e.shield) {const absorb=Math.min(e.shield,amount);e.shield-=absorb;amount-=absorb;}
    }
    if (e.kind==='monster'&&source.kind==='hero'&&live(source)) e.aggro=source;
    const dealt=Math.min(e.hp,amount);e.hp-=dealt;
    if (dealt>0) {
      e.flash=e.kind==='hero'?.20:.13;
      if (e.kind==='hero') e.hurtAngle=angleTo(source,e);
    }
    if (source.controlled||e.controlled) {
      if (source.controlled) this.stats.damage+=dealt;
      const blocked=dealt<=0,heavy=kind==='skill'&&dealt>=145;
      this.effect('contact',{x:e.x,y:e.y,team:source.team,blocked,heavy,
        angle:angleTo(source,e),size:Math.min(24,e.r+5),life:blocked?.25:.19});
      const key=blocked?'blockNumber':'damageNumber',current=e[key];
      if (current&&current.lifeId===e.life&&current.age<.14) {
        current.amount+=dealt;
        if (!blocked) current.text=String(Math.max(1,Math.round(current.amount)));
        if (heavy) current.size=20;
      } else {
        this.effect('number',{x:e.x,y:e.y,team:e.team,blocked,amount:dealt,lifeId:e.life,
          text:blocked?'格挡':String(Math.max(1,Math.round(dealt))),size:blocked?12:heavy?20:15,life:.65});
        e[key]=this.fx.at(-1);
      }
      if (this.time>=(this.nextHitCue??0)) {
        this.nextHitCue=this.time+.07;
        this.event(blocked?'block':heavy?'heavy':'impact',e);
      }
    }
    if (kind==='basic'&&source.leech&&live(source)) source.hp=Math.min(source.max,source.hp+dealt*source.leech);
    if (e.hp<=0) this.defeat(e,source);
    return dealt;
  }
  defeat(e,source) {
    const team=source.team;
    const p=this.player;
    e.life=(e.life||0)+1;
    if (e.kind==='tower'||e.kind==='core') e.charge=null;
    if (e.kind!=='hero') this.effect(e.kind==='core'?'nova':'burst',{x:e.x,y:e.y,team:e.team,size:e.kind==='core'?235:e.kind==='minion'?24:58,life:e.kind==='core'?1.65:.60});
    if (e.kind==='hero') {
      if (e.team===BLUE||this.groundVisible(BLUE,e)) {
        this.effect('fallen',{x:e.x,y:e.y,team:e.team,type:e.type,face:e.face,angle:e.hurtAngle,life:.72});
      }
      if (this.target===e) this.target=null;
      if (this.focus===e) this.focus=null;
      if (team!==WILD) this.score[team]++;
      e.respawn=Math.min(17,6.5+this.time/28);e.recall=e.casting=0;e.swing=null;e.swingAt=undefined;
      e.castPose=null;e.movedAt=e.moveHeading=undefined;
      if (e.controlled) {this.kda[1]++;this.target=this.intent=this.focus=null;this.event('death');}
      if (source.controlled) {this.kda[0]++;this.reward(135,137);this.event('kill');}
      else if (team===BLUE&&this.time-(e.tagged??-100)<7) {this.kda[2]++;this.reward(68,93);}
      this.message(`${source.name || (team===WILD?'野怪':source.kind==='minion'?'小兵':'防御塔')} 击败 ${e.name}`,team,'kill',e);
    } else if (e.kind==='tower') {
      this.message(`${TEAM_NAMES[e.team]}${LANE_NAMES[e.lane]}${e.tier?'外塔':'内塔'}已倒塌`,team,'objective',e);
      if (team===BLUE) {this.stats.towers++;this.reward(134,98);this.advanceTutorial(4);}
      this.event('tower');
    } else if (e.kind==='minion'&&team===BLUE) {
      if (source.controlled) {this.stats.minions++;this.reward(e.siege?56:28,e.siege?69:44);}
      else if (live(p)&&distance(e,p)<189) this.reward(6,24);
    } else if (e.kind==='monster') {
      e.aggro=null;e.pulse=null;e.respawn=this.time+(e.boss?84:39);
      if (team===BLUE) { this.stats.monsters++;this.reward(e.boss?185:86,e.boss?175:95); }
      if (e.boss&&team!==WILD) {
        this.buff[team]=this.time+43;
        this.message(`${TEAM_NAMES[team]}夺取镜渊之力`,team,'objective',e);this.event('guardian');
        this.effect('guardian',{x:e.x,y:e.y,team,size:185,life:1.25});
        if (this.riverDrill) {this.winner=team;this.phase='ended';}
        else {
          const preferred=team===BLUE?0:1,other=1-preferred;
          const lane=this.towers(1-team,other)<this.towers(1-team,preferred)?other:preferred;
          const at=this.nextWave+(this.nextWave-this.time<VANGUARD_NOTICE?WAVE_PERIOD:0);
          this.vanguard[team]={lane,at};
        }
      }
    }
    if (source.controlled&&e.team!==BLUE&&e.kind!=='tower'&&e.kind!=='core') this.advanceTutorial(2);
    if (e.kind==='core') {
      this.record(`${TEAM_NAMES[e.team]}水晶告破，${TEAM_NAMES[team]}胜利`,team,'end',e);
      this.winner=team;this.phase='ended';this.event('end');
    }
  }
}
