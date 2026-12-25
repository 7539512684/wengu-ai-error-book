import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('未确认不发送到 DeepSeek，模型失败后保留本地建议', async ({ page }) => {
  const profile = {
    id: 'student',
    name: '测试',
    email: 'test@example.test',
    lang: 'zh',
    theme: 'light',
    aiConsent: false,
    configured: true,
  };
  let remote = 0,
    saved = 0;
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.pathname === '/api/me') {
      if (req.method() === 'PUT') profile.aiConsent = req.postDataJSON().aiConsent;
      return route.fulfill({ json: profile });
    }
    if (url.pathname === '/api/notes') {
      return route.fulfill({
        json: {
          overview: {
            total: 1,
            mastered: 0,
            addedToday: 0,
            subjects: [{ id: 'b', revision: 1, name: '数学', count: 1, mastered: 0, addedToday: 0 }],
          },
          folders: [{ name: '', count: 1, mastered: 0, id: 'folder', revision: 1 }],
          total: 1,
          drafts: [],
          today: '2026-12-17',
          items: [
            {
              id: 'q',
              subject: '数学',
              questionText: '抽样问题',
              knowledgePoints: [],
              masteryLevel: 0,
              version: 1,
              folder: '',
              date: '2026-12-17',
            },
          ],
        },
      });
    }
    if (url.pathname === '/api/library/b/suggest') {
      const ai = req.postDataJSON().remote;
      if (ai && ++remote === 1) return route.fulfill({ status: 502, json: { code: 'aiError' } });
      return route.fulfill({
        json: {
          limit: 20,
          provider: ai ? 'deepseek' : 'local',
          items: [
            {
              id: 'q',
              version: 1,
              from: '',
              text: '抽样问题',
              folder: ai ? '统计' : '概率',
              reason: ai ? 'DeepSeek 测试理由' : '本地测试理由',
            },
          ],
        },
      });
    }
    if (url.pathname.endsWith('/organize')) saved++;
    return route.fulfill({ status: 404, json: {} });
  });
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/#/notebooks?subject=数学');
  await btn('AI 智能整理').click();
  await expect(page.locator('.organize-row')).toContainText('本地测试理由');
  await btn('使用 DeepSeek 分析').click();
  await btn('取消').click();
  expect(remote).toBe(0);
  expect(profile.aiConsent).toBe(false);
  await btn('使用 DeepSeek 分析').click();
  await btn('使用 DeepSeek').click();
  await expect(page.locator('.organize-warning')).toBeVisible();
  expect(profile.aiConsent).toBe(true);
  await expect(page.locator('.organize-row')).toContainText('本地测试理由');
  await btn('使用 DeepSeek 分析').click();
  await btn('使用 DeepSeek').click();
  await expect(page.locator('.organize-row')).toContainText('DeepSeek 测试理由');
  await expect(page.locator('.organize-provider')).toHaveText('DeepSeek 建议');
  await btn('退出整理').click();
  expect(saved).toBe(0);
  expect(remote).toBe(2);
});

test('整理建议、跨分类归档、撤销与版本冲突不会改写原题', async ({ page }) => {
  test.skip(process.env.WENGU_STUDIO_TEST !== 'isolated', 'Only use a disposable database.');
  page.setDefaultTimeout(6000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const headers = { 'X-Wengu': '1' };
  const post = async (url: string, data: unknown) => {
    const res = await page.request.post('/api/' + url, { data, headers });
    expect(res.ok(), url + ' ' + res.status()).toBeTruthy();
  };
  const student = { email: randomUUID() + '@example.test', password: randomUUID(), name: '整理测试' };
  await post('auth/register', student);
  await post('auth/login', student);
  const notes = [
    { questionText: '已知椭圆焦点，求离心率。', folder: '我的专题' },
    { questionText: '求一次函数图像的斜率。', knowledgePoints: ['函数'] },
    { questionText: '求两次摸到红球的概率。', knowledgePoints: ['不放回抽样'] },
    { questionText: '二次函数图像的顶点在哪里？' },
    { questionText: '求等差数列前 20 项的和。' },
    { questionText: '已知正三角形的边长为 3，求面积。' },
    { questionText: '从袋中随机取出两球，同色的概率是多少？' },
    { questionText: '独立事件 A、B 同时发生的概率是多少？' },
  ];
  for (const row of notes)
    await post('notes', { subject: '数学', answerText: '原始答案', userNotes: '原始笔记', ...row });
  const get = async () =>
    (await page.request.get('/api/notes?subject=' + encodeURIComponent('数学') + '&sections=1')).json();
  const before = await get();
  const shot = async (name: string) => {
    if (process.env.WENGU_ART_DIR)
      await page.screenshot({ path: process.env.WENGU_ART_DIR + '/' + name + '.png', fullPage: true });
  };
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  const row = (text: string) => page.locator('.organize-row').filter({ hasText: text });
  const preview = page.locator('.organize-plan');
  const done = page.locator('.organize-result');
  const unfiled = btn('未分类');
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.goto('/#/notebooks');
  await expect(page.locator('.subject-nav h3')).toHaveText('我的错题本');
  await expect(page.locator('.shell-header .desktop-tools')).toHaveCount(0);
  const cover = page.locator('.wb-slot[aria-pressed=true]');
  await cover.click();
  await expect(page.locator('.wb-stage')).toBeAttached();
  await expect(page.locator('.wb-stage')).toHaveCount(0);
  await expect(unfiled).toContainText('5 道题');
  await btn('AI 智能整理').click();
  await expect(page.locator('.organize-provider')).toHaveText('本地建议');
  await expect(page.locator('.organize-row')).toHaveCount(5);
  await expect(preview).not.toContainText('椭圆');
  await expect(btn('概率')).toContainText('新建+2');
  await expect(btn('函数')).toContainText('+1');
  expect((await get()).items).toEqual(before.items);
  await shot('organize');
  await btn('取消全选').click();
  await expect(btn('确认归类 0 题')).toBeDisabled();
  await btn('全选建议').click();
  await row('正三角形').locator('input[type=checkbox]').uncheck();
  await row('等差数列').locator('select').selectOption({ label: '＋ 新建分类' });
  await row('等差数列').locator('input:not([type=checkbox])').fill('级数练习');
  await btn('确认归类 4 题').click();
  await expect(page.locator('.organize-slip').first()).toBeAttached();
  await expect(done).toContainText('已整理 4 道错题');
  await expect(btn('级数练习')).toContainText('1 道题');
  await expect(unfiled).toContainText('1 道题');
  await expect(btn('概率')).toContainText('2 道题');
  await expect(btn('函数')).toContainText('2 道题');
  await shot('organized');
  await btn('撤销').click();
  await expect(btn('概率')).toHaveCount(0);
  await expect(btn('级数练习')).toHaveCount(0);
  await expect(unfiled).toContainText('5 道题');
  await btn('AI 智能整理').click();
  await btn('按知识点自动分组 · 2').click();
  await expect(page.locator('.organize-row')).toHaveCount(2);
  await btn('确认归类 1 题').click();
  await expect(done).toBeVisible();
  await expect(btn('概率')).toContainText('1 道题');
  await btn('撤销').click();
  await expect(btn('不放回抽样')).toContainText('1 道题');
  await btn('AI 智能整理').click();
  await expect(btn('确认归类 5 题')).toBeEnabled();
  const old = (await get()).items.find((x: { questionText: string }) =>
    x.questionText.startsWith('二次函数'),
  );
  const res = await page.request.patch('/api/notes/' + old.id, {
    headers,
    data: { version: old.version, masteryLevel: 2 },
  });
  expect(res.ok()).toBeTruthy();
  await btn('确认归类 5 题').click();
  await expect(page.getByRole('alert')).toContainText('刷新');
  await btn('刷新书本').click();
  await expect(unfiled).toContainText('5 道题');
  await expect(btn('数列')).toHaveCount(0);
  const after = await get();
  expect(after.folders).toEqual(
    before.folders.map((f: { name: string }) => (f.name ? f : { ...f, mastered: 1 })),
  );
  for (const original of before.items) {
    const current = after.items.find((n: { id: string }) => n.id === original.id);
    expect(current.folder).toEqual(original.folder);
    expect(current.knowledgePoints).toEqual(original.knowledgePoints);
    expect(current.questionText).toEqual(original.questionText);
  }
  expect(errors).toEqual([]);
});
