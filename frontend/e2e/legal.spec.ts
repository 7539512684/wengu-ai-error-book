import { test, expect, type Page } from '@playwright/test';

// 用户协议 / 隐私政策是公开的文档阅读页：统一 mock 未登录状态，不触碰真实账号与学习数据。
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/me') return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: {} });
  });
});

async function openLegal(page: Page, name: 'terms' | 'privacy') {
  await page.goto('/#/' + name);
  await expect(page.locator('.legal-article')).toBeVisible();
}

async function noOverflow(page: Page) {
  const sizes = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(sizes.scrollWidth).toBe(sizes.innerWidth);
}

test('用户协议统一到登录页的纸张阅读体系，旧校园背景与卡片已移除', async ({ page }) => {
  // 先记录登录页主标题字体，协议页必须复用同一套宋体
  await page.goto('/#/login');
  await expect(page.locator('.login.auth-page')).toBeVisible();
  const loginFont = await page.locator('.account-heading h1').evaluate((el) => getComputedStyle(el).fontFamily);
  const loginMainBg = await page.locator('.auth-main').evaluate((el) => getComputedStyle(el).backgroundColor);

  await openLegal(page, 'terms');
  const root = page.locator('.legal-page');

  // 暖米白纸面与登录页一致，没有照片、半透明卡片或毛玻璃
  await expect(root).toHaveCSS('background-color', 'rgb(248, 247, 242)');
  await expect(root).toHaveCSS('background-image', 'none');
  expect(loginMainBg).toBe('rgb(248, 247, 242)');
  await expect(page.locator('.login-visual, .login-photo, .legal-card, .legal-wrap')).toHaveCount(0);
  const blurred = await page.evaluate(
    () =>
      [...document.querySelectorAll('.legal-page *')].filter((el) => {
        const style = getComputedStyle(el);
        return (style.backdropFilter && style.backdropFilter !== 'none') || (style as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter;
      }).length,
  );
  expect(blurred).toBe(0);
  const photoBg = await page.evaluate(() =>
    [...document.querySelectorAll('.legal-page, .legal-page *')].filter((el) =>
      getComputedStyle(el).backgroundImage.includes('tianyi'),
    ).length,
  );
  expect(photoBg).toBe(0);

  // 顶部品牌导航：正式小温 Logo + 温故 + 返回登录
  const top = page.locator('.legal-top');
  await expect(top).toBeVisible();
  expect((await page.locator('.legal-top-inner').boundingBox())!.height).toBe(76);
  await expect(top).toHaveCSS('border-bottom-color', 'rgb(232, 230, 222)');
  const logo = page.locator('.legal-logo');
  await expect(logo).toHaveAttribute('src', /logo[^/]*\.webp$/);
  expect((await logo.boundingBox())!.width).toBe(40);
  expect(await logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.locator('.legal-wordmark')).toHaveText('温故');
  await expect(page.locator('.legal-wordmark')).toHaveCSS('font-size', '22px');
  await expect(page.locator('.legal-wordmark')).toHaveCSS('font-weight', '600');
  await expect(page.locator('.legal-wordmark')).toHaveCSS('color', 'rgb(27, 27, 25)');
  const topBack = top.getByRole('link', { name: '返回登录' });
  await expect(topBack).toBeVisible();
  await expect(topBack).toHaveAttribute('href', /#\/login$/);
  await expect(topBack).toHaveCSS('color', 'rgb(81, 81, 76)');
  await expect(topBack).toHaveCSS('font-size', '14.5px');

  // 主标题：宋体、38–40px、墨色；划线在「协议」下方且位于文字下层
  const title = page.locator('.legal-title');
  await expect(title).toHaveText('用户协议');
  expect(await title.evaluate((el) => getComputedStyle(el).fontFamily)).toBe(loginFont);
  await expect(title).toHaveCSS('font-family', /"Noto Serif SC"/);
  await expect(title).toHaveCSS('font-size', '40px');
  await expect(title).toHaveCSS('font-weight', '500');
  await expect(title).toHaveCSS('color', 'rgb(27, 27, 25)');
  await expect(title).toHaveCSS('line-height', '56px');
  await expect(page.locator('.legal-mark-text')).toHaveText('协议');
  await expect(page.locator('.legal-marker path')).toHaveAttribute('fill', '#BCE6E1');
  expect(await page.locator('.legal-marker').evaluate((el) => getComputedStyle(el).zIndex)).toBe('0');
  expect(await page.locator('.legal-mark-text').evaluate((el) => getComputedStyle(el).zIndex)).toBe('1');
  expect((await page.locator('.legal-marker').boundingBox())!.height).toBeGreaterThan(10);

  // 最近更新时间保留真实文案，距主标题 10–12px
  const updated = page.locator('.legal-updated');
  await expect(updated).toHaveText('最近更新：2026 年 12 月');
  await expect(updated).toHaveCSS('font-size', '14px');
  await expect(updated).toHaveCSS('color', 'rgb(112, 112, 106)');
  const titleBox = (await title.boundingBox())!;
  const updatedBox = (await updated.boundingBox())!;
  const gap = updatedBox.y - (titleBox.y + titleBox.height);
  expect(gap).toBeGreaterThanOrEqual(9);
  expect(gap).toBeLessThanOrEqual(13);

  // 右侧小温插画：reading、96px、透明底无装饰、无持续动画
  const mascot = page.locator('.legal-mascot');
  await expect(mascot).toHaveAttribute('src', /reading[^/]*\.webp$/);
  await expect(mascot).toHaveAttribute('alt', '');
  await expect(mascot).toHaveCSS('animation-name', 'none');
  expect((await mascot.boundingBox())!.width).toBe(96);
  expect(await mascot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  const article = (await page.locator('.legal-article').boundingBox())!;
  expect(article.width).toBe(760);
  const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
  expect(Math.abs(article.x + article.width / 2 - viewportWidth / 2)).toBeLessThan(1.5);
  const mascotBox = (await mascot.boundingBox())!;
  expect(mascotBox.x + mascotBox.width).toBeLessThanOrEqual(article.x + article.width + 1);

  // 正文：内容与顺序保持，章节靠留白区分，无卡片、无横线
  const sections = page.locator('.legal-body section');
  await expect(sections).toHaveCount(5);
  await expect(sections.first().locator('h2')).toHaveText('一、服务说明');
  await expect(sections.first().locator('p')).toContainText('温故错题本面向学生，提供错题录入、拍照识别、AI 解析与复习管理功能。');
  await expect(sections.last().locator('h2')).toHaveText('五、服务变更');
  await expect(sections.last().locator('p')).toHaveText('功能可能随版本迭代调整，涉及重要权益的变更会在页面显著位置提示。');
  await expect(sections.first().locator('h2')).toHaveCSS('font-size', '18px');
  await expect(sections.first().locator('h2')).toHaveCSS('font-weight', '600');
  await expect(sections.first().locator('h2')).toHaveCSS('color', 'rgb(27, 27, 25)');
  await expect(sections.first().locator('p')).toHaveCSS('font-size', '16px');
  await expect(sections.first().locator('p')).toHaveCSS('line-height', '30.4px');
  await expect(sections.first().locator('p')).toHaveCSS('color', 'rgb(66, 66, 62)');
  await expect(sections.first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(sections.nth(1)).toHaveCSS('border-top-width', '0px');
  const firstSection = (await sections.nth(0).boundingBox())!;
  const secondSection = (await sections.nth(1).boundingBox())!;
  const sectionGap = secondSection.y - (firstSection.y + firstSection.height);
  expect(sectionGap).toBeGreaterThanOrEqual(28);
  expect(sectionGap).toBeLessThanOrEqual(32);

  // 底部导航：只保留“查看隐私政策”，返回入口统一放在顶部，同一屏不出现两个“返回登录”
  const footNav = page.locator('.legal-foot-nav');
  await expect(footNav.getByRole('link')).toHaveCount(1);
  await expect(footNav.getByRole('link', { name: '返回登录' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '返回登录' })).toHaveCount(1);
  const next = footNav.getByRole('link', { name: '查看隐私政策' });
  await expect(next).toHaveAttribute('href', /#\/privacy$/);
  await expect(next).toHaveCSS('font-size', '14.5px');
  const navBox = (await footNav.boundingBox())!;
  const lastSection = (await sections.last().boundingBox())!;
  expect(navBox.y - (lastSection.y + lastSection.height)).toBeGreaterThanOrEqual(40);
  expect(navBox.y - (lastSection.y + lastSection.height)).toBeLessThanOrEqual(52);

  // 学校署名：沿用登录页校徽与文字，位于正常文档流
  const school = page.locator('.legal-school');
  await expect(school).toContainText('山东师范大学计算机与人工智能学院');
  await expect(school).toHaveCSS('position', 'static');
  await expect(school).toHaveCSS('font-size', '12.5px');
  await expect(school.locator('img')).toHaveAttribute('src', /sdnu-logo/);
  expect((await school.locator('img').boundingBox())!.width).toBe(18);

  await noOverflow(page);
});

test('隐私政策使用同一套布局，并保留原有正文与更新时间', async ({ page }) => {
  await openLegal(page, 'privacy');
  await expect(page.locator('.legal-title')).toHaveText('隐私政策');
  await expect(page.locator('.legal-mark-text')).toHaveText('隐私');
  await expect(page.locator('.legal-updated')).toHaveText('最近更新：2026 年 12 月');
  await expect(page.locator('.legal-mascot')).toHaveAttribute('src', /holding-book[^/]*\.webp$/);
  expect((await page.locator('.legal-mascot').boundingBox())!.width).toBe(96);
  await expect(page.locator('.login-visual, .login-photo, .legal-card, .legal-wrap')).toHaveCount(0);
  await expect(page.locator('.legal-page')).toHaveCSS('background-color', 'rgb(248, 247, 242)');

  const sections = page.locator('.legal-body section');
  await expect(sections).toHaveCount(5);
  await expect(sections.first().locator('h2')).toHaveText('一、我们收集的信息');
  await expect(sections.nth(2).locator('h2')).toHaveText('三、AI 解析说明');
  await expect(sections.last().locator('h2')).toHaveText('五、你的权利');
  await expect(sections.last().locator('p')).toHaveText(
    '你可以随时在个人管理中修改或删除错题，也可以联系管理员注销账号并清除相关数据。',
  );

  const next = page.locator('.legal-foot-nav').getByRole('link', { name: '查看用户协议' });
  await expect(next).toHaveAttribute('href', /#\/terms$/);
  await expect(page.locator('.legal-foot-nav').getByRole('link')).toHaveCount(1);
  await noOverflow(page);
});

test('两份协议可互相跳转并回到顶部，直接访问与刷新均正常，返回登录可用', async ({ page }) => {
  await openLegal(page, 'terms');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);

  await page.locator('.legal-foot-nav').getByRole('link', { name: '查看隐私政策' }).click();
  await expect(page.locator('.legal-title')).toHaveText('隐私政策');
  await expect(page).toHaveURL(/#\/privacy$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await page.locator('.legal-foot-nav').getByRole('link', { name: '查看用户协议' }).click();
  await expect(page.locator('.legal-title')).toHaveText('用户协议');
  await expect(page).toHaveURL(/#\/terms$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  // 刷新后仍是同一份文档
  await page.reload();
  await expect(page.locator('.legal-title')).toHaveText('用户协议');
  await expect(page.locator('.legal-body section')).toHaveCount(5);

  // 直接访问 /privacy 同样可展示
  await openLegal(page, 'privacy');
  await expect(page.locator('.legal-title')).toHaveText('隐私政策');

  // 返回登录只在顶部出现一次，读到底部也不会再出现第二个入口
  await page.locator('.legal-top').getByRole('link', { name: '返回登录' }).click();
  await expect(page.locator('.login.auth-page')).toBeVisible();
  await openLegal(page, 'terms');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.legal-foot-nav').getByRole('link', { name: '返回登录' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '返回登录' })).toHaveCount(1);
});

test('已登录用户直接打开协议页，顶部返回入口指向首页而不是登录页', async ({ page }) => {
  // 后注册的 route 优先级更高：本次覆盖 beforeEach 里的 401，模拟已登录
  await page.route('**/api/me', (route) =>
    route.fulfill({ json: { id: 'fixture', name: '林同学', lang: 'zh', theme: 'light', configured: false } }),
  );
  await openLegal(page, 'terms');
  const top = page.locator('.legal-top');
  const backHome = top.getByRole('link', { name: '返回首页' });
  await expect(backHome).toHaveAttribute('href', /#\/$/);
  await expect(top.getByRole('link', { name: '返回登录' })).toHaveCount(0);
  // 品牌 logo 与返回入口一致，避免先跳到 /login 再被守卫送回首页
  await expect(page.locator('.legal-brand')).toHaveAttribute('href', /#\/$/);
  await expect(page.locator('.legal-foot-nav').getByRole('link', { name: '返回登录' })).toHaveCount(0);
  await backHome.click();
  await expect(page).toHaveURL(/#\/$/);
});

test('登录、注册、找回密码页面不受影响', async ({ page }) => {
  await page.goto('/#/login');
  await expect(page.locator('.login.auth-page')).toBeVisible();
  await expect(page.locator('.login-visual')).toHaveCount(0);
  await expect(page.locator('.auth-showcase')).toHaveCSS('background-color', 'rgb(241, 240, 232)');
  await expect(page.locator('.auth-main')).toHaveCSS('background-color', 'rgb(248, 247, 242)');
  await expect(page.locator('.login-showcase__illustration')).toBeVisible();
  await noOverflow(page);

  // 登录页的协议入口仍进入同一套协议页
  await page.getByRole('link', { name: '《用户协议》' }).click();
  await expect(page.locator('.legal-title')).toHaveText('用户协议');
  await page.locator('.legal-top').getByRole('link', { name: '返回登录' }).click();
  await expect(page.locator('.login.auth-page')).toBeVisible();

  for (const name of ['register', 'recover']) {
    await page.goto('/#/' + name);
    await expect(page.locator('.login.auth-page')).toBeVisible();
    await expect(page.locator('.auth-submit')).toBeVisible();
    await expect(page.locator('.auth-submit')).toHaveCSS('background-color', 'rgb(27, 27, 26)');
    await noOverflow(page);
  }
});

test('移动端与窄屏保持可读：无溢出、插画按宽度缩放或隐藏、链接可点', async ({ page }) => {
  // 390：常规手机
  await page.setViewportSize({ width: 390, height: 844 });
  await openLegal(page, 'terms');
  await noOverflow(page);
  expect((await page.locator('.legal-top-inner').boundingBox())!.height).toBe(62);
  expect((await page.locator('.legal-logo').boundingBox())!.width).toBe(32);
  await expect(page.locator('.legal-wordmark')).toHaveCSS('font-size', '18px');
  await expect(page.locator('.legal-title')).toHaveCSS('font-size', '32px');
  expect((await page.locator('.legal-mascot').boundingBox())!.width).toBe(68);
  await expect(page.locator('.legal-body h2').first()).toHaveCSS('font-size', '17px');
  await expect(page.locator('.legal-body p').first()).toHaveCSS('font-size', '16px');
  await expect(page.locator('.legal-body p').first()).toHaveCSS('line-height', '29.6px');
  const article = (await page.locator('.legal-article').boundingBox())!;
  expect(article.x).toBe(20);
  expect(article.width).toBe(350);
  const titleBox = (await page.locator('.legal-title').boundingBox())!;
  expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(390 - 20);
  // 标题与插画不重叠
  const mascotBox = (await page.locator('.legal-mascot').boundingBox())!;
  expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(mascotBox.x);
  // 底部链接在视口内且可点击
  const footNext = page.locator('.legal-foot-nav').getByRole('link', { name: '查看隐私政策' });
  await footNext.scrollIntoViewIfNeeded();
  const nextBox = (await footNext.boundingBox())!;
  expect(nextBox.x + nextBox.width).toBeLessThanOrEqual(390 - 19);
  await footNext.click();
  await expect(page.locator('.legal-title')).toHaveText('隐私政策');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  // 375：保留 64px 插画
  await page.setViewportSize({ width: 375, height: 812 });
  await openLegal(page, 'privacy');
  await noOverflow(page);
  expect((await page.locator('.legal-mascot').boundingBox())!.width).toBe(64);
  const narrowTitle = (await page.locator('.legal-title').boundingBox())!;
  expect(narrowTitle.x + narrowTitle.width).toBeLessThanOrEqual(375 - 20);
  await expect(page.locator('.legal-foot-nav').getByRole('link', { name: '查看用户协议' })).toBeVisible();

  // 320：标题区拥挤时隐藏装饰性插画，正文与链接仍完整
  await page.setViewportSize({ width: 320, height: 812 });
  await openLegal(page, 'privacy');
  await noOverflow(page);
  await expect(page.locator('.legal-mascot')).toBeHidden();
  await expect(page.locator('.legal-title')).toBeVisible();
  // 底部只保留协议互跳，单个链接靠右对齐且不出界
  const links = page.locator('.legal-foot-nav a');
  await expect(links).toHaveCount(1);
  const linkBox = (await links.first().boundingBox())!;
  expect(linkBox.x).toBeGreaterThanOrEqual(0);
  expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(320);
  const narrowArticle = (await page.locator('.legal-article').boundingBox())!;
  expect(Math.abs(linkBox.x + linkBox.width - (narrowArticle.x + narrowArticle.width))).toBeLessThanOrEqual(1.5);
});

test('系统深色模式下协议页仍保持与登录页一致的浅色纸张，英文版正常', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openLegal(page, 'terms');
  await expect(page.locator('.legal-page')).toHaveCSS('background-color', 'rgb(248, 247, 242)');
  await expect(page.locator('.legal-title')).toHaveCSS('color', 'rgb(27, 27, 25)');
  await expect(page.locator('.legal-body p').first()).toHaveCSS('color', 'rgb(66, 66, 62)');
  await expect(page.locator('.legal-top')).toHaveCSS('background-color', 'rgb(248, 247, 242)');

  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => localStorage.setItem('wengu-lang', 'en'));
  await page.goto('/#/privacy');
  await page.reload();
  await expect(page.locator('.legal-article')).toBeVisible();
  await expect(page.locator('.legal-title')).toHaveText('Privacy Policy');
  await expect(page.locator('.legal-mark-text')).toHaveText('Privacy');
  await expect(page.locator('.legal-updated')).toHaveText('Last updated: December 2026');
  await expect(page.locator('.legal-wordmark')).toHaveText('Wengu');
  await expect(page.locator('.legal-top').getByRole('link', { name: 'Back to sign in' })).toBeVisible();
  await expect(page.locator('.legal-foot-nav').getByRole('link', { name: 'Back to sign in' })).toHaveCount(0);
  await expect(page.locator('.legal-foot-nav').getByRole('link', { name: 'View Terms of Service' })).toBeVisible();
  await noOverflow(page);
  await page.evaluate(() => localStorage.removeItem('wengu-lang'));
});
