import { expect, test, type Page } from '@playwright/test';
import { blank } from '../src/model';

type Note = ReturnType<typeof buildNotes>[number];

function buildNotes() {
  return [
    {
      ...blank,
      id: 'n1',
      subject: '数学',
      questionText: '已知函数 $f(x)=x^{2}-4x+3$，求在区间 $[0,3]$ 上的最大值和最小值。',
      knowledgePoints: ['二次函数', '区间最值'],
      masteryLevel: 0,
      errorType: '计算错误',
      mistakeAnalysis: '配方时符号写错',
      date: '2026-12-20',
      time: '10:24',
      version: 2,
      folder: '',
      draft: false,
      local: false,
      createdAt: Date.UTC(2026, 11, 20, 2, 24),
    },
    {
      ...blank,
      id: 'n2',
      subject: '物理',
      questionText: '质量为 2kg 的物体从斜面顶端由静止下滑，求到达底端时的速度。',
      knowledgePoints: ['牛顿第二定律'],
      masteryLevel: 2,
      errorType: '方法不当',
      mistakeAnalysis: '忽略了摩擦力',
      date: '2026-12-20',
      time: '09:12',
      version: 1,
      folder: '',
      draft: false,
      local: false,
      createdAt: Date.UTC(2026, 11, 20, 1, 12),
    },
    {
      ...blank,
      id: 'n3',
      subject: '英语',
      questionText: 'Neither the teacher nor the students ____ aware of the change.',
      knowledgePoints: ['主谓一致'],
      masteryLevel: 1,
      errorType: '审题疏忽',
      mistakeAnalysis: '看错了主语',
      date: '2026-12-20',
      time: '08:40',
      version: 1,
      folder: '',
      draft: false,
      local: false,
      createdAt: Date.UTC(2026, 11, 20, 0, 40),
    },
    {
      ...blank,
      id: 'n4',
      subject: '化学',
      questionText: '下列反应中，属于氧化还原反应的是（ ）。',
      knowledgePoints: ['因式分解'],
      masteryLevel: 0,
      errorType: '概念理解',
      mistakeAnalysis: '判断依据不清',
      date: '2026-12-20',
      time: '08:05',
      version: 1,
      folder: '',
      draft: false,
      local: false,
      createdAt: Date.UTC(2026, 11, 19, 23, 5),
    },
    {
      ...blank,
      id: 'n5',
      subject: '语文',
      questionText: '<img src=x onerror="window.__xss=1"> 因式分解题',
      knowledgePoints: ['因式分解'],
      masteryLevel: 0,
      errorType: '待确认',
      mistakeAnalysis: '',
      date: '2026-12-20',
      time: '07:30',
      version: 1,
      folder: '',
      draft: false,
      local: false,
      createdAt: Date.UTC(2026, 11, 19, 22, 30),
    },
    ...Array.from({ length: 4 }, (_, i) => ({
      ...blank,
      id: 'n' + (6 + i),
      subject: '地理',
      questionText: '综合题 ' + (i + 1) + '：分析该区域的气候特征与农业区位条件。',
      knowledgePoints: ['区域地理'],
      masteryLevel: 0,
      errorType: '待确认',
      date: '2026-12-19',
      time: '20:0' + i,
      version: 1,
      folder: '',
      draft: false,
      local: false,
      createdAt: Date.UTC(2026, 11, 19, 12, i),
    })),
  ];
}

function summary(items: Note[], total: number) {
  return {
    drafts: [],
    items,
    today: '2026-12-20',
    total,
    overview: {
      total,
      mastered: items.filter((n) => n.masteryLevel === 2).length,
      addedToday: items.length,
      subjects: [{ name: '数学', count: 1, mastered: 0, addedToday: 1 }],
    },
  };
}

async function install(page: Page) {
  const notes = buildNotes();
  const state = { fail: false, delay: {} as Record<string, number> };
  const queries: string[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    try {
      if (path === '/api/me')
        return await route.fulfill({
          json: {
            id: 's1',
            email: 'lin@example.test',
            name: '林同学',
            stage: 'senior_high',
            theme: 'light',
            lang: 'zh',
            aiConsent: true,
            configured: true,
          },
        });
      if (path === '/api/notes' && request.method() === 'GET') {
        if (state.fail) return await route.fulfill({ status: 500, json: { code: 'failed' } });
        const q = (url.searchParams.get('q') || '').trim();
        if (q) queries.push(q);
        const delay = state.delay[q];
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        const limit = Number(url.searchParams.get('limit') || 15);
        const pageNo = Number(url.searchParams.get('page') || 1);
        const matched =
          q === '慢'
            ? [notes[1]]
            : q === '快'
              ? [notes[2]]
              : q
          ? notes.filter((note) => {
              const haystack = [
                note.questionText,
                note.mistakeAnalysis,
                note.errorType,
                ...note.knowledgePoints,
              ].join('\n');
              return haystack.includes(q);
            })
          : notes;
        const slice = matched.slice((pageNo - 1) * limit, pageNo * limit);
        return await route.fulfill({ json: summary(slice, matched.length) });
      }
      if (path === '/api/notes/n1') {
        return await route.fulfill({
          json: {
            ...notes[0],
            answerText: '最大值 3，最小值 -1。',
            analysis: '第一步：配方。',
            wrongAnswerText: '最大值 3，最小值 0。',
            source: '',
            originalImageUrl: '',
            userNotes: '',
          },
        });
      }
      if (path.endsWith('/messages')) return await route.fulfill({ json: [] });
      return await route.fulfill({ json: {} });
    } catch {
      /* The request may have been aborted by a newer keystroke. */
    }
  });
  return { state, queries };
}

async function openSearch(page: Page) {
  await page.locator('.search-trigger').click();
  const dialog = page.locator('dialog.omni');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input')).toBeFocused();
  await expect(dialog.locator('.omni-field')).toBeVisible();
  await page.waitForTimeout(280);
  return dialog;
}

test('搜索入口、弹窗尺寸定位与默认最近录入', async ({ page }) => {
  await install(page);
  await page.goto('/');
  const dialog = await openSearch(page);

  const panel = await dialog.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const backdrop = getComputedStyle(el, '::backdrop');
    const field = el.querySelector('.omni-field')!.getBoundingClientRect();
    const input = el.querySelector('input')!;
    const first = el.querySelector('.hit')!;
    return {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      top: Math.round(rect.y),
      radius: style.borderRadius,
      background: style.backgroundColor,
      border: style.borderColor,
      shadow: style.boxShadow,
      maxHeight: style.maxHeight,
      backdrop: backdrop.backgroundColor,
      backdropFilter: backdrop.backdropFilter,
      fieldHeight: Math.round(field.height),
      icon: Math.round(el.querySelector('.omni-icon')!.getBoundingClientRect().width),
      inputFont: getComputedStyle(input).fontSize,
      placeholder: input.getAttribute('placeholder'),
      head: el.querySelector('.omni-head')?.textContent?.trim(),
      rows: el.querySelectorAll('.hit').length,
      rowHeight: Math.round(first.getBoundingClientRect().height),
      clear: !!el.querySelector('.omni-iconbtn'),
      close: !!el.querySelector('.omni-close'),
    };
  });
  expect(panel.width).toBeGreaterThanOrEqual(620);
  expect(panel.width).toBeLessThanOrEqual(680);
  expect(panel.x + panel.width / 2).toBeCloseTo(683, -1);
  expect(panel.top).toBeGreaterThanOrEqual(900 * 0.12 - 1);
  expect(panel.top).toBeLessThanOrEqual(900 * 0.16 + 1);
  expect(panel.maxHeight).toBe('630px');
  expect(panel.radius).toBe('20px');
  expect(panel.background).toBe('rgb(255, 255, 255)');
  // 弹窗阴影统一走 --wg-shadow-dialog 令牌
  expect(panel.shadow).toContain('56px');
  expect(panel.backdrop).toBe('rgba(24, 24, 23, 0.22)');
  expect(panel.backdropFilter).toBe('none');
  expect(panel.fieldHeight).toBeGreaterThanOrEqual(60);
  expect(panel.fieldHeight).toBeLessThanOrEqual(64);
  expect(panel.icon).toBe(20);
  expect(panel.placeholder).toBe('搜索题目、知识点或错因');
  expect(panel.inputFont).toBe('17.5px');
  expect(panel.head).toBe('最近录入');
  expect(panel.rows).toBe(5);
  expect(panel.rowHeight).toBeGreaterThanOrEqual(60);
  expect(panel.rowHeight).toBeLessThanOrEqual(72);
  expect(panel.clear).toBe(false);
  expect(panel.close).toBe(true);

  const first = dialog.locator('.hit').first();
  await expect(first.locator('.hit-subject')).toHaveText('数学');
  await expect(first.locator('.hit-question')).toContainText('已知函数');
  await expect(first.locator('.hit-helper')).toContainText('二次函数');
  await expect(first.locator('.hit-state')).toHaveText('待复习');
  await expect(first.locator('.hit-arrow')).toHaveCount(1);
  await expect(dialog.locator('.omni-keys kbd')).toHaveText(['↑', '↓', 'Enter', 'Esc']);
  await expect(dialog.locator('.omni-keys')).toContainText('选择');
  await expect(dialog.locator('.omni-keys')).toContainText('打开');
  await expect(dialog.locator('.omni-keys')).toContainText('关闭');
  await expect(dialog.locator('.show-results')).toHaveText('查看全部结果');

  await first.hover();
  await expect(first).toHaveCSS('background-color', 'rgb(241, 240, 232)');

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.search-trigger')).toBeFocused();

  // 解析结果页顶部仍保留同一个全局搜索入口。
  await page.goto('/#/notes/n1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('错题详情');
  await expect(page.locator('.search-trigger')).toBeVisible();
  await page.locator('.search-trigger').click();
  await expect(page.locator('dialog.omni input')).toBeFocused();
});

test('快捷键打开、Tab 焦点管理与编辑弹窗互斥', async ({ page }) => {
  await install(page);
  await page.goto('/');
  await page.keyboard.press('Control+k');
  const dialog = page.locator('dialog.omni');
  await expect(dialog).toBeVisible();
  const field = dialog.locator('input');
  await expect(field).toBeFocused();

  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await field.focus();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.search-trigger')).toBeFocused();

  // macOS 的 Cmd+K（metaKey）走同一入口。
  await page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })),
  );
  await expect(dialog).toBeVisible();
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // 打开录入表单后，快捷键不应叠加出搜索弹窗。
  await page.locator('.quick-card.direct').click();
  await expect(page.locator('#note-editor')).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Meta+k');
  await expect(page.locator('dialog.omni')).toHaveCount(0);
  await expect(page.locator('#note-editor')).toBeVisible();
});

test('关键词高亮安全渲染，知识点与错因均可搜索', async ({ page }) => {
  await install(page);
  await page.goto('/');
  const dialog = await openSearch(page);
  const field = dialog.locator('input');

  const request = page.waitForRequest((r) => new URL(r.url()).searchParams.get('q') === '二次函数');
  await field.fill('二次函数');
  await request;
  await expect(dialog.locator('.hit')).toHaveCount(1);
  await expect(dialog.locator('.omni-head')).toContainText('搜索结果');
  await expect(dialog.locator('.search-hit')).toHaveText(['二次函数']);
  await expect(dialog.locator('.search-hit').first()).toHaveCSS('background-color', 'rgb(201, 239, 241)');
  await expect(dialog.locator('.search-art')).toHaveCount(0);

  // 错因字段命中时，辅助信息会展示并高亮错因。
  await field.fill('计算错误');
  await expect(dialog.locator('.hit')).toHaveCount(1);
  await expect(dialog.locator('.hit-helper')).toContainText('计算错误');
  await expect(dialog.locator('.hit-helper .search-hit')).toHaveText('计算错误');

  // 题干中的 HTML 只能作为文本显示，不能注入。
  await field.fill('因式分解');
  await expect(dialog.locator('.hit')).toHaveCount(2);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  await expect(dialog.locator('.hit-question img')).toHaveCount(0);
  await expect(dialog.locator('.hit-question').last()).toContainText('<img src=x');
});

test('输入法组合期间不提前搜索，按回车不会误打开结果', async ({ page }) => {
  const { queries } = await install(page);
  await page.goto('/');
  const dialog = await openSearch(page);
  const field = dialog.locator('input');
  await page.waitForTimeout(100);

  await field.evaluate((el) => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    (el as HTMLInputElement).value = 'fang';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  });
  await page.waitForTimeout(380);
  expect(queries).not.toContain('fang');
  await field.press('Enter');
  await expect(page).toHaveURL(/#\/$/);
  await expect(dialog).toBeVisible();

  await field.evaluate((el) => {
    (el as HTMLInputElement).value = '函数';
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '函数' }));
  });
  await expect(dialog.locator('.hit').first()).toBeVisible();
  expect(queries).toContain('函数');
  await expect(dialog.locator('.omni-head')).toContainText('搜索结果');
});

test('防抖合并输入，乱序响应只保留最新关键词的结果', async ({ page }) => {
  const { state, queries } = await install(page);
  state.delay['慢'] = 700;
  await page.goto('/');
  const dialog = await openSearch(page);
  const field = dialog.locator('input');
  await page.waitForTimeout(80);

  await field.fill('二');
  await page.waitForTimeout(40);
  await field.fill('二次函数');
  await expect(dialog.locator('.hit')).toHaveCount(1);
  expect(queries).not.toContain('二');
  expect(queries.filter((q) => q === '二次函数')).toHaveLength(1);

  await field.fill('慢');
  await page.waitForTimeout(360);
  await field.fill('快');
  await expect(dialog.locator('.hit-question')).toContainText('Neither the teacher');
  await page.waitForTimeout(800);
  await expect(dialog.locator('.hit')).toHaveCount(1);
  await expect(dialog.locator('.hit-question')).toContainText('Neither the teacher');
  await expect(dialog.locator('.hit-question')).not.toContainText('斜面');
});

test('无结果使用查找插画，清空关键词恢复最近录入', async ({ page }) => {
  await install(page);
  await page.goto('/');
  const dialog = await openSearch(page);
  const field = dialog.locator('input');

  await field.fill('无结果');
  const empty = dialog.locator('.search-empty');
  await expect(empty).toBeVisible();
  await expect(empty.locator('strong')).toHaveText('没有找到相关错题');
  await expect(empty.locator('p')).toHaveText('试试更短的关键词，或换个知识点。');
  await expect(empty.locator('img')).toHaveAttribute('src', /search/);
  const artWidth = await empty.locator('img').evaluate((el) => Math.round(el.getBoundingClientRect().width));
  expect(artWidth).toBeGreaterThanOrEqual(80);
  expect(artWidth).toBeLessThanOrEqual(100);
  await expect(dialog.locator('.hit')).toHaveCount(0);
  await expect(dialog.locator('.show-results')).toBeVisible();

  await dialog.locator('.search-clear-link').click();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await expect(dialog.locator('.omni-head')).toHaveText('最近录入');
  await expect(dialog.locator('.hit')).toHaveCount(5);
  await expect(dialog.locator('.omni-iconbtn')).toHaveCount(0);

  // 右侧清空入口仅在输入非空时出现。
  await field.fill('方程');
  await expect(dialog.locator('.omni-iconbtn')).toBeVisible();
  await dialog.locator('.omni-iconbtn').click();
  await expect(field).toHaveValue('');
  await expect(dialog.locator('.hit')).toHaveCount(5);
});

test('搜索失败显示错误与重试，不伪装成无结果', async ({ page }) => {
  const { state } = await install(page);
  state.fail = true;
  await page.goto('/');
  const dialog = await openSearch(page);
  await expect(dialog.locator('.search-state')).toBeVisible();
  await expect(dialog.locator('.search-state')).toContainText('搜索失败');
  await expect(dialog.locator('.search-state')).not.toContainText('没有找到相关错题');
  await expect(dialog.locator('.search-art')).toHaveCount(0);
  await expect(dialog.locator('.search-retry')).toHaveText('重试');

  state.fail = false;
  await dialog.locator('.search-retry').click();
  await expect(dialog.locator('.hit')).toHaveCount(5);

  // 关键词搜索失败后重试，应回到原关键词的结果。
  state.fail = true;
  await dialog.locator('input').fill('二次函数');
  await expect(dialog.locator('.search-state')).toBeVisible();
  state.fail = false;
  await dialog.locator('.search-retry').click();
  await expect(dialog.locator('.hit')).toHaveCount(1);
  await expect(dialog.locator('input')).toHaveValue('二次函数');
});

test('方向键选择、回车打开详情、查看全部结果传递关键词', async ({ page }) => {
  await install(page);
  await page.goto('/');
  const dialog = await openSearch(page);
  const field = dialog.locator('input');
  const options = dialog.locator('[role=option]');

  await field.press('ArrowDown');
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await field.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await field.press('ArrowUp');
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await field.press('ArrowUp');
  await expect(options.nth(4)).toHaveAttribute('aria-selected', 'true');
  await field.press('ArrowDown');
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');

  await field.press('Enter');
  await expect(page).toHaveURL(/notes\/n1/);
  await expect(dialog).toHaveCount(0);

  await page.goto('/');
  const dialog2 = await openSearch(page);
  await dialog2.locator('input').fill('因式分解');
  await expect(dialog2.locator('.hit')).toHaveCount(2);
  await dialog2.locator('.show-results').click();
  await expect(page).toHaveURL(/q=/);
  expect(decodeURIComponent(page.url())).toContain('q=因式分解');
  await expect(page.getByRole('searchbox')).toHaveValue('因式分解');
});

test('移动端搜索面板接近全屏，结果区独立滚动', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 470 });
  await install(page);
  await page.goto('/');
  const dialog = await openSearch(page);
  const panel = await dialog.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const results = el.querySelector('.omni-results') as HTMLElement;
    const footer = el.querySelector('.omni-foot')!.getBoundingClientRect();
    const field = el.querySelector('.omni-field')!.getBoundingClientRect();
    return {
      rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      fieldTop: Math.round(field.top),
      fieldH: Math.round(field.height),
      footerBottom: Math.round(footer.bottom),
      scrollable: results.scrollHeight > results.clientHeight,
      keys: getComputedStyle(el.querySelector('.omni-keys')!).display,
      overflowX: document.documentElement.scrollWidth > innerWidth,
    };
  });
  expect(panel.rect).toEqual([0, 0, 390, 470]);
  expect(panel.fieldTop).toBe(0);
  expect(panel.footerBottom).toBe(470);
  expect(panel.scrollable).toBe(true);
  expect(panel.keys).toBe('none');
  expect(panel.overflowX).toBe(false);

  const results = dialog.locator('.omni-results');
  await results.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(dialog.locator('.hit').last()).toBeVisible();
  await expect(dialog.locator('.show-results')).toBeVisible();
});
