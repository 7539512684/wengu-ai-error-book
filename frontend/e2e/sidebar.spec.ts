import { expect, test, type Page } from '@playwright/test';

const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const subjects = ['数学', '英语', '物理', '化学', '语文', '地理'].map((name, i) => ({
  name,
  count: [8, 5, 4, 3, 2, 1][i],
  mastered: [4, 3, 2, 1, 2, 0][i],
  addedToday: 1,
}));
const notes = [
  [
    '数学',
    '不放回抽样',
    '条件概率',
    '袋中有 3 个红球、2 个白球，除颜色外完全相同。随机连续摸两次，每次摸一个且不放回，两次都摸到红球的概率是多少？',
  ],
  [
    '物理',
    '平均速率',
    '等路程问题',
    '一条骑行路线前、后两段路程相等，速度分别为 12 km/h 和 18 km/h。求全程的平均速率。',
  ],
  ['英语', '主谓一致', '就近原则', 'Neither the teacher nor the students ___ (be) ready yesterday.'],
].map(([subject, title, tag, questionText], i) => ({
  id: String(i),
  subject,
  questionText,
  knowledgePoints: [title, tag],
  date: day,
  time: '11:13',
  masteryLevel: i === 2 ? 2 : 0,
  errorType: '概念理解',
}));

async function install(page: Page, theme = 'light', lang = 'zh', total = 23) {
  const calls: string[] = [];
  const overview = {
    total,
    mastered: total ? 12 : 0,
    addedToday: total ? 6 : 0,
    subjects: total ? subjects : [],
  };
  await page.route('**/api/**', (route) => {
    const req = route.request(),
      url = new URL(req.url());
    calls.push(req.method() + ' ' + url.pathname + url.search);
    if (url.pathname === '/api/me')
      return route.fulfill({ json: { id: 'demo', name: '林同学', lang, theme } });
    if (url.pathname === '/api/reviews/today') return route.fulfill({ json: { id: 'practice-one' } });
    if (url.pathname === '/api/reviews/practice-one')
      return route.fulfill({
        json: { id: 'practice-one', items: [{ noteId: '1', subject: '物理' }], current: notes[1] },
      });
    if (url.pathname === '/api/notes')
      return route.fulfill({
        json: {
          total: url.searchParams.get('status') === 'review' ? total - overview.mastered : total,
          items: total ? notes : [],
          drafts: [],
          today: day,
          overview,
          reviewPreview:
            total > 12 ? { ...notes[0], noteId: '0', round: 'active', finished: 2, total: 10 } : undefined,
        },
      });
    if (url.pathname === '/api/stats')
      return route.fulfill({
        json: {
          ...overview,
          days: [{ name: day, count: 6 }],
          causes: [],
          tags: [],
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/');
  await expect(page.locator('#review-title')).toBeVisible();
  return calls;
}

const row = (page: Page, i: number) => page.locator('.rail-row .rail-link').nth(i);
const panel = (page: Page) => page.locator('#rail-shortcuts');

test('六科书架与侧栏同色，小温展开后书本和换色面板仍在主区内', async ({ page }) => {
  await install(page);
  await page.goto('/#/notebooks');
  const books = page.locator('.volumes .volume');
  await expect(books).toHaveCount(6);
  await expect(page.locator('.workspace-body')).toHaveCSS('background-color', 'rgb(247, 246, 239)');
  await expect(page.locator('.workspace')).toHaveCSS('background-color', 'rgb(233, 231, 224)');
  expect(
    await page.locator('.workspace-body').evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('radial-gradient');
  const rail = await page.locator('.rail').evaluate((el) => {
    const glass = getComputedStyle(el, '::before');
    return {
      backdrop: glass.backdropFilter,
      fill: glass.backgroundColor,
      ownBackground: getComputedStyle(el).backgroundColor,
    };
  });
  expect(rail.backdrop).toContain('blur');
  expect(rail.fill).not.toBe('rgba(0, 0, 0, 0)');
  expect(rail.ownBackground).toBe('rgba(0, 0, 0, 0)');
  for (const selector of ['.rail-upload', '.rail-add:not(.rail-upload)']) {
    await expect(page.locator(selector)).toHaveCSS('background-color', 'rgb(252, 251, 250)');
    await expect(page.locator(selector)).toHaveCSS('color', 'rgb(25, 25, 25)');
  }
  // Primary actions keep the interface neutrals instead of the removed cyan skin.
  await expect(page.locator('.shelf-heading .primary')).toHaveCSS('background-color', 'rgb(236, 234, 224)');
  await expect(page.locator('.book-result .primary')).toHaveCSS('background-color', 'rgb(231, 232, 231)');
  const colors = await books
    .locator('.jacket path:first-child')
    .evaluateAll((paths) => paths.map((path) => getComputedStyle(path).fill));
  expect(new Set(colors).size).toBe(6);
  expect(
    await page
      .locator('.subject-nav i')
      .evaluateAll((dots) => dots.map((dot) => getComputedStyle(dot).backgroundColor)),
  ).toEqual(colors);
  await page.route('**/api/notes/0', (route) => route.fulfill({ json: { ...notes[0], version: 1 } }));
  await page.route('**/api/notes/0/messages', (route) => route.fulfill({ json: [] }));
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.locator('.tutor-button').click();
  await expect(page.locator('aside#chat')).toBeVisible();
  await books.last().hover();
  await books.last().locator('.paint-cover').click();
  const picker = await page.locator('.cover-picker').boundingBox();
  const chat = await page.locator('aside#chat').boundingBox();
  expect(picker!.x + picker!.width).toBeLessThan(chat!.x);
  const rowTops = await books.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
  expect(new Set(rowTops).size).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.cover-picker')).toHaveCount(0);
  await expect(page.locator('aside#chat')).toBeVisible();
});

test('连续悬停、斜穿留白、移开保持题目与路由，预览不请求接口', async ({ page }) => {
  const calls = await install(page);
  const count = calls.length;
  const title = page.locator('#review-title');
  const before = await title.boundingBox();
  await row(page, 0).hover();
  await expect(panel(page)).toHaveAccessibleName(/今天/);
  const surface = await page.locator('.fly-surface').elementHandle();
  const origin = await panel(page).boundingBox();
  await row(page, 1).hover();
  await expect(panel(page)).toHaveAccessibleName(/错题本/);
  await expect(panel(page).locator('.fly-links small')).toHaveText(['23', '11', '12', '6']);
  await expect(panel(page).locator('.fly-action')).toHaveText('继续复习');
  const item = panel(page).getByRole('link', { name: /待复习/ });
  await expect(item).toBeVisible();
  const box = (await item.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 20, { steps: 14 });
  await expect(item).toBeVisible();
  await row(page, 2).hover();
  await expect(panel(page)).toHaveAccessibleName(/学习统计/);
  await expect(panel(page).locator('strong').last()).toHaveText('52%');
  expect(await surface!.evaluate((el) => el.isConnected)).toBe(true);
  expect((await panel(page).boundingBox())!.y).toBe(origin!.y);
  await page.locator('.subject-nav').hover();
  await expect(panel(page)).toBeHidden();
  await expect(title).toHaveText('不放回抽样');
  expect((await title.boundingBox())!.y).toBeCloseTo(before!.y, 0);
  expect(calls.length).toBe(count);
  await expect(page).toHaveURL(/#\/$/);
});

test('箭头固定与键盘焦点，首页选题和上次复习保持独立', async ({ page }) => {
  await install(page);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#review-title')).toHaveText('平均速率');
  await row(page, 0).press('ArrowRight');
  await expect(panel(page).getByRole('button', { name: '拍照识题' })).toBeFocused();
  await expect(panel(page).locator('strong')).toHaveText('平均速率');
  await expect(panel(page).locator('.fly-action')).toHaveText('复习这道题');
  await page.keyboard.press('Escape');
  const arrows = page.locator('.rail-more');
  await expect(arrows.first()).toBeFocused();
  await arrows.nth(1).click();
  await page.mouse.move(1000, 450);
  await expect(panel(page).locator('strong')).toHaveText('不放回抽样');
  await expect(panel(page).locator('.fly-action')).toHaveText('继续复习');
  await panel(page)
    .getByRole('link', { name: /今日录入/ })
    .click();
  await expect(page).toHaveURL(new RegExp('notebooks\\?from=' + day + '&to=' + day));
  await expect(panel(page)).toBeHidden();
  await row(page, 1).click();
  await expect(page).toHaveURL(/#\/notebooks$/);
});

test('悬停无需创建记录，点击复习当前题后移入导航不会挡住作答', async ({ page }) => {
  const calls = await install(page);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#review-title')).toHaveText('平均速率');
  await row(page, 0).hover();
  const start = panel(page).getByRole('button', { name: '复习这道题' });
  await expect(start).toBeVisible();
  expect(calls.filter((path) => path.startsWith('POST'))).toEqual([]);
  await start.click();
  await expect(page).toHaveURL(/#\/review\/practice-one/);
  expect(calls.filter((path) => path.startsWith('POST'))).toEqual(['POST /api/reviews/today?first=1']);
  const answer = page.locator('textarea');
  await answer.fill('我的解法');
  await row(page, 2).hover();
  await page.waitForTimeout(300);
  await expect(panel(page)).toBeHidden();
  await expect(answer).toHaveValue('我的解法');
  await page.locator('.rail-more').last().click();
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(answer).toHaveValue('我的解法');
});

test('近 30 天、学科分布和最近录入均可直达', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await install(page);
  await row(page, 2).hover();
  await panel(page).getByText('近 30 天').click();
  await expect(page.locator('.period-tabs .on')).toHaveText('近 30 天');
  await row(page, 2).hover();
  await panel(page).getByText('学科分布').click();
  await expect(page.locator('#subjects')).toBeInViewport();
  await expect(page.locator('.period-tabs .on')).toHaveText('近 30 天');
  await row(page, 0).hover();
  await panel(page).getByText('最近录入').click();
  await expect(page.locator('#recent')).toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test('面板保留首页按钮间隙，离开时不跳回首项，暂停动效仍可打开', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await install(page);
  await row(page, 1).hover();
  const surface = page.locator('.fly-surface');
  await expect(surface).toHaveCSS('opacity', '1');
  const bounds = (await surface.boundingBox())!;
  const actions = (await page.locator('.review-actions').boundingBox())!;
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(actions.y - 14);
  await page.locator('.rail-upload').hover();
  await expect(panel(page)).toBeHidden();
  const pill = (await page.locator('.rail-ink').boundingBox())!;
  expect(pill.y).toBeCloseTo((await row(page, 1).boundingBox())!.y, 0);
  await page.locator('.pause-scene').click();
  await row(page, 0).hover();
  await expect(surface).toHaveCSS('transition-duration', '0s');
  await panel(page).getByRole('button', { name: '拍照识题' }).click();
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('dialog[open]')).toBeVisible();
});

test('折叠和英文深色下可展开，减少动效时保留快捷跳转', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await install(page, 'dark', 'en');
  await page.locator('.fold').click();
  await expect(page.locator('.rail')).toHaveCSS('width', '72px');
  await row(page, 1).hover();
  await expect(panel(page).locator('h3')).toHaveText('Notebook');
  await expect(page.locator('.fly-surface')).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('.rail-ink')).toHaveCSS('transition-duration', '0s');
  await panel(page)
    .getByRole('link', { name: /Mastered/ })
    .click();
  await expect(page).toHaveURL(/status=mastered/);
  await row(page, 0).press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(row(page, 0)).toBeFocused();
  await expect(panel(page)).toBeHidden();
});

test('空账号与全部掌握的菜单没有失效的复习按钮', async ({ page }) => {
  for (const total of [0, 12]) {
    await install(page, 'light', 'zh', total);
    await row(page, 1).hover();
    await expect(panel(page).locator('.fly-action')).toHaveText(total ? '全部错题' : '录入第一题');
    await expect(panel(page).locator('.review-start')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'wait' });
    await page.goto('about:blank');
  }
});
