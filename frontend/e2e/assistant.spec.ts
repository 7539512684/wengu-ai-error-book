import { expect, test, type Page } from '@playwright/test';
import { blank, type Message, type Note } from '../src/model';

const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const note: Note = {
  ...blank,
  id: 'd1',
  draft: true,
  local: false,
  version: 3,
  masteryLevel: 0,
  createdAt: Date.UTC(2026, 11, 20, 2, 0),
  subject: '数学',
  questionText: '已知函数 $f(x)=x^{2}-4x+3$，求函数在区间 $[0,3]$ 上的最大值和最小值，并说明单调性。',
  wrongAnswerText: '最大值为 3，最小值为 0。',
  answerText: '最大值为 3，最小值为 -1',
  analysis: '第一步：配方。\n第二步：求最值。',
  mistakeAnalysis: '配方时把常数项符号写错。',
  errorType: '计算错误',
  knowledgePoints: ['二次函数', '区间最值'],
};
const emptySummary = {
  drafts: [],
  items: [],
  today: day,
  total: 0,
  overview: { total: 0, mastered: 0, addedToday: 0, subjects: [] },
};
const promptLabels = ['换一种解法', '为什么这样做', '帮我分析错因', '出一道类似题', '请验算答案'];

type Options = {
  configured?: boolean;
  messages?: Message[];
  failFirst?: boolean;
  delay?: number;
  preview?: boolean;
};

async function install(page: Page, options: Options = {}) {
  const calls: { message: string }[] = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/api/me')
      return route.fulfill({
        json: {
          id: 's1',
          email: 'a@b.c',
          name: '林同学',
          stage: 'senior_high',
          theme: 'light',
          lang: 'zh',
          aiConsent: true,
          configured: options.configured ?? true,
        },
      });
    if (url.pathname === '/api/notes')
      return route.fulfill({
        json: options.preview
          ? {
              ...emptySummary,
              overview: { total: 1, mastered: 0, addedToday: 1, subjects: [] },
              reviewPreview: {
                subject: '数学',
                questionText: '已知函数 $f(x)=x^{2}-4x+3$，求最值。',
                knowledgePoints: ['二次函数'],
                noteId: 'n1',
                round: '',
                finished: 0,
                total: 1,
              },
            }
          : emptySummary,
      });
    if (url.pathname === '/api/notes/d1') return route.fulfill({ json: note });
    if (url.pathname === '/api/notes/n1') return route.fulfill({ json: { ...note, id: 'n1' } });
    if (url.pathname === '/api/notes/d1/messages' || url.pathname === '/api/notes/n1/messages')
      return route.fulfill({ json: options.messages ?? [] });
    if (url.pathname === '/api/tutor/d1/chat') {
      const body = req.postDataJSON() as { message: string };
      calls.push({ message: body.message });
      if (options.delay) await new Promise((r) => setTimeout(r, options.delay));
      if (options.failFirst && calls.length === 1)
        return route.fulfill({ status: 502, json: { code: 'aiError' } });
      return route.fulfill({
        json: {
          role: 'assistant',
          baseVersion: 3,
          content: options.configured === false
            ? '本地方程：先移项得 $2x=12$，所以 $x=6$。'
            : '可以换一种思路，用因式分解来求根：$x^{2}-4x+3=(x-1)(x-3)$。',
        },
      });
    }
    return route.fulfill({ json: {} });
  });
  return calls;
}

test('悬浮助手使用正式 assistantAvatar，右下角固定且打开后隐藏', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await install(page);
  await page.goto('/');
  const launcher = page.locator('.tutor-button');
  await expect(launcher).toBeVisible();
  const style = await launcher.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const img = el.querySelector('img')!;
    return {
      width: r.width,
      height: r.height,
      right: innerWidth - r.right,
      bottom: innerHeight - r.bottom,
      bg: s.backgroundColor,
      border: s.borderTopWidth,
      shadow: s.boxShadow,
      radius: s.borderRadius,
      img: img.getAttribute('src'),
      imgHeight: img.getBoundingClientRect().height,
      tip: el.querySelector('.tutor-tip')?.textContent,
      title: el.getAttribute('title'),
    };
  });
  expect(style.width).toBe(64);
  expect(style.height).toBe(64);
  expect(style.right).toBe(24);
  expect(style.bottom).toBeGreaterThanOrEqual(23);
  expect(style.bg).toBe('rgba(0, 0, 0, 0)');
  expect(style.border).toBe('0px');
  expect(style.shadow).toBe('none');
  expect(style.radius).toBe('50%');
  expect(style.img).toMatch(/assistant-avatar/);
  expect(style.imgHeight).toBeGreaterThanOrEqual(58);
  expect(style.imgHeight).toBeLessThanOrEqual(62);
  expect(style.tip).toBe('问问小温');
  expect(style.title).toBeNull();
  await launcher.hover();
  await expect(page.locator('.tutor-tip')).toHaveCSS('opacity', '1');
  // 悬停时只播放手部挥动的帧动画，整个按钮不旋转/不位移。
  await expect(page.locator('.tutor-button img')).toHaveAttribute('src', /assistant-avatar-wave/);
  expect(await launcher.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  await launcher.click();
  await expect(page.locator('aside#chat')).toBeVisible();
  await expect(launcher).toHaveCount(0);
  await page.locator('#chat').getByRole('button', { name: '关闭' }).click();
  await expect(launcher).toBeVisible();
  const oldBots = await page.evaluate(() =>
    [...document.images].filter((i) => /xiaowen-hello|xiaowen-reading|mascot-xiaowen/.test(i.currentSrc)).length,
  );
  expect(oldBots).toBe(0);
});

test('追问面板标题、题目上下文、欢迎插画与五个快捷入口', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await install(page);
  await page.goto('/#/notes/d1');
  await page.locator('.result-ask').click();
  const chat = page.locator('aside#chat');
  await expect(chat).toBeVisible();
  await expect(chat.locator('.chat-heading h2')).toHaveText('小温');
  await expect(chat.locator('.chat-heading small')).toHaveText('学习助手');
  const panel = await chat.evaluate((el) => ({
    width: el.getBoundingClientRect().width,
    bg: getComputedStyle(el).backgroundColor,
    radius: getComputedStyle(el).borderRadius,
    avatar: el.querySelector('.chat-brand-avatar')?.getAttribute('src'),
    avatarH: el.querySelector('.chat-brand-avatar')?.getBoundingClientRect().height,
  }));
  expect(panel.width).toBeGreaterThanOrEqual(380);
  expect(panel.width).toBeLessThanOrEqual(420);
  expect(panel.bg).toBe('rgb(248, 247, 242)');
  expect(panel.radius).toBe('20px');
  expect(panel.avatar).toMatch(/assistant-avatar/);
  expect(panel.avatarH).toBeGreaterThanOrEqual(32);
  expect(panel.avatarH).toBeLessThanOrEqual(36);
  const ctx = chat.locator('.chat-context');
  await expect(ctx.locator('.context-tag')).toHaveText('题目追问');
  await expect(ctx.locator('.context-subject')).toContainText('数学 · 二次函数');
  await expect(ctx.locator('.context-question')).toHaveCSS('-webkit-line-clamp', '2');
  await ctx.getByRole('button', { name: '查看完整题目' }).click();
  await expect(ctx).toHaveClass(/expanded/);
  await expect(ctx.locator('.context-question')).toHaveCSS('-webkit-line-clamp', 'none');
  await ctx.getByRole('button', { name: '收起题目' }).click();
  await expect(ctx.locator('.context-question')).toHaveCSS('-webkit-line-clamp', '2');

  const welcome = chat.locator('.chat-welcome');
  await expect(welcome.locator('h3')).toHaveText('这道题，想从哪里开始？');
  await expect(welcome.locator('h3')).toHaveCSS('font-size', '21px');
  await expect(welcome.locator('p')).toContainText('解题步骤');
  const art = welcome.locator('.welcome-art');
  expect(await art.getAttribute('src')).toMatch(/chat-welcome/);
  expect((await art.boundingBox())!.width).toBeGreaterThanOrEqual(110);
  expect((await art.boundingBox())!.width).toBeLessThanOrEqual(140);
  await expect(welcome.locator('.prompt')).toHaveText(promptLabels);
  await expect(welcome.locator('.prompt').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(welcome.locator('.prompt').first()).toHaveCSS('font-size', '13px');
  await expect(chat.locator('.tutor-portrait')).toHaveCount(0);
  await expect(page.locator('.tutor-button')).toHaveCount(0);
  // 主区域与聊天面板并列时，原题/解析区域自动上下排布，不会压成三栏。
  await expect
    .poll(() => page.locator('.result-grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns))
    .toMatch(/^\d+(\.\d+)?px$/);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('快捷追问后隐藏欢迎插画，消息样式正确且仍可保存错题', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const calls = await install(page);
  await page.goto('/#/notes/d1');
  await page.locator('.result-ask').click();
  await page.locator('.welcome-prompts .prompt').first().click();
  await expect(page.locator('.chat-welcome')).toHaveCount(0);
  await expect(page.locator('.chat-msg')).toHaveCount(2);
  expect(calls.map((c) => c.message)).toEqual(['换一种解法']);
  const me = page.locator('#chat .bubble.me');
  await expect(me).toHaveCSS('background-color', 'rgb(201, 239, 241)');
  await expect(me).toHaveCSS('color', 'rgb(27, 27, 25)');
  const bot = page.locator('#chat .chat-msg:not(.me)');
  await expect(bot.locator('.msg-avatar')).toHaveAttribute('src', /assistant-avatar/);
  await expect(bot.locator('.bubble')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(bot.locator('.bubble')).toHaveCSS('font-size', '15.5px');
  await expect(bot.locator('.bubble .katex')).toHaveCount(1);
  await page.locator('.result-save').click();
  await expect(page.locator('dialog[open] h2')).toHaveText('保存到错题本');
  await expect(page.locator('dialog[open] [name=analysis]')).toHaveValue(note.analysis);
  await expect(page.locator('#chat')).toHaveCount(0);
});

test('首页全局助手无绑定题目时不残留上一道题的上下文', async ({ page }) => {
  await install(page);
  await page.goto('/#/notes/d1');
  await page.goto('/');
  await page.locator('.tutor-button').click();
  const chat = page.locator('aside#chat');
  await expect(chat.locator('.context-tag')).toHaveText('全局助手');
  await expect(chat.locator('.context-global')).toContainText('不会带入之前的题目');
  await expect(chat).not.toContainText('已知函数');
  await expect(chat.locator('.welcome-prompts')).toHaveCount(0);
  await expect(chat.locator('.chat-compose')).toHaveCount(0);
  await expect(chat.locator('.start-option')).toHaveCount(2);
  await expect(chat.locator('.chat-welcome h3')).toHaveText('想聊哪道题？');
  await chat.getByRole('button', { name: '输入一道题目' }).click();
  await expect(page.locator('dialog[open] h2')).toHaveText('智能解析');
});

test('未配置 AI 时明确标注本地能力，并保留可用的本地追问', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const calls = await install(page, { configured: false });
  await page.goto('/#/notes/d1');
  await page.locator('.result-ask').click();
  await expect(page.locator('.chat-heading small')).toContainText('本地模式');
  await expect(page.locator('.chat-welcome p')).toContainText('开放式问答需要先配置 AI');
  await expect(page.locator('.chat-hint')).toContainText('本地模式');
  await expect(page.locator('.welcome-prompts .prompt')).toHaveText(promptLabels);
  await expect(page.locator('.chat-send')).toBeDisabled();
  await page.locator('.welcome-prompts .prompt').first().click();
  await expect(page.locator('.chat-msg:not(.me) .bubble')).toContainText('本地方程');
  expect(calls).toHaveLength(1);
});

test('输入框自适应与 Enter 规则、失败重试和发送禁用态', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const calls = await install(page, { failFirst: true });
  await page.goto('/#/notes/d1');
  await page.locator('.result-ask').click();
  const field = page.locator('#chat textarea');
  await expect(field).toHaveAttribute('placeholder', '输入你的疑问……');
  const send = page.locator('.chat-send');
  await expect(send).toBeDisabled();
  await field.fill('第一行');
  const oneLine = (await field.boundingBox())!.height;
  await expect(send).toBeEnabled();
  await field.press('Shift+Enter');
  await field.type('第二行');
  expect(await field.inputValue()).toBe('第一行\n第二行');
  expect((await field.boundingBox())!.height).toBeGreaterThan(oneLine);
  // 中文输入法组合态与选中文字时都不误发
  await field.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })));
  await field.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(0, 3);
  });
  await field.press('Enter');
  expect(calls).toHaveLength(0);
  for (let i = 0; i < 12; i++) await field.press('Shift+Enter');
  expect((await field.boundingBox())!.height).toBeLessThanOrEqual(124);

  await field.fill('请验算答案');
  await field.press('Enter');
  await expect(page.locator('.chat-error')).toContainText('当前内容已保留');
  await expect(page.locator('.chat-error .link')).toHaveText('重试');
  expect(calls).toHaveLength(1);
  await page.locator('.chat-error .link').click();
  await expect(page.locator('.chat-error')).toHaveCount(0);
  await expect(page.locator('.chat-msg')).toHaveCount(2);
  expect(calls).toHaveLength(2);
  await expect(field).toHaveValue('');
  await expect(send).toBeDisabled();
});

test('等待回复时显示 thinking 小温，不生成虚假步骤或进度', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await install(page, { delay: 1200 });
  await page.goto('/#/notes/d1');
  await page.locator('.result-ask').click();
  await page.locator('.welcome-prompts .prompt').first().click();
  await expect(page.locator('.thinking-avatar')).toHaveAttribute('src', /thinking/);
  await expect(page.locator('.bubble.thinking')).toContainText('小温正在思考');
  await expect(page.locator('#chat progress, #chat .fake-progress')).toHaveCount(0);
  await expect(page.locator('.thinking-avatar')).toHaveCount(0, { timeout: 10000 });
  await expect(page.locator('.chat-msg')).toHaveCount(2);
});

test('移动端悬浮位置、全屏聊天与底部输入可见', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, { preview: true });
  await page.goto('/');
  const position = await page.evaluate(() => {
    const launcher = document.querySelector('.tutor-button')!.getBoundingClientRect();
    const nav = document.querySelector('.mobile-nav')!.getBoundingClientRect();
    return {
      right: innerWidth - launcher.right,
      gap: nav.top - launcher.bottom,
      columns: getComputedStyle(document.querySelector('.mobile-nav')!).gridTemplateColumns.split(' ').length,
    };
  });
  expect(position.right).toBe(16);
  expect(position.gap).toBe(16);
  expect(position.columns).toBe(4);
  await page.locator('.tutor-button').click();
  const chat = page.locator('dialog#chat');
  await expect(chat).toBeVisible();
  const panel = (await chat.boundingBox())!;
  expect(panel.width).toBeCloseTo(390, 0);
  expect(panel.height).toBeCloseTo(844, 0);
  const field = page.locator('#chat textarea');
  await field.fill('这道题为什么这样做？'.repeat(8));
  const compose = (await page.locator('.chat-compose').boundingBox())!;
  expect(compose.y + compose.height).toBeLessThanOrEqual(844);
  expect((await field.boundingBox())!.height).toBeLessThanOrEqual(124);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await chat.getByRole('button', { name: '关闭' }).click();
  // 未发送的输入仍保留二次确认
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(page.locator('.tutor-button')).toBeVisible();
});
