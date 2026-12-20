import { expect, test, type Page } from '@playwright/test';
import { blank } from '../src/model';

async function install(page: Page) {
  const notes = Array.from({ length: 27 }, (_, i) => ({
    ...blank,
    id: 'n' + i,
    subject: i === 0 ? '数学' : '物理',
    knowledgePoints: [i ? '骑行的平均速率' : '不放回抽样'],
    questionText: i ? '物理题 ' + i + '。' : '数学题，' + '3 个红球和 2 个白球。'.repeat(15),
    date: '2026-12-16',
    time: '11:13',
    masteryLevel: 0,
    version: 1,
    draft: false,
  }));
  const first = notes[0];
  const seen: string[] = [];
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(4);
    seen.push(path + url.search);
    if (path === '/me')
      return route.fulfill({
        json: { id: 'fixture', name: '林同学', lang: 'zh', theme: 'light', configured: false },
      });
    if (path === '/notes') {
      const size = Number(url.searchParams.get('limit')),
        offset = (Number(url.searchParams.get('page') || 1) - 1) * size;
      return route.fulfill({
        json: {
          drafts: [],
          items: notes.slice(offset, offset + size),
          today: first.date,
          total: notes.length,
          overview: {
            total: notes.length,
            mastered: 0,
            addedToday: 1,
            subjects: [
              { name: '物理', count: 26 },
              { name: '数学', count: 1 },
            ],
          },
          reviewPreview: { ...first, noteId: first.id, round: 'active', finished: 2, total: 10 },
        },
      });
    }
    if (path.endsWith('/messages')) return route.fulfill({ json: [] });
    if (path.startsWith('/notes/')) return route.fulfill({ json: notes.find((n) => n.id === path.slice(7)) });
    if (path === '/reviews/today') return route.fulfill({ json: { id: 'exercise' } });
    if (path === '/reviews/exercise')
      return route.fulfill({
        json: { id: 'exercise', items: [{ noteId: 'n1', subject: '物理' }], current: notes[1] },
      });
    return route.abort();
  });
  await page.goto('/');
  await expect(page.locator('.question-excerpt')).toContainText('3 个红球');
  return seen;
}

test('桌面端切题只更新文字，小温插画保留，复习与当前题关联', async ({ page }) => {
  const seen = await install(page);
  await expect(page.locator('.review-mascot')).toBeVisible();
  const pager = page.locator('.question-pager b');
  const start = page.locator('.review-action');
  const before = await start.boundingBox();
  await page.keyboard.press('ArrowRight');
  await expect(pager).toHaveText('02');
  await expect(page.locator('.question-excerpt')).toHaveText('物理题 1。');
  await expect(page.locator('.review-point')).toHaveText('骑行的平均速率');
  expect((await start.boundingBox())!.y).toBeCloseTo(before!.y, 0);
  await expect(start).toHaveText('继续复习');
  await page.locator('.tutor-button').click();
  await expect(page.locator('#chat .chat-context')).toContainText('物理题 1。');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowLeft');
  await expect(pager).toHaveText('01');
  await page.locator('.question-pager button').last().click();
  expect(seen.some((path) => path.startsWith('/reviews'))).toBe(false);
  expect(seen.filter((path) => path.includes('status=review'))).toHaveLength(1);
  await start.click();
  await expect(page).toHaveURL(/review\/exercise/);
  expect(seen).toContain('/reviews/today?first=n1');
});

test('右侧栏跟随当前题，暂存的问题不会带到下一题', async ({ page }) => {
  await install(page);
  await page.locator('.tutor-button').click();
  const input = page.locator('#chat textarea');
  await input.fill('这一步怎么来的？');
  await page.locator('.question-pager button').last().click();
  await expect(page.locator('#chat .chat-context')).toContainText('物理题 1。');
  await expect(input).toHaveValue('');
  await page.locator('.question-pager button').first().click();
  await expect(input).toHaveValue('这一步怎么来的？');
});

test('连续跨页浏览与全局搜索互不干扰', async ({ page }) => {
  const seen = await install(page);
  const pager = page.locator('.question-pager b');
  for (let i = 1; i <= 26; i++) {
    await page.keyboard.press('ArrowRight');
    await expect(pager).toHaveText(String(i + 1).padStart(2, '0'));
  }
  await expect(page.locator('.question-pager button').last()).toBeDisabled();
  expect(seen.filter((path) => path.includes('status=review'))).toHaveLength(2);
  await page.keyboard.press('Control+k');
  await expect(page.locator('.omni input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.omni')).toHaveCount(0);
  await page.locator('.question-pager button').first().click();
  await expect(pager).toHaveText('26');
  await page.reload();
  await expect(page.locator('.question-pager b')).toHaveText('01');
});

test('桌面窄窗、折叠、宽屏没有横向滚动，折叠后仍可切题', async ({ page }) => {
  await install(page);
  for (const width of [1024, 1140, 1280, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  }
  await page.locator('.fold').click();
  await expect(page.locator('.rail')).toHaveCSS('width', '72px');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.review-point')).toHaveText('骑行的平均速率');
});
