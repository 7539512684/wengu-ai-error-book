import { test, expect, type Page } from '@playwright/test';
import { blank } from '../src/model';

const records = Array.from({ length: 3 }, (_, i) => ({
  ...blank,
  id: 'note-' + i,
  version: 1,
  draft: false,
  subject: '数学',
  date: '2026-12-16',
  time: '08:45',
  createdAt: Date.UTC(2026, 11, 16),
  knowledgePoints: ['一元二次方程', '因式分解'],
  questionText: '第' + (i + 1) + '题，解方程 $x^2-4=0$。',
  wrongAnswerText: 'x = 2',
  answerText: 'x = ±2',
  analysis: '计算平方差。\n\n分别求两个根。',
  mistakeAnalysis: '遗漏负根。',
  errorType: '计算错误',
  masteryLevel: 0,
  originalImageUrl:
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><circle cx="25" cy="25" r="20" fill="red"/></svg>',
    ),
}));

async function fixture(
  page: Page,
  path = '/#/notebooks?subject=' + encodeURIComponent('数学'),
  notes = records,
) {
  const batches: string[][] = [];
  await page.route('**/api/**', (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.pathname === '/api/me')
      return route.fulfill({ json: { id: 'sample', name: '同学', theme: 'light', lang: 'zh' } });
    if (url.pathname === '/api/notes/batch' && request.method() === 'POST') {
      const ids = (request.postDataJSON() as { ids: string[] }).ids;
      batches.push(ids);
      return route.fulfill({
        json: { items: notes.filter((note) => ids.includes(note.id)) },
      });
    }
    if (url.pathname === '/api/notes') {
      const limit = Number(url.searchParams.get('limit') || notes.length),
        pageNumber = Number(url.searchParams.get('page') || 1);
      return route.fulfill({
        json: {
          today: notes[0].date,
          drafts: [],
          folders: [
            { name: '方程', count: notes.length, mastered: 0, id: 'folder-equation', revision: 1 },
          ],
          total: notes.length,
          items: notes.slice((pageNumber - 1) * limit, pageNumber * limit),
          reviewTotal: notes.length,
          overview: {
            total: notes.length,
            mastered: 0,
            addedToday: 0,
            subjects: [{ name: '数学', count: notes.length, mastered: 0, addedToday: 0 }],
          },
        },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(path);
  await expect(page.locator('.book-result')).toContainText('全部错题');
  return batches;
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('在错题本中勾选多道错题并生成打印预览', async ({ page }) => {
  await page.context().addInitScript(() => {
    window.print = () => {
      (window as Window & { __printCalled?: boolean }).__printCalled = true;
    };
  });
  const batches = await fixture(page);
  await button(page, '导出 PDF').click();
  await expect(page.locator('.studio-batch')).toContainText('已选 0 道');
  await page.locator('.studio-row').first().click();
  await page.locator('.studio-row').nth(1).click();
  await expect(page.locator('.studio-batch')).toContainText('已选 2 道');
  await button(page, '导出 PDF').click();

  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText('导出错题 PDF');
  await expect(dialog.locator('.export-item')).toHaveCount(2);
  await expect(dialog.locator('.export-item').first()).toContainText('第1题');
  await expect(dialog.locator('.export-item').first()).toContainText('我的答案');
  await expect(dialog.locator('.export-item').first().locator('.katex')).toHaveCount(1);
  expect(batches).toEqual([['note-0', 'note-1']]);

  await dialog.getByLabel('解析').uncheck();
  await expect(dialog.locator('.export-block', { hasText: '解析' })).toHaveCount(0);
  await dialog.getByLabel('答案与错因').uncheck();
  await expect(dialog.locator('.export-block')).toHaveCount(0);
  await dialog.getByLabel('原题图片').uncheck();
  await expect(dialog.locator('.export-image')).toHaveCount(0);

  // Playwright's route interception stalls network requests made by the print
  // popup. No API calls are needed after the preview has loaded, so stop
  // intercepting before opening the popup.
  await page.unroute('**/api/**');
  const popupPromise = page.waitForEvent('popup');
  await button(page, '打印 / 保存为 PDF').click();
  const popup = await popupPromise;
  await popup.waitForFunction(() => (window as Window & { __printCalled?: boolean }).__printCalled);
  await expect(popup.locator('.export-sheet .export-item')).toHaveCount(2);
  await expect(popup.locator('.export-sheet')).toContainText('第1题');
  await expect(popup.locator('.export-sheet .katex')).toHaveCount(2);
  await expect(popup.locator('.export-item-head').first()).toHaveCSS('display', 'flex');
  await popup.close();

  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await button(page, '导出 PDF').click();
  await expect(page.locator('.studio-batch')).toContainText('已选 0 道');
});

test('全部错题列表（未选择具体错题本）不提供导出', async ({ page }) => {
  await fixture(page, '/#/notebooks');
  await expect(button(page, '导出 PDF')).toHaveCount(0);
});

test('取消导出后清空已选错题', async ({ page }) => {
  await fixture(page);
  await button(page, '导出 PDF').click();
  await page.locator('.studio-row').first().click();
  await page.locator('.studio-row').nth(1).click();
  await expect(page.locator('.studio-batch')).toContainText('已选 2 道');
  await button(page, '导出 PDF').click();

  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText('导出错题 PDF');
  await expect(dialog.locator('.export-item')).toHaveCount(2);
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await button(page, '导出 PDF').click();
  await expect(page.locator('.studio-batch')).toContainText('已选 0 道');
});

test('分页时可持续勾选跨页错题', async ({ page }) => {
  const many = Array.from({ length: 11 }, (_, i) => ({
    ...records[0],
    id: 'page-' + i,
    questionText: '第' + (i + 1) + '题，解方程 $x^2-4=0$。',
  }));
  const batches = await fixture(
    page,
    '/#/notebooks?subject=' + encodeURIComponent('数学'),
    many,
  );
  await button(page, '导出 PDF').click();
  await page.locator('.studio-row').first().click();
  await page.locator('.page-buttons').getByRole('button', { name: '2', exact: true }).click();
  await expect(page.locator('.studio-row')).toHaveCount(2);
  await page.locator('.studio-row').first().click();
  await expect(page.locator('.studio-batch')).toContainText('已选 2 道');
  await button(page, '导出 PDF').click();

  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('.export-item')).toHaveCount(2);
  expect(batches).toEqual([['page-0', 'page-9']]);
});
