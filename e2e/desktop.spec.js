import { readFile,readdir } from 'node:fs/promises';
import { join,relative,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Game } from '../game.js';
import { publicFiles } from '../public-files.js';
import { W,H,lanePoint } from '../map.js';
import { ReplayRecorder,parseReplay } from '../replay.js';
import { test, expect } from './fixtures.js';

const field = page => page.locator('#field');

test('the release serves gameplay assets but not developer files', async ({ request }) => {
  await Promise.all(publicFiles.map(async file => {
    const response = await request.get(`/${file}`);
    expect(response.status(), file).toBe(200);
    expect(response.headers()['content-type'], file).toMatch(/^(text\/(html|css|javascript)|image\/svg\+xml);/);
    expect((await response.body()).byteLength, file).toBeGreaterThan(0);
  }));
  expect((await request.get('/package.json')).status()).toBe(404);
});

test('the static release contains only its public files',async()=>{
  const dist=fileURLToPath(new URL('../dist/',import.meta.url));
  const entries=await readdir(dist,{recursive:true,withFileTypes:true});
  const files=entries.filter(entry=>!entry.isDirectory()).map(entry=>relative(dist,join(entry.parentPath,entry.name)).split(sep).join('/'));
  expect(files.sort()).toEqual([...publicFiles].sort());
});

test('a failed module launch leaves the lobby inert and can recover by reloading',async({page})=>{
  test.setTimeout(45_000);
  const dependency='**/navigation.js';
  let failing=true;
  await page.route(dependency,route=>failing
    ?route.fulfill({contentType:'text/javascript',headers:{'Cache-Control':'no-store'},body:'throw new Error("startup test");'})
    :route.continue());
  await page.goto('/');
  await expect(page.locator('#startup [role=status]')).toContainText('战场未能加载');
  await expect(page.locator('#lobby')).toHaveAttribute('inert','');
  const reload=page.getByRole('link',{name:'重新加载'});
  await reload.focus();
  await page.locator('#river-drill').evaluate(button=>button.focus());
  await expect(reload).toBeFocused();
  failing=false;
  await Promise.all([page.waitForEvent('load'),reload.click()]);
  // The dynamic import still has to build the terrain atlas after the document loads.
  await expect(page.locator('#startup')).toBeHidden({timeout:20_000});
  await page.getByRole('button',{name:'河心团战演练'}).click();
  await expect(field(page)).toHaveAttribute('data-phase','playing');
});

test('critical warnings survive a crowded audio mix and scheduled voices release',async({page})=>{
  await page.goto('/');
  await page.evaluate(async()=>{
    const {BattleAudio}=await import('./audio.js');
    const audio=new BattleAudio();
    document.querySelector('#river-drill').addEventListener('click',()=>{
      window.audioStress=(async()=>{
        await audio.enable(true);
        const saturate=name=>{for(let i=0;i<80;i++)audio.play(name);return audio.voices;};
        const routine=saturate('impact');
        audio.play('guardianWarn');
        const warning=audio.voices;
        const full=saturate('towerLock');
        return {running:audio.context?.state==='running',routine,warning,full,bounded:saturate('towerLock')===full};
      })();
    },{once:true});
    window.activeStressVoices=()=>audio.voices;
  });
  await page.getByRole('button',{name:'河心团战演练'}).click();
  const {running,routine,warning,full,bounded}=await page.evaluate(()=>window.audioStress);
  expect(running).toBe(true);
  expect(routine).toBeGreaterThan(0);
  expect(warning).toBeGreaterThan(routine);
  expect(full).toBeGreaterThan(warning);
  expect(bounded).toBe(true);
  await expect.poll(()=>page.evaluate(()=>window.activeStressVoices())).toBe(0);
});

test('keyboard training advances on player input and confirms an exit', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /墨守/ }).click();
  await page.getByRole('button', { name: '新手演练' }).click();
  await expect(page.locator('#hero-name')).toHaveText('墨守');
  await expect(page.locator('#tutorial-goal')).toHaveText('走出泉水');
  await expect(page.locator('.ultimate')).toBeDisabled();
  await page.keyboard.down('w');
  try {
    await expect(page.locator('#tutorial-goal')).toHaveText('使用一项技能');
  } finally {
    await page.keyboard.up('w');
  }
  await page.keyboard.press('q');
  await expect(page.locator('#tutorial-goal')).toHaveText('击败一名敌方单位');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveAttribute('data-phase', 'paused');
  await expect(page.locator('#state-action')).toBeFocused();
  await page.getByRole('button', { name: '退出对战' }).click();
  await page.getByRole('button', { name: '退出到备战' }).click();
  await expect(page.getByRole('button', { name: /墨守/ })).toBeFocused();
});

test('the tower HUD distinguishes an incoming lock from a released shot', async ({ page }) => {
  test.setTimeout(60_000);
  const startTime=new Date('2026-01-01T00:00:00Z');
  await page.clock.install({time:startTime});
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.locator('#difficulty').selectOption('0');
  await page.clock.pauseAt(new Date(startTime.getTime()+60_000));
  await page.getByRole('button', { name: '开始对战' }).click();
  const warning = page.locator('#tower-warning');
  await expect(warning).toBeHidden();
  const map = page.locator('#minimap');
  const { width,height } = await map.boundingBox();
  const go = progress => {
    const p = lanePoint(0,progress);
    return map.click({ position: { x: width*p.x/W,y: height*p.y/H } });
  };
  // Deliver one frame per 100 ms of virtual time so slow runners can't miss a short warning.
  const advanceUntil=async (phase,frames)=>{
    for (let i=0;i<frames;i++) {
      await page.clock.fastForward(100);
      const state=await warning.evaluate(node=>node.hidden?'hidden':node.dataset.threat);
      if (state===phase) break;
    }
  };
  await go(.64);
  await advanceUntil('charging',120);
  await expect(warning).toBeVisible();
  await expect(warning).toHaveText('建筑锁定 · 退出攻击范围');
  await advanceUntil('fired',8);
  await expect(warning).toBeVisible();
  await expect(warning).toHaveText('塔弹已发射');
  await go(.48);
  await advanceUntil('hidden',20);
  await expect(warning).toBeHidden();
});

test('river practice can buy gear, issue an order and reopen with an empty inventory', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '河心团战演练' }).click();
  await expect(page.locator('.ultimate')).toBeEnabled();
  await expect(page.locator('#tutorial-count')).toHaveText(/交战倒计时/);
  await page.keyboard.press('p');
  await page.getByRole('group', { name: '装备列表' }).getByRole('button', { name: /^赤锋 / }).click();
  await page.getByRole('button', { name: '购买赤锋' }).click();
  await expect(page.locator('#slots')).toHaveText('1');
  await page.keyboard.press('p');
  await page.keyboard.press('g');
  await page.getByRole('button', { name: /争夺守卫/ }).click();
  await expect(page.locator('#tactics')).toContainText('争夺守卫');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '重开演练' }).click();
  await expect(page.locator('#loadout')).toHaveAccessibleName(/0 \/ 4/);
  await expect(page.locator('#tactics')).toHaveText('队伍指令');
  await expect(field(page)).toHaveAttribute('data-phase', 'playing');
  await expect(page.locator('#tutorial-tip')).toContainText('先出手');
  await page.keyboard.press('q');
  await expect(page.locator('#tutorial-count')).toHaveText(/演练剩余/);
});

test('settings produce a local frame report during a real match', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '开始对战' }).click();
  await page.locator('#arena-settings').click();
  await page.locator('#quality').selectOption('efficient');
  await page.getByRole('button', { name: '开始采样并返回' }).click();
  await expect(page.locator('#battle')).toBeFocused();
  const elapsed = async () => {
    const [minutes, seconds] = (await page.locator('#clock').innerText()).split(':').map(Number);
    return minutes * 60 + seconds;
  };
  const start = await elapsed();
  await expect.poll(elapsed, { timeout: 9000 }).toBeGreaterThanOrEqual(start + 5);
  await page.getByRole('button', { name: '结束采样' }).click();
  const report = page.getByLabel('最近一次采样报告');
  await expect(report).toHaveValue(/人机对战.*流畅优先/);
  await expect(report).toHaveValue(/手动结束.*帧/);
});

test('a paused match can export a playable recording without changing its state', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '河心团战演练' }).click();
  await page.keyboard.press('p');
  await page.getByRole('group', { name: '装备列表' }).getByRole('button', { name: /^赤锋 / }).click();
  await page.getByRole('button', { name: '购买赤锋' }).click();
  await page.keyboard.press('p');
  await page.keyboard.press('q');
  await expect(page.locator('#clock')).toHaveText('00:01');
  await page.keyboard.press('Escape');
  const open = page.getByRole('button', { name: '回放本局' });
  await open.click();
  const position = page.getByRole('slider', { name: '回放进度' });
  const end = await position.getAttribute('max');
  await position.press('End');
  await expect(position).toHaveValue(end);
  await expect(page.locator('#replay-status')).toBeEmpty();
  await expect(page.locator('#replay-items')).toHaveText('赤锋');
  await position.press('Home');
  await expect(position).toHaveValue('0');
  await expect(page.locator('#replay-status')).toBeEmpty();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: '下载回放' }).click();
  const path = await (await downloaded).path();
  const tape = parseReplay(await readFile(path, 'utf8'));
  expect(tape.mode).toBe('river');
  expect(tape.actions).toEqual(expect.arrayContaining([[expect.any(Number),'skill',0],[expect.any(Number),'buy',0]]));
  await page.getByRole('button', { name: '退出回放' }).click();
  await expect(open).toBeFocused();
  await expect(field(page)).toHaveAttribute('data-phase', 'paused');
  await expect(page.locator('#loadout')).toHaveAccessibleName(/1 \/ 4/);
  await page.getByRole('button', { name: '退出演练', exact: true }).click();
  await page.getByRole('button', { name: '退出到备战' }).click();
  await expect(page.locator('#lobby')).toBeVisible();
  await page.getByRole('button', { name: '战斗回放', exact: true }).click();
  const picker = page.locator('#replay-file');
  await picker.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await expect(page.locator('#replay-status')).toContainText('回放数据不完整');
  await picker.setInputFiles(path);
  await expect(page.locator('#replay-canvas')).toBeVisible();
  await page.getByLabel('速度').selectOption('2');
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await expect(page.locator('#replay-status')).toHaveText('已播放至回放结尾。');
  await expect(position).toHaveValue(end);
  await page.getByRole('button', { name: '退出回放' }).click();
  await expect(page.getByRole('button', { name: '战斗回放', exact: true })).toBeFocused();
  await page.getByRole('button', { name: '河心团战演练' }).click();
  await expect(field(page)).toHaveAttribute('data-phase', 'playing');
  await expect(page.locator('#loadout')).toHaveAccessibleName(/0 \/ 4/);
});

test('a finished recording keeps team vision when jumping to victory and back', async ({ page }) => {
  const game = new Game(0,{difficulty:1});
  const recorder = new ReplayRecorder(0,{difficulty:1});
  game.start();
  const idle = {x:0,y:0,attack:false};
  for (let i=0;i<60*400&&game.phase==='playing';i++) recorder.step(game,idle);
  expect(game.phase).toBe('ended');
  const tape=recorder.snapshot(game),ending=tape.bookmarks.at(-1);
  const objective=tape.bookmarks.find(mark=>mark.kind==='objective'&&mark.tick<tape.ticks);
  expect(ending.kind).toBe('end');
  const hiddenHero=game.heroes[1].find(e=>e.hp>0&&!game.visible(0,e));
  expect(hiddenHero).toBeDefined();
  await page.goto('/');
  await page.getByRole('button', {name:'战斗回放',exact:true}).click();
  await page.locator('#replay-file').setInputFiles({name:'match.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(tape))});
  const events=page.getByLabel('关键事件');
  await events.selectOption({label:await events.locator('option').last().textContent()});
  await expect(page.locator('#replay-outcome')).toHaveText(game.winner===0?'苍蓝胜利':'赤焰胜利',{timeout:12000});
  await expect(page.locator('#replay-score')).toHaveText(`苍蓝 ${game.score[0]} : ${game.score[1]} 赤焰`);
  const revealed=await page.locator('#replay-map').evaluate((canvas,{x,y,W,H})=>{
    const [r,g,b]=canvas.getContext('2d').getImageData(Math.round(x/W*canvas.width),Math.round(y/H*canvas.height),1,1).data;
    return r===255&&g===149&&b===137;
  },{x:hiddenHero.x,y:hiddenHero.y,W,H});
  expect(revealed).toBe(false);
  await events.selectOption(String(tape.bookmarks.indexOf(objective)));
  await expect(page.locator('#replay-status')).toBeEmpty({timeout:12000});
  const slider=page.getByRole('slider',{name:'回放进度'});
  await expect(slider).toHaveValue(String(objective.tick));
  await expect(page.locator('#replay-outcome')).toBeEmpty();
  const marked=await page.locator('#replay-map').evaluate((canvas,{x,y,W,H})=>{
    const pixel=canvas.getContext('2d').getImageData(Math.round(x/W*canvas.width),Math.round(y/H*canvas.height),1,1).data;
    return pixel[0]===255&&pixel[1]===237&&pixel[2]===191;
  },{x:objective.x,y:objective.y,W,H});
  expect(marked).toBe(true);
  await slider.press('Home');
  await expect(events).toHaveValue('');
});

test('cliff masks hide only the overlapping part of a hero behind high ground', async ({ page }) => {
  await page.goto('/');
  const samples = await page.evaluate(async () => {
    const [{Game},{Painter},{CLIFFS}] = await Promise.all([
      import('./game.js'), import('./paint.js'), import('./terrain.js'),
    ]);
    const canvas = document.createElement('canvas');
    canvas.style.cssText='width:860px;height:550px;position:absolute;left:-9999px';
    document.body.append(canvas);
    try {
      const painter = new Painter(canvas,document.createElement('canvas'));
      painter.settings={quality:'efficient',motion:false};painter.resize();
      const game=new Game(0,{scenario:'river'}),hero=game.player,cliff=CLIFFS[3];
      game.phase='ended';game.winner=0;
      const {ctx,cam,dpr}=painter;
      const compare=(y,lift)=>{
        Object.assign(hero,{x:cliff.x,y});
        game.entities=[];painter.draw(game,0,true);
        const scale=cam.zoom*dpr;
        const x0=Math.round((hero.x-cam.left-7)*scale),y0=Math.round((y+lift-cam.top)*scale);
        const before=ctx.getImageData(x0,y0,14,6).data;
        game.entities=[hero];painter.draw(game,0,true);
        return ctx.getImageData(x0,y0,14,6).data.reduce((sum,n,i)=>sum+Math.abs(n-before[i]),0);
      };
      return {
        maskedFoot:compare(cliff.y-cliff.ry-18,1),
        visibleHead:compare(cliff.y-cliff.ry-18,-38),
        visibleBar:compare(cliff.y-cliff.ry-18,-63),
        foregroundFoot:compare(cliff.y+cliff.ry+18,1),
      };
    } finally { canvas.remove(); }
  });
  expect(samples.maskedFoot).toBe(0);
  expect(samples.visibleHead).toBeGreaterThan(1000);
  expect(samples.visibleBar).toBeGreaterThan(1000);
  expect(samples.foregroundFoot).toBeGreaterThan(1000);
});

test('keyboard cycles nearby enemy heroes and releases the lock without chasing', async ({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'河心团战演练'}).click();
  const portraits=page.getByRole('group',{name:'可锁定的敌方英雄'});
  await expect(portraits.getByRole('button').nth(1)).toBeVisible();
  await page.keyboard.press('c');
  const selected=portraits.getByRole('button',{pressed:true});
  await expect(selected).toHaveCount(1);
  const first=await selected.getAttribute('aria-label');
  await page.keyboard.press('c');
  await expect(selected).not.toHaveAttribute('aria-label',first);
  await expect(page.locator('#focus-status')).toHaveText(/普攻可达|超出普攻范围|岩壁遮挡/);
  await page.keyboard.press('x');
  await expect(selected).toHaveCount(0);
});

test('each cast changes its hero silhouette even with reduced motion, and rewinding restores it',async ({page})=>{
  await page.goto('/');
  const variations=await page.evaluate(async()=>{
    const [{Game},{drawChampion},{ReplayRecorder,ReplayPlayback,replayAction}]=await Promise.all([
      import('./game.js'),import('./figures.js'),import('./replay.js'),
    ]);
    const canvas=document.createElement('canvas');canvas.width=144;canvas.height=144;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const paint=(hero,time,reduced)=>{
      ctx.clearRect(0,0,144,144);ctx.save();ctx.translate(72-hero.x,106-hero.y);
      drawChampion(ctx,hero,time,reduced);ctx.restore();
      return ctx.getImageData(0,0,144,144).data;
    };
    const bodyDiff=(a,b)=>{
      let pixels=0;
      for (let i=(32*144+28)*4;i<(99*144+110)*4;i+=4) if (Math.abs(a[i+3]-b[i+3])>50) pixels++;
      return pixels;
    };
    return Array.from({length:5},(_,hero)=>{
      const options={difficulty:1,scenario:'river'},g=new Game(hero,options);
      const recorder=new ReplayRecorder(hero,options),idle={x:0,y:0,attack:false};
      g.start();
      const aim=[hero===0?0:hero===3?1:2,g.player.x+140,g.player.y];
      recorder.add('skill',...aim);replayAction(g,'skill',...aim);
      while (g.player.castPose.release===null) recorder.step(g,idle);
      recorder.step(g,idle);
      const playback=new ReplayPlayback(recorder.snapshot(g));
      while (playback.tick<recorder.tick) playback.step();
      const sample=paint(g.player,g.time,false),minimal=paint(g.player,g.time,true);
      const still={...g.player,castPose:null};
      const independent=paint(playback.game.player,playback.game.time,false);
      return [bodyDiff(sample,paint(still,g.time,false)),bodyDiff(minimal,paint(still,g.time,true)),bodyDiff(sample,independent)];
    });
  });
  for (const [detail,reduced,rewound] of variations) {
    expect(detail).toBeGreaterThan(45);
    expect(reduced).toBeGreaterThan(12);
    expect(rewound).toBe(0);
  }
});

test('movement and stopping change every hero pose without changing a rewound frame',async({page})=>{
  await page.goto('/');
  const variations=await page.evaluate(async()=>{
    const [{Game},{drawChampion},{ReplayRecorder,ReplayPlayback}]=await Promise.all([
      import('./game.js'),import('./figures.js'),import('./replay.js'),
    ]);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const paint=(e,t,reduced=false)=>{
      ctx.clearRect(0,0,96,96);ctx.save();ctx.translate(48-e.x,71-e.y);
      drawChampion(ctx,e,t,reduced);ctx.restore();
      return ctx.getImageData(0,0,96,96).data;
    };
    const difference=(a,b)=>{
      let n=0;
      for(let i=3;i<a.length;i+=4) if(Math.abs(a[i]-b[i])>50)n++;
      return n;
    };
    const still=e=>({...e,moveHeading:undefined});
    return Array.from({length:5},(_,hero)=>{
      const options={difficulty:1},game=new Game(hero,options),recorder=new ReplayRecorder(hero,options);
      game.start();
      const step=(n,x=0,y=0)=>{for(let i=0;i<n;i++)recorder.step(game,{x,y,attack:false});};
      const player=game.player;
      step(15,1);step(3,0,-1);
      const tick=recorder.tick,turning=paint(player,game.time);
      const moving=difference(turning,paint(still(player),game.time));
      const reduced=difference(paint(player,game.time,true),paint(still(player),game.time,true));
      step(6);
      const stopping=difference(paint(player,game.time),paint(still(player),game.time));
      step(18);
      const rested=difference(paint(player,game.time),paint(still(player),game.time));
      const playback=new ReplayPlayback(recorder.snapshot(game));
      while(playback.tick<recorder.tick)playback.step();
      playback.reset();while(playback.tick<tick)playback.step();
      return {moving,stopping,reduced,rested,rewound:difference(turning,paint(playback.game.player,playback.game.time))};
    });
  });
  for(const [hero,pose] of variations.entries()){
    expect(pose.moving,`moving hero ${hero}`).toBeGreaterThan(30);
    expect(pose.stopping,`stopping hero ${hero}`).toBeGreaterThan(5);
    expect(pose).toMatchObject({reduced:0,rested:0,rewound:0});
  }
});

test('stacked warning captions favor imminent threats and leave room for combat text',async ({page})=>{
  await page.goto('/');
  const layouts=await page.evaluate(async()=>{
    const [{Game},{Painter}]=await Promise.all([import('./game.js'),import('./paint.js')]);
    const canvas=document.createElement('canvas');
    canvas.style.cssText='height:490px;position:absolute;left:-9999px';
    document.body.append(canvas);
    try {
      const painter=new Painter(canvas,document.createElement('canvas'));
      const g=new Game(2,{scenario:'river'}),hero=g.player,foe=g.heroes[1][0],guard=g.neutral[2];
      g.start();g.time=1;
      Object.assign(hero,{x:867,y:608});
      Object.assign(foe,{x:910,y:598});
      g.entities=[hero,guard,foe];
      const area={form:'circle',x:900,y:600,radius:126};
      const warning=(name,source,at,footprint=area)=>({source,life:source.life,at,warnAt:.85,area:footprint,skill:{name},i:2});
      const harmless={...area,x:1050,radius:75};
      g.casts=[warning('陨星',hero,1.12),warning('流星箭雨',foe,1.2),warning('苍穹剑阵',foe,1.4),warning('星火',foe,1.1,harmless)];
      g.casts[1].tick=2;
      guard.pulse={x:area.x,y:area.y,area:{...area,cover:true},at:1.14,warnAt:.85};
      g.effect('number',{x:area.x,y:area.y+123,text:'132',team:0,size:15,life:.65});
      const ctx=painter.ctx,fill=ctx.fillText;
      const seen=[];
      ctx.fillText=function(text,x,y){
        const {e,f}=this.getTransform(),s=painter.cam.zoom*painter.dpr;
        const metrics=this.measureText(text);
        const top=y+f/s-metrics.actualBoundingBoxAscent,bottom=y+f/s+metrics.actualBoundingBoxDescent;
        seen.push({text,x:x+e/s,y:(top+bottom)/2,w:metrics.width+4,h:bottom-top});
        return fill.call(this,text,x,y);
      };
      return [[860,false],[351,true]].map(([width,reduced])=>{
        canvas.style.width=`${width}px`;
        painter.settings={motion:!reduced,quality:reduced?'efficient':'high'};painter.resize();
        seen.length=0;painter.draw(g,0,true);
        const captions=seen.filter(row=>['守卫震击','流星箭雨 2/3','苍穹剑阵','陨星','星火'].includes(row.text));
        const number=seen.find(row=>row.text==='132');
        const overlaps=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2&&Math.abs(a.y-b.y)<(19+b.h)/2;
        return {width,captions:captions.map(label=>label.text),
          textOverlaps:captions.some(a=>seen.some(b=>a!==b&&overlaps(a,b))),number:!!number};
      });
    } finally {canvas.remove();}
  });
  for (const layout of layouts) {
    expect(layout.captions,`${layout.width}px canvas`).toEqual(['守卫震击','流星箭雨 2/3','苍穹剑阵']);
    expect(layout.textOverlaps).toBe(false);
    expect(layout.number).toBe(true);
  }
});

test('crowded nameplates preserve unit ownership and never reveal a concealed hero',async ({page})=>{
  await page.goto('/');
  const layouts=await page.evaluate(async()=>{
    const [{Game},{Painter},{BUSHES}]=await Promise.all([import('./game.js'),import('./paint.js'),import('./map.js')]);
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:absolute;left:-9999px';document.body.append(canvas);
    try {
      const painter=new Painter(canvas,document.createElement('canvas'));
      painter.settings={quality:'efficient',motion:false};
      return [[320,570],[844,238],[1180,670]].map(([width,height])=>{
        canvas.style.width=`${width}px`;canvas.style.height=`${height}px`;painter.resize();
        const g=new Game(0,{scenario:'river'});g.start();
        const heroes=g.heroes.flat(),foe=g.heroes[1][0],boss=g.neutral[2];
        heroes.forEach((e,i)=>Object.assign(e,{x:867+i*10,y:588+(i%3)*12,reveal:1,hp:e.max*.76}));
        g.focusHero(0);painter.draw(g,0,true);
        const {left,top,vw,vh,zoom}=painter.cam,plates=painter.nameplates;
        const separated=plates.every((a,i)=>plates.slice(0,i).every(b=>Math.abs(a.x-b.x)>=(a.w+b.w)/2||Math.abs(a.y-b.y)>=(a.h+b.h)/2));
        const inView=plates.every(({x,y,w,h})=>x-w/2>=left&&x+w/2<=left+vw&&y-h/2>=top&&y+h/2<=top+vh&&h*zoom>=20-1e-8);
        const priority=plates[0]?.unit===g.player&&plates[1]?.unit===foe&&plates[1]?.focused&&plates[2]?.unit===boss;
        const total=plates.length;
        const brush=BUSHES[5];Object.assign(foe,{x:brush.x,y:brush.y,reveal:0});
        painter.draw(g,0,true);
        const hidden=!g.visible(0,foe)&&plates.length===total-1&&!plates.some(p=>p.unit===foe||p.focused);
        return {width,total,separated,inView,priority,hidden};
      });
    } finally {canvas.remove();}
  });
  for (const {width,...state} of layouts) {
    expect(state,`${width}px canvas`).toEqual({total:7,separated:true,inView:true,priority:true,hidden:true});
  }
});

test('the river camera frames both entrances and preserves click positions on resize',async ({page})=>{
  await page.goto('/');
  const layouts=await page.evaluate(async()=>{
    const [{Game},{Painter},{W,H}]=await Promise.all([import('./game.js'),import('./paint.js'),import('./map.js')]);
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:absolute;left:14px;top:21px';
    document.body.append(canvas);
    try {
      const painter=new Painter(canvas,document.createElement('canvas'));
      const game=new Game(0,{scenario:'river'});game.start();
      const heroes=game.heroes.flat();
      return [[321.5,618.5],[843.5,225.5],[1246,726],[286.5,985.5]].map(([w,h])=>{
        canvas.style.width=`${w}px`;canvas.style.height=`${h}px`;
        painter.resize();painter.draw(game,1/60);
        const {left,top,vw,vh}=painter.cam,rect=canvas.getBoundingClientRect();
        const projection=heroes.map(({x,y})=>({x:(x-left)/vw*rect.width,y:(y-top)/vh*rect.height}));
        const framed=projection.every(({x,y})=>x>30&&x<rect.width-30&&y>42&&y<rect.height-20);
        const coords=painter.world(rect.left+projection[0].x,rect.top+projection[0].y);
        const clickCorrect=Math.hypot(coords.x-game.player.x,coords.y-game.player.y)<1e-8;
        const marker={x:W-48,y:55,team:0};
        painter.draw(game,0,true,null,marker);
        const px=(marker.x-painter.cam.left)/painter.cam.vw*canvas.width;
        const py=(marker.y-painter.cam.top)/painter.cam.vh*canvas.height;
        const [r,g,b]=painter.ctx.getImageData(Math.round(px),Math.round(py),1,1).data;
        const {cam}=painter;
        const bounded=Math.abs(cam.left+cam.vw-W)<1e-7&&Math.abs(cam.top-Math.min(0,(H-cam.vh)/2))<1e-7;
        const {player}=game,spawn={x:player.x,y:player.y,face:player.face};
        Object.assign(player,{x:1205,y:600,face:Math.PI});
        painter.draw(game,0,true);
        const follows=cam.x>1100&&cam.x<player.x+50;
        Object.assign(player,spawn);
        return {w,h,framed,clickCorrect,bounded,follows,bookmark:r===255&&g===237&&b===191};
      });
    } finally {canvas.remove();}
  });
  for (const {w,h,...layout} of layouts) expect(layout,`${w} × ${h}`).toEqual({framed:true,clickCorrect:true,bounded:true,follows:true,bookmark:true});
});
