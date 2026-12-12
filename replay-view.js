import { HEROES,ITEMS,DIFFICULTIES,TEAM_NAMES } from './data.js';
import { Painter } from './paint.js';
import { REPLAY_MAX_BYTES,REPLAY_STEP,parseReplay,ReplayPlayback } from './replay.js';

const byId=id=>document.getElementById(id);
const time=tick=>{
  const seconds=Math.floor(tick/60);
  const fraction=String(Math.floor(tick%60*100/60)).padStart(2,'0');
  return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}.${fraction}`;
};
const modeNames={match:'人机对战',training:'新手演练',river:'河心团战演练'};
const eventKinds={kill:'击杀',objective:'目标',order:'指令',end:'结算'};
const showText=(node,value)=>{if (node.textContent!==value) node.textContent=value;};

export class ReplayView {
  constructor(prefs,terrain,exit) {
    this.prefs=prefs;this.terrain=terrain;this.readId=0;
    this.root=byId('replay-view');this.stage=byId('replay-stage');this.status=byId('replay-status');
    this.canvas=byId('replay-canvas');this.slider=byId('replay-position');this.clock=byId('replay-clock');
    this.playButton=byId('replay-play');this.label=byId('replay-title');this.file=byId('replay-file');
    this.speed=byId('replay-speed');this.download=byId('replay-save');this.score=byId('replay-score');
    this.vitals=byId('replay-vitals');this.items=byId('replay-items');this.outcome=byId('replay-outcome');
    this.bookmarks=byId('replay-events');this.eventPicker=byId('replay-event');
    this.eventPicker.onchange=()=>{
      const index=this.eventPicker.selectedIndex-1;
      const mark=this.session.tape.bookmarks[index]??null;
      this.seek(mark?.tick??this.position,mark);
    };
    this.playButton.onclick=()=>this.playing?this.pause():this.play();
    this.slider.oninput=()=>this.seek(Number(this.slider.value));
    byId('replay-back').onclick=()=>this.seek(this.position-300);
    byId('replay-forward').onclick=()=>this.seek(this.position+300);
    byId('replay-exit').onclick=exit;
    byId('replay-open').onclick=()=>this.file.click();
    this.file.onchange=()=>{
      const file=this.file.files[0];this.file.value='';
      if (file) this.load(file);
    };
    this.download.onclick=()=>this.save();
  }
  show(tape) {
    this.root.hidden=false;
    if (tape) this.start(tape);
    else {
      this.stage.hidden=true;this.download.disabled=true;
      this.status.textContent='选择回放文件，或在对战暂停与结算时回看本局。';
    }
    byId(tape?'replay-play':'replay-open').focus({preventScroll:true});
  }
  hide() {
    this.pause();this.readId++;
    this.root.hidden=true;this.session=null;this.seeking=null;
    this.painter?.releaseMatch();
  }
  async load(file) {
    const id=++this.readId;
    this.seeking=null;
    if (this.session) this.draw(0,true);
    this.pause();
    try {
      if (file.size>REPLAY_MAX_BYTES) throw new Error('回放文件不能超过 2 MB。');
      const tape=parseReplay(await file.text());
      if (this.readId===id) this.start(tape);
      if (this.readId===id) this.playButton.focus({preventScroll:true});
    } catch (err) {
      if (this.readId===id) this.status.textContent=err.message;
    }
  }
  start(tape) {
    this.painter?.releaseMatch();
    this.session=new ReplayPlayback(tape);this.seeking=null;this.pause();
    this.itemMask=-1;
    this.stage.hidden=false;this.download.disabled=false;
    this.status.textContent='';
    this.label.textContent=`${HEROES[tape.hero].name} · ${modeNames[tape.mode]} / ${DIFFICULTIES[tape.difficulty].name}`;
    this.slider.max=tape.ticks;this.speed.value='1';
    this.marker=null;
    this.bookmarks.hidden=tape.bookmarks.length===0;
    this.eventPicker.replaceChildren(new Option('选择一个事件',''),...tape.bookmarks.map((mark,i)=>
      new Option(`${time(mark.tick)}｜${eventKinds[mark.kind]}｜${mark.text}`,String(i))));
    this.painter??=new Painter(this.canvas,byId('replay-map'),this.terrain,{revealOnEnd:false});
    this.painter.settings=this.prefs;this.painter.resize();this.draw(0,true);
  }
  get position() { return this.seeking??this.session.tick; }
  play() {
    if (this.position>=this.session.tape.ticks) this.seek(0);
    this.clearMarker();
    this.playing=true;this.playButton.textContent='暂停';
  }
  pause() {
    this.playing=false;this.debt=0;this.playButton.textContent='播放';
  }
  clearMarker() {
    this.marker=null;this.eventPicker.selectedIndex=0;
  }
  seek(tick,marker=null) {
    const session=this.session;
    this.pause();
    if (marker) this.marker=marker;
    else this.clearMarker();
    this.seeking=Math.max(0,Math.min(session.tape.ticks,tick));
    if (this.seeking===session.tick) {
      this.seeking=null;this.status.textContent='';this.draw(0,true);
    } else {
      this.status.textContent='正在定位…';this.updatePosition();
    }
  }
  frame(dt) {
    const session=this.session;
    if (!session||this.root.hidden) return;
    try {
      if (this.seeking!==null) {
        if (this.seeking<session.tick) session.reset();
        const deadline=performance.now()+6;
        while (session.tick<this.seeking&&performance.now()<deadline) session.step();
        if (session.tick===this.seeking) {
          this.seeking=null;this.status.textContent='';this.draw(0,true);
        }
      } else if (this.playing) {
        this.debt+=dt*Number(this.speed.value);
        while (this.debt>=REPLAY_STEP&&session.tick<session.tape.ticks) {
          session.step();this.debt-=REPLAY_STEP;
        }
        this.draw(dt);
        if (session.tick===session.tape.ticks) {
          this.pause();this.status.textContent='已播放至回放结尾。';
        }
      } else if (this.painter.dirty) this.draw(0,true);
    } catch (err) {
      this.pause();this.session=null;this.seeking=null;this.stage.hidden=true;this.download.disabled=true;
      this.painter.releaseMatch();
      this.status.textContent=err.message;
      byId('replay-open').focus();
    }
  }
  updatePosition() {
    const tick=this.position;
    const label=`${time(tick)} / ${time(this.session.tape.ticks)}`;
    this.slider.value=tick;
    if (this.clock.textContent!==label) {
      this.clock.textContent=label;this.slider.setAttribute('aria-valuetext',label);
    }
  }
  draw(dt,snap=false) {
    const {session,painter}=this;
    const {game}=session;
    const marker=this.marker?.tick===session.tick?this.marker:null;
    painter.draw(game,dt,snap,null,marker);
    if (snap||session.tick>=this.miniTick+5||session.tick===session.tape.ticks) {
      painter.drawMini(game,marker);this.miniTick=session.tick;
    }
    const p=game.player;
    showText(this.score,`苍蓝 ${game.score[0]} : ${game.score[1]} 赤焰`);
    showText(this.vitals,`${p.hp?`生命 ${Math.ceil(p.hp)} / ${p.max}`:'等待复活'} · ${Math.floor(game.gold)} 金币`);
    let mask=0;
    for (let i=0;i<game.items.length;i++) if (game.items[i]) mask|=1<<i;
    if (mask!==this.itemMask) {
      this.itemMask=mask;
      showText(this.items,mask?ITEMS.filter((_,i)=>game.items[i]).map(item=>item.name).join('、'):'未购买装备');
    }
    showText(this.outcome,game.phase==='ended'?(game.winner===null?'演练时间到':`${TEAM_NAMES[game.winner]}${game.riverDrill?'夺取守卫':'胜利'}`):'');
    this.updatePosition();
  }
  save() {
    const url=URL.createObjectURL(new Blob([JSON.stringify(this.session.tape)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='曜石峡谷-战斗回放.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
}
