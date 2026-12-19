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
  await page.getByRole('button', { name: '录入第一题' }).click();
  await expect(page.locator('#note-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation').getByRole('link', { name: '错题本' }).click();
  await expect(page.locator('.shelf-empty')).toBeVisible();
  await expect(page.locator('.book-footer')).toHaveCount(0);
  await page.locator('#main-content').getByRole('button', { name: '录入错题', exact: true }).click();
  await expect(page.locator('#note-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  mastered = true;
  await page.getByRole('navigation').getByRole('link', { name: '今天' }).click();
  await expect(page.locator('.today-summary')).toHaveCount(0);
  await expect(page.locator('.welcome-copy')).toContainText('全部错题都已掌握');
  await expect(page.locator('.review-action')).toHaveText('查看统计');
  await page.locator('.review-action').click();
  await expect(page).toHaveURL(/#\/stats$/);
  await expect(page.locator('.metric-today strong')).toHaveText('1');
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
  await expect(page.locator('.shelf-book:visible')).toHaveCount(5);
  for (const width of [975, 1060, 1061, 1140, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await fitsScreen(page);
  }
});

test('书本悬停只展开纸页，独立换色并保留科目和状态筛选', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/notes?')) calls.push(request.url());
  });
  await page.goto('/#/notebooks?status=review');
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
  await expect(badge).toHaveCSS('background-color', 'rgb(203, 216, 255)');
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
  await expect(badge).toHaveCSS('background-color', 'rgb(203, 216, 255)');
  await expect(book).toHaveAttribute('aria-pressed', 'true');
  await book.click();
  await expect(page).toHaveURL(/#\/notebooks\?status=review$/);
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
});

test('手机分页、组合筛选与范围校验', async ({ page }) => {
  const records = Array.from({ length: 11 }, (_, i) => ({
    ...blank,
    id: String(i),
    subject: '数学',
    questionText: '练习题 ' + (i + 1),
    errorType: '计算错误',
    masteryLevel: 0,
    date: '2026-12-15',
    time: '11:28',
  }));
  await page.route('**/api/notes?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const offset = (Number(params.get('page')) - 1) * Number(params.get('limit'));
    return route.fulfill({
      json: {
        items: records.slice(offset, offset + Number(params.get('limit'))),
        today: '2026-12-15',
        drafts: [],
        total: 11,
        overview: {
          total: 11,
          mastered: 0,
          addedToday: 11,
          subjects: [{ name: '数学', count: 11, mastered: 0, addedToday: 11 }],
        },
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/notebooks');
  await expect(page.locator('.item')).toHaveCount(5);
  await page.getByRole('button', { name: '下一页' }).click();
  await expect(page.locator('.item').first()).toContainText('练习题 6');
  await page.getByRole('button', { name: '下一页' }).click();
  await expect(page.locator('.item')).toHaveCount(1);
  await expect(page.getByRole('button', { name: '下一页' })).toBeDisabled();
  await page.getByRole('button', { name: '更多筛选' }).click();
  await page.locator('#filter-options select').selectOption('计算错误');
  await page.getByLabel('开始日期').fill('2026-12-15');
  await page.getByLabel('结束日期').fill('2026-12-14');
  await expect(page.getByRole('button', { name: '应用' })).toBeDisabled();
  await page.getByLabel('结束日期').fill('2026-12-15');
  await page.getByRole('button', { name: '应用' }).click();
  await expect(page).toHaveURL(/cause=.+from=2026-12-15&to=2026-12-15/);
  await expect(page.locator('.item').first()).toContainText('练习题 1');
  await fitsScreen(page);
  await page.getByRole('button', { name: '重置' }).click();
  await expect(page).toHaveURL(/#\/notebooks$/);
});

test('侧栏折叠后刷新、错题详情高亮及返回时保留筛选', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation');
  const current = nav.locator('[aria-current="page"]');
  await expect(current).toHaveAccessibleName('今天');
  const tutor = page.getByRole('button', { name: '问问小温' });
  const list = page.locator('.items');
  await expect(list).toBeVisible();
  const bounds = (await list.boundingBox())!;
  const launcher = (await tutor.boundingBox())!;
  expect(launcher.x).toBeGreaterThan(bounds.x + bounds.width);
  expect(launcher.y + launcher.height).toBeGreaterThan(page.viewportSize()!.height - 50);
  await expect(tutor).toHaveText('AI 助手');
  await expect.poll(() => tutor.locator('img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  expect(bounds.width).toBeCloseTo((await page.locator('.welcome-banner').boundingBox())!.width, 0);
  await page.getByRole('button', { name: '收起侧栏' }).click();
  await page.reload();
  const expand = page.getByRole('button', { name: '展开侧栏' });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(nav).toBeVisible();
  await expect(page.locator('.rail')).toHaveCSS('width', '72px');
  await expect(nav.locator('.rail-link span').first()).toBeHidden();
  await expand.click();
  await nav.getByRole('link', { name: '错题本' }).click();
  await page.getByRole('button', { name: '数学', exact: true }).click();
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
  await expect(page.getByRole('button', { name: '数学', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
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
  await page.setViewportSize({ width: 360, height: 740 });
  await fitsScreen(page);
  await page.getByRole('link', { name: '返回登录' }).click();
  await page.getByRole('link', { name: '忘记密码？' }).click();
  await expect(page.getByRole('button', { name: '发送重置链接' })).toBeVisible();
  await expect(password).toHaveCount(0);
  await fitsScreen(page);
});

test('登录页使用校园照片分栏与液态玻璃控件，暗色和手机端保持可读', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.locator('.login')).toBeVisible();
  await expect(page.locator('.login-panel .login-art .brand-name')).toHaveText('温故');
  const design = await page.evaluate(() => {
    const login = document.querySelector('.login')!;
    const panel = document.querySelector('.login-panel')!;
    const input = document.querySelector('.input-wrap')!;
    const button = document.querySelector('.account-form .primary')!;
    const inputStyle = getComputedStyle(input);
    const buttonStyle = getComputedStyle(button);
    return {
      cover: getComputedStyle(login).backgroundImage,
      panelX: panel.getBoundingClientRect().x,
      width: window.innerWidth,
      inputRadius: inputStyle.borderRadius,
      inputBackdrop: inputStyle.backdropFilter,
      buttonRadius: buttonStyle.borderRadius,
      buttonBackdrop: buttonStyle.backdropFilter,
      buttonBg: buttonStyle.backgroundImage,
      linkColor: getComputedStyle(document.querySelector('.account-form .link')!).color,
      cardBorder: getComputedStyle(document.querySelector('.login-page')!).borderTopWidth,
    };
  });
  expect(design.cover).toContain('/images/login-campus.jpg');
  expect(design.panelX).toBeGreaterThan(design.width / 2);
  expect(design.inputRadius).toBe('14px');
  expect(design.inputBackdrop).toContain('blur');
  expect(design.inputBackdrop).toContain('lens-field');
  expect(design.buttonRadius).toBe('14px');
  expect(design.buttonBackdrop).toContain('blur');
  expect(design.buttonBackdrop).toContain('lens-action');
  expect(design.buttonBg).toContain('linear-gradient');
  expect(design.buttonBg).toContain('rgb(70, 120, 159)');
  expect(design.linkColor).toBe('rgb(47, 100, 144)');
  expect(design.cardBorder).toBe('0px');

  await page.locator('.remember-email').click();
  await expect(page.locator('.remember-email')).toHaveClass(/t-is-checked/);
  expect(
    await page
      .locator('.remember-email .t-checkbox__input')
      .evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('rgb(68, 121, 162)');
  await page.locator('input[name=email]').focus();
  expect(
    await page.locator('input[name=email]').evaluate((el) => getComputedStyle(el).outlineStyle),
  ).toBe('none');

  await page.setViewportSize({ width: 360, height: 740 });
  await fitsScreen(page);
  expect(
    await page.locator('.login-panel').evaluate((el) => Math.round(el.getBoundingClientRect().x)),
  ).toBe(0);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('.login-art .mark-dark')).toBeVisible();
  await fitsScreen(page);
});

test('首页、错题本、学习统计与个人管理的浅色背景统一为登录页冷色调', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.choices .choice').first()).toBeVisible();
  const color = await page.evaluate(() => {
    const body = document.querySelector('.workspace-body')!;
    const workspace = document.querySelector('.workspace')!;
    const header = document.querySelector('.shell-header')!;
    return {
      body: getComputedStyle(body).backgroundColor,
      workspace: getComputedStyle(workspace).backgroundColor,
      bodyImage: getComputedStyle(body).backgroundImage,
      header: getComputedStyle(header).backgroundImage,
    };
  });
  expect(color.body).toBe('rgb(232, 239, 246)');
  expect(color.workspace).toBe('rgb(232, 239, 246)');
  expect(color.bodyImage).toContain('radial-gradient');
  expect(color.header).toContain('linear-gradient');
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('.rail')!, '::before').backgroundColor,
    ),
  ).toMatch(/rgba\(237, 244, 251/);
  for (const [link, url, content] of [
    [page.locator('.rail-link[href="#/notebooks"]'), /\/notebooks$/, '.book-content'],
    [page.locator('.rail-link[href="#/stats"]'), /\/stats$/, '.stats-page'],
    [page.getByRole('link', { name: '个人管理' }), /\/profile$/, '.settings'],
  ] as const) {
    await link.click();
    await expect(page).toHaveURL(url);
    await expect(page.locator(content)).toBeVisible();
    expect(
      await page
        .locator('.workspace-body')
        .evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toBe('rgb(232, 239, 246)');
    expect(
      await page
        .locator('.shell-header')
        .evaluate((el) => getComputedStyle(el).backgroundImage),
    ).toContain('linear-gradient');
    expect(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('.rail')!, '::before').backgroundColor,
      ),
    ).toMatch(/rgba\(237, 244, 251/);
  }
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(
    await page
      .locator('.workspace-body')
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).toBe('rgb(24, 26, 28)');
});

test('错题本复习筛选、书架、排序和视图选择会保留到详情返回后', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.today-summary')).toHaveCount(0);
  await page.getByRole('navigation').getByRole('link', { name: '错题本' }).click();
  await expect(page).toHaveURL(/\/notebooks$/);
  await page.locator('.status-options').getByRole('button', { name: '待复习' }).click();
  await expect(page).toHaveURL(/status=review/);
  await expect(page.locator('.status-options button[aria-pressed=true]')).toHaveText('待复习');
  await page.getByRole('button', { name: '数学', exact: true }).click();
  await page.getByRole('button', { name: '最新录入' }).click();
  await expect(page).toHaveURL(/order=oldest/);
  await page.getByRole('button', { name: '卡片视图' }).click();
  await page.locator('.note-cards .item').first().click();
  await page.locator('.back').click();
  await expect(page.locator('.note-cards .item')).toHaveCount(1);
  await expect(page.locator('.sort-notes')).toHaveText('最早录入');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.note-cards')).toHaveCount(0);
  await page.getByRole('button', { name: '全部学科', exact: true }).click();
  await expect(page).not.toHaveURL(/subject=/);
  await page.getByRole('button', { name: '重置' }).click();
  await expect(page).toHaveURL(/#\/notebooks$/);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole('button', { name: '列表视图' }).click();
  await expect(page.locator('.note-cards')).toHaveCount(0);
});

test('侧栏新建按钮与今天页拍照/手动切换符合新流程', async ({ page }) => {
  await page.route('**/api/notes?*', (route) =>
    route.fulfill({
      json: {
        items: [],
        drafts: [{ id: 'draft', questionText: '待确认的解析题', version: 1 }],
        total: 0,
        today: '2026-01-01',
        overview: { total: 0, mastered: 0, addedToday: 0, subjects: [] },
      },
    }),
  );
  await page.goto('/');
  await expect(page.locator('.rail-create .rail-add')).toHaveCount(2);
  const railUpload = page.locator('.rail-create .rail-upload');
  const railEntry = page.locator('.rail-create .rail-add:not(.rail-upload)');
  await expect(railUpload).toHaveAttribute('aria-label', '上传错题');
  await expect(railEntry).toHaveAttribute('aria-label', '录入错题');
  const [uploadBox, entryBox] = [await railUpload.boundingBox(), await railEntry.boundingBox()];
  expect(uploadBox!.y).toBeLessThan(entryBox!.y);
  expect(uploadBox!.width).toBeCloseTo(entryBox!.width, 0);
  expect(uploadBox!.height).toBeCloseTo(entryBox!.height, 0);
  const railStyles = await page.evaluate(() => {
    const read = (selector: string) => {
      const el = document.querySelector(selector) as HTMLElement;
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return {
        background: style.backgroundColor,
        color: style.color,
        radius: style.borderRadius,
        font: style.fontSize + '/' + style.fontWeight,
        width: Math.round(box.width),
        height: Math.round(box.height),
      };
    };
    return { upload: read('.rail-upload'), entry: read('.rail-add:not(.rail-upload)') };
  });
  expect(railStyles.upload).toEqual(railStyles.entry);
  await railUpload.click();
  await expect(page.locator('.capture-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await railEntry.click();
  await expect(page.locator('.editor-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('.desktop-tools')).toHaveCount(0);
  await expect(page.locator('.tool-account')).toHaveCount(0);
  await expect(page.locator('.tool-actions [role=switch]')).toHaveCount(0);
  await expect(page.locator('.photo-action')).toHaveCount(0);
  await expect(page.locator('.question-pager')).toHaveCount(0);
  await expect(page.locator('.review-actions > *')).toHaveCount(1);
  const cards = page.locator('.choices .choice');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText('上传错题');
  await expect(cards.nth(0)).toContainText('拍照上传（OCR 识别），提交 AI 解析');
  await expect(cards.nth(1)).toContainText('录入错题');
  await expect(cards.nth(1)).toContainText('直接进入录入页，自己填写题目与订正');
  const order = await page
    .locator('.home-content > *')
    .evaluateAll((els) => els.map((el) => el.className));
  expect(order[0]).toContain('welcome-banner');
  expect(order[1]).toContain('choices');
  expect(order[2]).toContain('drafts-panel');
  expect(order[3]).toContain('recent-panel');
  await expect(page.locator('.drafts-panel')).toContainText('待确认的解析');
  await cards.nth(1).click();
  await expect(page.locator('#note-editor')).toBeVisible();
  const switchPhoto = page.getByRole('button', { name: '改为拍照上传' });
  await expect(switchPhoto).toBeVisible();
  await expect(switchPhoto).toHaveClass(/\blink\b/);
  await expect(switchPhoto).not.toHaveClass(/\bsecondary\b/);
  const aiLinks = page.locator('.editor-modal .ai-solve');
  await expect(aiLinks).toHaveCount(2);
  await expect(aiLinks.nth(0)).toHaveText('AI解答');
  await expect(aiLinks.nth(1)).toHaveText('AI解答');
  await expect(aiLinks.nth(0)).toHaveClass(/\blink\b/);
  const answerHead = page.locator('.editor-modal .field-head').first();
  expect((await answerHead.locator('.ai-solve').boundingBox())!.x).toBeGreaterThan(
    (await answerHead.locator('label').boundingBox())!.x,
  );
  const cancel = page.locator('.editor-modal').getByRole('button', { name: '取消', exact: true });
  expect((await switchPhoto.boundingBox())!.x).toBeLessThan((await cancel.boundingBox())!.x);
  await switchPhoto.click();
  await expect(page.locator('.capture-modal')).toBeVisible();
  await expect(page.locator('.editor-modal')).toHaveCount(0);
  const manualLink = page.locator('.capture-modal .dialogfoot .link');
  await expect(manualLink).toHaveText('改为手动填写');
  await expect(manualLink).toHaveClass(/\blink\b/);
  await page.getByRole('button', { name: '改为手动填写' }).click();
  await expect(page.locator('.editor-modal')).toBeVisible();
  await expect(page.locator('.capture-modal')).toHaveCount(0);
  await expect(page.locator('#question-text')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await cards.nth(0).click();
  await expect(page.locator('.capture-modal')).toBeVisible();
  await page.getByRole('button', { name: '改为手动填写' }).click();
  await expect(page.locator('.editor-modal')).toBeVisible();
  await expect(page.locator('.capture-modal')).toHaveCount(0);
  await expect(page.locator('#question-text')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '开始解析' })).toHaveCount(0);
});

test('深浅主题与跟随系统仅通过个人管理的外观主题设置', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('switch')).toHaveCount(0);
  await expect(page.locator('.tool-account')).toHaveCount(0);
  await page.getByRole('link', { name: '个人管理' }).click();
  const theme = page.getByRole('combobox', { name: '外观主题' });
  await expect(theme).toHaveValue('system');
  await theme.selectOption('dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(theme).toHaveValue('dark');
  await theme.selectOption('system');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await theme.selectOption('light');
  await expect(theme).toHaveValue('light');
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.locator('input[type=email]')).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
});

test('品牌徽标随浅色与深色主题切换，侧栏与登录页保持一致', async ({ page }) => {
  await page.goto('/');
  const rail = page.locator('.rail-brand');
  await expect(rail.locator('.brand-name')).toHaveText('温故');
  await expect(rail.locator('.mark-light')).toBeVisible();
  await expect(rail.locator('.mark-dark')).toBeHidden();
  await expect(rail.locator('.mark-light')).toHaveAttribute('src', /emblem-light\.png/);
  await expect(rail.locator('.mark-dark')).toHaveAttribute('src', /emblem-dark\.png/);
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', /emblem-favicon\.png/);

  await page.getByRole('link', { name: '个人管理' }).click();
  await page.getByRole('combobox', { name: '外观主题' }).selectOption('dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(rail.locator('.mark-light')).toBeHidden();
  await expect(rail.locator('.mark-dark')).toBeVisible();

  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.locator('.login-art .brand-name')).toHaveText('温故');
  await expect(page.locator('.login-art .mark-light')).toBeVisible();
  await expect(page.locator('.login-art .mark-dark')).toBeHidden();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('.login-art .mark-dark')).toBeVisible();
  await expect(page.locator('.login-art .mark-light')).toBeHidden();
});

test('手机底栏、小温、平板和英文布局不会横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const nav = page.getByRole('navigation');
  await expect(nav.getByRole('link')).toHaveCount(4);
  await expect(page.locator('.choice')).toHaveCount(2);
  await expect(page.getByRole('button', { name: '收起侧栏' })).toBeHidden();
  await expect(page.getByRole('switch')).toHaveCount(0);
  expect((await nav.boundingBox())!.y).toBeGreaterThan(750);
  const assistant = nav.getByRole('button', { name: '问问小温' });
  await expect(assistant).toHaveText('AI 助手');
  await assistant.click();
  await expect(page.locator('#chat')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#chat')).toBeHidden();
  await nav.getByRole('link', { name: '设置' }).click();
  await expect(page.getByRole('button', { name: '退出登录' })).toBeVisible();
  await page.getByRole('combobox', { name: '界面语言' }).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  for (const width of [320, 390, 768, 975, 1024, 1061]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [label, target] of [
      ['Today', '.welcome-banner'],
      ['Notebook', '.items'],
      ['Insights', '.graph svg'],
      [width <= 760 ? 'Settings' : 'Personal settings', '.settings'],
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
  await expect(page.locator('.metric strong')).toHaveText(['1', '5', '2', '3', '40%']);
  await expect(page.locator('.metric-today')).toContainText('今日录入');
  await expect(page.locator('.metric-today')).toHaveAttribute('href', /from=2026-01-01&to=2026-01-01/);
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
  await page.setViewportSize({ width: 320, height: 760 });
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
test('学科数量、返回前进、键盘搜索和新建入口保留当前上下文', async ({ page }) => {
  await page.goto('/');
  const math = page.locator('.subject-nav a').first();
  await expect(math.locator('small')).toHaveText('1');
  await math.click();
  await expect(page).toHaveURL(/subject=/);
  await expect(math).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.desktop-tools')).toHaveCount(0);
  await expect(page.locator('.tool-account')).toHaveCount(0);
  await page.locator('.rail-create .rail-add:not(.rail-upload)').click();
  await expect(page.locator('[name=subject]')).toHaveValue('数学');
  await page.keyboard.press('Escape');
  await expect(page.locator('.editor-modal')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.desktop-tools')).toHaveCount(0);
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

test('错题本、学习统计与个人管理顶部只保留标题和搜索', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('button', { name: '搜索全部错题' });
  await page.locator('.rail-link[href="#/notebooks"]').click();
  await expect(page.locator('.shell-header .page-heading h1')).toHaveText('错题本');
  await expect(page.locator('.desktop-tools')).toHaveCount(0);
  await expect(page.locator('.tool-account')).toHaveCount(0);
  await expect(page.locator('.tool-actions > i')).toHaveCount(0);
  const notebookSearch = (await search.boundingBox())!;
  await page.locator('.rail-link[href="#/stats"]').click();
  await expect(page.locator('.stats-page')).toBeVisible();
  await expect(page.locator('.desktop-tools')).toHaveCount(0);
  await expect(page.locator('.tool-account')).toHaveCount(0);
  await expect(page.locator('.tool-actions > i')).toHaveCount(0);
  expect((await search.boundingBox())!.x).toBeCloseTo(notebookSearch.x, 0);
  await expect(page.locator('.shell-header .page-heading h1')).toHaveText('学习统计');
  await page.getByRole('link', { name: '个人管理' }).click();
  await expect(page.locator('.settings')).toBeVisible();
  await expect(page.locator('.shell-header .page-heading h1')).toHaveText('个人设置');
  await expect(page.locator('.desktop-tools')).toHaveCount(0);
  await expect(page.locator('.tool-account')).toHaveCount(0);
  await expect(page.locator('.tool-actions > i')).toHaveCount(0);
  expect((await search.boundingBox())!.x).toBeCloseTo(notebookSearch.x, 0);
});

test('工具栏位置稳定，搜索范围有区分，减少动态效果时弹窗直接显示', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const search = page.getByRole('button', { name: '搜索全部错题' });
  await page.locator('.rail-link[href="#/notebooks"]').click();
  await expect(page.getByRole('searchbox', { name: '在当前列表中搜索' })).toBeVisible();
  const left = (await search.boundingBox())!.x;
  await page.locator('.rail-link[href="#/stats"]').click();
  await expect(page.locator('.stats-page')).toBeVisible();
  expect((await search.boundingBox())!.x).toBeCloseTo(left, 0);
  await page.locator('.rail-link[href="#/notebooks"]').click();
  await expect(page.getByRole('searchbox', { name: '在当前列表中搜索' })).toBeVisible();
  await search.click();
  const box = page.getByRole('combobox', { name: '搜索全部错题' });
  await box.fill('方程');
  await box.press('Escape');
  await expect(search).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#page-actions .primary').click();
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

test('今天页只预览，键盘开始复习前不会创建记录，统计页今日录入打开当天的全部错题', async ({ page }) => {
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
  await expect(page.locator('.question-excerpt .katex')).toBeVisible();
  await expect(page.locator('.book-art img')).toBeVisible();
  await expect(page.locator('.pause-scene')).toHaveCount(0);
  await expect(page.locator('#review-title')).toHaveText(note.knowledgePoints[0]);
  await expect(page.locator('.recent-items .item')).toHaveCount(5);
  await expect(page.locator('.recent-items .katex')).toHaveCount(5);
  await fitsScreen(page);
  await page.goto('/#/stats');
  await expect(page.locator('.metric-today strong')).toHaveText('6');
  await page.locator('.metric-today').click();
  await expect(page).toHaveURL(/from=2026-12-16&to=2026-12-16/);
  await expect(page.locator('.item')).toHaveCount(6);
  await page.goto('/');
  const start = page.getByRole('button', { name: '开始复习' });
  await start.focus();
  await expect(start).toBeFocused();
  expect(starts).toBe(0);
  await start.press('Enter');
  await expect(page).toHaveURL(/#\/review\/fresh\?from=/);
  expect(starts).toBe(1);
});
test('跨过北京时间零点后刷新统计页今日录入和日期筛选', async ({ page }) => {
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
  await page.goto('/#/stats');
  const metric = page.locator('.metric-today');
  await expect(metric).toContainText('今日录入');
  await expect(metric).toContainText('1');
  await expect(metric).toHaveAttribute('href', /from=2026-12-16/);
  today = '2026-12-17';
  await page.clock.fastForward(62000);
  await expect(metric).toContainText('0');
  await expect(metric).toHaveAttribute('href', /from=2026-12-17/);
});
