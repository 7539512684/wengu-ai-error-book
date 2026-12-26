import { test, expect, type Page } from '@playwright/test';
import { blank, example, type Student } from '../src/model';

// Keep layout and preference checks independent of real student accounts.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  let profile: Student = {
    id: 'student',
    name: '林小满',
    email: 'lin@example.test',
    stage: '高中',
    enrollment: '',
    theme: 'system',
    lang: 'zh',
    aiConsent: false,
    configured: false,
  };
  let signedIn = true;
  const note = {
    ...blank,
    id: 'entry',
    subject: '数学',
    questionText: example,
    knowledgePoints: ['因式分解'],
    version: 1,
    createdAt: Date.UTC(2026, 0, 1),
    draft: false,
    masteryLevel: 0,
    date: '2026-01-01',
    time: '08:00',
  };
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/auth/logout') {
      signedIn = false;
      return route.fulfill({ status: 204 });
    }
    if (!signedIn) return route.fulfill({ status: 401, json: {} });
    if (path === '/api/me') {
      if (request.method() === 'PUT') profile = request.postDataJSON();
      return route.fulfill({ json: profile });
    }
    if (path === '/api/notes')
      return route.fulfill({
        json: {
          items: [note],
          folders: [
            { name: '因式分解', count: 1, mastered: 0 },
            { name: '', count: 0, mastered: 0 },
          ],
          drafts: [],
          total: 1,
          today: note.date,
          overview: {
            total: 1,
            mastered: 0,
            addedToday: 1,
            subjects: [{ name: '数学', count: 1, mastered: 0, addedToday: 1 }],
          },
        },
      });
    if (path === '/api/notes/entry') return route.fulfill({ json: note });
    if (path === '/api/stats')
      return route.fulfill({
        json: {
          total: 1,
          mastered: 0,
          subjects: [{ name: '数学', count: 1, mastered: 0 }],
          days: [{ name: note.date, count: 1 }],
          tags: [],
          causes: [{ name: '概念理解', count: 1 }],
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });
});

async function fitsScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const shelf of await page.locator('.shelf').all()) {
    expect(await shelf.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
}

test('空错题本能直接录入，全部掌握后显示完成状态', async ({ page }) => {
  let mastered = false;
  await page.route('**/api/notes?*', (route) => {
    const count = mastered ? 1 : 0;
    const today = '2026-12-15';
    return route.fulfill({
      json: {
        total: count,
        today,
        drafts: [],
        items: mastered
          ? [
              {
                ...blank,
                id: 'entry',
                questionText: example,
                subject: '数学',
                masteryLevel: 2,
                date: today,
                time: '09:00',
              },
            ]
          : [],
        overview: {
          total: count,
          mastered: count,
          addedToday: count,
          subjects: mastered ? [{ name: '数学', count: 1, mastered: 1, addedToday: 1 }] : [],
        },
      },
    });
  });
  await page.goto('/');
  const emptyAction = page.locator('.review-action');
  await expect(emptyAction).toHaveText('添加错题');
  await emptyAction.click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation').getByRole('link', { name: '错题本' }).click();
  await expect(page.locator('.shelf-empty')).toBeVisible();
  await expect(page.locator('.book-footer')).toHaveCount(0);
  await page.locator('.rail-add').click();
  await page.getByRole('menuitem', { name: /直接录入/ }).click();
  await expect(page.locator('#note-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  mastered = true;
  await page.getByRole('navigation').getByRole('link', { name: '今天' }).click();
  await expect(page.locator('.review-title')).toHaveText('今天的复习完成了');
  await expect(page.locator('.review-desc')).toContainText('已掌握');
  await expect(page.locator('.review-action')).toHaveText('查看错题本');
  await page.locator('.review-action').click();
  await expect(page).toHaveURL(/#\/notebooks$/);
});

test('五门学科在侧栏宽度变化时都保留在筛选栏内', async ({ page }) => {
  const subjects = ['数学', '英语', '物理', '化学', '语文'].map((name) => ({
    name,
    count: 1,
    mastered: 0,
    addedToday: 1,
  }));
  await page.route('**/api/notes?*', (route) =>
    route.fulfill({
      json: {
        items: subjects.map(({ name }, i) => ({
          ...blank,
          id: String(i),
          subject: name,
          questionText: example,
          masteryLevel: 0,
          date: '2026-12-15',
          time: '10:00',
        })),
        drafts: [],
        total: 5,
        today: '2026-12-15',
        overview: { total: 5, mastered: 0, addedToday: 5, subjects },
      },
    }),
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/notebooks');
  await expect(page.locator('.wb-index')).toHaveCount(0);
  await expect(page.locator('.wb-top .primary')).toHaveCount(0);
  await expect(page.locator('.wb-slot[aria-pressed=true]')).toHaveCount(1);
  await expect.poll(()=>page.locator('.wb-slot').count()).toBeGreaterThan(5);
  for (const width of [975, 1060, 1061, 1140, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await fitsScreen(page);
  }
});

test('开书后保留状态筛选，知识点文件夹展开和独立换色，不改变侧栏色标', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/notes?')) calls.push(request.url());
  });
  await page.goto('/#/notebooks?status=review');
  await page.locator('.wb-slot[aria-pressed=true]').click();
  await expect(page.locator('.wb-stage')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.wb-title')).toContainText('数学错题本');
  const volume = page.locator('.volume').first();
  const book = volume.locator('.shelf-book');
  const cover = volume.locator('.jacket');
  const sheet = volume.locator('.rear');
  const badge = page.locator('.subject-nav i').first();
  await expect(cover).toBeVisible();
  await expect(badge).toHaveCSS('background-color', 'rgb(255, 202, 152)');
  const ready = calls.length;
  const list = await page.locator('.notebook-panel').boundingBox();
  await book.hover();
  await expect(cover).not.toHaveCSS('transform', 'none');
  await expect(sheet).not.toHaveCSS('transform', 'none');
  expect(await page.locator('.notebook-panel').boundingBox()).toEqual(list);
  await volume.locator('.paint-cover').click();
  await page.getByRole('button', { name: '雾蓝' }).click();
  await expect(badge).toHaveCSS('background-color', 'rgb(255, 202, 152)');
  await expect(cover.locator('path').first()).toHaveCSS('fill', 'rgb(203, 216, 255)');
  await expect(book).toHaveAttribute('aria-pressed', 'false');
  expect(calls).toHaveLength(ready);
  await book.click();
  await expect(book).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => new URL(calls.at(-1)!).searchParams.get('subject')).toBe('数学');
  await page.mouse.move(0, 0);
  await expect(sheet).not.toHaveCSS('transform', 'none');
  await expect(volume.locator('.cover-tick')).toBeVisible();
  await expect(cover).toHaveCSS('transform', /^matrix3d/);
  await page.reload();
  await expect(cover.locator('path').first()).toHaveCSS('fill', 'rgb(203, 216, 255)');
  await expect(book).toHaveAttribute('aria-pressed', 'true');
  await book.click();
  await expect(page).toHaveURL(/#\/notebooks\?subject=.+&status=review$/);
  await page.mouse.move(0, 0);
  await expect(sheet).toHaveCSS('transform', 'none');
  await expect(cover).toHaveCSS('transform', 'none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await book.hover();
  await expect(sheet).toHaveCSS('transform', 'none');
  await book.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('.cover-picker')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.cover-picker')).toHaveCount(0);
  await expect(volume.locator('.paint-cover')).toBeFocused();
  await page.locator('.wb-return').click();
  await expect(page).toHaveURL(/#\/notebooks\?status=review$/);
  await expect(page.locator('.wb-stage')).toHaveCount(0);
});

test('侧栏折叠后刷新、错题详情高亮及返回时保留筛选', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation');
  const current = nav.locator('[aria-current="page"]');
  await expect(current).toHaveAccessibleName('今天');
  const tutor = page.getByRole('button', { name: '问问小温' });
  const list = page.locator('.recent-list');
  await expect(list).toBeVisible();
  const bounds = (await list.boundingBox())!;
  const launcher = (await tutor.boundingBox())!;
  expect(launcher.x).toBeGreaterThan(bounds.x + bounds.width);
  expect(launcher.y + launcher.height).toBeGreaterThan(page.viewportSize()!.height - 50);
  await expect(tutor).toHaveAccessibleName('问问小温');
  await expect(tutor).toHaveText('问问小温');
  await expect.poll(() => tutor.locator('img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  expect(bounds.width).toBeCloseTo((await page.locator('.today-review').boundingBox())!.width, 0);
  await page.getByRole('button', { name: '收起侧栏' }).click();
  await page.reload();
  const expand = page.getByRole('button', { name: '展开侧栏' });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(nav).toBeVisible();
  await expect(page.locator('.rail')).toHaveCSS('width', '72px');
  await expect(nav.locator('.rail-link span').first()).toBeHidden();
  await expand.click();
  await nav.getByRole('link', { name: '错题本' }).click();
  await page.getByRole('button', { name: '打开数学错题本', exact: true }).click();
  await expect(page.locator('.wb-stage')).toHaveCount(0);
  const search = page.getByRole('searchbox');
  await search.fill('方程');
  await search.press('Enter');
  await expect(page).toHaveURL(/q=/);
  const filtered = page.url();
  await page.locator('.item').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('错题详情');
  await expect(current).toHaveAccessibleName('错题本');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page).toHaveURL(filtered);
  await expect(search).toHaveValue('方程');
  await expect(page.locator('.wb-title h2')).toHaveText('数学错题本');
  await expect(page.locator('.subject-nav a').first()).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: '收起侧栏' })).toHaveAttribute('aria-expanded', 'true');
});

test('登录页切换注册、找回密码和密码可见性', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.locator('input[name=email]')).toHaveAttribute('type', 'email');
  const password = page.locator('input[name=password]');
  await page.getByRole('button', { name: '显示或隐藏密码' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('link', { name: '立即注册' }).click();
  await expect(page.locator('[autocomplete=nickname]')).toBeVisible();
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('link', { name: '返回登录' }).click();
  await page.getByRole('link', { name: '忘记密码？' }).click();
  await expect(page.getByRole('button', { name: '发送重置链接' })).toBeVisible();
  await expect(password).toHaveCount(0);
  await fitsScreen(page);
});

test('首页复习入口、书架、排序和视图选择会保留到详情返回后', async ({ page }) => {
  await page.goto('/');
  // 首页不再展示今日录入/待复习/掌握率，待复习清单改从侧栏快捷入口进入。
  await page.locator('.rail-row').first().hover();
  await page.locator('#rail-shortcuts').getByRole('link', { name: /待复习/ }).click();
  await expect(page).toHaveURL(/status=review/);
  await expect(page.locator('.status-options button[aria-pressed=true]')).toHaveText('待复习');
  await page.getByRole('button', { name: '打开数学错题本', exact: true }).click();
  await expect(page.locator('.wb-stage')).toHaveCount(0);
  await page.getByRole('button', { name: '最新录入' }).click();
  await expect(page).toHaveURL(/order=oldest/);
  await page.getByRole('button', { name: '卡片视图' }).click();
  await page.locator('.note-cards .item').first().click();
  await page.locator('.back').click();
  await expect(page.locator('.note-cards .item')).toHaveCount(1);
  await expect(page.locator('.sort-notes')).toHaveText('最早录入');
  await page.locator('.wb-return').click();
  await expect(page.locator('.wb-home')).toBeVisible();
  await page.getByRole('button', { name: '重置' }).click();
  await expect(page).toHaveURL(/#\/notebooks$/);
  await page.getByRole('button', { name: '列表视图' }).click();
  await expect(page.locator('.note-cards')).toHaveCount(0);
});

test('深浅主题、跟随系统与登录页固定浅色版式', async ({ page }) => {
  await page.goto('/');
  // 顶栏不再提供主题切换，主题只在个人管理里修改。
  await expect(page.getByRole('switch', { name: '深色模式' })).toHaveCount(0);
  await page.getByRole('link', { name: '个人管理' }).click();
  const theme = page.getByRole('combobox', { name: '外观主题' });
  await expect(theme).toHaveValue('system');
  await theme.selectOption('dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.getByRole('combobox', { name: '外观主题' })).toHaveValue('dark');
  await page.getByRole('combobox', { name: '外观主题' }).selectOption('system');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('combobox', { name: '外观主题' }).selectOption('light');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.locator('input[type=email]')).toBeVisible();
  // 登录页是固定的暖米白双栏品牌版式：左侧表单、右侧品牌展示，不再提供主题开关。
  await expect(page.locator('.login.auth-page')).toBeVisible();
  await expect(page.getByRole('switch', { name: '深色模式' })).toHaveCount(0);
  await expect(page.locator('.login-visual')).toHaveCount(0);
  await expect(page.locator('.login-shell')).toHaveCount(0);
  await expect(page.locator('.auth-main')).toHaveCSS('background-color', 'rgb(248, 247, 242)');
  await expect(page.locator('.auth-showcase')).toHaveCSS('background-color', 'rgb(241, 240, 232)');
  await expect(page.locator('.auth-submit')).toHaveCSS('background-color', 'rgb(27, 27, 26)');
  await expect(page.locator('.login-showcase__illustration')).toBeVisible();
  await expect(page.getByRole('link', { name: '《用户协议》' })).toBeVisible();
  await page.getByRole('link', { name: '《用户协议》' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('用户协议');
  await page.locator('.legal-top').getByRole('link', { name: '返回登录' }).click();
  await expect(page.getByRole('link', { name: '立即注册' })).toBeVisible();
});

test('个人管理可在头像右下角切换头像，并在编辑资料中保存入学时间', async ({ page }) => {
  await page.goto('/');
  const sidebarAvatar = page.locator('.rail-footer .profile .profile-avatar');
  await expect(sidebarAvatar).toHaveText('林');
  await page.getByRole('link', { name: '个人管理' }).click();
  const avatar = page.locator('.avatar.big');
  const change = page.getByRole('button', { name: '切换头像' });
  const avatarBox = await avatar.boundingBox();
  const changeBox = await change.boundingBox();
  expect(avatarBox).not.toBeNull();
  expect(changeBox).not.toBeNull();
  expect(changeBox!.x).toBeGreaterThan(avatarBox!.x + avatarBox!.width / 2);
  expect(changeBox!.y).toBeGreaterThan(avatarBox!.y + avatarBox!.height / 2);
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#3a8f99';
    context.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page
    .locator('.avatar-input')
    .setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(avatar.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  const avatarSrc = await avatar.locator('img').getAttribute('src');
  await expect(sidebarAvatar.locator('img')).toHaveAttribute('src', avatarSrc!);
  await page.getByRole('button', { name: '编辑资料' }).click();
  await page.getByLabel('入学时间').fill('2023年9月');
  await page.getByRole('button', { name: '确认保存' }).click();
  await expect(page.locator('#profile')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: '编辑资料' }).click();
  await expect(page.getByLabel('入学时间')).toHaveValue('2023年9月');
});

test('个人管理在 AI 数据授权下方提供 Github 仓库入口', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: '个人管理' }).click();
  const rows = page.locator('.settings .setting');
  const consent = rows.filter({ hasText: 'AI 数据授权' });
  const about = rows.filter({ hasText: '关于' });
  await expect(consent).toHaveCount(1);
  await expect(about).toHaveCount(1);
  await expect(about).toContainText('Github仓库');
  const link = about.getByRole('link', { name: 'Github仓库' });
  await expect(link).toHaveAttribute('href', 'https://github.com/7539512684/wengu-ai-error-book');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const boxes = await Promise.all(
    [consent, about].map(async (row) => {
      const [label, control] = await Promise.all([
        row.locator(':scope > span, :scope > div').first().boundingBox(),
        row.locator(':scope > a, :scope > input, :scope > button').first().boundingBox(),
      ]);
      return { row: (await row.boundingBox())!, label: label!, control: control! };
    }),
  );
  for (const box of boxes) {
    expect(box.control.x).toBeGreaterThan(box.label.x + 40);
    expect(box.control.x + box.control.width).toBeGreaterThan(box.row.x + box.row.width - 2);
  }
});

test('桌面窄窗口、小温与英文布局不会横向溢出', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.quick-card')).toHaveCount(2);
  await expect(page.getByRole('button', { name: '收起侧栏' })).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
  const assistant = page.getByRole('button', { name: '问问小温' });
  await expect(assistant).toHaveAccessibleName('问问小温');
  await assistant.click();
  await expect(page.locator('#chat')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#chat')).toBeHidden();
  await page.getByRole('link', { name: '个人管理' }).click();
  await expect(page.locator('.settings')).toBeVisible();
  await page.getByRole('combobox', { name: '界面语言' }).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  for (const width of [1024, 1180, 1366, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [label, target] of [
      ['Today', '.today-review'],
      ['Notebook', '.items'],
      ['Insights', '.graph svg'],
      ['Personal settings', '.settings'],
    ]) {
      const link = page.getByRole('link', { name: label, exact: true });
      await link.click();
      await expect(page.locator(target).first()).toBeVisible();
      await expect(link).toHaveAttribute('aria-current', 'page');
      await fitsScreen(page);
    }
  }
});

test('统计概览、推荐范围与日期筛选保持一致，空数据也能直接录入', async ({ page }) => {
  const from = '2026-01-01',
    to = '2026-01-07';
  let selection: URL | undefined;
  await page.route('**/api/stats?*', (r) => {
    const empty = new URL(r.request().url()).searchParams.get('from') === '2025-01-01';
    return r.fulfill({
      json: empty
        ? { total: 0, mastered: 0, subjects: [], days: [], causes: [], tags: [] }
        : {
            total: 5,
            mastered: 2,
            subjects: [{ name: '数学', count: 5, mastered: 2 }],
            days: [
              { name: from, count: 5 },
              { name: to, count: 0 },
            ],
            causes: [{ name: '计算错误', count: 5 }],
            tags: [{ name: '方程', count: 4 }],
            focus: { key: 'tag', value: '方程', count: 3 },
          },
    });
  });
  await page.route('**/api/reviews?*', (r) => {
    selection = new URL(r.request().url());
    return r.fulfill({ json: { id: 'focus-round', total: 3 } });
  });
  await page.route('**/api/reviews/focus-round', (r) =>
    r.fulfill({
      json: {
        id: 'focus-round',
        items: [{ noteId: 'q1' }],
        current: { ...blank, id: 'q1', subject: '数学', questionText: example, version: 1 },
      },
    }),
  );
  await page.goto('/#/stats?from=' + from + '&to=' + to);
  await expect(page.locator('.shell-header h1')).toHaveText('学习统计');
  await expect(page.locator('.shell-header .task-trigger')).toHaveCount(1);
  await expect(page.locator('.search-trigger')).toHaveCount(0);
  await expect(page.locator('.metric strong')).toHaveText(['5', '2', '3', '40%']);
  await expect(page.locator('.graph svg')).toHaveCount(3);
  await expect(page.locator('.advice-copy')).toContainText('方程');
  await expect(page.locator('.advice-actions a')).toHaveAttribute('href', /status=review/);
  await page.locator('.advice-actions a').click();
  expect(decodeURIComponent(page.url())).toContain('tag=方程');
  await page.goBack();
  await expect(page).toHaveURL(/from=2026-01-01&to=2026-01-07/);
  await page.locator('.review-start').click();
  await expect(page.locator('#practice-answer')).toBeVisible();
  expect(Object.fromEntries(selection!.searchParams.entries())).toMatchObject({ from, to, tag: '方程' });
  await page.getByRole('button', { name: '查看答案' }).click();
  await expect(page.locator('.comparison')).toContainText('没有填写答案');
  await page.getByRole('link', { name: '返回', exact: true }).click();
  await page.getByLabel('开始日期').fill('2026-01-20');
  await page.getByRole('button', { name: '应用' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('开始日期').fill('2025-01-01');
  await page.getByLabel('结束日期').fill('2025-01-03');
  await page.getByRole('button', { name: '应用' }).click();
  await expect(page.locator('.empty-stats')).toBeVisible();
  await fitsScreen(page);
  await page.getByRole('button', { name: '录入错题', exact: true }).click();
  await expect(page.locator('#note-editor')).toBeVisible();
});
test('我的错题本、浏览器历史、键盘搜索和新建入口保留当前上下文', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.subject-nav h3')).toHaveText('我的错题本');
  const historyButtons = page.locator('.shell-header').getByRole('button', { name: /^(后退|前进)$/ });
  await expect(historyButtons).toHaveCount(0);
  const math = page.locator('.subject-nav a').first();
  await expect(math.locator('small')).toHaveText('1');
  await math.click();
  await expect(page).toHaveURL(/subject=/);
  await expect(math).toHaveAttribute('aria-current', 'page');
  await page.locator('.rail-add').click();
  await page.getByRole('menuitem', { name: /直接录入/ }).click();
  await expect(page.locator('[name=subject]')).toHaveValue('数学');
  await page.keyboard.press('Escape');
  await expect(page.locator('.editor-modal')).toHaveCount(0);
  await expect(historyButtons).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/#\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/subject=/);
  await page.keyboard.press('Control+k');
  const field = page.locator('.omni input');
  await expect(field).toBeFocused();
  const request = page.waitForRequest((r) => new URL(r.url()).searchParams.get('q') === '因式分解');
  await field.fill('因式分解');
  await request;
  await expect(page.locator('.omni [role=option]')).toHaveCount(1);
  await field.press('ArrowDown');
  await expect(page.locator('.omni [role=option]')).toHaveAttribute('aria-selected', 'true');
  await field.press('Enter');
  await expect(page).toHaveURL(/notes\/entry/);
  await page.keyboard.press('/');
  await expect(field).toBeFocused();
  await field.fill('方程');
  await field.press('Enter');
  await expect(page.getByRole('searchbox')).toHaveValue('方程');
});

test('工具栏位置稳定，搜索范围有区分，减少动态效果时弹窗直接显示', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const search = page.getByRole('button', { name: '搜索全部错题' });
  const left = (await search.boundingBox())!.x;
  await page.locator('.rail-link[href="#/notebooks"]').click();
  await expect(page.getByRole('searchbox', { name: '在当前列表中搜索' })).toBeVisible();
  expect((await search.boundingBox())!.x).toBeCloseTo(left, 0);
  await search.click();
  const box = page.getByRole('combobox', { name: '搜索全部错题' });
  await box.fill('方程');
  await box.press('Escape');
  await expect(search).toBeFocused();
  await page.locator('.rail-add').first().click();
  await page.getByRole('menuitem', { name: /直接录入/ }).click();
  const editor = page.locator('.editor-modal');
  await expect(editor).toBeVisible();
  await expect(editor).toHaveCSS('animation-name', 'none');
  await page.locator('[name=questionText]').fill('解方程');
  await page.keyboard.press('Escape');
  const confirm = page.getByRole('alertdialog');
  await expect(confirm.getByRole('button', { name: '取消' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(page.locator('[name=questionText]')).toHaveValue('解方程');
});

test('今天页只预览，键盘开始复习前不会创建记录，日期入口打开当天的全部错题', async ({ page }) => {
  let starts = 0;
  const today = '2026-12-16';
  const note = {
    ...blank,
    id: 'preview',
    subject: '数学',
    questionText: '求函数 $y=x^2-4x+3$ 的最小值。',
    knowledgePoints: ['二次函数的最值与对称轴的关系'.repeat(3)],
    date: today,
    time: '11:13',
    masteryLevel: 0,
  };
  await page.route('**/api/notes?*', (route) => {
    // Both desktop pages request the sidebar preview. Only limit controls the page size.
    const limit = Number(new URL(route.request().url()).searchParams.get('limit') || 6);
    return route.fulfill({
      json: {
        today,
        total: 6,
        drafts: [],
        items: Array.from({ length: Math.min(6, limit) }, (_, i) => ({ ...note, id: String(i) })),
        reviewPreview: { ...note, round: '', noteId: '0', finished: 0, total: 4 },
        overview: { total: 6, mastered: 2, addedToday: 6, subjects: [] },
      },
    });
  });
  await page.route('**/api/reviews/today?first=0', (route) => {
    if (route.request().method() === 'POST') starts++;
    return route.fulfill({ json: { id: 'fresh' } });
  });
  await page.route('**/api/reviews/fresh', (route) =>
    route.fulfill({
      json: {
        id: 'fresh',
        items: [{ noteId: '0', subject: note.subject }],
        current: note,
        finished: 0,
        total: 1,
      },
    }),
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.question-pager')).toContainText('01/04');
  await expect(page.locator('.question-excerpt .katex')).toBeVisible();
  await expect(page.locator('.review-mascot')).toBeVisible();
  await expect(page.locator('.book-art')).toHaveCount(0);
  await expect(page.locator('.pause-scene')).toHaveCount(0);
  await expect(page.locator('#review-title')).toHaveText('今天，先复习哪道题？');
  await expect(page.locator('.review-point')).toHaveText(note.knowledgePoints[0]);
  await expect(page.locator('.recent-row')).toHaveCount(6);
  await expect(page.locator('.recent-row .katex')).toHaveCount(6);
  await fitsScreen(page);
  // 当天收录的入口改从侧栏快捷入口进入。
  await page.locator('.rail-row').nth(1).hover();
  await page.locator('#rail-shortcuts').getByRole('link', { name: /今日录入/ }).click();
  await expect(page).toHaveURL(/from=2026-12-16&to=2026-12-16/);
  await expect(page.locator('.item')).toHaveCount(6);
  await page.goBack();
  const start = page.getByRole('button', { name: '开始复习' });
  await start.focus();
  await expect(start).toBeFocused();
  expect(starts).toBe(0);
  await start.press('Enter');
  await expect(page).toHaveURL(/#\/review\/fresh\?from=/);
  expect(starts).toBe(1);
});
test('跨过北京时间零点后刷新首页录入量和日期筛选', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-16T15:59:30Z') });
  let today = '2026-12-16';
  await page.route('**/api/notes?*', (r) =>
    r.fulfill({
      json: {
        items: [],
        drafts: [],
        today,
        total: 1,
        overview: { total: 1, mastered: 1, addedToday: today === '2026-12-16' ? 1 : 0, subjects: [] },
      },
    }),
  );
  const added = async () => {
    await page.locator('.rail-row').nth(1).hover();
    return page.locator('#rail-shortcuts').getByRole('link', { name: /今日录入/ });
  };
  await page.goto('/');
  await expect(page.locator('.page-heading time')).toHaveAttribute('datetime', today);
  await expect(await added()).toHaveAttribute('href', /from=2026-12-16/);
  today = '2026-12-17';
  await page.clock.fastForward(62000);
  await expect(page.locator('.page-heading time')).toHaveAttribute('datetime', today);
  await page.mouse.move(0, 0);
  const next = await added();
  await expect(next).toHaveAttribute('href', /from=2026-12-17&to=2026-12-17/);
  await expect(next.locator('small')).toHaveText('0');
});
