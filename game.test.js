import test from 'node:test';
import assert from 'node:assert/strict';
import { Game,RIVER_LIMIT,RIVER_PREP_TIME } from './game.js';
import { BASE,BUSHES,CAMPS,OBSTACLES,LANES,lanePoint,laneProgress } from './map.js';
import { BLUE,RED,WILD,HEROES,ITEMS } from './data.js';
import { dashEndpoint,distance,passable,clearLine,route,moveOnGround } from './navigation.js';
import { matchResult,readResults } from './results.js';
import { SCOUT_COOLDOWN,SCOUT_DURATION } from './vision.js';
import { pendingWarning,withinFootprint } from './combat-geometry.js';
import { CLIFFS,behindCliff } from './terrain.js';

const running=(hero=0,options={})=>{const g=new Game(hero,options);g.start();return g;};
const advance=(g,seconds,input)=>{for(let i=0;i<Math.round(60*seconds);i++)g.step(1/60,input);};
const housing=(g,side,lane)=>g.structures[side].filter(e=>e.lane===lane);

test('standable ground north and south of each cliff has distinct sprite depth',()=>{
  for (const [i,cliff] of CLIFFS.entries()) {
    const {x,y,rx,ry}=OBSTACLES[i];
    const far={x,y:y-ry-18},near={x,y:y+ry+18};
    assert.ok(passable(far.x,far.y,16));
    assert.ok(passable(near.x,near.y,16));
    assert.equal(behindCliff(far,cliff),true);
    assert.equal(behindCliff(near,cliff),false);
    assert.equal(behindCliff({x:x+rx+50,y},cliff),false);
    assert.equal(clearLine(far,near,0),false);
  }
});

test('both lane corridors, towers and camp entrances remain passable',()=>{
  for (let lane=0;lane<LANES.length;lane++) {
    for (let i=0;i<=100;i++) {
      for (const offset of [-16,16]) {
        const p=lanePoint(lane,i/100,offset);
        assert.ok(passable(p.x,p.y,16),`lane ${lane} at ${i}% offset ${offset}`);
      }
      const p=lanePoint(lane,i/100);
      assert.ok(Math.abs(laneProgress(lane,p)-i/100)<1e-8);
    }
    for (const p of [BASE[0],BASE[1],...CAMPS]) assert.ok(route(lanePoint(lane,.36),p).length>0);
  }
});

test('navigation routes around a cliff without allowing a unit to tunnel',()=>{
  const o=OBSTACLES[0];
  const a={x:o.x-o.rx-26,y:o.y,r:16},b={x:o.x+o.rx+26,y:o.y};
  assert.equal(clearLine(a,b,16),false);
  const path=route(a,b,16);
  assert.ok(path.length>1);
  for (let i=0;i<path.length;i++) assert.ok(clearLine(i?path[i-1]:a,path[i],16));
  const x=a.x;
  moveOnGround(a,b.x-a.x,0);
  assert.equal(a.x,x);
});

test('outer tower gates its inner tower; either breached lane exposes the crystal and resolves victory',()=>{
  for (const side of [BLUE,RED]) {
    const g=running();
    const core=g.structures[side][0],source=g.heroes[1-side][0];
    const [inner,outer]=housing(g,side,1);
    g.damage(inner,100000,source);g.damage(core,100000,source);
    assert.equal(inner.hp,inner.max);assert.equal(core.hp,core.max);
    g.damage(outer,100000,source);g.damage(core,100000,source);
    assert.equal(core.hp,core.max);
    g.damage(inner,100000,source);
    assert.equal(g.towers(side),2);
    g.damage(core,100000,source);
    assert.equal(g.phase,'ended');assert.equal(g.winner,1-side);
    const time=g.time;advance(g,25);assert.equal(g.time,time);
  }
});

test('a living friendly wave removes structural damage resistance',()=>{
  const g=running(), p=g.player;
  const tower=housing(g,RED,0)[1];
  assert.equal(g.damage(tower,100,p),24);
  const m=g.add('minion',BLUE,{x:tower.x-50,y:tower.y},200,{r:10});
  assert.equal(g.damage(tower,100,p),100);
  m.hp=0;
  assert.equal(g.damage(tower,100,p),24);
});

test('pause freezes both lane waves, movement, resource gain and cooldowns',()=>{
  const g=running();g.skill(0);advance(g,1);
  for (const side of [BLUE,RED]) for (const lane of [0,1]) assert.ok(g.entities.some(e=>e.team===side&&e.lane===lane&&e.kind==='minion'));
  const snapshot=()=>[g.time,g.wave,g.gold,g.player.x,g.player.cooldowns[0]];
  const before=snapshot();g.togglePause();advance(g,15,{x:1});assert.deepEqual(snapshot(),before);
  g.togglePause();advance(g,13);assert.equal(g.wave,before[1]+1);assert.equal(g.player.cooldowns[0],0);
});

test('both player teams can take the guardian, buff is timed, and guardian respawns',()=>{
  for (const side of [BLUE,RED]) {
    const g=running();advance(g,49);
    const guardian=g.neutral.find(e=>e.boss),source=g.heroes[side][0];
    assert.equal(guardian.team,WILD);assert.equal(guardian.hp,guardian.max);
    g.damage(guardian,3000,source);
    assert.equal(guardian.hp,0);assert.ok(g.buff[side]>g.time);assert.equal(g.buff[1-side],0);
    const t=g.heroes[1-side][0];
    assert.ok(g.damage(t,100,source)>100);
    advance(g,44);assert.ok(g.buff[side]<=g.time);assert.equal(guardian.hp,0);
    advance(g,41);assert.ok(guardian.hp>0);
  }
});

test('jungle brush conceals a champion until entered or revealed',()=>{
  const g=running();
  const p=g.player, foe=g.heroes[RED][0], brush=BUSHES[0];
  foe.x=brush.x;foe.y=brush.y;
  assert.equal(g.visible(BLUE,foe),false);
  p.x=brush.x-12;p.y=brush.y;assert.equal(g.visible(BLUE,foe),true);
  p.x=brush.x-125;
  assert.equal(g.visible(BLUE,foe),false);
  foe.reveal=g.time+1;assert.equal(g.visible(BLUE,foe),true);
  Object.assign(p,p.home);assert.equal(g.visible(BLUE,foe),g.groundVisible(BLUE,foe));
});

test('ultimate unlocks at level 3; area warnings resolve after the target can move',()=>{
  const g=running(2);
  const p=g.player, t=g.heroes[RED][0];
  assert.equal(g.skill(2),false);
  g.reward(0,270);assert.equal(g.level,3);
  p.x=900;p.y=600;t.x=1040;t.y=590;
  const aim={x:t.x,y:t.y};
  assert.equal(g.skill(2,aim),true);assert.equal(t.hp,t.max);
  t.x=1530;t.y=1060;
  advance(g,.5);assert.equal(t.hp,t.max);
  assert.ok(p.cooldowns[2]>0);
});

test('recall cancels on movement or damage and successful recall returns to fountain',()=>{
  const g=running();const p=g.player, h=g.heroes[RED][0];
  p.x=555;p.y=118;g.recall();g.click(585,122);advance(g,.5);
  assert.ok(Math.abs(p.x-585)<5);
  g.recall();g.damage(p,40,h);assert.equal(p.recall,0);
  g.recall();advance(g,3.5);assert.ok(distance(p,p.home)<1);
});

test('selling returns gold and reverses stats without bypassing death or item cap',()=>{
  const g=running(),p=g.player;g.gold=3000;
  const max=p.max;g.damage(p,2000,g.heroes[RED][0]);
  assert.equal(g.buy(2),true);assert.equal(p.hp,0);assert.equal(p.max,max+220);
  for (const i of [0,1,3]) assert.equal(g.buy(i),true);
  assert.equal(g.buy(4),false);
  const balance=g.gold;
  assert.equal(g.sell(2),true);assert.equal(g.gold-balance,Math.floor(ITEMS[2].cost*.65));
  assert.equal(p.max,max);assert.equal(p.hp,0);
  assert.equal(g.buy(4),true);advance(g,7);assert.equal(p.hp,p.max);
});

test('each kit can cast its three distinct abilities after leveling',()=>{
  for(let type=0;type<HEROES.length;type++){
    const g=running(type),p=g.player;g.reward(0,270);
    p.x=895;p.y=602;
    for (let i=0;i<3;i++) {
      assert.equal(g.skill(i,{x:p.x+90,y:p.y}),true,`${type}:${i}`);
      assert.ok(p.cooldowns[i]>0);
      advance(g,1);
    }
  }
});

function playMatch(type,lane,difficulty,inputs=true) {
  const g=running(type,{difficulty}),p=g.player;
  let peak=0;
  for (let i=0;i<60*340&&g.phase==='playing';i++) {
    if (inputs&&i%15===0&&p.hp) {
      for (const k of [0,2,5,1]) g.buy(k);
      if (p.hp<p.max*.63) g.potion();
      if (p.hp<p.max*.27&&distance(p,BASE[BLUE])>130) {if (!p.recall) g.recall();}
      else if (!p.recall) {
        const target=g.nearest(p,265,t=>t.kind==='hero'?-37:t.kind==='minion'?-16:15);
        if (target) {
          const d=distance(p,target);
          g.click(target.x,target.y);
          if (d<205) g.skill(0,target);
          if (target.kind==='hero'&&d<162) {g.skill(2,target);if(p.hp<p.max*.78)g.skill(1,target);}
        } else {
          const lead=lanePoint(lane,Math.min(.975,laneProgress(lane,p)+.10));
          const tower=g.structures[RED].find(t=>t.lane===lane&&t.hp&&!g.protected(t));
          if (tower&&distance(lead,tower)<165&&distance(p,tower)<180) g.click(tower.x,tower.y);
          else g.click(lead.x,lead.y);
        }
      }
    }
    g.step(1/60);
    peak=Math.max(peak,g.entities.length);
  }
  return {g,peak};
}

test('all five kits can win full matches using only normal player inputs',()=>{
  for (const [hero,lane,difficulty] of [[0,0,1],[1,0,1],[2,1,1],[3,1,1],[4,0,2]]) {
    const {g,peak}=playMatch(hero,lane,difficulty);
    assert.equal(g.phase,'ended',HEROES[hero].name);
    assert.equal(g.winner,BLUE);
    const result=matchResult(g);
    assert.equal(result.hero,hero);assert.equal(result.stats.minions,g.stats.minions);
    assert.deepEqual(readResults(JSON.parse(JSON.stringify([result]))),[result]);
    assert.ok(g.wave>2&&g.level>=3&&g.stats.minions>0);
    assert.ok(peak<100,'minions from previous waves should not accumulate without bound');
  }
});

test('AI can settle a full battle without player input',()=>{
  const {g,peak}=playMatch(0,0,1,false);
  assert.equal(g.phase,'ended');
  assert.ok([BLUE,RED].includes(g.winner));
  assert.equal(g.structures[1-g.winner][0].hp,0);
  assert.equal(matchResult(g).win,g.winner===BLUE);
  assert.ok(peak<100);
});

test('training advances by player actions, not time or unrelated purchases',()=>{
  const g=running(0,{training:true}),p=g.player;
  assert.equal(g.tutorial,0);
  advance(g,2.2,{x:0,y:-1});
  assert.equal(g.tutorial,1);
  assert.ok(g.buy(4));
  assert.equal(g.tutorial,1);
  assert.ok(g.skill(0));
  assert.equal(g.tutorial,2);
  g.damage(g.heroes[RED][0],2000,p);
  assert.equal(g.tutorial,3);
  advance(g,Math.ceil((ITEMS[0].cost-g.gold)/7.2)+1);
  assert.ok(g.buy(0));
  assert.equal(g.tutorial,4);
  g.damage(housing(g,RED,0)[1],10000,p);
  assert.equal(g.tutorial,5);
});

test('a newly respawned hero cannot grant credit from the previous life',()=>{
  const g=running(),target=g.heroes[RED][0],ally=g.heroes[BLUE][1];
  g.damage(target,10,g.player);
  g.damage(target,3000,ally);
  assert.equal(g.kda[2],1);
  advance(g,6.7);
  assert.ok(target.hp>0);
  g.damage(target,3000,ally);
  assert.equal(g.kda[2],1);
});

test('melee basic attack lands after the windup, or misses if its target walks away',()=>{
  const g=running();
  const p=g.player,t=g.heroes[RED][0];
  p.x=895;p.y=600;t.x=956;t.y=600;t.casting=10;
  const before=t.hp;
  assert.equal(g.strike(p,t),true);
  assert.equal(t.hp,before);
  advance(g,.08);assert.equal(t.hp,before);
  advance(g,.15);assert.ok(t.hp<before);
  p.attack=0;
  assert.equal(g.strike(p,t),true);
  t.x=1110;
  const after=t.hp;
  advance(g,.24);
  assert.equal(t.hp,after);
});

test('a hero killed during an attack windup cannot release the pending shot',()=>{
  const g=running(1),p=g.player,t=g.heroes[RED][0];
  p.x=895;p.y=600;t.x=991;t.y=600;
  assert.equal(g.strike(p,t),true);
  g.damage(p,p.max*3,t);
  advance(g,.23);
  assert.ok(!g.projectiles.some(b=>b.source===p));
  assert.equal(t.hp,t.max);
});

test('a dash toward a cliff lands at the same collision-limited position as the preview',()=>{
  const g=running(),p=g.player,o=OBSTACLES[0];
  p.x=o.x-o.rx-55;p.y=o.y;
  g.direct(p,{x:p.x+19,y:p.y},1/60);
  assert.equal(p.moveHeading,0);
  const wall={x:p.x+HEROES[0].skills[1].range,y:p.y};
  const preview=dashEndpoint(p,0,HEROES[0].skills[1].range);
  assert.ok(preview.x>p.x && preview.x<o.x-o.rx);
  assert.equal(g.skill(1,wall),true);
  assert.deepEqual([p.x,p.y],[preview.x,preview.y]);
  assert.ok(passable(p.x,p.y,p.r));
  assert.equal(p.moveHeading,undefined);
});

test('a blocked step does not advance gait, and turning through west takes the short arc',()=>{
  const g=running(),p=g.player;
  p.x=p.r;p.y=200;
  g.direct(p,{x:0,y:200},1/60);
  assert.equal(p.walk,0);
  assert.equal(p.movedAt,undefined);
  p.x=120;
  g.direct(p,{x:40,y:p.y+12},1/60);
  g.direct(p,{x:40,y:p.y-12},1/60);
  assert.equal(p.turnAt,undefined);
  g.direct(p,{x:p.x,y:p.y-80},1/60);
  assert.equal(p.turnAt,g.time);
  assert.ok(p.turnBank>0);
});

test('discard an unfinished match and tolerate old or corrupt history rows',()=>{
  assert.equal(matchResult(running()),null);
  const older={hero:1,time:180,kda:[2,1,3],win:true};
  const corrupt={...older,hero:'constructor'};
  const partial={...older,stats:{damage:123}};
  const records=readResults([null,corrupt,{...older,kda:[1,-2,4]},partial]);
  assert.deepEqual(records,[{...older,training:false,difficulty:null,stats:null,timeline:[]}]);
});

test('the guardian warns before impact and the warning can be dodged or interrupted',()=>{
  for (const outcome of ['hit','dodge','interrupt']) {
    const g=running(),p=g.player;
    const guardian=g.neutral.find(e=>e.boss);
    guardian.respawn=0;
    advance(g,1/60);
    p.x=guardian.x+100;p.y=guardian.y;
    guardian.attack=100;
    guardian.nextPulse=g.time;
    g.damage(guardian,25,p);
    advance(g,.1);
    assert.ok(guardian.pulse);
    assert.deepEqual(g.events.find(e=>e.kind==='guardianWarn'),{kind:'guardianWarn',x:guardian.pulse.x,y:guardian.pulse.y});
    assert.ok(!g.events.some(e=>e.kind==='tremor'));
    const hp=p.hp;
    if (outcome==='dodge') p.x=guardian.x+167;
    if (outcome==='interrupt') g.damage(guardian,3000,p);
    advance(g,1);
    assert.equal(guardian.pulse,null);
    assert.equal(g.events.some(e=>e.kind==='tremor'),outcome!=='interrupt');
    if (outcome==='hit') {assert.ok(p.hp<hp);assert.ok(p.slow>0);}
    else {assert.equal(p.hp,p.max);assert.equal(p.slow,0);}
  }
});

test('AI can contest the next guardian after a previous buff expires',()=>{
  const g=running(),guard=g.neutral.find(e=>e.boss),ally=g.heroes[BLUE][2];
  g.time=100;guard.hp=guard.max;
  ally.x=guard.x-180;ally.y=guard.y;
  g.buff[BLUE]=101;
  g.bot(ally,1/60);
  assert.equal(ally.goBoss,false);
  g.time=102;
  g.bot(ally,1/60);
  assert.equal(ally.goBoss,true);
});

test('defend routes both allies home, while issuing orders leaves the player and enemy independent',()=>{
  const g=running();
  const allies=g.heroes[BLUE].slice(1);
  for (const [i,e] of allies.entries()) Object.assign(e,lanePoint(i,.62));
  const positions=allies.map(({x,y})=>({x,y}));
  const before=g.player.x;
  assert.equal(g.issueOrder('guardian'),false);
  assert.equal(g.issueOrder('defend'),true);
  assert.equal(g.issueOrder('lower'),false,'prevents accidental repeated orders');
  for (const e of allies) g.bot(e,.25);
  for (const [i,e] of allies.entries()) assert.ok(distance(e,BASE[BLUE])<distance(positions[i],BASE[BLUE]));
  assert.equal(g.player.x,before);
  g.time=23;assert.equal(g.activeOrder,null);
  assert.equal(g.issueOrder('auto'),false);
});

test('guardian order ends on capture and objective timeline retains positions through persistence',()=>{
  const g=running(),guard=g.neutral[2],p=g.player;
  guard.hp=guard.max;g.time=60;
  assert.equal(g.issueOrder('guardian'),true);
  assert.equal(g.activeOrder.plan.id,'guardian');
  g.damage(guard,3000,p);
  assert.equal(g.activeOrder,null);
  for (const e of [...housing(g,RED,0)].reverse()) g.damage(e,100000,p);
  g.damage(g.structures[RED][0],100000,p);
  const [result]=readResults(JSON.parse(JSON.stringify([matchResult(g)])));
  assert.ok(result.timeline.some(e=>e.kind==='order'&&distance(e,guard.home)<1));
  assert.ok(result.timeline.some(e=>e.kind==='objective'&&e.team===BLUE&&e.text.includes('夺取')));
  assert.equal(result.timeline.at(-1).kind,'end');
  assert.equal(distance(result.timeline.at(-1),BASE[RED]),0);
});

test('a timeline drops bad spatial samples without losing the rest of the match report',()=>{
  const event={time:2,kind:'order',team:0,text:'推进上路',x:180,y:30};
  const [result]=readResults([{hero:1,time:10,kda:[2,0,1],win:true,timeline:[{...event,x:-1},{...event,time:20},event,{...event,kind:'missing'}]}]);
  assert.deepEqual(result.timeline,[event]);
});

test('allies assigned to a lane advance along it but wait outside tower range without a wave',()=>{
  for (const [order,lane] of [['upper',0],['lower',1]]) {
    const g=running(),ally=g.heroes[BLUE][1],tower=housing(g,RED,lane)[1];
    Object.assign(ally,lanePoint(lane,.40));
    assert.ok(g.issueOrder(order));
    for (let i=0;i<180;i++) g.bot(ally,1/60);
    assert.ok(laneProgress(lane,ally)>.47);
    assert.ok(distance(ally,tower)>tower.range+ally.r);
    assert.equal(tower.hp,tower.max);
  }
});

test('guardian orders make nearby allies escape a telegraph before attacking another enemy',()=>{
  const g=running(),boss=g.neutral[2],ally=g.heroes[BLUE][1],enemy=g.heroes[RED][0];
  Object.assign(ally,{x:boss.x+90,y:boss.y});
  Object.assign(enemy,{x:boss.x+60,y:boss.y+8});
  boss.hp=boss.max;
  boss.pulse={x:boss.x,y:boss.y,at:1,area:{form:'circle',x:boss.x,y:boss.y,radius:126,cover:true}};
  assert.ok(g.issueOrder('guardian'));
  const before=distance(ally,boss);
  for(let i=0;i<10;i++) g.bot(ally,1/60);
  assert.ok(distance(ally,boss)>before+10);
  assert.equal(ally.attack,0);
  assert.equal(ally.cooldowns[0],0);
});

test('team sight gates both factions, including enemies and neutral camps beyond the front line',()=>{
  const g=running();
  const p=g.player,red=g.heroes[RED][0],camp=g.neutral[2];
  assert.equal(g.visible(RED,p),false);
  assert.equal(g.visible(BLUE,red),false);
  assert.equal(g.visible(BLUE,camp),false);
  g.click(red.x,red.y);
  assert.equal(g.target,null);
  assert.ok(g.intent,'a click into fog still gives a movement order');
  const unit=g.add('minion',BLUE,{x:camp.x,y:camp.y+100},140,{r:10});
  Object.assign(red,{x:camp.x,y:camp.y});
  assert.equal(g.visible(BLUE,red),true);
  assert.equal(g.visible(BLUE,camp),true);
  unit.hp=0;
  assert.equal(g.visible(BLUE,camp),false);
  assert.equal(g.visible(BLUE,red),false);
  assert.equal(g.visible(BLUE,g.structures[RED][0]),true,'strategic structures are public');
  const core=g.structures[RED][0];
  g.click(core.x,core.y);
  assert.deepEqual(g.intent,{x:core.x,y:core.y},'known positions in fog remain valid waypoints');
});

test('scout reveals a hidden hero to Blue until expiry and only refreshes after cooldown',()=>{
  const g=running(),p=g.player,foe=g.heroes[RED][0],brush=BUSHES[0];
  Object.assign(foe,{x:brush.x,y:brush.y});
  Object.assign(p,{x:brush.x-113,y:brush.y});
  assert.equal(g.visible(BLUE,foe),false);
  assert.equal(g.deployScout(),true);
  assert.equal(g.deployScout(),false);
  assert.equal(g.visible(BLUE,foe),true);
  g.click(foe.x,foe.y);assert.equal(g.target,foe);
  g.click(foe.x,foe.y,true);assert.equal(g.target,null,'minimap click only moves');
  assert.deepEqual(g.intent,{x:foe.x,y:foe.y});
  g.togglePause();advance(g,3);assert.ok(g.activeScout);assert.equal(g.deployScout(),false);g.togglePause();
  g.time=SCOUT_DURATION;
  assert.equal(g.activeScout,null);assert.equal(g.visible(BLUE,foe),false);
  assert.equal(g.deployScout(),false);
  g.time=SCOUT_COOLDOWN;
  p.hp=0;assert.equal(g.deployScout(),false);
  p.hp=p.max;assert.equal(g.deployScout(),true);
});

test('tapping a visible hero or tower on its high silhouette selects the unit',()=>{
  const g=running(),hero=g.heroes[RED][0],tower=housing(g,RED,0)[1];
  Object.assign(g.player,{x:tower.x-74,y:tower.y+42});
  Object.assign(hero,{x:tower.x-113,y:tower.y+22});
  hero.reveal=g.time+1;
  g.click(hero.x,hero.y-48);
  assert.equal(g.target,hero);
  g.click(tower.x,tower.y-71);
  assert.equal(g.target,tower);
  g.click(tower.x+48,tower.y-65);
  assert.equal(g.target,null);
  assert.ok(g.intent);
});

test('a foreground hero wins a tap where two enemy silhouettes overlap',()=>{
  const g=running(),[back,front]=g.heroes[RED];
  Object.assign(g.player,{x:860,y:615});
  Object.assign(back,{x:910,y:590,reveal:1});
  Object.assign(front,{x:910,y:617,reveal:1});
  g.click(910,578);
  assert.equal(g.target,front);
});

test('river practice opens with live guardian, affordable gear and ready ultimates without altering regular starts',()=>{
  for (let hero=0;hero<HEROES.length;hero++) {
    const g=running(hero,{scenario:'river'}),p=g.player,boss=g.neutral[2];
    const openingGold=g.gold;
    assert.ok(g.heroes.flat().every(e=>passable(e.x,e.y,e.r)));
    assert.ok(g.entities.every(e=>e.kind!=='tower'&&e.kind!=='core'));
    assert.ok(g.visible(BLUE,boss)&&g.visible(RED,boss));
    assert.equal(g.issueOrder('upper'),false);
    assert.equal(g.issueOrder('guardian'),true);
    assert.equal(g.buy(0),true);
    assert.equal(g.skill(2,boss),true);
    g.recall();assert.equal(p.recall,0);
    advance(g,12);
    assert.ok(g.entities.every(e=>e.kind!=='minion'));
    assert.ok(g.neutral.slice(0,2).every(e=>e.hp===0));
    const retry=running(hero,{scenario:'river'});
    assert.equal(retry.player.type,p.type);assert.equal(retry.gold,openingGold);assert.equal(retry.time,0);
    assert.equal(retry.slotCount,0);assert.deepEqual(retry.player.cooldowns,[0,0,0]);
  }
  const g=running();advance(g,1);
  assert.ok(g.entities.some(e=>e.kind==='minion'));
  assert.equal(g.neutral[2].hp,0);assert.equal(g.skill(2),false);
});

test('river practice allows safe preparation, then engages by time or player initiative',()=>{
  const g=running(0,{difficulty:2,scenario:'river'}),{player:p}=g,boss=g.neutral[2],x=p.x;
  assert.ok(g.issueOrder('guardian'));
  advance(g,1/4,{x:1,y:0});advance(g,RIVER_PREP_TIME-.5);
  assert.ok(p.x>x);
  assert.ok(g.heroes.flat().every(hero=>hero.hp===hero.max));
  assert.equal(boss.hp,boss.max);
  assert.equal(g.casts.length,0);
  assert.equal(g.riverPreparing,true);
  advance(g,2);
  assert.equal(g.riverPreparing,false);
  assert.ok(boss.hp<boss.max);
  assert.ok(g.heroes.flat().filter(hero=>!hero.controlled).every(hero=>hero.cooldowns[2]===0));
  const early=running(0,{scenario:'river'});
  assert.ok(early.skill(2));
  assert.equal(early.riverPreparing,false);
});

test('river practice settles on the guardian final hit or the active-time limit, never in normal history',()=>{
  for (const team of [BLUE,RED]) {
    const g=running(0,{scenario:'river'}),boss=g.neutral[2];
    g.damage(boss,boss.hp,g.heroes[team][0]);
    assert.equal(g.phase,'ended');assert.equal(g.winner,team);assert.equal(matchResult(g),null);
  }
  const g=running(0,{scenario:'river'});
  g.time=RIVER_LIMIT-.25;g.togglePause();advance(g,1);
  assert.equal(g.time,RIVER_LIMIT-.25);
  g.togglePause();advance(g,1);
  assert.equal(g.phase,'ended');assert.equal(g.winner,null);assert.equal(matchResult(g),null);
});

test('each arrow-rain warning matches its own damage window and cast location',()=>{
  const g=running(1),p=g.player;
  g.reward(0,270);
  Object.assign(p,{x:750,y:600});
  const target=g.heroes[RED][0];
  Object.assign(target,{x:900,y:600,casting:5,lastHit:0});
  assert.ok(g.skill(2,target));
  const jobs=[...g.casts];
  assert.deepEqual(jobs.map(job=>job.tick),[1,2,3]);
  const hp=target.hp;
  for (const job of jobs) {
    assert.ok(pendingWarning(job,job.at-.02));
    assert.equal(pendingWarning(job,job.warnAt-.01),false);
  }
  advance(g,.18);
  assert.equal(target.hp,hp);
  advance(g,.09);
  assert.ok(target.hp<hp);
  assert.equal(pendingWarning(jobs[0],g.time),false);
  assert.equal(pendingWarning(jobs[1],g.time),false);
  advance(g,.20);
  assert.ok(pendingWarning(jobs[1],g.time));
  const afterFirst=target.hp;
  target.y+=jobs[1].area.radius+target.r+1;
  advance(g,.39);
  assert.equal(target.hp,afterFirst);
  target.y=jobs[2].area.y;
  advance(g,.54);
  assert.ok(target.hp<afterFirst);
});

test('a released area cast stops warning and damaging after its caster dies',()=>{
  const g=running(1),p=g.player;
  Object.assign(p,{x:750,y:600});
  g.reward(0,270);
  const foe=g.heroes[RED][0];
  assert.ok(g.skill(2,{x:900,y:600}));
  const [first]=g.casts;
  assert.ok(pendingWarning(first,g.time));
  g.damage(p,p.max*3,foe);
  assert.equal(pendingWarning(first,g.time),false);
  const target=g.add('monster',WILD,{x:900,y:600},1000,{r:10,home:{x:900,y:600}});
  advance(g,1.5);
  assert.equal(target.hp,target.max);
});

test('line preview intersects units at its edge but a cliff blocks the actual hit',()=>{
  const g=running(1),p=g.player,o=OBSTACLES[3];
  Object.assign(p,{x:o.x-o.rx-36,y:o.y});
  const add=(x,y)=>g.add('monster',WILD,{x,y},1000,{r:10});
  const exposed=add(p.x+20,p.y+29),outside=add(p.x+20,p.y+31),covered=add(o.x+o.rx+30,o.y);
  const aim={x:p.x+HEROES[1].skills[0].range,y:p.y};
  const preview=g.previewSkill(0,aim);
  assert.ok(withinFootprint(preview,exposed));
  assert.equal(withinFootprint(preview,outside),false);
  assert.equal(withinFootprint(preview,covered),false);
  assert.ok(g.skill(0,aim));
  assert.ok(exposed.hp<exposed.max);
  assert.equal(outside.hp,outside.max);
  assert.equal(covered.hp,covered.max);
  assert.deepEqual(g.fx.find(f=>f.kind==='beam').area,preview);
});

test('fully absorbed damage shows a block, while a heavy hit shows actual HP loss',()=>{
  const g=running(),p=g.player,foe=g.heroes[RED][0];
  p.shield=100;
  assert.equal(g.damage(p,100,foe),0);
  assert.equal(p.hp,p.max);
  assert.equal(g.fx.find(f=>f.kind==='number').text,'格挡');
  assert.ok(g.events.some(e=>e.kind==='block'));
  g.time+=.08;
  assert.equal(g.damage(p,160,foe),160);
  assert.equal(p.hp,p.max-160);
  assert.ok(g.fx.some(f=>f.kind==='contact'&&f.heavy&&!f.blocked));
  assert.ok(g.events.some(e=>e.kind==='heavy'));
});

test('damage feedback combines simultaneous losses on one target without combining blocks or later hits',()=>{
  const g=running(),p=g.player,[foe,other]=g.heroes[RED];
  g.damage(foe,30,p);g.damage(foe,52,p);
  g.damage(other,20,p);
  g.guard(foe,50,1);g.damage(foe,25,p);
  assert.deepEqual(g.fx.filter(f=>f.kind==='number').map(f=>f.text),['82','20','格挡']);
  advance(g,.17);g.damage(foe,73,p);
  assert.deepEqual(g.fx.filter(f=>f.kind==='number').map(f=>f.text),['82','20','格挡','48']);
  assert.equal(g.stats.damage,150);
});

test('a late guardian capture leaves time to redirect one vanguard before the next eligible wave',()=>{
  const g=running(),boss=g.neutral[2];
  g.time=49;g.nextWave=50.7;
  assert.equal(g.chooseVanguardLane(1),false);
  boss.hp=boss.max;g.damage(boss,boss.hp,g.player);
  assert.equal(g.vanguard[BLUE].lane,0);
  assert.ok(g.vanguard[BLUE].at-g.time>=4);
  assert.equal(g.chooseVanguardLane(2),false);
  g.togglePause();assert.equal(g.chooseVanguardLane(1),false);g.togglePause();
  assert.ok(g.chooseVanguardLane(1));
  advance(g,2);
  assert.equal(g.entities.some(e=>e.vanguard),false,'a wave already near departure is not upgraded');
  advance(g,13);
  const [unit,...duplicates]=g.entities.filter(e=>e.vanguard);
  assert.equal(duplicates.length,0);
  assert.equal(unit.team,BLUE);assert.equal(unit.lane,1);assert.ok(passable(unit.x,unit.y,unit.r));
  assert.equal(g.chooseVanguardLane(0),false);
  assert.ok(g.timeline.some(event=>event.team===BLUE&&event.text.includes('先锋已出动：暮影下路')));
  g.damage(unit,unit.hp*2,g.heroes[RED][0]);
  advance(g,13);
  assert.ok(g.entities.every(e=>!e.vanguard),'later waves must not repeat the same reward');
});

test('the enemy vanguard follows the opened lane and cannot bypass tower protection',()=>{
  const g=running(),boss=g.neutral[2],source=g.heroes[RED][0];
  const [inner,outer]=housing(g,BLUE,0);
  g.time=48;g.nextWave=58;boss.hp=boss.max;
  g.damage(outer,outer.hp*10,source);
  g.damage(boss,boss.hp,source);
  assert.equal(g.chooseVanguardLane(1),false);
  assert.equal(g.vanguard[RED].lane,0,'prefer the lane with fewer towers even when playing red');
  g.time=58;g.step(1/60);
  const unit=g.entities.find(e=>e.vanguard);
  assert.equal(unit.team,RED);assert.equal(unit.lane,0);assert.ok(passable(unit.x,unit.y,unit.r));
  const core=g.structures[BLUE][0];
  assert.equal(g.damage(core,100,unit),0,'the inner tower still protects the core');
  Object.assign(unit,{x:inner.x,y:inner.y});
  assert.ok(g.damage(inner,100,unit)>100);
  const drill=running(0,{scenario:'river'}),guardian=drill.neutral[2];
  drill.damage(guardian,guardian.hp,drill.player);
  assert.equal(drill.phase,'ended');assert.deepEqual(drill.vanguard,[null,null]);
});

test('hero defeat keeps a short pose in sight, removes the target immediately, and rejoins only on the respawn tick',()=>{
  const g=running(1),p=g.player,foe=g.heroes[RED][0];
  Object.assign(p,{x:785,y:600});Object.assign(foe,{x:850,y:600});
  g.click(foe.x,foe.y);assert.equal(g.target,foe);
  g.damage(foe,foe.hp*2,p);
  const pose=g.fx.find(f=>f.kind==='fallen');
  assert.equal(pose.type,foe.type);assert.equal(pose.x,850);assert.equal(pose.y,600);
  assert.equal(g.target,null);
  g.togglePause();advance(g,1);assert.equal(pose.age,0);g.togglePause();
  advance(g,1);assert.equal(g.fx.includes(pose),false);assert.equal(foe.hp,0);
  advance(g,5.6);assert.ok(foe.hp>0);assert.ok(g.time-foe.arrivedAt<.2);
  assert.ok(distance(foe,foe.home)<30);
});

test('unseen enemy defeats do not create silhouettes; a shield block does not create a damage flinch',()=>{
  const g=running(),p=g.player,foe=g.heroes[RED][0];
  assert.equal(g.groundVisible(BLUE,foe),false);
  g.damage(foe,foe.hp*2,g.neutral[2]);
  assert.ok(g.fx.every(f=>f.kind!=='fallen'));
  g.guard(p,100,1);g.damage(p,40,g.heroes[RED][1]);
  assert.equal(p.flash,0);
  g.damage(p,90,g.heroes[RED][1]);
  assert.ok(p.flash>0&&Number.isFinite(p.hurtAngle));
});

test('a tank shields its injured ranged ally and does not waste the shield at full health',()=>{
  const g=running(),[archer,tank]=g.heroes[RED];
  Object.assign(tank,{x:900,y:600});
  Object.assign(archer,{x:955,y:600});
  Object.assign(g.player,{x:805,y:600});
  g.bot(tank,1/60);
  assert.equal(archer.shield,0);
  tank.casting=0;
  archer.hp*=.48;
  g.bot(tank,1/60);
  assert.ok(archer.shield>0);
});

test('a ranged bot uses its dash to escape melee, not to move toward the attacker',()=>{
  const g=running(),archer=g.heroes[RED][0],p=g.player;
  Object.assign(p,{x:780,y:590});Object.assign(archer,{x:855,y:590});
  const before=distance(p,archer);
  g.bot(archer,1/60);
  assert.ok(distance(p,archer)>before+90);
  assert.ok(passable(archer.x,archer.y,archer.r));
});

test('an assassin closes on an exposed wounded enemy but does not dive an unsupported tower',()=>{
  const g=running(),assassin=g.heroes[RED][2],p=g.player;
  Object.assign(p,{x:930,y:598});p.hp*=.38;
  Object.assign(assassin,{x:805,y:598});
  g.bot(assassin,1/60);
  assert.ok(distance(p,assassin)<30);
  const tower=housing(g,BLUE,0)[1];
  const near=lanePoint(0,.435),safe=lanePoint(0,.482);
  Object.assign(p,near);Object.assign(assassin,safe,{casting:0});assassin.cooldowns[1]=0;
  g.bot(assassin,1/60);
  assert.equal(assassin.cooldowns[1],0);
  assert.ok(distance(assassin,tower)>tower.range);
});

test('a bot evades a reachable warning after its reaction delay, but not in tutorial difficulty',()=>{
  for (const difficulty of [0,1,2]) {
    const g=running(2,{difficulty}),p=g.player,foe=g.heroes[RED][0];
    g.reward(0,270);
    Object.assign(p,{x:760,y:598});Object.assign(foe,{x:935,y:598});
    assert.ok(g.skill(2,{x:790,y:598}));
    const [job]=g.casts;
    assert.ok(withinFootprint(job.area,foe));
    g.time=.06;
    assert.equal(g.dodgeCast(foe,1/60),false);
    g.time=.185;
    assert.equal(g.dodgeCast(foe,1/60),difficulty!==0);
    if (difficulty!==0) {
      for(let i=0;i<10;i++) {g.time+=1/60;g.dodgeCast(foe,1/60);}
      assert.equal(withinFootprint(job.area,foe),false);
    }
  }
});

function towerEncounter() {
  const g=running(),p=g.player,t=housing(g,RED,0)[1];
  for (const team of g.structures) for (const building of team) building.attack=Infinity;
  t.attack=0;g.nextWave=Infinity;g.entities=[t,p];
  Object.assign(t,{x:900,y:210});
  Object.assign(p,{x:t.x-130,y:t.y});
  return {g,p,t};
}

test('a player who leaves turret range during windup takes no damage',()=>{
  const {g,p,t}=towerEncounter();
  advance(g,.10);
  assert.equal(g.towerThreat,'charging');
  assert.ok(g.events.some(e=>e.kind==='towerLock'));
  assert.equal(p.hp,p.max);
  advance(g,.45,{x:-1});
  assert.ok(distance(p,t)>p.r+t.range);
  assert.equal(g.towerThreat,null);
  assert.equal(t.charge,null);
  assert.equal(g.projectiles.length,0);
  assert.equal(p.hp,p.max);
});

test('a released turret shot still lands after its target leaves range or the turret falls',()=>{
  const {g,p,t}=towerEncounter();
  advance(g,.52);
  assert.equal(g.towerThreat,'fired');
  assert.equal(p.hp,p.max);
  g.damage(t,100000,p);
  advance(g,.25,{x:-1});
  assert.equal(t.hp,0);
  assert.ok(distance(p,t)>p.r+t.range);
  assert.equal(g.towerThreat,'fired');
  advance(g,.65);
  assert.ok(p.hp<p.max);
  assert.equal(g.towerThreat,null);
});

test('provoking a defender redirects a minion lock without inheriting its windup',()=>{
  const {g,p,t}=towerEncounter(),foe=g.heroes[RED][0];
  g.entities.push(Object.assign(foe,{x:t.x-45,y:t.y,casting:10}));
  const wave=g.add('minion',BLUE,{x:t.x-150,y:t.y},200,{r:10,range:31,attack:Infinity,speed:0});
  advance(g,.35);
  assert.equal(t.charge.target,wave);
  assert.equal(g.towerThreat,null);
  g.damage(foe,15,p);
  advance(g,.20);
  assert.equal(g.towerThreat,'charging');
  assert.equal(g.projectiles.length,0);
  advance(g,.32);
  assert.equal(g.towerThreat,'fired');
  assert.equal(g.projectiles.find(b=>b.source===t)?.target,p);
  assert.equal(wave.hp,wave.max);
});

test('a cliff or destruction during turret windup cancels the shot',()=>{
  for (const interrupt of ['cliff','destroyed']) {
    const {g,p,t}=towerEncounter();
    const rock=OBSTACLES[3];
    Object.assign(t,{x:rock.x-75,y:rock.y+45});
    Object.assign(p,{x:rock.x+75,y:t.y+48});
    advance(g,.15);
    assert.equal(g.towerThreat,'charging');
    if (interrupt==='cliff') p.y=t.y;
    else g.damage(t,100000,p);
    advance(g,.55);
    assert.equal(g.towerThreat,null);
    assert.equal(t.charge,null);
    assert.equal(p.hp,p.max);
  }
});

test('a hero lock persists through manual movement and does not switch to closer units',()=>{
  const g=running(1,{scenario:'river'}),p=g.player,foe=g.heroes[RED][0],near=g.heroes[RED][1];
  Object.assign(p,{x:860,y:590});
  Object.assign(foe,{x:1050,y:590,casting:100});
  Object.assign(near,{x:864,y:635,casting:100});
  g.entities=[p,foe,near];
  assert.equal(g.focusHero(foe.slot),true);
  assert.equal(g.focusReach(foe),'far');
  g.basic();assert.equal(p.swing,undefined);
  const start=p.x;
  advance(g,.12);
  assert.equal(p.x,start,'locking must not chase');
  advance(g,.18,{x:1});
  assert.ok(p.x>start);
  assert.equal(g.focusTarget,foe);
  assert.equal(g.focusReach(foe),'ready');
  g.basic();assert.equal(p.swing.target,foe);
  assert.equal(g.focusHero(foe.slot),true);
  assert.equal(g.focusTarget,null);
});

test('a lock respects cliff cover, automatic aim and explicit skill direction',()=>{
  const g=running(1,{scenario:'river'}),p=g.player,foe=g.heroes[RED][0],rock=OBSTACLES[3];
  Object.assign(p,{x:rock.x-90,y:rock.y});
  Object.assign(foe,{x:rock.x+90,y:rock.y});
  g.entities=[p,foe];
  assert.equal(g.focusHero(foe.slot),true);
  assert.equal(g.focusReach(foe),'cover');
  g.basic();assert.equal(p.swing,undefined);
  assert.equal(g.previewSkill(0).angle,0);
  const up={x:p.x,y:p.y-160};
  assert.equal(g.previewSkill(0,up).angle,-Math.PI/2);
  assert.equal(g.skill(0,up),true);
  assert.equal(p.face,-Math.PI/2);
});

test('becoming concealed drops a lock; revealing a hero does not restore a stale lock',()=>{
  const g=running(),p=g.player,foe=g.heroes[RED][0],b=BUSHES[0];
  g.nextWave=Infinity;g.entities=[p,foe];
  Object.assign(p,{x:b.x-100,y:b.y});
  Object.assign(foe,{x:b.x,y:b.y,reveal:1,casting:100});
  assert.equal(g.focusHero(foe.slot),true);
  foe.reveal=0;
  advance(g,.05);
  assert.equal(g.focusTarget,null);
  assert.equal(g.focusHero(foe.slot),false);
  foe.reveal=g.time+1;
  assert.equal(g.focusTarget,null);
  assert.equal(g.focusHero(foe.slot),true);
  g.damage(foe,10000,p);
  assert.equal(g.focus,null);
});

test('each skill has an immediate release or waits for the scheduled impact',()=>{
  for (const [type,hero] of HEROES.entries()) for (const [index,skill] of hero.skills.entries()) {
    const g=running(type,{scenario:'river'}),p=g.player;
    const label=`${hero.name} / ${skill.name}`;
    g.entities=[p];
    assert.equal(g.skill(index,{x:p.x+80,y:p.y}),true,label);
    const pose=p.castPose;
    assert.equal(pose.index,index,label);
    if (skill.mode==='nova'||skill.mode==='zone') {
      const impact=g.casts[0].at;
      advance(g,impact-.05);
      assert.equal(pose.release,null,label);
      assert.equal(g.fx.length,0,label);
      advance(g,.10);
      assert.ok(pose.release>=impact&&pose.release<impact+.018,label);
      assert.ok(g.fx.length>0,label);
    } else assert.equal(pose.release,0,label);
  }
});

test('later volleys cannot replay the bow release or overwrite the next pose',()=>{
  const g=running(1,{scenario:'river'}),p=g.player;
  g.entities=[p];
  assert.equal(g.skill(2),true);
  const volley=p.castPose;
  advance(g,.29);
  const release=volley.release;
  assert.ok(release>=.22&&release<.24);
  assert.equal(g.skill(0),true);
  const shot=p.castPose;
  advance(g,.55);
  assert.equal(p.castPose,shot);
  assert.equal(volley.release,release);
  assert.ok(g.fx.some(f=>f.kind==='rain'&&f.tick===2));
});

test('death interrupts windup and a return to the fountain clears the old pose',()=>{
  const g=running(2,{scenario:'river'}),p=g.player,target=g.heroes[RED][0];
  g.entities=[p,target];target.casting=100;
  assert.equal(g.skill(2,target),true);
  const pose=p.castPose;
  g.damage(p,100000,target);
  advance(g,.6);
  assert.equal(p.castPose,null);
  assert.equal(pose.release,null);
  assert.ok(!g.fx.some(f=>f.kind==='nova'));

  const h=running(0),hero=h.player;
  h.nextWave=Infinity;h.entities=[hero];
  Object.assign(hero,lanePoint(0,.23));
  assert.equal(h.skill(0),true);
  h.recall();advance(h,3.4);
  assert.equal(hero.x,hero.home.x);
  assert.equal(hero.y,hero.home.y);
  assert.equal(hero.castPose,null);
});
