import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.js';
import { ReplayRecorder,ReplayPlayback,parseReplay,replayAction,REPLAY_MAX_BYTES } from './replay.js';

const recording=(hero,options)=>{
  const live=new Game(hero,options),rec=new ReplayRecorder(hero,options);
  live.start();
  const play=(op,...args)=>{rec.add(op,...args);return replayAction(live,op,...args);};
  const step=(x=0,y=0,attack=false)=>rec.step(live,{x,y,attack});
  return {live,rec,play,step};
};
const replay=(rec,game)=>new ReplayPlayback(parseReplay(JSON.stringify(rec.snapshot(game))));
const advance=(viewer,to)=>{while (viewer.tick<to) viewer.step();};
const state=({events:_events,notices:_notices,phase,...fields})=>fields;

test('a recorded river skirmish reproduces combat, equipment and orders before and after rewinding',()=>{
  const {live,rec,play,step}=recording(1,{difficulty:1,scenario:'river'});
  assert.equal(play('buy',0),true);
  assert.equal(play('order','guardian'),true);
  assert.equal(play('scout'),true);
  assert.equal(play('skill',2,live.neutral[2].x,live.neutral[2].y),true);
  for (let i=0;i<96;i++) step(1,0,i>20);
  play('basic');
  const checkpoint=structuredClone(state(live));
  for (let i=0;i<250;i++) step(i<60?-.6:0,i<60?.7:0,true);
  assert.equal(play('sell',0),true); // A final action can happen after the last simulation step.
  assert.equal(live.slotCount,0);
  assert.ok(live.stats.damage>0);
  const playback=replay(rec,live);
  advance(playback,rec.tick);
  assert.deepEqual(state(playback.game),state(live));
  playback.reset();advance(playback,96);
  assert.deepEqual(state(playback.game),checkpoint);
});

test('a finished river recording reaches the same winner and tick, then stops',()=>{
  const {live,rec,step}=recording(0,{difficulty:2,scenario:'river'});
  while (live.phase==='playing'&&rec.tick<4600) step(1,0,true);
  assert.equal(live.phase,'ended');
  const playback=replay(rec,live);
  advance(playback,rec.tick);
  assert.equal(playback.game.phase,'ended');
  assert.equal(playback.game.winner,live.winner);
  assert.deepEqual(playback.game.score,live.score);
  playback.step();assert.equal(playback.tick,rec.tick);
  const edited={...playback.tape,outcome:live.winner===0?1:0};
  assert.throws(()=>advance(new ReplayPlayback(edited),rec.tick),/回放结果与记录不一致/);
});

test('import rejects unsupported formats and bounded malformed commands before simulation',()=>{
  const {live,rec,step}=recording(0,{difficulty:0,training:true});
  step();step();
  const tape=rec.snapshot(live);
  assert.throws(()=>parseReplay(' '.repeat(REPLAY_MAX_BYTES+1)),/不能超过/);
  assert.throws(()=>parseReplay('{'),/读不到/);
  assert.throws(()=>parseReplay(JSON.stringify({...tape,format:'old-version'})),/版本不兼容/);
  for (const patch of [{hero:5},{ticks:72001},{outcome:-1},{actions:[[0,'buy',-1]]},
    {actions:[[0,'click',-99999,0,false]]},{actions:[[0,'skill',0,80]]},{actions:[[0,'axis',0,0,3]]},
    {actions:[[1,'scout'],[0,'scout']]},{actions:[[2,'axis',1,0,false]]},{actions:Array.from({length:65},()=>[0,'basic'])}]) {
    assert.throws(()=>parseReplay(JSON.stringify({...tape,...patch})),/数据不完整/);
  }
});

test('a full match reproduces the board and results at the same end tick',()=>{
  const {live,rec,play,step}=recording(2,{difficulty:1});
  play('click',415,505,true);
  play('order','lower');
  for (let i=0;i<60*400&&live.phase==='playing';i++) {
    if (i===2100) play('buy',5);
    step();
  }
  assert.equal(live.phase,'ended');
  assert.ok(live.wave>5);
  const playback=replay(rec,live);
  advance(playback,rec.tick);
  assert.equal(playback.game.phase,'ended');
  assert.deepEqual(state(playback.game),state(live));
});

test('exceeding the tape limit discards the log without stopping the match',()=>{
  const {live,rec,play,step}=recording(0,{difficulty:0});
  step();
  assert.ok(rec.available);
  for (let i=0;i<65;i++) play('basic');
  const time=live.time;
  step(1,0);
  assert.ok(live.time>time);
  assert.ok(!rec.available);
  assert.equal(rec.snapshot(live),null);
});

test('focus changes survive seeking and prior-format files remain playable',()=>{
  const {live,rec,play,step}=recording(1,{difficulty:1,scenario:'river'});
  assert.equal(play('focus',0),true);
  const locked=live.focusTarget;
  assert.equal(locked.slot,0);
  for (let i=0;i<12;i++) step(1,0);
  play('focus',-1);step();
  const playback=replay(rec,live);
  assert.equal(playback.game.focusTarget.slot,locked.slot);
  advance(playback,rec.tick);
  assert.deepEqual(state(playback.game),state(live));
  const legacy={...playback.tape,format:'obsidian-rift/replay/1'};
  assert.throws(()=>parseReplay(JSON.stringify(legacy)),/数据不完整/);
  const legacyTape=parseReplay(JSON.stringify({...legacy,actions:legacy.actions.filter(row=>row[1]!=='focus')}));
  const prior=new ReplayPlayback(legacyTape);
  advance(prior,rec.tick);
  assert.equal(prior.game.focusTarget,null);
  assert.equal(prior.game.player.x,live.player.x);
});

test('a pre-preparation river recording still reaches its historical result',()=>{
  const legacy=parseReplay(JSON.stringify({format:'obsidian-rift/replay/2',hero:0,difficulty:2,mode:'river',ticks:378,outcome:1,actions:[]}));
  const playback=new ReplayPlayback(legacy);
  advance(playback,legacy.ticks);
  assert.equal(playback.game.winner,1);
  assert.deepEqual(playback.game.score,[0,3]);
});

test('cast pose lifecycle is deterministic when replaying a timed skill',()=>{
  const {live,rec,play,step}=recording(2,{difficulty:1,scenario:'river'});
  assert.equal(play('skill',0),true);
  step();
  const mid=structuredClone({time:live.time,pose:live.player.castPose,casting:live.player.casting});
  for (let i=0;i<45;i++) step();
  const playback=replay(rec,live);advance(playback,1);
  assert.equal(mid.pose.release,null);
  assert.deepEqual({time:playback.game.time,pose:playback.game.player.castPose,casting:playback.game.player.casting},mid);
  advance(playback,rec.tick);
  assert.ok(playback.game.player.castPose.release>=.20);
  playback.reset();advance(playback,1);
  assert.deepEqual(playback.game.player.castPose,mid.pose);
  advance(playback,rec.tick);
  assert.deepEqual(state(playback.game),state(live));
});

test('a bookmark lands on the exact tick of an order after seeking backward',()=>{
  const {live,rec,play,step}=recording(0,{difficulty:1,scenario:'river'});
  for (let i=0;i<217;i++) step();
  assert.equal(play('order','guardian'),true);
  const at=rec.tick;
  for (let i=0;i<10;i++) step();
  const playback=replay(rec,live);
  const mark=playback.tape.bookmarks.find(mark=>mark.kind==='order');
  assert.equal(mark.tick,at);
  advance(playback,rec.tick);
  playback.reset();advance(playback,mark.tick-1);
  assert.equal(playback.game.activeOrder,null);
  playback.step();
  assert.equal(playback.game.activeOrder.plan.id,'guardian');
  assert.equal(mark.x,playback.game.activeOrder.point.x);
  assert.equal(mark.y,playback.game.activeOrder.point.y);
});

test('old files without bookmarks still play, while out-of-bounds bookmarks are rejected',()=>{
  const {live,rec,play,step}=recording(0,{difficulty:1,scenario:'river'});
  play('order','guardian');step();
  const tape=rec.snapshot(live),mark=tape.bookmarks.find(mark=>mark.kind==='order');
  const legacy=parseReplay(JSON.stringify({...tape,format:'obsidian-rift/replay/1',bookmarks:undefined}));
  assert.deepEqual(legacy.bookmarks,[]);
  const playback=new ReplayPlayback(legacy);advance(playback,rec.tick);
  assert.equal(playback.game.activeOrder.plan.id,'guardian');
  for (const invalid of [[{...mark,tick:2}],[{...mark,x:-1}],[{...mark,text:' '}],
    [{...mark,tick:1},mark],Array.from({length:49},()=>mark)]) {
    assert.throws(()=>parseReplay(JSON.stringify({...tape,bookmarks:invalid})),/回放数据不完整/);
  }
});
