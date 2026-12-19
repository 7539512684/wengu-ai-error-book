import { test, expect, type Page } from '@playwright/test';
import { blank } from '../src/model';

// Local HTTP fixtures keep marking, deletion prompts and transient answers off real accounts.
async function fixture(page: Page, learned = false) {
  const records = Array.from({ length: 8 }, (_, i) => ({
    ...blank,
    id: String(i + 1),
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
    masteryLevel: learned ? 2 : 0,
    originalImageUrl:
      'data:image/svg+xml,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><circle cx="25" cy="25" r="20" fill="red"/></svg>',
      ),
  }));
  const changes: unknown[] = [];
  await page.route('**/api/**', (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      q = url.searchParams;
    if (url.pathname === '/api/me')
      return route.fulfill({ json: { id: 'sample', name: '同学', theme: 'light', lang: 'zh' } });
    if (url.pathname === '/api/notes') {
      const status = q.get('status');
      const filtered = records.filter((n) => !status || (status === 'mastered') === (n.masteryLevel === 2));
      const mastered = records.filter((n) => n.masteryLevel === 2).length;
      const n = Number(q.get('limit')),
        start = (Number(q.get('page') || 1) - 1) * n;
      return route.fulfill({
        json: {
          today: records[0].date,
          drafts: [],
          total: filtered.length,
          items: filtered.slice(start, start + n),
          reviewTotal: filtered.filter((n) => n.masteryLevel !== 2).length,
          overview: {
            total: 8,
            mastered,
            addedToday: 0,
            subjects: [{ name: '数学', count: 8, mastered, addedToday: 0 }],
          },
        },
      });
    }
    const note = records.find((n) => url.pathname === '/api/notes/' + n.id);
    if (note && request.method() === 'PATCH') {
      const patch = request.postDataJSON();
      changes.push(patch);
      note.masteryLevel = patch.masteryLevel;
      note.version += 1;
    }
    return note ? route.fulfill({ json: note }) : route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/#/notebooks?subject=' + encodeURIComponent('数学') + '&order=oldest');
  await expect(page.locator('.book-result')).toContainText('数学错题本');
  return changes;
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('选科后的主导航仍有胶囊，移出淡出，点击回到全部错题', async ({ page }) => {
  await fixture(page);
  const row = page.locator('.rail-row').nth(1);
  await expect(row).toHaveClass(/current/);
  await expect(page.locator('.rail-upload')).toHaveCSS('border-radius', '24px');
  await expect(page.locator('.rail-add:not(.rail-upload)')).toHaveCSS('border-radius', '24px');
  const ink = page.locator('.rail-ink');
  await page.locator('.rail-row').first().hover();
  await expect(ink).toHaveCSS('opacity', '1');
  await row.hover();
  await expect(page.locator('.rail-flyout')).toHaveAccessibleName(/错题本/);
  await expect
    .poll(async () => Math.abs((await row.boundingBox())!.y - (await ink.boundingBox())!.y))
    .toBeLessThan(1);
  await page.mouse.move(0, 0);
  await expect(ink).toHaveCSS('opacity', '0');
  await expect(page.locator('.rail-flyout')).toHaveCount(0);
  await row.locator('a').click();
  await expect(page.locator('.book-result')).toContainText('全部错题');
});

test('按当前排序跨页切换题目，保留视图和页码，标记后刷新学科掌握率', async ({ page }) => {
  const changes = await fixture(page);
  await button(page, '卡片视图').click();
  await page.locator('.note-cards .item').last().click();
  const count = page.locator('.question-position small');
  await expect(count).toHaveText('06 / 08');
  await button(page, '下一题').click();
  await expect(count).toHaveText('07 / 08');
  await expect(page.locator('.task-question')).toContainText('第7题');
  await page.keyboard.press('ArrowLeft');
  await expect(count).toHaveText('06 / 08');
  await page.keyboard.press('ArrowRight');
  await expect(count).toHaveText('07 / 08');
  await button(page, '标为已掌握').click();
  await expect(page.locator('.sheet-status')).toHaveText('已掌握');
  await button(page, '返回').click();
  await expect(page).toHaveURL(/order=oldest&page=2$/);
  await expect(page.locator('.note-cards .item')).toHaveCount(2);
  await expect(page.locator('.book-result')).toContainText('13%');
  expect(changes).toEqual([{ version: 1, masteryLevel: 2 }]);
});

test('重答隐藏解析，作答和对照不覆盖错误答案，原图和解题步骤可展开收起', async ({ page }) => {
  const changes = await fixture(page, true);
  await button(page, '再练一次')
    .or(page.getByRole('link', { name: '再练一次' }))
    .click();
  const input = page.locator('.answer-field textarea');
  await expect(input).toBeVisible();
  await expect(page.locator('.sheet-answer,.solution-steps,.sheet-photo img')).toHaveCount(0);
  await input.fill('我算出两个根。');
  await input.press('ArrowLeft');
  await expect(input).toHaveValue('我算出两个根。');
  await button(page, '对照答案').click();
  await expect(page.locator('.my-response')).toContainText('我算出两个根。');
  await expect(page.locator('.sheet-wrong')).toContainText('x = 2');
  await expect(page.locator('.sheet-answer')).toContainText('x = ±2');
  await expect(page.locator('.solution-steps li')).toHaveCount(2);
  await expect(page.locator('.task-question .katex')).toBeVisible();
  await button(page, '正确解题思路').click();
  await expect(page.locator('#note-steps')).toHaveAttribute('inert', '');
  await button(page, '正确解题思路').click();
  await expect(page.locator('.solution-steps')).toBeVisible();
  await button(page, '查看原图').click();
  await expect(page.locator('dialog[open] img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(changes).toEqual([]);
});

test('待复习列表最后一行标为掌握后，下一题不会跳过原本在第二页的题目', async ({ page }) => {
  await fixture(page);
  await page.locator('.status-options').getByRole('button', { name: '待复习' }).click();
  await expect(page).toHaveURL(/status=review/);
  await page.locator('.item').last().click();
  await expect(page.locator('.question-position small')).toHaveText('06 / 08');
  await button(page, '标为已掌握').click();
  await expect(page.locator('.sheet-status')).toHaveText('已掌握');
  await button(page, '下一题').click();
  await expect(page.locator('.task-question')).toContainText('第7题');
  await expect(page.locator('.question-position small')).toHaveText('06 / 07');
  await button(page, '上一题').click();
  await expect(page.locator('.task-question')).toContainText('第5题');
});
