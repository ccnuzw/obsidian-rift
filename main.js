import { Game,RIVER_LIMIT,RIVER_PREP_TIME } from './game.js';
import { W,H } from './map.js';
import { HEROES,ITEMS,DIFFICULTIES,TIPS,TEAM_NAMES,LANE_NAMES,RED } from './data.js';
import { Painter } from './paint.js';
import { icon } from './icons.js';
import { RESULT_FIELDS,matchResult,readResults } from './results.js';
import { BattleAudio } from './audio.js';
import { itemArt,ITEM_LORE,RECOMMENDED } from './gear.js';
import { ORDERS,ORDER_TIME } from './tactics.js';
import { renderRecap } from './recap.js';
import { FrameSample,reportText } from './frame-sample.js';
import { REPLAY_STEP,ReplayRecorder,replayAction } from './replay.js';
import { ReplayView } from './replay-view.js';

const $=id=>document.getElementById(id);
const image=id=>`./art/hero-${id}.svg`;
const hotkeys=['Q','E','R'];
const canvas=$('battle'), field=$('field'), dialog=$('dialog');
const keyboard=new Set();
const stick={id:null,x:0,y:0};
const joystick=$('joystick');
const aimCancel=$('aim-cancel');
let aim=null,holdAttack=null,modal='',restoreFocus=null;
let choice=0, game=null, painter=null, history=[];
let recorder=null,replayView=null,replayOrigin=null;
const audio=new BattleAudio();
const frameSample=new FrameSample();
let phase='',stickyFeed=null,toastUntil=0,banner=null,debt=0,shopPick=0,loadoutKey='';
const prefs={audio:false,motion:true,ranges:true,wide:false,difficulty:1,effects:.7,ambience:.35,quality:'high'};
try {
  const data=JSON.parse(localStorage.getItem('obsidian-rift:v2'));
  if (data) {
    for (const key of ['audio','motion','ranges','wide']) if (typeof data[key]==='boolean') prefs[key]=data[key];
    if ([0,1,2].includes(data.difficulty)) prefs.difficulty=data.difficulty;
    for (const key of ['effects','ambience']) if (Number.isFinite(data[key])) prefs[key]=Math.max(0,Math.min(1,data[key]));
    if (data.quality==='efficient') prefs.quality='efficient';
    history=readResults(data.history);
  }
} catch { /* blocked storage does not affect matches */ }
document.body.dataset.motion=prefs.motion?'on':'off';
function save() {
  try {localStorage.setItem('obsidian-rift:v2',JSON.stringify({...prefs,history}));} catch { /* session remains playable */ }
}
for (const n of document.querySelectorAll('[data-icon]')) n.innerHTML=icon(n.dataset.icon);
const portrait=$('portrait').querySelector('img');
const focusStrip=$('focus-strip'),focusStatus=$('focus-status'),focusLabel=$('focus-label');
const focusButtons=[...focusStrip.querySelectorAll('button')];
const focusLabels={ready:'普攻可达',far:'超出普攻范围',cover:'岩壁遮挡'};
function txt(node,value) { const str=String(value); if (node.textContent!==str) node.textContent=str; }
function timeLabel(seconds) {
  const whole=Math.floor(seconds);
  return `${String(Math.floor(whole/60)).padStart(2,'0')}:${String(whole%60).padStart(2,'0')}`;
}
function skin(i) {
  const h=HEROES[i];
  const art=$('dossier-art');
  art.classList.remove('reveal');art.src=image(i);
  art.onanimationend=()=>art.classList.remove('reveal');
  if (prefs.motion) requestAnimationFrame(()=>art.classList.add('reveal'));
  $('dossier').style.setProperty('--hero',h.color);
  txt($('pick-title'),h.title);txt($('pick-name'),h.name);txt($('pick-role'),h.role);txt($('pick-note'),h.desc);
  $('ratings').innerHTML=h.ratings.map((n,k)=>`<span aria-label="${['输出','生存','机动'][k]} ${n}/5">${['输出','生存','机动'][k]} <i class="rating-ticks" aria-hidden="true">${Array.from({length:5},(_,m)=>`<i class="${m<n?'filled':''}"></i>`).join('')}</i></span>`).join('');
  $('pick-skills').innerHTML=h.skills.map((s,j)=>`<div class="skill-preview"><span data-icon="${s.icon}">${icon(s.icon)}</span><div><kbd>${hotkeys[j]}</kbd><b>${s.name}</b><small>${s.text}</small></div></div>`).join('');
  portrait.src=image(i);txt($('hero-name'),h.name);
  abilities.forEach((b,n)=>{
    const s=h.skills[n];
    b.firstElementChild.innerHTML=icon(s.icon);txt(b.querySelector('b'),s.name);
    b.title=`${s.name} (${hotkeys[n]}) · ${s.text}`;
    b.setAttribute('aria-label',`${s.name} (${hotkeys[n]})`);
  });
  heroes.forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)));
}
const heroes=HEROES.map((h,i)=>{
  const b=document.createElement('button');b.className='hero-option';b.type='button';b.style.setProperty('--hero',h.color);
  b.innerHTML=`<img src="${image(i)}" alt="" decoding="async"><span class="hero-caption"><b>${h.name}</b><small>${h.role}</small></span><span data-icon="${h.icon}">${icon(h.icon)}</span>`;
  b.onclick=()=>{ if (choice!==i) {choice=i;skin(i);playSound('select');} };
  $('hero-options').append(b);
  return b;
});
const abilities=hotkeys.map((key,i)=>{
  const b=document.createElement('button');b.type='button';b.className=`ability${i===2?' ultimate':''}`;
  b.innerHTML=`<span data-icon></span><kbd>${key}</kbd><b></b><span class="cool"></span>`;
  $('skills').append(b);return b;
});
$('difficulty').value=prefs.difficulty;
function difficulty() {txt($('difficulty-note'),DIFFICULTIES[prefs.difficulty].desc);}
$('difficulty').onchange=()=>{ prefs.difficulty=Number($('difficulty').value);difficulty();save(); };

function ensurePainter() {
  if (painter) return painter;
  painter=new Painter(canvas,$('minimap'));
  painter.settings=prefs;
  return painter;
}
function lobbyAtlas() {
  const p=ensurePainter();
  const c=$('atlas').getContext('2d'), w=c.canvas.width,h=c.canvas.height;
  c.drawImage(p.terrain,0,0,w,h);
  for (const team of new Game().structures) for (const obj of team) {
    const x=obj.x/W*w,y=obj.y/H*h;
    const r=obj.kind==='core'?6:3;
    c.fillStyle=obj.team===0?'#a3ece0':'#ffa99b';c.strokeStyle='#182226';c.lineWidth=2;
    c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath();c.stroke();c.fill();
  }
  c.strokeStyle='#e9bd80';c.lineWidth=2;c.beginPath();c.arc(w/2,h/2,9,0,Math.PI*2);c.stroke();
}
function clearInput() {
  keyboard.clear();
  const held=holdAttack;holdAttack=null;
  if (held!==null&&$('attack').hasPointerCapture(held)) $('attack').releasePointerCapture(held);
  const {id}=stick;stick.id=null;stick.x=stick.y=0;joystick.firstElementChild.style.transform='';
  if (id!==null&&joystick.hasPointerCapture(id)) joystick.releasePointerCapture(id);
  clearAim();
}
function clearAim() {
  if (!aim) return;
  const {id,button}=aim;aim=null;
  button.dataset.aim='false';
  aimCancel.hidden=true;
  if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
}
function updateFocusHud() {
  const active=game.phase==='playing'&&game.player.hp>0;
  const locked=active?game.focusTarget:null;
  let count=0;
  for (let slot=0;slot<focusButtons.length;slot++) {
    const button=focusButtons[slot],hero=game.heroes[RED][slot];
    const available=active&&(hero===locked||game.canFocus(hero));
    if (!available&&document.activeElement===button) canvas.focus({preventScroll:true});
    button.hidden=!available;
    if (!available) continue;
    count++;
    if (button.dataset.hero!==String(hero.type)) {
      button.dataset.hero=hero.type;
      button.firstElementChild.src=image(hero.type);
      txt(button.lastElementChild,hero.name);
      button.setAttribute('aria-label',`锁定${hero.name}`);
    }
    const pressed=String(hero===locked);
    if (button.getAttribute('aria-pressed')!==pressed) button.setAttribute('aria-pressed',pressed);
  }
  focusStrip.hidden=count===0;
  txt(focusLabel,locked?`锁定：${locked.name}`:'点头像锁定');
  const reach=locked?game.focusReach(locked):'';
  if (focusStrip.dataset.reach!==reach) focusStrip.dataset.reach=reach;
  txt(focusStatus,focusLabels[reach]||'');
}
function setFocus(slot) {
  if (perform('focus',slot)) updateFocusHud();
}
function cycleFocus() {
  const team=game.heroes[RED],current=game.focusTarget?.slot??-1;
  for (let i=1;i<=team.length;i++) {
    const slot=(current+i)%team.length;
    if (slot!==current&&game.canFocus(team[slot])) {setFocus(slot);return;}
  }
}
focusButtons.forEach((button,slot)=>button.onclick=()=>setFocus(slot));
function perform(op,...args) {
  if (!game) return false;
  if (game.phase==='playing') recorder.add(op,...args);
  return replayAction(game,op,...args);
}
function showArena(training,scenario) {
  clearInput();
  painter?.releaseMatch();
  const options={difficulty:training?0:prefs.difficulty,training,scenario};
  game=new Game(choice,options);recorder=new ReplayRecorder(choice,options);
  phase='';debt=0;stickyFeed=null;toastUntil=0;banner=null;loadoutKey='';
  $('toast').hidden=true;$('objective-banner').hidden=true;
  $('lobby').hidden=true;$('arena').hidden=false;document.body.classList.add('in-match');
  ensurePainter().resize();
  game.start();updateHud(performance.now());painter.draw(game,0,true);painter.drawMini(game);
  window.scrollTo(0,0);canvas.focus({preventScroll:true});
  enableAudio('start');
}
function showLobby() {
  clearInput();
  stopSample('离开对战');
  $('arena').hidden=true;$('lobby').hidden=false;document.body.classList.remove('in-match');
  painter.releaseMatch();
  game=recorder=stickyFeed=banner=null;
  mixAudio();
  updateSampleButton();
  window.scrollTo(0,0);heroes[choice].focus({preventScroll:true});
}
$('start').onclick=()=>showArena(false);
$('training').onclick=()=>showArena(true);
$('river-drill').onclick=()=>showArena(false,'river');
$('drill-restart').onclick=()=>showArena(false,'river');

function openReplay(fromArena) {
  const tape=fromArena?recorder.snapshot(game):null;
  if (fromArena&&!tape) return;
  replayOrigin=$(fromArena?'state-replay':'open-replay');
  $('arena').hidden=true;$('lobby').hidden=true;document.body.classList.add('in-match');
  replayView??=new ReplayView(prefs,ensurePainter().terrain,()=>{
    const returnToArena=replayOrigin===$('state-replay');
    replayView.hide();
    $('arena').hidden=!returnToArena;$('lobby').hidden=returnToArena;
    document.body.classList.toggle('in-match',returnToArena);
    replayOrigin.focus();replayOrigin=null;
  });
  replayView.show(tape);window.scrollTo(0,0);
}
$('open-replay').onclick=()=>openReplay(false);
$('state-replay').onclick=()=>openReplay(true);

function setPhase() {
  if (game.phase===phase) return;
  phase=game.phase;
  const running=phase==='playing',ended=phase==='ended';
  field.dataset.phase=phase;
  $('field-state').hidden=running;
  $('hud').inert=!running;
  const label=game.riverDrill?(ended?'演练结束':running?'河心演练':'演练已暂停'):ended?'对战结束':running?'对战进行中':'对战已暂停';
  txt($('phase-label'),label);
  for (const id of ['battle-shop','board','pause','loadout','tactics']) $(id).disabled=!running;
  $('state-recap').hidden=!ended||game.riverDrill;
  $('state-replay').hidden=running||!recorder.available;
  $('state-replay-limit').hidden=running||!recorder.limited;
  $('drill-restart').hidden=!game.riverDrill||phase!=='paused';
  mixAudio();
  if (running) { updateSampleButton(); return; }
  stopSample(ended?'对战结束':'对战已暂停');
  updateSampleButton();
  clearInput();
  if (ended&&game.riverDrill) {
    const won=game.winner===0;
    $('state-icon').innerHTML=icon(won?'crystal':'flag');
    txt($('state-label'),`河心团战演练 · ${game.difficulty.name}`);
    txt($('state-title'),won?'苍蓝夺取守卫':game.winner===1?'赤焰夺取守卫':'演练时间到');
    txt($('state-info'),`${HEROES[game.player.type].name} / ${timeLabel(game.time)} / 不计入战绩`);
    $('state-stats').innerHTML=`<div><b>${game.kda.join(' / ')}</b><small>击杀 / 阵亡 / 助攻</small></div><div><b>${Math.floor(game.stats.damage)}</b><small>总伤害</small></div><div><b>${Math.max(0,Math.ceil(RIVER_LIMIT-game.time))} 秒</b><small>剩余时间</small></div>`;
    txt($('state-action'),'重开演练');txt($('state-secondary'),'返回备战');playSound(won?'win':'lose');
  } else if (ended) {
    const result=matchResult(game),victory=result.win;
    history=[result,...history].slice(0,6);save();
    $('state-icon').innerHTML=icon(victory?'crest':'flag');txt($('state-title'),victory?'苍蓝胜利':'赤焰胜利');
    txt($('state-label'),`${result.training?'演练结算':'对战结算'} · ${DIFFICULTIES[result.difficulty].name}`);
    txt($('state-info'),`${HEROES[result.hero].name}  /  ${timeLabel(result.time)}  /  击杀·阵亡·助攻 ${result.kda.join(' / ')}`);
    $('state-stats').innerHTML=resultStats(result.stats);
    txt($('state-action'),'再战一局');txt($('state-secondary'),'返回备战');playSound(victory?'win':'lose');
  } else {
    $('state-icon').innerHTML=icon('pause');
    txt($('state-title'),label);txt($('state-label'),game.riverDrill?'河心团战演练':'镜水峡谷');txt($('state-info'),'时间、AI 与冷却已暂停。');
    $('state-stats').replaceChildren();txt($('state-action'),game.riverDrill?'继续演练':'继续对战');txt($('state-secondary'),game.riverDrill?'退出演练':'退出对战');
  }
  if (!dialog.open&&!document.hidden) $('state-action').focus({preventScroll:true});
}
function pause() {
  if (!game||game.phase!=='playing'&&game.phase!=='paused') return;
  clearInput();game.togglePause();updateHud(performance.now());
  if (game.phase==='playing') canvas.focus({preventScroll:true});
}
$('pause').onclick=pause;
$('state-action').onclick=()=>game.phase==='ended'?showArena(game.training,game.riverDrill?'river':undefined):pause();
$('state-secondary').onclick=()=>game.phase==='ended'?showLobby():show('leave');

function cooldown(b,n,enabled,locked=false) {
  const seconds=n>0?Math.ceil(n):'';
  b.disabled=!enabled||!!seconds||locked;
  b.dataset.locked=String(locked);
  txt(b.lastElementChild,locked?'3 级解锁':seconds);
}
function updateHud(now) {
  setPhase();
  const p=game.player, active=game.phase==='playing'&&p.hp>0;
  txt($('blue-score'),game.score[0]);txt($('red-score'),game.score[1]);txt($('clock'),timeLabel(game.time));
  txt($('hp-label'),`${Math.ceil(p.hp)} / ${p.max}`);txt($('level'),game.level);txt($('gold'),`${Math.floor(game.gold)} 金币`);txt($('kda'),game.kda.join(' / '));
  updateLoadout();
  const h=$('health'), hp=100*p.hp/p.max;
  h.firstElementChild.style.width=`${hp}%`;
  h.setAttribute('aria-valuenow',Math.ceil(hp));
  $('xp').style.width=`${game.level>=10?100:100*game.xp/(90*game.level)}%`;
  abilities.forEach((b,i)=>cooldown(b,p.cooldowns[i],active,i===2&&game.level<3));
  cooldown($('potion'),p.heal,active);
  $('attack').disabled=!active;$('recall').disabled=!active||game.riverDrill;
  updateFocusHud();
  txt($('recall').lastElementChild,p.recall?Math.ceil(p.recall):'');
  const life=$('life-state');life.hidden=game.phase!=='playing'||(!p.recall&&!!p.hp);
  if (!life.hidden) txt(life,p.hp?`回城中 · ${Math.ceil(p.recall)} 秒`:`等待复活 · ${Math.ceil(p.respawn)} 秒`);
  const towerWarning=$('tower-warning'),threat=game.towerThreat;
  towerWarning.hidden=!threat;
  if (threat) {
    if (towerWarning.dataset.threat!==threat) towerWarning.dataset.threat=threat;
    txt(towerWarning.lastElementChild,threat==='charging'?'建筑锁定 · 退出攻击范围':'塔弹已发射');
  }
  const guardian=game.neutral.find(e=>e.boss);
  const buff=game.buff.findIndex(t=>t>game.time);
  txt($('objective-brief'),buff>=0?`${TEAM_NAMES[buff]}增益 ${Math.ceil(game.buff[buff]-game.time)} 秒`:guardian.hp?(guardian.aggro&&game.visible(0,guardian)?`守卫交战中 · ${Math.ceil(100*guardian.hp/guardian.max)}%`:'镜渊守卫已出现'):`守卫 ${Math.max(0,Math.ceil(guardian.respawn-game.time))} 秒`);
  const [blueVanguard,redVanguard]=game.vanguard,plan=blueVanguard??redVanguard;
  const dispatch=game.phase==='playing'&&blueVanguard;
  const vanguardStatus=$('vanguard-status');
  vanguardStatus.hidden=!plan||game.phase==='ended';
  if (!vanguardStatus.hidden) {
    const lane=plan.lane===0?'上路':'下路';
    txt(vanguardStatus,`${blueVanguard?'苍蓝':'赤焰'}先锋 · ${lane} ${Math.ceil(plan.at-game.time)} 秒`);
  }
  const scout=game.activeScout;
  const scoutState=scout ? `侦察 ${Math.ceil(scout.until-game.time)} 秒` : game.time<game.scoutReady ? `侦察冷却 ${Math.ceil(game.scoutReady-game.time)} 秒` : '侦察符就绪';
  txt($('scout-status'),scoutState);
  $('scout-status').classList.toggle('active',!!scout);
  const fresh=game.feed.find(f=>game.time-f.time<7);
  const count=game.feed.reduce((n,f)=>n+(game.time-f.time<7?1:0),0);
  if (fresh!==stickyFeed||$('feed').childElementCount!==count) {
    $('feed').replaceChildren(...game.feed.slice(0,count).map(f=>{
      const node=document.createElement('span');node.className=['blue','red','wild'][f.team];node.textContent=f.text;return node;
    }));
    stickyFeed=fresh;
  }
  const objective=game.feed.find(f=>f.kind==='objective'&&game.time-f.time<2.65);
  const ribbon=$('objective-banner');
  ribbon.hidden=!objective||game.phase!=='playing';
  if (objective&&banner!==objective) {banner=objective;txt(ribbon.lastElementChild,objective.text);}
  const order=game.activeOrder;
  const orderLabel=dispatch?'调度先锋':order?`${order.plan.name} ${Math.ceil(order.until-game.time)} 秒`:'队伍指令';
  const ordersButton=$('tactics');
  ordersButton.classList.toggle('dispatch-ready',!!dispatch);
  txt(ordersButton.lastElementChild,orderLabel);
  const orderName=dispatch?'调度先锋，打开队伍指令 (G)':order?`${orderLabel}，更改队伍指令 (G)`:'队伍指令 (G)';
  if (ordersButton.getAttribute('aria-label')!==orderName) ordersButton.setAttribute('aria-label',orderName);
  $('tutorial').hidden=game.phase!=='playing'||(!game.riverDrill&&(!game.training||game.tutorial>=TIPS.length));
  if (!$('tutorial').hidden) {
    if (game.riverDrill) {
      txt($('tutorial-count'),game.riverPreparing?`交战倒计时 ${Math.ceil(RIVER_PREP_TIME-game.time)} 秒`:`演练剩余 ${Math.max(0,Math.ceil(RIVER_LIMIT-game.time))} 秒`);
      txt($('tutorial-goal'),'抢下镜渊守卫');
      txt($('tutorial-tip'),game.riverPreparing?'可换装走位，先出手则立即开战。':'召集队友，躲开守卫震击。');
    } else {
      const [goal,tip]=TIPS[game.tutorial];txt($('tutorial-count'),`演练 ${game.tutorial+1} / ${TIPS.length}`);
      txt($('tutorial-goal'),goal);txt($('tutorial-tip'),tip);
    }
  }
  if (game.notices.length) {txt($('toast'),game.notices.at(-1));$('toast').hidden=false;toastUntil=now+2000;game.notices.length=0;}
  else if (now>toastUntil) $('toast').hidden=true;
}

function enableAudio(cue) {
  mixAudio();
  audio.enable(prefs.audio).then(()=>{if (cue) playSound(cue);},()=>{});
}
function mixAudio() {
  audio.mix({effects:prefs.effects,ambience:prefs.ambience,active:!$('arena').hidden&&game.phase==='playing'&&!dialog.open});
}
function playSound(event) {
  if (!prefs.audio) return;
  if (typeof event==='string') audio.play(event);
  else if (game.groundVisible(0,event)) audio.play(event.kind,event,game.player);
}
function resultStats(stats) {
  return RESULT_FIELDS.map(([key,label])=>`<div><b>${stats[key]}</b><small>${label}</small></div>`).join('');
}
function resultHistory() {
  if (!history.length) return '<p>完成一局后，会在此记录结果。</p>';
  return history.map(r=>`<details><summary><strong class="${r.win?'blue':'red'}">${r.win?'胜利':'失败'}</strong> ${HEROES[r.hero].name} · ${timeLabel(r.time)} <span>${r.kda.join(' / ')}</span></summary>${r.stats?`<p>${r.training?'新手演练':'人机对战'} · ${DIFFICULTIES[r.difficulty]?.name??'难度未记录'}</p><div class="state-stats">${resultStats(r.stats)}</div>`:'<p>此对局未记录明细。</p>'}</details>`).join('');
}
const settings=[['audio','战斗音效','技能、击杀、升级和目标提示'],['motion','完整特效','关闭镜头缓动并简化部分战斗动效'],['ranges','攻击范围','显示英雄普攻距离'],['wide','宽视野','缩小人物以同时看到更多战场']];
function inventory(scope) {
  const loadout=game.items.flatMap((owned,i)=>owned?[i]:[]);
  const slotClass=scope==='hud'?'slot':'gear-slot';
  return Array.from({length:4},(_,slot)=>{
    const i=loadout[slot];return `<span class="${slotClass}" aria-hidden="true">${i===undefined?'':itemArt(i,scope)}</span>`;
  }).join('');
}
function updateLoadout() {
  const key=game.items.join();
  if (key===loadoutKey) return;
  const b=$('loadout');loadoutKey=key;b.innerHTML=`<span data-icon="bag">${icon('bag')}</span>${inventory('hud')}`;
  const names=ITEMS.filter((_,i)=>game.items[i]).map(item=>item.name);
  b.setAttribute('aria-label',`装备栏 ${game.slotCount} / 4${names.length?'：'+names.join('、'):''}，打开商店`);
}
const titles={guide:'玩法指南',settings:'设置与战绩',shop:'装备商店',board:'对局详情',leave:'退出本局？',orders:'队伍指令',recap:'对局复盘'};
function show(type,result) {
  if (dialog.open) return;
  stopSample(type==='settings'?'手动结束':'打开了其他面板');
  clearInput();modal=type;restoreFocus=document.activeElement;txt($('modal-title'),titles[type]);
  const content=$('modal-content');
  if (type==='guide') content.innerHTML='<ol><li><b>双线推进。</b> 选一路跟随己方小兵，先外塔、后内塔。任意一条分路打通后即可攻击水晶。</li><li><b>绕路与争夺。</b> 草丛可隐蔽接近；进入同一片草丛或出手会暴露。中央镜渊守卫被击败后，为最终击杀方全队提供伤害和移速增益。</li><li><b>电脑。</b> WASD / 方向键移动，点地寻路，点敌人锁定并普攻。空格普攻；Q / E / R 放技能；F 恢复；B 回城；P 商店；T 对局详情；Esc 暂停。</li><li><b>触屏。</b> 用摇杆移动，点地也能寻路。轻点技能自动瞄准；拖动后松手释放，拖到取消区后松手则不施法。</li><li><b>成长。</b> 经验提升等级，3 级解锁绝技；每局最多装配四件装备，出售返还 65% 金币。离开交战会缓慢回血，回城可快速补给。</li></ol>';
  else if(type==='settings') {
    const toggles=settings.map(([id,label,help])=>`<label class="settings-row"><span>${label}<small>${help}</small></span><input data-pref="${id}" type="checkbox" ${prefs[id]?'checked':''}></label>`).join('');
    const mixers=[['effects','音效音量'],['ambience','环境音量']].map(([id,label])=>`<label class="mix-control"><span>${label}</span><span class="mix-value" aria-hidden="true">${Math.round(prefs[id]*100)}%</span><input data-mix="${id}" type="range" min="0" max="100" value="${Math.round(prefs[id]*100)}"></label>`).join('');
    content.innerHTML=toggles+mixers+`<label class="quality-row">画质<select id="quality"><option value="high" ${prefs.quality==='high'?'selected':''}>细节优先</option><option value="efficient" ${prefs.quality==='efficient'?'selected':''}>流畅优先</option></select></label><div class="history"><h3>最近战绩</h3>${resultHistory()}</div>`;
    for (const [i,details] of [...content.querySelectorAll('.history details')].entries()) {
      const record=history[i];
      if (!record.timeline.length) continue;
      const b=document.createElement('button');
      b.type='button';b.className='outline-button';b.textContent='查看对局复盘';
      b.onclick=()=>{
        modal='recap';txt($('modal-title'),titles.recap);
        renderRecap(content,record,painter.terrain);dialog.querySelector('.modal-head button').focus();
      };
      details.append(b);
    }
    for (const input of content.querySelectorAll('[data-pref]')) input.onchange=()=>{
      const key=input.dataset.pref;prefs[key]=input.checked;save();
      if (key==='motion') document.body.dataset.motion=prefs.motion?'on':'off';
      if (key==='audio') enableAudio('start');
      else painter.dirty=true;
    };
    for (const input of content.querySelectorAll('[data-mix]')) input.oninput=()=>{
      prefs[input.dataset.mix]=Number(input.value)/100;txt(input.previousElementSibling,`${input.value}%`);mixAudio();save();
    };
    $('quality').onchange=()=>{prefs.quality=$('quality').value;painter.resize();painter.dirty=true;save();};
    const canSample=!$('arena').hidden&&game.phase==='playing';
    const canRestartForSample=!$('arena').hidden&&game.riverDrill;
    const diagnostics=document.createElement('div');
    diagnostics.className='perf-panel';
    content.insertBefore(diagnostics,content.querySelector('.history'));
    diagnostics.innerHTML='<h3>实战性能采样</h3><p>最多记录 30 秒帧间隔与游戏回调耗时。报告仅在当前页面保留，不上传。</p><div class="perf-actions"><button id="perf-start" class="outline-button" type="button">开始采样并返回</button></div>';
    const start=diagnostics.querySelector('button');
    start.disabled=!canSample;
    if (!canSample&&!canRestartForSample) diagnostics.insertAdjacentHTML('beforeend','<p>先进入一场对战，再从战场设置开始采样。</p>');
    const startSample=()=>{
      const mode=game.riverDrill?'河心团战演练':game.training?'新手演练':'人机对战';
      frameSample.start({mode:`${mode} / ${HEROES[game.player.type].name} / ${game.difficulty.name}`,quality:prefs.quality==='efficient'?'流畅优先':'细节优先',
        reduced:painter.reduced,motion:painter.reduced?'简化动效':'完整动效',start:timeLabel(game.time),
        width:painter.width,height:painter.height,pixelWidth:canvas.width,pixelHeight:canvas.height});
      canvas.focus({preventScroll:true});
      updateSampleButton();
    };
    start.onclick=()=>{restoreFocus=null;dialog.close();startSample();};
    if (canRestartForSample) {
      const restart=document.createElement('button');
      restart.id='perf-restart';restart.className='outline-button';restart.type='button';restart.textContent='重开演练并采样';
      restart.onclick=()=>{restoreFocus=null;dialog.close();showArena(false,'river');startSample();};
      diagnostics.querySelector('.perf-actions').append(restart);
    }
    if (frameSample.outcome?.tooShort) {
      const msg=document.createElement('p');msg.textContent=`${frameSample.outcome.reason}；连续采样不足 3 秒。`;diagnostics.append(msg);
    } else if (frameSample.outcome) {
      const label=document.createElement('label'),area=document.createElement('textarea');
      label.textContent='最近一次采样报告';area.readOnly=true;area.rows=6;area.value=reportText(frameSample.outcome);
      label.append(area);diagnostics.append(label);
    }
  } else if (type==='shop') {
    shopPick=RECOMMENDED[choice].find(i=>!game.items[i])??0;
    content.innerHTML=`<div class="gear-summary"><div><b id="balance"></b> 金币 <small><span id="slots"></span> / 4</small></div><div class="gear-slots" id="shop-slots"></div></div><div class="gear-grid" role="group" aria-label="装备列表">${ITEMS.map((item,i)=>`<button type="button" class="gear-item" data-item="${i}">${itemArt(i,'grid')}<span><b>${item.name}</b><small></small></span></button>`).join('')}</div><div class="gear-detail" id="gear-detail"><span id="gear-art" aria-hidden="true"></span><div><b id="gear-name"></b><small id="gear-stats"></small><small id="gear-lore"></small></div><button class="gold-button" type="button" id="equip"></button><small class="gear-reason" id="gear-reason" role="status"></small></div>`;
    for (const b of content.querySelectorAll('[data-item]')) b.onclick=()=>{shopPick=Number(b.dataset.item);refreshShop();};
    $('equip').onclick=()=>{
      const i=shopPick;
      if (perform(game.items[i]?'sell':'buy',i)) {
        playSound('equip');refreshShop();updateHud(performance.now());
        if ($('equip').disabled) content.querySelector(`[data-item="${i}"]`).focus();
      }
    };
    refreshShop();
  } else if (type==='board') {
    const river=game.riverDrill;
    const teamRows=game.heroes.map((team,i)=>`<tr><th colspan="${river?2:3}" class="${i?'red':'blue'}">${TEAM_NAMES[i]} · ${game.score[i]} 击杀</th></tr>${team.map(e=>`<tr><td>${e.name}${e.controlled?'（你）':''}</td>${river?'':`<td>${LANE_NAMES[e.lane]}</td>`}<td>${!game.visible(0,e)?'视野外':e.hp?`${Math.ceil(e.hp)} / ${e.max}`:'等待复活'}</td></tr>`).join('')}`).join('');
    content.innerHTML=`<p>时长 ${timeLabel(game.time)} · ${river?'抢下镜渊守卫':`已出动 ${game.wave} 波兵线`}</p><table class="scoreboard"><thead><tr><th>英雄</th>${river?'':'<th>初始分路</th>'}<th>生命值</th></tr></thead><tbody>${teamRows}</tbody></table><div class="history">${river?'':`<p>苍蓝防御塔 ${game.towers(0)} / 4　赤焰防御塔 ${game.towers(1)} / 4</p>`}<p>你的击杀 / 阵亡 / 助攻：${game.kda.join(' / ')}</p></div>`;
  } else if (type==='orders') {
    const river=game.riverDrill;
    const plans=river?ORDERS.filter(plan=>plan.id==='guardian'||plan.id==='auto'):ORDERS;
    content.innerHTML=`<p>队友最多执行 ${ORDER_TIME} 秒。生命值过低时会先撤退。</p><div class="orders-list">${plans.map(plan=>{
      const reason=game.orderIssue(plan.id),name=river&&plan.id==='auto'?'自由交战':plan.name;
      const tip=river?(plan.id==='guardian'?'召集队友攻击守卫，优先躲避震击。':'取消当前指令，让队友自行判断目标。'):plan.tip;
      return `<button class="order-choice" data-order="${plan.id}" type="button" ${reason?'disabled':''}><span data-icon="${plan.icon}">${icon(plan.icon)}</span><span><strong>${name}</strong><small>${reason||tip}</small></span></button>`;
    }).join('')}</div>`;
    for (const b of content.querySelectorAll('[data-order]')) b.onclick=()=>{
      if (perform('order',b.dataset.order)) {dialog.close();updateHud(performance.now());painter.drawMini(game);}
    };
    const scoutReason=game.scoutIssue();
    const scoutButton=document.createElement('button');
    scoutButton.className='order-choice scout-choice';scoutButton.type='button';scoutButton.id='deploy-scout';scoutButton.disabled=!!scoutReason;
    scoutButton.innerHTML=`<span data-icon="target">${icon('target')}</span><span><strong>放置侦察符 <kbd>V</kbd></strong><small>${scoutReason||'照亮当前站位周围 18 秒，并探出草丛里的敌人。'}</small></span>`;
    scoutButton.onclick=()=>{if (perform('scout')) {dialog.close();updateHud(performance.now());painter.drawMini(game);}};
    content.querySelector('.orders-list').append(scoutButton);
    const dispatch=game.vanguard[0];
    if (dispatch) {
      const section=document.createElement('section');
      section.className='vanguard-dispatch';
      section.innerHTML=`<h3><span data-icon="crystal">${icon('crystal')}</span> 镜渊先锋</h3><p>${Math.ceil(dispatch.at-game.time)} 秒后随兵线出发。选择分路，不改变队友指令。</p><div class="vanguard-routes" role="group" aria-label="先锋分路">${LANE_NAMES.map((name,lane)=>`<button class="outline-button" type="button" data-vanguard="${lane}" aria-pressed="${lane===dispatch.lane}">${name}</button>`).join('')}</div>`;
      const routes=section.querySelectorAll('button');
      for (const [lane,button] of routes.entries()) button.onclick=()=>{
        if (!perform('dispatch',lane)) return;
        for (const [index,route] of routes.entries()) route.setAttribute('aria-pressed',String(index===lane));
        updateHud(performance.now());
      };
      content.prepend(section);
    }
  } else if (type==='recap') {
    renderRecap(content,result,painter.terrain);
  } else {
    content.innerHTML='<p>退出后，本局不会计入战绩。</p><button class="outline-button" id="confirm-leave">退出到备战</button>';
    $('confirm-leave').onclick=()=>{ restoreFocus=null;dialog.close();showLobby(); };
  }
  if (type==='guide') content.insertAdjacentHTML('beforeend','<p>团战时点敌方头像锁定目标；键盘按 C 切换、X 解除。普攻不会改打其他单位，手动瞄准技能不受锁定限制。</p><p>按 G 或点「队伍指令」召集队友。英雄、小兵和建筑会照亮周围区域；按 V 或在指令面板放置侦察符，能发现附近草丛中的敌人。关键事件会收录到赛后复盘。</p>');
  dialog.scrollTop=0;
  dialog.showModal();
  mixAudio();
}
function refreshShop() {
  txt($('balance'),Math.floor(game.gold));txt($('slots'),game.slotCount);
  $('shop-slots').innerHTML=inventory('shop');
  for (const b of dialog.querySelectorAll('[data-item]')) {
    const i=Number(b.dataset.item),owned=game.items[i],recommended=RECOMMENDED[choice].includes(i);
    b.dataset.owned=String(owned);b.setAttribute('aria-pressed',String(i===shopPick));
    txt(b.querySelector('small'),owned?'已装备':`${ITEMS[i].cost} 金币${recommended?' · 推荐':''}`);
  }
  const i=shopPick,item=ITEMS[i],owned=game.items[i],action=$('equip');
  const reason=owned?`出售返还 ${Math.floor(item.cost*.65)} 金币`:game.slotCount>=4?'装备栏已满，请先出售一件。':game.gold<item.cost?`还差 ${Math.ceil(item.cost-game.gold)} 金币`:`${item.slot}装备`;
  $('gear-art').innerHTML=itemArt(i,'detail');txt($('gear-name'),item.name);txt($('gear-stats'),item.text);txt($('gear-lore'),ITEM_LORE[i]);
  txt($('gear-reason'),reason);txt(action,owned?'出售':'购买');action.disabled=!owned&&(game.gold<item.cost||game.slotCount>=4);
  action.setAttribute('aria-label',`${owned?'出售':'购买'}${item.name}`);
}
$('guide').onclick=()=>show('guide');$('settings').onclick=()=>show('settings');$('arena-settings').onclick=()=>show('settings');
$('perf-recording').onclick=()=>show('settings');
function updateSampleButton() {
  const button=$('perf-recording');
  button.hidden=$('arena').hidden||(!frameSample.recording&&!frameSample.outcome);
  if (!button.hidden) txt(button,frameSample.recording?'结束采样':'查看采样');
}
function stopSample(reason) {
  if (!frameSample.recording) return;
  frameSample.finish(reason);
  updateSampleButton();
}
$('battle-shop').onclick=$('loadout').onclick=()=>show('shop');$('board').onclick=()=>show('board');
$('tactics').onclick=()=>show('orders');
$('state-recap').onclick=()=>show('recap',history[0]);
dialog.addEventListener('close',()=>{
  modal='';
  if (restoreFocus?.isConnected) restoreFocus.focus({preventScroll:true});
  restoreFocus=null;debt=0;
  mixAudio();
});

const directions=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight'];
window.addEventListener('keydown',e=>{
  if (e.isComposing||e.altKey||e.ctrlKey||e.metaKey) return;
  if (dialog.open) {
    if (e.code==='KeyP'&&modal==='shop'&&!e.repeat) {e.preventDefault();dialog.close();}
    return;
  }
  if ($('arena').hidden) return;
  if (e.code==='Escape'&&aim) {e.preventDefault();if (!e.repeat) clearAim();return;}
  if (e.code==='Escape'&&!e.repeat) {e.preventDefault();pause();return;}
  if (game.phase!=='playing') return;
  if (e.code==='KeyT'&&!e.repeat) { show('board');return; }
  if (e.code==='KeyG'&&!e.repeat) {show('orders');return;}
  if (e.code==='KeyV'&&!e.repeat) {if (!perform('scout')) game.notice(game.scoutIssue());return;}
  if (e.code==='KeyP'&&!e.repeat) {show('shop');return;}
  if (e.code==='Space'&&e.target instanceof HTMLButtonElement) return;
  if (directions.includes(e.code)||e.code==='Space') {
    e.preventDefault();keyboard.add(e.code);
    if (e.code==='Space'&&!e.repeat) perform('basic');
  }
  if (e.repeat) return;
  if (e.code==='KeyC') {cycleFocus();return;}
  if (e.code==='KeyX'&&game.focusTarget) {setFocus(-1);return;}
  const skill=['KeyQ','KeyE','KeyR'].indexOf(e.code);
  if (skill>=0) perform('skill',skill);
  else if(e.code==='KeyF') perform('potion');
  else if(e.code==='KeyB') perform('recall');
});
window.addEventListener('keyup',e=>keyboard.delete(e.code));
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden) return;
  replayView?.pause();
  stopSample('页面转入后台');
  if (!$('arena').hidden&&game.phase==='playing'&&!dialog.open) pause();
});
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||dialog.open) return;
  if(e.pointerType==='mouse')canvas.focus({preventScroll:true});
  const p=painter.world(e.clientX,e.clientY);perform('click',p.x,p.y,false);
});
$('minimap').addEventListener('click',e=>{
  if(game?.phase!=='playing')return;
  const box=$('minimap').getBoundingClientRect();perform('click',(e.clientX-box.left)*W/box.width,(e.clientY-box.top)*H/box.height,true);
});
$('attack').onpointerdown=e=>{
  if (e.button!==0) return;
  holdAttack=e.pointerId;$('attack').setPointerCapture(e.pointerId);perform('basic');
};
$('attack').onclick=e=>{if(e.detail===0)perform('basic');};
$('potion').onclick=()=>perform('potion');$('recall').onclick=()=>perform('recall');
function pointStick(e) {
  const r=joystick.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
  const reach=r.width*.30,m=Math.max(reach,Math.hypot(dx,dy));
  stick.x=dx/m;stick.y=dy/m;
  joystick.firstElementChild.style.transform=`translate(${stick.x*reach}px,${stick.y*reach}px)`;
}
joystick.onpointerdown=e=>{
  if(e.button!==0||stick.id!==null)return;
  stick.id=e.pointerId;joystick.setPointerCapture(e.pointerId);pointStick(e);
};
joystick.onpointermove=e=>{if(stick.id===e.pointerId)pointStick(e);};
for (const event of ['pointerup','pointercancel','lostpointercapture']) {
  joystick.addEventListener(event,e=>{
    if(stick.id!==e.pointerId)return;
    stick.id=null;stick.x=stick.y=0;joystick.firstElementChild.style.transform='';
  });
  $('attack').addEventListener(event,e=>{if(holdAttack===e.pointerId)holdAttack=null;});
}
function updateAimDirection(e) {
  const {clientX:x,clientY:y}=e;
  const box=aimCancel.getBoundingClientRect();
  aim.cancel=x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom;
  aimCancel.dataset.active=String(aim.cancel);
  const dx=x-aim.x,dy=y-aim.y,length=Math.hypot(dx,dy);
  const scale=length>8&&aim.skill.range ? Math.min(length/52,1)*aim.range/length : 0;
  aim.dx=dx*scale;aim.dy=dy*scale;updateAimPoint();
}
function updateAimPoint() {
  if (!aim) return;
  if (aim.dx===0&&aim.dy===0) { aim.point=null; return; }
  aim.point ||= {x:0,y:0};
  aim.point.x=game.player.x+aim.dx;
  aim.point.y=game.player.y+aim.dy;
}
abilities.forEach((button,i)=>{
  button.onpointerdown=e=>{
    if(e.button!==0||button.disabled||aim||!game)return;
    const skill=HEROES[game.player.type].skills[i];
    aim={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,button,skill,index:i,range:skill.range||skill.radius,point:null};
    button.dataset.aim='true';button.setPointerCapture(e.pointerId);
    aimCancel.hidden=false;aimCancel.dataset.active='false';
  };
  button.onpointermove=e=>{
    if(aim?.id!==e.pointerId||aim.button!==button)return;
    updateAimDirection(e);
  };
  button.onpointerup=e=>{
    if(aim?.id!==e.pointerId||aim.button!==button)return;
    updateAimDirection(e);
    const {point,cancel}=aim;
    clearAim();
    if (cancel) return;
    if (point) perform('skill',i,point.x,point.y);
    else perform('skill',i);
  };
  for (const event of ['pointercancel','lostpointercapture']) button.addEventListener(event,e=>{if(aim?.id===e.pointerId&&aim.button===button)clearAim();});
  button.onclick=e=>{if(e.detail===0)perform('skill',i);};
});

const axis={x:0,y:0,attack:false};
let last=performance.now(),lastHud=0;
const down=(a,b)=>keyboard.has(a)||keyboard.has(b)?1:0;
function frame(now) {
  const dt=Math.min(.1,(now-last)/1000);last=now;
  if (!$('arena').hidden) {
    const measured=frameSample.recording?.meta;
    if (measured&&(canvas.width!==measured.pixelWidth||canvas.height!==measured.pixelHeight||painter.width!==measured.width||painter.height!==measured.height||painter.reduced!==measured.reduced)) stopSample('画布或动效设置已变化');
    const frameStart=frameSample.recording&&game.phase==='playing'&&!dialog.open?performance.now():null;
    if (game.phase==='playing'&&!dialog.open) {
      axis.x=down('KeyD','ArrowRight')-down('KeyA','ArrowLeft')+stick.x;
      axis.y=down('KeyS','ArrowDown')-down('KeyW','ArrowUp')+stick.y;
      axis.attack=keyboard.has('Space')||holdAttack!==null;
      debt+=dt;
      while(debt>=REPLAY_STEP&&game.phase==='playing'){recorder.step(game,axis);debt-=REPLAY_STEP;}
    } else debt=0;
    if (painter.dirty||!dialog.open&&game.phase==='playing'||game.phase!==phase||game.phase==='ended'&&game.fx.length) {
      if (game.phase==='ended') {
        for (const f of game.fx) f.age+=dt;
        game.fx=game.fx.filter(f=>f.age<f.life);
      }
      updateAimPoint();
      painter.draw(game,dt,false,aim);
    }
    if (now-lastHud>=86||game.phase!==phase) {
      updateHud(now);painter.drawMini(game);lastHud=now;
    }
    for (const event of game.events)playSound(event);
    game.events.length=0;
    if (frameStart!==null&&frameSample.recording) {
      frameSample.frame(now,performance.now()-frameStart);
      if (!frameSample.recording) updateSampleButton();
    }
  }
  replayView?.frame(dt);
  requestAnimationFrame(frame);
}
skin(choice);difficulty();lobbyAtlas();requestAnimationFrame(frame);
