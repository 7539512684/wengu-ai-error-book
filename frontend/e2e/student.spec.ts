import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('本地识别、解析、追问、编辑、统计与登录状态', async ({ page, context }) => {
  const email = process.env.WENGU_TEST_EMAIL,
    password = process.env.WENGU_TEST_PASSWORD;
  if (!email || !password) throw Error('请为独立的测试账号设置 WENGU_TEST_EMAIL、WENGU_TEST_PASSWORD。');
  const get = (text: string) => page.getByText(text, { exact: true }).first();
  const button = (name: string) => page.getByRole('button', { name, exact: true }).first();
  const click = async (name: string) => button(name).click();
  const accept = () => page.locator('.confirm-dialog .confirm-accept').click();
  await page.goto('/');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(password);
  await click('登录');
  await expect(button('添加错题')).toBeVisible();
  const before = await (await page.request.get('/api/notes')).json();
  const account = await (await page.request.get('/api/me')).json();
  expect(account.configured, '离线测试请使用未配置模型的本机服务').toBe(false);
  const sheet = await context.newPage();
  await sheet.setContent(
    '<div style="width:max-content;padding:54px;background:white;font:600 56px Arial">2x + 8 = 20</div>',
  );
  const img = await sheet.locator('div').screenshot();
  await sheet.close();
  await page.locator('.rail-add').first().click();
  await page.getByRole('menuitem', { name: /智能解析/ }).click();
  await page
    .locator('dialog input[type=file]')
    .first()
    .setInputFiles({ name: 'equation.png', mimeType: 'image/png', buffer: img });
  // 上传后自动识别，识别结果落在校对框里。
  const field = page.locator('dialog textarea').first();
  await expect(field).toHaveValue(/2x\s*\+\s*8\s*=\s*20/i, { timeout: 25000 });
  await click('关闭');
  await accept();
  await page.locator('.rail-add').first().click();
  await page.getByRole('menuitem', { name: /智能解析/ }).click();
  await page.locator('.mode-tabs button').nth(1).click();
  await page.locator('#manual-question').fill('解方程 x² − 5x + 6 = 0。');
  await click('开始解析');
  await expect(get('尚未保存')).toBeVisible();
  await click('继续追问');
  await click('换一种解法');
  await click('采纳建议');
  await expect(page.locator('#chat')).toHaveCount(0);
  await click('录入错题本');
  const analysis = page.locator('[name=analysis]');
  await expect(analysis).toHaveValue(/因式分解/);
  await click('清空重写');
  await accept();
  await expect(analysis).toHaveValue('');
  await click('恢复解析');
  await accept();
  await expect(analysis).toHaveValue(/因式分解/);
  await click('确认保存');
  await expect(get('错题详情')).toBeVisible();
  const learned = async () => (await (await page.request.get('/api/notes')).json()).overview.mastered;
  expect(await learned()).toBe(before.overview.mastered);
  await click('标为已掌握');
  await expect.poll(learned).toBe(before.overview.mastered + 1);
  await expect(button('标为待复习')).toBeVisible();
  await page.reload();
  await click('问问小温');
  await expect(page.locator('.bubble.me')).toContainText('换一种解法');
  await click('关闭');
  await click('删除');
  await accept();
  await page.locator('.rail-add').click();
  await page.getByRole('menuitem', { name: /直接录入/ }).click();
  const label = '速度练习 ' + randomUUID();
  await page.locator('[name=subject]').selectOption('物理');
  await page.locator('[name=questionText]').fill(label);
  await page.locator('[name=tags]').fill('速度、路程');
  await click('确认保存');
  await click('编辑错题');
  await page.locator('[name=answerText]').fill('4 m/s');
  await click('确认保存');
  await expect(get('4 m/s')).toBeVisible();
  await page.goto('/#/stats');
  await expect(page.locator('.graph svg')).toHaveCount(3);
  await page.locator('.legend a').filter({ hasText: '物理' }).click();
  await expect(page.locator('a.item').first()).toBeVisible();
  await page.getByRole('searchbox').fill(label);
  await page.getByRole('searchbox').press('Enter');
  await expect(page.locator('a.item')).toHaveCount(1);
  await get(label).click();
  await click('删除');
  await accept();
  const emptyState = before.total ? '没有符合条件的错题' : '点击上方的“录入错题”，保存你的第一道题。';
  await expect(get(emptyState)).toBeVisible();
  expect((await (await page.request.get('/api/notes')).json()).total).toBe(before.total);
  await page.goto('/#/profile');
  await click('退出登录');
  await expect(button('登录')).toBeVisible();
});
