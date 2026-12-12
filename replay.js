import { Game } from './game.js';
import { HEROES,ITEMS,DIFFICULTIES } from './data.js';
import { W,H,CAMPS } from './map.js';
import { ORDERS } from './tactics.js';

// Bump the format when gameplay rules, numerical stepping, or action semantics change.
const FORMAT='obsidian-rift/replay/3',FOCUS_FORMAT='obsidian-rift/replay/2',ORIGINAL_FORMAT='obsidian-rift/replay/1';
export const REPLAY_STEP=1/60;
export const REPLAY_MAX_BYTES=2_000_000;
const MAX_TICKS=20*60*60,MAX_ACTIONS=24_000,MAX_PER_TICK=64;
const BETWEEN=-2,TIMEOUT=-1;
const inRange=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;
const index=(n,total)=>Number.isInteger(n)&&n>=0&&n<total;
const pos=(x,y)=>inRange(x,-W,2*W)&&inRange(y,-H,2*H);
const orderIds=ORDERS.map(o=>o.id);
const idle=()=>({x:0,y:0,attack:false});
const ending=g=>g.phase==='ended'?(g.winner??TIMEOUT):BETWEEN;
const BOOKMARK_LIMIT=48;
const bookmarkKinds=['kill','objective','order','end'];

function replayBookmarks(game,ticks,outcome) {
  const marks=game.timeline.map(({time,x,y,team,text,kind})=>({tick:Math.min(ticks,Math.round(time/REPLAY_STEP)),x,y,team,text,kind}));
  if (outcome===TIMEOUT) {
    if (marks.length===BOOKMARK_LIMIT) marks.shift();
    const {x,y}=CAMPS[2];
    marks.push({tick:ticks,x,y,team:2,kind:'end',text:'演练时间到'});
  }
  return marks;
}

export function replayAction(game,op,a,b,c) {
  switch (op) {
    case 'click': return game.click(a,b,c);
    case 'focus': return game.focusHero(a);
    case 'skill': return game.skill(a,b===undefined?null:{x:b,y:c});
    case 'basic': return game.basic();
    case 'potion': return game.potion();
    case 'recall': return game.recall();
    case 'buy': return game.buy(a);
    case 'sell': return game.sell(a);
    case 'order': return game.issueOrder(a);
    case 'scout': return game.deployScout();
    case 'dispatch': return game.chooseVanguardLane(a);
    default: throw new Error('此回放包含未知指令。');
  }
}

function validAction(op,n,a,b,c) {
  switch (op) {
    case 'axis': return n===3&&inRange(a,-2,2)&&inRange(b,-2,2)&&typeof c==='boolean';
    case 'click': return n===3&&pos(a,b)&&typeof c==='boolean';
    case 'focus': return n===1&&(a===-1||index(a,3));
    case 'skill': return index(a,3)&&(n===1||n===3&&pos(b,c));
    case 'buy': case 'sell': return n===1&&index(a,ITEMS.length);
    case 'order': return n===1&&orderIds.includes(a);
    case 'dispatch': return n===1&&index(a,2);
    case 'basic': case 'potion': case 'recall': case 'scout': return n===0;
    default: return false;
  }
}

export class ReplayRecorder {
  constructor(hero,{difficulty,training,scenario}) {
    this.options={hero,difficulty,mode:scenario==='river'?'river':training?'training':'match'};
    this.tick=0;this.actions=[];this.axis=idle();this.limited=false;
    this.actionTick=-1;this.perTick=0;
  }
  add(op,...args) {
    if (this.limited) return;
    if (!validAction(op,args.length,...args)) {this.stop();return;}
    if (this.actionTick!==this.tick) {this.actionTick=this.tick;this.perTick=0;}
    if (++this.perTick>MAX_PER_TICK||this.actions.length===MAX_ACTIONS) {this.stop();return;}
    this.actions.push([this.tick,op,...args]);
  }
  stop() {
    this.limited=true;
    this.actions.length=0;
  }
  get available() { return !this.limited&&this.tick>0; }
  step(game,axis) {
    if (this.limited) {game.step(REPLAY_STEP,axis);return;}
    const prior=this.axis;
    if (axis.x!==prior.x||axis.y!==prior.y||axis.attack!==prior.attack) {
      this.add('axis',axis.x,axis.y,axis.attack);
      Object.assign(prior,axis);
    }
    game.step(REPLAY_STEP,axis);
    if (++this.tick>MAX_TICKS) this.stop();
  }
  snapshot(game) {
    if (!this.available) return null;
    const outcome=ending(game);
    return {format:FORMAT,...this.options,ticks:this.tick,outcome,actions:this.actions.slice(),bookmarks:replayBookmarks(game,this.tick,outcome)};
  }
}

export function parseReplay(text) {
  if (typeof text!=='string'||text.length>REPLAY_MAX_BYTES) throw new Error('回放文件不能超过 2 MB。');
  let data;
  try { data=JSON.parse(text); } catch { throw new Error('读不到回放数据。请选择游戏导出的回放文件。'); }
  const invalid=()=>new Error('回放数据不完整或超出支持范围。');
  if (!data||typeof data!=='object'||!Object.hasOwn(data,'format')) throw invalid();
  const {format}=data;
  if (format!==FORMAT&&format!==FOCUS_FORMAT&&format!==ORIGINAL_FORMAT) throw new Error('回放版本不兼容，请用导出时的游戏版本打开。');
  const {hero,difficulty,mode,ticks,outcome,actions}=data;
  if (!index(hero,HEROES.length)||!index(difficulty,DIFFICULTIES.length)||!['match','training','river'].includes(mode)
    ||!index(ticks,MAX_TICKS+1)||ticks===0||![BETWEEN,TIMEOUT,0,1].includes(outcome)||(outcome===TIMEOUT&&mode!=='river')
    ||!Array.isArray(actions)||actions.length>MAX_ACTIONS) throw invalid();
  let previous=-1,count=0;
  for (const row of actions) {
    if (!Array.isArray(row)||!index(row[0],ticks+1)||row[0]<previous||!validAction(row[1],row.length-2,row[2],row[3],row[4])) throw invalid();
    if (format===ORIGINAL_FORMAT&&row[1]==='focus') throw invalid();
    if (row[0]!==previous) {previous=row[0];count=0;}
    if (++count>MAX_PER_TICK||row[0]===ticks&&row[1]==='axis') throw invalid();
  }
  // Older recordings have no optional event metadata. Bookmarks never affect simulation.
  const bookmarks=[];
  if (data.bookmarks!==undefined) {
    if (!Array.isArray(data.bookmarks)||data.bookmarks.length>BOOKMARK_LIMIT) throw invalid();
    let lastTick=-1;
    for (const entry of data.bookmarks) {
      if (!entry||!index(entry.tick,ticks+1)||entry.tick<lastTick||!inRange(entry.x,0,W)||!inRange(entry.y,0,H)||
          ![0,1,2].includes(entry.team)||!bookmarkKinds.includes(entry.kind)||
          typeof entry.text!=='string'||entry.text.trim().length===0||entry.text.length>100) throw invalid();
      const {tick,x,y,team,kind,text}=entry;
      bookmarks.push({tick,x,y,team,kind,text});lastTick=tick;
    }
  }
  return {format,hero,difficulty,mode,ticks,outcome,actions,bookmarks};
}

export class ReplayPlayback {
  constructor(tape) {
    this.tape=tape;
    this.reset();
  }
  reset() {
    const {format,hero,difficulty,mode}=this.tape;
    const legacyRiver=mode==='river'&&format!==FORMAT;
    this.game=new Game(hero,{difficulty,training:mode==='training',scenario:mode==='river'?'river':undefined,legacyRiver});
    this.game.start();this.tick=0;this.cursor=0;this.axis=idle();
    this.applyActions();
  }
  applyActions() {
    const {actions}=this.tape;
    while (actions[this.cursor]?.[0]===this.tick) {
      const [,op,a,b,c]=actions[this.cursor++];
      if (op==='axis') {this.axis.x=a;this.axis.y=b;this.axis.attack=c;}
      else replayAction(this.game,op,a,b,c);
    }
    this.game.events.length=0;this.game.notices.length=0;
    if (this.tick<this.tape.ticks?ending(this.game)!==BETWEEN:ending(this.game)!==this.tape.outcome) {
      throw new Error('回放结果与记录不一致，请在导出时的游戏版本中打开。');
    }
  }
  step() {
    if (this.tick===this.tape.ticks) return;
    this.game.step(REPLAY_STEP,this.axis);
    this.tick++;
    this.applyActions();
  }
}
