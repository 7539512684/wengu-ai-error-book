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
          folders: Array.from({ length: 6 }, (_, i) => ({
            name: i === 5 ? '' : '知识点' + i,
            count: i === 5 ? 0 : 1,
            mastered: 0,
          })),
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

test('开合书时列表宽度变化，封面和三张内页仍会翻转', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1320, height: 950 });
  await install(page);
  await page.goto('/#/notebooks');
  // A shorter subject list can remove the window scrollbar during the route change.
  // Reproduce that width change even on browsers that overlay their scrollbars.
  await page.addStyleTag({ content: '.book-content:has(.wb-inside) { margin-right: 16px; }' });
  const stage = page.locator('.wb-stage');
  const front = page.locator('.wb-slot[aria-pressed=true]');
  const turning = async (opening: boolean) => {
    await page.waitForFunction((inside) => {
      if (!!document.querySelector('.wb-inside') !== inside) return false;
      const leaves = [...document.querySelectorAll<HTMLElement>('.wb-turnpage')];
      const board = document.querySelector<HTMLElement>('.wb-board');
      if (!board || leaves.length !== 3 || board.getBoundingClientRect().height < 100) return false;
      const angle = (el: HTMLElement) => new DOMMatrix(getComputedStyle(el).transform).m11;
      return angle(board) < 0 && leaves.some((leaf) => Math.abs(angle(leaf)) < 0.95);
    }, opening, { timeout: 2500 });
  };
  await front.click();
  await turning(true);
  await expect(stage).toHaveCount(0);
  await expect(page.locator('.wb-mini')).toBeVisible();
  await page.locator('.wb-return').click();
  await turning(false);
  await expect(stage).toHaveCount(0);
  await expect(front).toBeVisible();
});

test('侧栏「添加错题」悬停展开、移出收起，选项与按钮等宽且更高', async ({ page }) => {
  const calls = await install(page);
  const trigger = page.locator('.rail-add');
  const menu = page.locator('.add-menu');
  await trigger.hover();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveCount(2);
  await expect(menu).toContainText('智能解析');
  await expect(menu).toContainText('直接录入');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');

  // 鼠标点击不再切换开关：悬停展开后点击按钮仍保持展开。
  await trigger.click();
  await expect(menu).toBeVisible();

  // 选项图标与文字靠左，选项宽度与「添加错题」按钮一致且高度更大。
  const layout = await page.evaluate(() => {
    const triggerEl = document.querySelector('.rail-add')!;
    const menuEl = document.querySelector('.add-menu')!;
    const item = menuEl.querySelector('.add-menu-item')!;
    const icon = menuEl.querySelector('.add-menu-icon')!;
    const copy = menuEl.querySelector('.add-menu-copy')!;
    const rect = (el: Element) => el.getBoundingClientRect();
    return {
      triggerWidth: rect(triggerEl).width,
      menuWidth: rect(menuEl).width,
      itemWidth: rect(item).width,
      itemHeight: rect(item).height,
      justify: getComputedStyle(item).justifyContent,
      textAlign: getComputedStyle(item).textAlign,
      iconOffset: rect(icon).left - rect(menuEl).left,
      copyOffset: rect(copy).left - rect(menuEl).left,
      iconWidth: rect(icon).width,
    };
  });
  expect(layout.itemWidth).toBeCloseTo(layout.triggerWidth, 0);
  expect(layout.itemHeight).toBeGreaterThanOrEqual(48);
  expect(layout.menuWidth).toBeCloseTo(layout.triggerWidth, 0);
  expect(layout.justify).toMatch(/start/);
  expect(layout.textAlign).toBe('left');
  expect(layout.iconOffset).toBeLessThanOrEqual(20);
  expect(layout.copyOffset).toBeLessThanOrEqual(60);
  expect(layout.iconWidth).toBeLessThanOrEqual(30);

  // 鼠标从按钮划过间隙进入菜单时，菜单保持展开。
  const triggerBox = (await trigger.boundingBox())!;
  const menuBox = (await menu.boundingBox())!;
  await page.mouse.move(triggerBox.x + triggerBox.width / 2, triggerBox.y + triggerBox.height / 2);
  await page.mouse.move(menuBox.x + menuBox.width / 2, menuBox.y + 12, { steps: 10 });
  await expect(menu).toBeVisible();

  // 鼠标移出按钮与菜单区域后收起。
  await page.mouse.move(900, 420);
  await expect(menu).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  // 键盘仍可通过 Enter 展开、Escape 收起。
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await trigger.hover();
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: /直接录入/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('#note-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#note-editor')).toHaveCount(0);

  await trigger.hover();
  await menu.getByRole('menuitem', { name: /智能解析/ }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(calls.filter((path) => path.startsWith('POST'))).toEqual([]);
});

test('拖动和键盘选书只做预览，打开后按学科筛选，合书回到原位置', async ({ page }) => {
  const calls = await install(page);
  await page.goto('/#/notebooks');
  const front = page.locator('.wb-slot[aria-pressed=true]');
  await expect(front).toHaveAccessibleName('打开数学错题本');
  const before = calls.length;
  const r = (await front.boundingBox())!;
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 100, y, { steps: 8 });
  await page.mouse.up();
  await expect(front).toHaveAccessibleName('打开英语错题本');
  await page.keyboard.press('ArrowRight');
  await expect(front).toHaveAccessibleName('打开物理错题本');
  await expect(page.locator('.wb-rolling')).toHaveCount(0);
  expect(calls).toHaveLength(before);
  await front.click();
  await expect(page.locator('.wb-board')).toBeVisible();
  await expect(page.locator('.wb-stage')).toHaveCount(0);
  await expect(page.locator('.wb-title')).toContainText('物理错题本');
  await page.locator('.wb-return').click();
  await expect(page.locator('.wb-stage')).toHaveCount(0);
  await expect(front).toHaveAccessibleName('打开物理错题本');
  await expect(page).toHaveURL(/#\/notebooks$/);
});

test('六科学科书架和侧栏，新书打开后小温与文件夹换色面板互不遮挡', async ({ page }) => {
  await install(page);
  await page.goto('/#/notebooks');
  const books = page.locator('.wb-rack .wb-slot');
  await expect.poll(()=>books.count()).toBeGreaterThan(6);
  await expect(page.locator('.wb-slot[aria-pressed=true]')).toHaveCount(1);
  await expect(page.locator('.workspace-body')).toHaveCSS('background-color', 'rgb(248, 247, 242)');
  await expect(page.locator('.rail')).toHaveCSS('background-color', 'rgb(39, 39, 38)');
  const colors = await books
    .locator('.wb-spine')
    .evaluateAll((spines) => spines.map((spine) => getComputedStyle(spine).backgroundColor));
  expect(new Set(colors).size).toBe(6);
  await expect(page.locator('.subject-nav i')).toHaveCount(6);
  await page.locator('.wb-slot[aria-pressed=true]').click();
  await expect(page.locator('.wb-stage')).toHaveCount(0);
  const folders = page.locator('.volumes .volume');
  await expect(folders).toHaveCount(6);
  await page.route('**/api/notes/0', (route) => route.fulfill({ json: { ...notes[0], version: 1 } }));
  await page.route('**/api/notes/0/messages', (route) => route.fulfill({ json: [] }));
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.locator('.tutor-button').click();
  await expect(page.locator('aside#chat')).toBeVisible();
  await folders.last().hover();
  await folders.last().locator('.paint-cover').click();
  const picker = await page.locator('.cover-picker').boundingBox();
  const chat = await page.locator('aside#chat').boundingBox();
  expect(picker!.x + picker!.width).toBeLessThan(chat!.x);
  const rowTops = await folders.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
  expect(new Set(rowTops).size).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.cover-picker')).toHaveCount(0);
  await expect(page.locator('aside#chat')).toBeVisible();
});

test('连续悬停、斜穿留白、移开保持题目与路由，预览不请求接口', async ({ page }) => {
  const calls = await install(page);
  const count = calls.length;
  const title = page.locator('.review-point');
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
  await page.getByRole('button', { name: '下一题', exact: true }).click();
  await expect(page.locator('.review-point')).toHaveText('平均速率');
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
  await page.getByRole('button', { name: '下一题', exact: true }).click();
  await expect(page.locator('.review-point')).toHaveText('平均速率');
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

test('面板保留首页按钮间隙，离开时不跳回首项，快捷入口仍可打开', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await install(page);
  await row(page, 1).hover();
  const surface = page.locator('.fly-surface');
  await expect(surface).toHaveCSS('opacity', '1');
  const bounds = (await surface.boundingBox())!;
  const actions = (await page.locator('.review-actions').boundingBox())!;
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(actions.y - 14);
  await page.locator('.rail-add').first().hover();
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('.add-menu')).toBeVisible();
  // 悬停菜单会盖住下方导航行，先移出菜单再悬停首行。
  await page.mouse.move(900, 420);
  await expect(page.locator('.add-menu')).toHaveCount(0);
  const pill = (await page.locator('.rail-ink').boundingBox())!;
  expect(pill.y).toBeCloseTo((await row(page, 1).boundingBox())!.y, 0);
  await row(page, 0).hover();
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
