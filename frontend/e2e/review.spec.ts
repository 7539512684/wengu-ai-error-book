import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { blank, type Note, type Round } from '../src/model';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
const expectFit = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
};

test('筛选范围内练习、自评、续练、报告、再练与历史记录', async ({ page }) => {
  const email = process.env.WENGU_TEST_EMAIL,
    password = process.env.WENGU_TEST_PASSWORD;
  if (!email || !password) throw Error('请为独立测试账号配置本地测试环境。');
  await page.goto('/');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(password);
  await button(page, '登录').click();
  await page.locator('.today-review').waitFor();
  const key = '复习测试-' + randomUUID(),
    created: string[] = [];
  const request = async (path: string, method = 'GET', data?: unknown) => {
    const response = await page.request.fetch('/api' + path, { method, headers: { 'X-Wengu': '1' }, data });
    expect(response.ok(), method + ' ' + path + ' returned ' + response.status()).toBe(true);
    return method === 'DELETE' ? null : response.json();
  };
  const baseline = await request('/notes');
  try {
    for (let i = 0; i < 3; i++) {
      const note: Note = await request('/notes', 'POST', {
        ...blank,
        subject: '数学',
        questionText: '练习 ' + (i + 1) + '，解 $x^2-4=0$',
        answerText: '解为 $x=2$ 或 $x=-2$',
        analysis: '利用平方差公式。\n\n分别令两个因式为零。',
        knowledgePoints: [key],
        userNotes: key,
      });
      created.push(note.id);
    }
    const filter = new URLSearchParams({ tag: key, subject: '数学' });
    await page.goto('/#/notebooks?' + filter);
    await expect(page.locator('a.item')).toHaveCount(3);
    await button(page, '专项复习').click();
    await expect(page.locator('#practice-answer')).toBeVisible();
    const url = page.url();
    const scope = (await request('/reviews/' + url.split('/review/')[1].split('?')[0])) as Round;
    expect(scope.items.map((i) => i.noteId).sort()).toEqual([...created].sort());
    await expect(page.locator('.answer-box,.solution-steps,.grade-actions')).toHaveCount(0);
    await page.locator('#practice-answer').fill('$x=2$');
    await expect(page.locator('.formula-preview .katex')).toBeVisible();
    await page.locator('.practice-head a').click();
    await page.locator('.confirm-dialog .secondary').click();
    await expect(page.locator('#practice-answer')).toHaveValue('$x=2$');
    await button(page, '查看答案').click();
    await expect(page.locator('.answer-box .katex')).toHaveCount(2);
    await expect(page.locator('.solution-steps li')).toHaveCount(2);
    await button(page, '基本掌握').click();
    await expect(page.locator('.practice-head')).toContainText('1 / 3');
    await page.reload();
    await expect(page.locator('#practice-answer')).toHaveValue('');
    await page.goto('/');
    await expect(page.locator('.round-progress')).toContainText('1 / 3');
    await expect(page.locator('.question-excerpt .katex')).toBeVisible();
    await expect(page.locator('.review-point')).toHaveText(key);
    await button(page, '继续复习').click();
    await expect(page.locator('.practice-head')).toContainText('1 / 3');
    expect(page.url().split('?')[0]).toBe(url.split('?')[0]);
    await page.locator('.practice-head a').click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.round-progress')).toContainText('1 / 3');
    await page.goto('/#/stats');
    await expect(page.locator('.resume-review')).toHaveCount(0);
    await page.goto('/#/');
    await button(page, '继续复习').click();
    await page.setViewportSize({ width: 360, height: 747 });
    await button(page, '查看答案').click();
    await expectFit(page);
    await button(page, '完全掌握').click();
    await expect(page.locator('.practice-head')).toContainText('2 / 3');
    await button(page, '查看答案').click();
    await button(page, '仍不会').click();
    await expect(page.locator('.result-cards strong')).toHaveText(['3', '1', '1', '1']);
    await expect(page.locator('.review-row')).toHaveCount(3);
    await expect(page.locator('.review-row .katex').first()).toBeVisible();
    await expectFit(page);
    await page.locator('.review-row').first().click();
    await expect(page.locator('.question-sheet header')).toContainText('复习次数 · 1');
    await button(page, '返回').click();
    await button(page, '再练未掌握的题').click();
    await expect(page.locator('.practice-head')).toContainText('0 / 2');
    for (let i = 0; i < 2; i++) {
      await button(page, '查看答案').click();
      await button(page, '完全掌握').click();
      await expect(page.locator('.practice-head')).toContainText(i + 1 + ' / 2');
    }
    await expect(page.locator('.success-text')).toBeVisible();
    await expect(page.locator('.review-start')).toHaveCount(0);
    const all = await request('/notes?' + filter);
    expect(all.reviewTotal).toBe(0);
    expect(all.items.every((n: Note) => n.masteryLevel === 2)).toBe(true);
    await page.goto('/#/notebooks?' + filter);
    await expect(page.locator('a.item')).toHaveCount(3);
    await expect(page.locator('.book-result .review-start')).toHaveCount(0);
  } finally {
    for (const id of created) {
      const note = await request('/notes/' + id);
      if (note.userNotes === key) await request('/notes/' + id + '?version=' + note.version, 'DELETE');
    }
    const after = await request('/notes');
    expect(after.total).toBe(baseline.total);
    expect(after.overview.mastered).toBe(baseline.overview.mastered);
  }
});
