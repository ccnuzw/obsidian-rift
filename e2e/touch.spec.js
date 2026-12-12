import { test, expect } from './fixtures.js';

const center = async locator => {
  await expect(locator).toBeVisible();
  const { x, y, width, height } = await locator.boundingBox();
  return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
};

async function touchDrag(page, from, move) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  try {
    await send('touchStart', [from]);
    try {
      await move(point => send('touchMove', [point]));
    } finally {
      await send('touchEnd', []);
    }
  } finally {
    await cdp.detach();
  }
}

test('touch controls move, cancel a cast and then release a cast', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '新手演练' }).tap();
  const goal = page.locator('#tutorial-goal');
  await expect(goal).toHaveText('走出泉水');
  const joystick = await center(page.locator('#joystick'));
  await touchDrag(page, joystick, async move => {
    await move({ x: joystick.x, y: joystick.y - 28 });
    await expect(goal).toHaveText('使用一项技能');
  });
  const skill = page.getByRole('button', { name: '破空斩 (Q)' });
  const from = await center(skill);
  await touchDrag(page, from, async move => {
    const cancel = page.locator('#aim-cancel');
    await move(await center(cancel));
    await expect(cancel).toHaveAttribute('data-active', 'true');
  });
  await expect(page.locator('#aim-cancel')).toBeHidden();
  await expect(goal).toHaveText('使用一项技能');
  await expect(skill).toBeEnabled();
  await touchDrag(page, from, async move => {
    await move({ x: from.x - 18, y: from.y - 34 });
    await expect(skill).toHaveAttribute('data-aim', 'true');
  });
  await expect(goal).toHaveText('击败一名敌方单位');
});

test('gear can be bought on the compact HUD, then cleared by restarting', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: '河心团战演练' }).tap();
  const shop = page.getByRole('button', { name: /装备栏 0 \/ 4/ });
  await shop.tap();
  await page.getByRole('group', { name: '装备列表' }).getByRole('button', { name: /^山纹铠 / }).tap();
  await page.getByRole('button', { name: '购买山纹铠' }).tap();
  await expect(page.locator('#slots')).toHaveText('1');
  await page.getByRole('button', { name: '关闭', exact: true }).tap();
  await expect(page.locator('#loadout')).toHaveAccessibleName(/1 \/ 4.*山纹铠/);
  await page.getByRole('button', { name: '暂停对战 (Esc)' }).tap();
  await page.getByRole('button', { name: '重开演练' }).tap();
  await expect(page.locator('#loadout')).toHaveAccessibleName(/0 \/ 4/);
  const layout = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }));
  expect(layout.content).toBeLessThanOrEqual(layout.viewport);
});

test('touch playback can seek on a compact screen and return to the paused match', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: '河心团战演练' }).tap();
  await expect(page.locator('#clock')).toHaveText('00:01');
  await page.getByRole('button',{name:'队伍指令 (G)'}).tap();
  await page.getByRole('button',{name:/争夺守卫/}).tap();
  await page.getByRole('button', { name: '暂停对战 (Esc)' }).tap();
  const open = page.getByRole('button', { name: '回放本局' });
  await open.tap();
  const slider = page.getByRole('slider', { name:'回放进度' });
  await page.getByRole('button', { name:'前进 5 秒' }).tap();
  await expect(slider).toHaveValue(await slider.getAttribute('max'));
  await expect(page.locator('#replay-status')).toBeEmpty();
  const events=page.getByLabel('关键事件');
  await events.selectOption({label:await events.locator('option').filter({hasText:'队伍指令：争夺守卫'}).textContent()});
  await expect(page.locator('#replay-status')).toBeEmpty();
  await expect(slider).not.toHaveValue('0');
  await page.getByRole('button', { name:'后退 5 秒' }).tap();
  await expect(slider).toHaveValue('0');
  await expect(events).toHaveValue('');
  await expect(page.locator('#replay-canvas')).toBeVisible();
  const overflow = await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  expect(overflow).toBe(false);
  await page.getByRole('button', { name:'退出回放' }).tap();
  await expect(open).toBeFocused();
  await expect(page.locator('#field')).toHaveAttribute('data-phase','paused');
});

test('an enemy portrait can be locked and released without covering nearby controls',async ({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'河心团战演练'}).tap();
  const portrait=page.getByRole('button',{name:'锁定绯羽',exact:true});
  await portrait.tap();
  await expect(portrait).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#focus-label')).toHaveText('锁定：绯羽');
  const overlaps=await portrait.evaluate(button=>{
    const rect=selector=>document.querySelector(selector).getBoundingClientRect();
    const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    const focus=button.closest('.focus-strip').getBoundingClientRect();
    const controls=['#joystick','.command','#tactics','#loadout','.player-hud'];
    const conflicts=controls.filter(selector=>intersects(focus,rect(selector)));
    const gear=rect('#loadout');
    return conflicts.concat(controls.filter(selector=>selector!=='#loadout'&&intersects(gear,rect(selector))));
  });
  expect(overlaps).toEqual([]);
  await portrait.tap();
  await expect(portrait).toHaveAttribute('aria-pressed','false');
});

test('gear remains tappable between vitals and skills on short landscape screens', async ({page})=>{
  await page.setViewportSize({width:568,height:320});
  await page.goto('/');
  await page.getByRole('button',{name:'河心团战演练'}).tap();
  const gear=page.locator('#loadout');
  const vitals=await page.locator('.player-hud').boundingBox();
  const bag=await gear.boundingBox();
  const skills=await page.locator('.command').boundingBox();
  expect(bag.x).toBeGreaterThanOrEqual(vitals.x+vitals.width);
  expect(bag.x+bag.width).toBeLessThanOrEqual(skills.x);
  expect(bag.width).toBeGreaterThanOrEqual(44);
  await gear.tap();
  await expect(page.getByRole('group',{name:'装备列表'})).toBeVisible();
});
