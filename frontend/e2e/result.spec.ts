import { expect, test, type Page } from '@playwright/test';
import { blank, type Note } from '../src/model';

const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const image =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="220"><rect width="640" height="220" fill="#fff"/><text x="26" y="120" font-size="28" fill="#222">f(x) = x² - 4x + 3</text></svg>',
  );
const draft: Note = {
  ...blank,
  id: 'd1',
  draft: true,
  local: false,
  version: 3,
  masteryLevel: 0,
  createdAt: Date.UTC(2026, 11, 20, 2, 0),
  subject: '数学',
  questionText: '已知函数 $f(x)=x^{2}-4x+3$，求在区间 $[0,3]$ 上的最大值和最小值。',
  wrongAnswerText: '最大值为 3，最小值为 0。',
  answerText: '$f(x)=(x-2)^{2}-1$，最大值为 $3$，最小值为 $-1$。',
  analysis: '第一步：配方。\n$$f(x)=(x-2)^{2}-1$$\n第二步：判断对称轴与区间的关系。\n第三步：求最值。',
  mistakeAnalysis: '配方时把常数项符号写错。',
  errorType: '计算错误',
  knowledgePoints: ['二次函数', '区间最值'],
  source: '期中试卷第 8 题',
  originalImageUrl: image,
  userNotes: '下次先检查配方。',
};
const localDraft: Note = {
  ...blank,
  id: 'd2',
  draft: true,
  local: true,
  version: 1,
  masteryLevel: 0,
  createdAt: Date.UTC(2026, 11, 20, 2, 0),
  subject: '数学',
  questionText: '解方程 2x + 8 = 20',
  answerText: 'x = 6',
  analysis: '移项得 2x = 12。\n两边同除以 2 得 x = 6。',
  errorType: '待确认',
};

type Options = {
  configured?: boolean;
  note?: Note;
  solve?: { delay?: number; fail?: boolean; result?: Note };
};

async function install(page: Page, options: Options = {}) {
  const student = {
    id: 's1',
    email: 'a@b.c',
    name: '林同学',
    stage: 'senior_high',
    theme: 'light',
    lang: 'zh',
    aiConsent: true,
    configured: options.configured ?? true,
  };
  const note = options.note ?? draft;
  const calls: { method: string; path: string; body?: unknown }[] = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const body = req.postDataJSON?.() ?? undefined;
    if (url.pathname === '/api/me') return route.fulfill({ json: student });
    if (url.pathname === '/api/notes')
      return route.fulfill({
        json: {
          drafts: [],
          items: [],
          today: day,
          total: 0,
          overview: { total: 0, mastered: 0, addedToday: 0, subjects: [] },
        },
      });
    if (url.pathname === '/api/tutor/solve') {
      calls.push({ method: req.method(), path: url.pathname, body });
      if (options.solve?.delay) await new Promise((r) => setTimeout(r, options.solve!.delay));
      if (options.solve?.fail) return route.fulfill({ status: 502, json: { code: 'aiError' } });
      return route.fulfill({ json: options.solve?.result ?? { ...draft, id: 'd9' } });
    }
    if (url.pathname.startsWith('/api/notes/')) {
      calls.push({ method: req.method(), path: url.pathname, body });
      if (req.method() === 'DELETE') return route.fulfill({ status: 204, body: '' });
      if (url.pathname.endsWith('/messages')) return route.fulfill({ json: [] });
      if (url.pathname === '/api/notes/' + note.id) {
        if (req.method() === 'PATCH') return route.fulfill({ json: { ...note, ...(body as object), version: note.version + 1 } });
        return route.fulfill({ json: note });
      }
      if (options.solve?.result && url.pathname === '/api/notes/' + options.solve.result.id)
        return route.fulfill({ json: options.solve.result });
    }
    return route.fulfill({ json: {} });
  });
  return calls;
}

test('AI 解析结果：两栏比例、公式、我的答案与操作按钮', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await install(page, { configured: true });
  await page.goto('/#/notes/d1');
  const result = page.locator('.result-page');
  await expect(result).toBeVisible();
  await expect(page.locator('.shell-header h1')).toHaveText('解析结果');
  await expect(page.locator('.result-status')).toHaveText('尚未保存');
  await expect(page.locator('.result-edit')).toHaveText('修改题目');
  await expect(result.locator('.result-card h2')).toHaveText(['原题', '小温解析']);
  await expect(result.locator('.result-brand small')).toContainText('AI 生成');
  await expect(result.locator('.result-brand img')).toHaveAttribute('src', /correcting/);
  await expect(page.locator('.result-page .tutorface')).toHaveCount(0);
  await expect(page.locator('.result-subject')).toContainText('数学');
  await expect(result.locator('.result-question .katex')).toHaveCount(2);
  await expect(result.locator('.result-wrong')).toContainText('我的答案');
  await expect(result.locator('.result-wrong')).toContainText('最大值为 3，最小值为 0。');
  await expect(result.locator('.result-tag')).toHaveText(['二次函数', '区间最值']);
  await expect(result.locator('.result-meta')).not.toContainText('题目来源');
  await expect(result.locator('.result-meta')).not.toContainText('期中试卷第 8 题');
  await expect(result.locator('.result-photo img')).toBeVisible();
  const styles = await page.evaluate(() => {
    const q = (s: string) => document.querySelector(s)!;
    const grid = q('.result-grid').getBoundingClientRect();
    const left = q('.source-card').getBoundingClientRect();
    const right = q('.solution-card').getBoundingClientRect();
    return {
      left: left.width / grid.width,
      right: right.width / grid.width,
      gap: right.left - left.right,
      correct: getComputedStyle(q('.result-correct')).backgroundColor,
      wrong: getComputedStyle(q('.result-wrong')).backgroundColor,
      saveBg: getComputedStyle(q('.result-save')).backgroundColor,
      saveColor: getComputedStyle(q('.result-save')).color,
      askBg: getComputedStyle(q('.result-ask')).backgroundColor,
      overflowX: document.documentElement.scrollWidth > innerWidth,
      duplicateHeading: [...document.querySelectorAll('h1,h2')].filter((el) => el.textContent?.trim() === '解析结果')
        .length,
    };
  });
  expect(styles.left).toBeGreaterThan(0.39);
  expect(styles.left).toBeLessThan(0.45);
  expect(styles.right).toBeGreaterThan(0.55);
  expect(styles.right).toBeLessThan(0.61);
  expect(Math.round(styles.gap)).toBe(24);
  expect(styles.correct).toBe('rgb(237, 246, 237)');
  expect(styles.wrong).toBe('rgb(251, 240, 238)');
  expect(styles.saveBg).toBe('rgb(27, 27, 26)');
  expect(styles.saveColor).toBe('rgb(255, 255, 255)');
  expect(styles.askBg).toBe('rgb(241, 240, 232)');
  expect(styles.overflowX).toBe(false);
  expect(styles.duplicateHeading).toBe(1);
  await expect(page.getByRole('button', { name: '保存到错题本', exact: true })).toHaveCSS('height', '44px');
  await expect(page.getByRole('button', { name: '问问小温', exact: true }).first()).toHaveCSS('height', '44px');
});

test('本地解析：明确来源且不为空错误答案生成错因', async ({ page }) => {
  await install(page, { configured: false, note: localDraft });
  await page.goto('/#/notes/d2');
  await expect(page.locator('.result-brand h2')).toHaveText('本地解析');
  await expect(page.locator('.result-brand small')).toContainText('未调用 AI 模型');
  await expect(page.locator('.result-correct')).toContainText('x = 6');
  await expect(page.locator('.result-wrong')).toHaveCount(0);
  await expect(page.locator('.result-reason')).toHaveCount(0);
  await expect(page.locator('.result-tags')).toHaveCount(0);
  await expect(page.locator('.result-photo')).toHaveCount(0);
  await expect(page.locator('.result-page')).not.toContainText('小温解析');
});

test('长题与长公式不撑破页面，公式在内部横向滚动', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const long = '已知数列 $a_n$ 满足 $a_1=1$，且 $a_{n+1}=2a_n+1$。' + '写出通项公式并证明。'.repeat(20);
  await install(page, {
    note: {
      ...draft,
      id: 'd3',
      questionText: long,
      answerText:
        '$$\\displaystyle a_n=2^{n}-1,\\quad S_n=\\sum_{k=1}^{n}(2^k-1)=2^{n+1}-n-2$$',
      analysis:
        '由递推式两边加 1 得 $a_{n+1}+1=2(a_n+1)$。\n\n$$\\displaystyle S_n=\\sum_{k=1}^{n}a_k=\\sum_{k=1}^{n}(2^k-1)=2^{n+1}-n-2$$',
    },
  });
  await page.goto('/#/notes/d3');
  await expect(page.locator('.result-page')).toBeVisible();
  const layout = await page.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth > innerWidth,
    cards: [...document.querySelectorAll<HTMLElement>('.result-card')].map((el) => el.scrollWidth <= el.clientWidth + 1),
    display: [...document.querySelectorAll<HTMLElement>('.result-page .katex-display')].map((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
      parentFits: el.parentElement!.scrollWidth <= el.parentElement!.clientWidth + 1,
    })),
  }));
  expect(layout.overflowX).toBe(false);
  expect(layout.cards.every(Boolean)).toBe(true);
  expect(layout.display.length).toBeGreaterThan(0);
  // 过宽时允许自身滚动，但不能把父容器撑出横向溢出。
  expect(layout.display.every((d) => d.parentFits)).toBe(true);
});

test('修改题目后按最新题干重新解析，保存带入预填表单，追问带上当前上下文', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const calls = await install(page, {
    configured: true,
    solve: {
      result: {
        ...draft,
        id: 'd5',
        questionText: '解方程 2x + 8 = 20',
        answerText: 'x = 6',
        analysis: '2x = 12，所以 x = 6。',
        wrongAnswerText: '',
        mistakeAnalysis: '',
        errorType: '待确认',
      },
    },
  });
  await page.goto('/#/notes/d1');
  // 保存到错题本：打开真实录入表单并预填
  await page.getByRole('button', { name: '保存到错题本', exact: true }).click();
  await expect(page.locator('dialog[open] h2')).toHaveText('保存到错题本');
  await expect(page.locator('dialog[open] [name=questionText]')).toHaveValue(draft.questionText);
  await expect(page.locator('dialog[open] [name=analysis]')).toHaveValue(draft.analysis);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  // 问问小温：打开追问面板并带当前题目
  await page.locator('.result-ask').click();
  await expect(page.locator('aside#chat')).toBeVisible();
  await expect(page.locator('#chat .chat-context')).toContainText('已知函数');
  await expect(page.locator('.result-grid')).toHaveCSS('grid-template-columns', /^\d+(\.\d+)?px$/);
  await page.locator('#chat').getByRole('button', { name: '关闭' }).click();
  await expect(page.locator('aside#chat')).toHaveCount(0);
  // 修改题目：带入当前题干，重新解析提交新文本
  await page.getByRole('button', { name: '修改题目', exact: true }).click();
  await expect(page.locator('dialog[open] h2')).toHaveText('智能解析');
  await expect(page.locator('.mode-tabs button.on')).toHaveText('文字输入');
  const field = page.locator('#manual-question');
  await expect(field).toHaveValue(draft.questionText);
  await field.fill('解方程 2x + 8 = 20');
  await page.locator('dialog[open] .dialogfoot .primary').click();
  await expect(page).toHaveURL(/#\/notes\/d5$/);
  const solve = calls.filter((c) => c.path === '/api/tutor/solve');
  expect(solve).toHaveLength(1);
  expect(solve[0].body).toMatchObject({ questionText: '解方程 2x + 8 = 20' });
  await expect(page.locator('.result-correct')).toContainText('x = 6');
  await expect(page.locator('.result-status')).toHaveText('尚未保存');
});

test('删除草稿保留二次确认，取消不删除', async ({ page }) => {
  const calls = await install(page);
  await page.goto('/#/notes/d1');
  await page.getByRole('button', { name: '删除草稿', exact: true }).click();
  await expect(page.locator('.confirm-dialog')).toContainText('确定删除这份草稿');
  await page.locator('.confirm-dialog .secondary').click();
  expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  await page.getByRole('button', { name: '删除草稿', exact: true }).click();
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(page).toHaveURL(/#\/$/);
  expect(calls.find((c) => c.method === 'DELETE')?.path).toBe('/api/notes/d1');
});

test('解析等待状态展示真实来源提示与 thinking 形象，失败后保留输入可重试', async ({ page }) => {
  await install(page, { configured: true, solve: { delay: 1200, fail: true } });
  await page.goto('/');
  await page.locator('.quick-card.smart').click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.locator('.mode-tabs button').nth(1).click();
  await page.locator('#manual-question').fill('2x + 8 = 20');
  await page.locator('dialog[open] .dialogfoot .primary').click();
  await expect(page.locator('.solve-stage')).toBeVisible();
  await expect(page.locator('.solve-stage h3')).toHaveText('小温正在分析这道题');
  await expect(page.locator('.solve-mascot')).toHaveAttribute('src', /thinking/);
  await expect(page.locator('.solve-stage .ocr-progress')).toHaveCount(0);
  await expect(page.locator('dialog[open] .dialogfoot .primary')).toBeDisabled();
  await page.waitForTimeout(1500);
  await expect(page.locator('.solve-stage')).toHaveCount(0);
  await expect(page.locator('dialog[open] .mini-hint')).toContainText('当前内容已保留');
  await expect(page.locator('#manual-question')).toHaveValue('2x + 8 = 20');
  const primary = page.locator('dialog[open] .dialogfoot .primary');
  await expect(primary).toBeEnabled();
  await expect(primary).toHaveText('开始解析');
});
