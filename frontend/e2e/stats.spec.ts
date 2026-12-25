import { expect, test, type Page } from '@playwright/test';

const day = (offset: number) => new Date(Date.now() + 8 * 3600000 - offset * 86400000).toISOString().slice(0, 10);

const stats = {
  total: 23,
  mastered: 16,
  subjects: [
    { name: '数学', count: 8, mastered: 6 },
    { name: '英语', count: 5, mastered: 4 },
    { name: '物理', count: 4, mastered: 3 },
    { name: '化学', count: 3, mastered: 2 },
    { name: '语文', count: 2, mastered: 1 },
    { name: '地理', count: 1, mastered: 0 },
  ],
  causes: [
    { name: '概念理解', count: 8 },
    { name: '方法不当', count: 6 },
    { name: '审题疏忽', count: 4 },
    { name: '计算错误', count: 2 },
  ],
  tags: [
    { name: '一元二次方程', count: 4 },
    { name: '因式分解', count: 3 },
    { name: '函数图像', count: 2 },
  ],
  focus: { key: 'cause', value: '概念理解', count: 4 },
  roundLimit: 10,
};
const days = (n: number) => Array.from({ length: n }, (_, i) => ({ name: day(n - 1 - i), count: [0, 1, 0, 2, 3, 1, 4, 2, 5, 2][i % 10] }));

async function setup(page: Page, theme: 'light' | 'dark' = 'light', reduced = false) {
  let statsCalls = 0;
  const requests: URL[] = [];
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/me')
      return route.fulfill({ json: { id: 'demo', name: '林同学', lang: 'zh', theme } });
    if (url.pathname === '/api/notes')
      return route.fulfill({
        json: {
          total: 23,
          items: [],
          folders: [],
          drafts: [],
          today: day(0),
          overview: { total: 23, mastered: 16, addedToday: 0, subjects: [] },
        },
      });
    if (url.pathname === '/api/stats') {
      statsCalls++;
      requests.push(url);
      const wide = statsCalls > 1;
      return route.fulfill({
        json: {
          ...stats,
          total: wide ? 30 : 23,
          mastered: wide ? 21 : 16,
          days: days(wide ? 30 : 7),
        },
      });
    }
    return route.fulfill({ json: [] });
  });
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await page.goto('/#/stats?from=' + day(6) + '&to=' + day(0));
  await expect(page.locator('.stats')).toBeVisible();
  return requests;
}

test('统计页进入和切换范围都会播放入场，切换时保留页面', async ({ page }) => {
  await setup(page);
  await expect(page.locator('.metric strong')).toHaveText(['23', '16', '7', '70%'], { timeout: 5000 });
  expect(await page.locator('.stats').evaluate((el) => el.classList.contains('stats-enter'))).toBe(true);
  expect(await page.locator('.ring .graph').evaluate((el) => getComputedStyle(el).animationName)).toBe('wg-ring-sweep');
  expect(await page.locator('.mastery-track span').first().evaluate((el) => getComputedStyle(el).animationName)).toBe(
    'wg-fill',
  );
  await expect(page.locator('.stats')).not.toHaveClass(/stats-enter/, { timeout: 2500 });
  await page.locator('.stats-page').evaluate((el) => el.setAttribute('data-persist', '1'));
  await page.locator('.period-tabs .tab').nth(1).click();
  await expect(page.locator('.stats')).toHaveClass(/stats-enter/);
  await expect(page.locator('.metric strong')).toHaveText(['30', '21', '9', '70%'], { timeout: 5000 });
  expect(await page.locator('.stats-page').getAttribute('data-persist')).toBe('1');
  expect(
    await page.locator('.stats').evaluate((el) => getComputedStyle(el.querySelector('.metric')!).animationName),
  ).toBe('wg-fade-up');
  expect(await page.locator('.ring .graph').evaluate((el) => getComputedStyle(el).animationName)).toBe('wg-ring-sweep');
  await expect(page.locator('.stats')).not.toHaveClass(/stats-enter/, { timeout: 3000 });
});

test('点击侧栏学习统计默认显示近 30 天', async ({ page }) => {
  const requests = await setup(page);
  await expect(page.locator('.period-tabs .on')).toHaveText('近 7 天');
  await page.locator('.rail-link', { hasText: '学习统计' }).click();
  await expect(page.locator('.stats')).toHaveClass(/stats-enter/);
  await expect(page.locator('.period-tabs .on')).toHaveText('近 30 天');
  await expect(page.locator('.metric strong')).toHaveText(['30', '21', '9', '70%'], { timeout: 5000 });
  expect(requests[1].searchParams.get('from')).toBe(day(29));
  expect(requests[1].searchParams.get('to')).toBe(day(0));
});

test('刷新统计页会重新播放入场动画', async ({ page }) => {
  await setup(page);
  await expect(page.locator('.stats')).not.toHaveClass(/stats-enter/, { timeout: 3000 });
  await page.reload();
  await expect(page.locator('.stats')).toHaveClass(/stats-enter/);
  await expect(page.locator('.stats')).not.toHaveClass(/stats-enter/, { timeout: 3000 });
});

test('离开后返回或再次点击学习统计会重新播放入场动画', async ({ page }) => {
  await setup(page);
  await expect(page.locator('.stats')).not.toHaveClass(/stats-enter/, { timeout: 3000 });
  await page.locator('.rail-link', { hasText: '今天' }).click();
  await expect(page.locator('.stats')).toHaveCount(0);
  await page.locator('.rail-link', { hasText: '学习统计' }).click();
  await expect(page.locator('.stats')).toHaveClass(/stats-enter/);
  await expect(page.locator('.period-tabs .on')).toHaveText('近 30 天');
  await expect(page.locator('.stats')).not.toHaveClass(/stats-enter/, { timeout: 3000 });
  await page.locator('.rail-link', { hasText: '学习统计' }).click();
  await expect(page.locator('.stats')).toHaveClass(/stats-enter/);
});

test('统计页悬浮反馈：可点击卡片上浮，图例与圆环联动，不可点击卡片不动', async ({ page }) => {
  await setup(page);
  await expect(page.locator('.metric strong')).toHaveText(['23', '16', '7', '70%'], { timeout: 5000 });
  const saved = page.locator('.metric-saved');
  await saved.hover();
  await page.waitForTimeout(220);
  expect(await saved.evaluate((el) => getComputedStyle(el).transform)).toBe('matrix(1, 0, 0, 1, 0, -2)');
  const rate = page.locator('.metric-rate');
  await rate.hover();
  await page.waitForTimeout(220);
  expect(await rate.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  const legend = page.locator('.legend a').first();
  await legend.hover();
  await expect(legend).toHaveClass(/active/);
  await page.mouse.move(1000, 500);
  const ringBox = await page.locator('.ring .graph').boundingBox();
  if (ringBox) {
    await page.mouse.move(ringBox.x + ringBox.width / 2 + 12, ringBox.y + ringBox.height * 0.1);
    await page.waitForTimeout(250);
  }
  expect(await legend.evaluate((el) => el.classList.contains('active'))).toBe(true);
  await page.locator('.topic-row').first().hover();
  await page.waitForTimeout(220);
  expect(await page.locator('.topic-row').first().evaluate((el) => getComputedStyle(el.querySelector('.lucide')!).transform)).toBe(
    'matrix(1, 0, 0, 1, 3, 0)',
  );
});

test('减少动态效果时统计页直接显示最终数值，不播入场动画', async ({ page }) => {
  await setup(page, 'light', true);
  await expect(page.locator('.metric strong')).toHaveText(['23', '16', '7', '70%'], { timeout: 5000 });
  expect(
    await page.locator('.stats').evaluate((el) => getComputedStyle(el.querySelector('.metric')!).animationName),
  ).toBe('none');
  await page.locator('.period-tabs .tab').nth(1).click();
  await expect(page.locator('.metric strong')).toHaveText(['30', '21', '9', '70%'], { timeout: 5000 });
  await expect(page.locator('.stats')).not.toHaveClass(/stats-enter/);
});
