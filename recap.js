import { W,H } from './map.js';
import { HEROES } from './data.js';
import { icon } from './icons.js';

const types={kill:['crossed','击杀'],objective:['crystal','目标'],order:['flag','指令'],end:['crest','结算']};
const colors=['#9beada','#ffa899','#f2d7a2'];
function clock(seconds) {
  const n=Math.floor(seconds);
  return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
}

export function renderRecap(container,result,terrain) {
  container.innerHTML=`<div class="recap-intro"><strong>${HEROES[result.hero].name} · ${result.win?'苍蓝胜利':'赤焰胜利'}</strong><span>${clock(result.time)}</span></div><p>选择关键事件，在地图上定位。此处不播放完整录像。</p><figure class="recap-map"><canvas width="540" height="360" role="img"></canvas><figcaption aria-live="polite"></figcaption></figure><ol class="recap-log" aria-label="关键事件，由近及远"></ol>`;
  const map=container.querySelector('canvas'), caption=container.querySelector('figcaption'), list=container.querySelector('ol');
  const ctx=map.getContext('2d'),w=map.width,h=map.height;
  let selected=null;
  function examine(entry,button) {
    selected?.setAttribute('aria-pressed','false');selected=button;
    button.setAttribute('aria-pressed','true');
    const x=entry.x/W*w,y=entry.y/H*h;
    ctx.drawImage(terrain,0,0,w,h);
    ctx.fillStyle='#0d20245e';ctx.fillRect(0,0,w,h);
    ctx.save();ctx.translate(x,y);ctx.strokeStyle=colors[entry.team];ctx.fillStyle='#182628';
    ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(0,0,12,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,-5);ctx.lineTo(5,0);ctx.lineTo(0,5);ctx.lineTo(-5,0);ctx.closePath();ctx.fillStyle=colors[entry.team];ctx.fill();ctx.restore();
    const label=`${clock(entry.time)} · ${entry.text}`;
    caption.textContent=label;map.setAttribute('aria-label',`事件地图：${label}`);
  }
  for (let i=result.timeline.length-1;i>=0;i--) {
    const entry=result.timeline[i], [glyph,label]=types[entry.kind];
    const row=document.createElement('li'),b=document.createElement('button');
    b.type='button';b.className='recap-entry';b.setAttribute('aria-pressed','false');
    b.innerHTML=`<time></time><span class="recap-type">${icon(glyph)}${label}</span><span class="recap-text"></span>`;
    b.firstElementChild.textContent=clock(entry.time);b.lastElementChild.textContent=entry.text;
    b.onclick=()=>examine(entry,b);row.append(b);list.append(row);
    if (!selected) examine(entry,b);
  }
}
