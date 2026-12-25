import { expect, test, type Page } from '@playwright/test';
import { blank, type Note, type Student } from '../src/model';

const image =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="220"><rect width="640" height="220" fill="#fff"/><text x="26" y="120" font-size="28" fill="#222">f(x) = x² - 4x + 3</text></svg>',
  );

const note: Note = {
  ...blank,
  id: 'entry',
  draft: false,
  local: false,
  version: 2,
  masteryLevel: 0,
  createdAt: Date.UTC(2026, 11, 20, 2, 0),
  subject: '数学',
  questionText: '已知函数 $f(x)=x^{2}-4x+3$，求在区间 $[0,3]$ 上的最大值和最小值。',
  wrongAnswerText: '最大值为 3，最小值为 0。',
  answerText: '最大值为 3，最小值为 -1。',
  analysis: '第一步：配方得 $f(x)=(x-2)^{2}-1$。\n第二步：比较端点与顶点。',
  mistakeAnalysis: '配方时把常数项符号写错。',
  errorType: '计算错误',
  knowledgePoints: ['二次函数', '区间最值'],
  originalImageUrl: image,
  userNotes: '下次先检查配方。',
};

function animation(label: string, duration: string) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">' +
    '<rect x="0" y="0" width="800" height="500" fill="#ffffff"/>' +
    `<text x="60" y="90" font-family="sans-serif" font-size="28" fill="#222">${label}</text>` +
    '<circle cx="400" cy="250" r="40" fill="#2563eb" opacity="0">' +
    `<animate attributeName="opacity" values="0;1" dur="${duration}" begin="0s" fill="freeze"/>` +
    '</circle></svg>'
  );
}

type Options = {
  svgCached?: string;
  svgPost?: (count: number) => { status?: number; json: Record<string, unknown> };
  failSimilar?: boolean;
  failGrade?: boolean;
};

async function install(page: Page, options: Options = {}) {
  const student: Student = {
    id: 'student',
    email: 'lin@example.test',
    name: '林小满',
    stage: '高中',
    enrollment: '',
    theme: 'light',
    lang: 'zh',
    aiConsent: true,
    configured: true,
  };
  const calls: { method: string; path: string; body?: unknown }[] = [];
  let svgPosts = 0;
  let created: Record<string, unknown> | null = null;
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postDataJSON?.() ?? undefined;
    const method = request.method();
    if (url.pathname === '/api/me') return route.fulfill({ json: student });
    if (url.pathname === '/api/notes' && method === 'GET')
      return route.fulfill({
        json: {
          items: [
            {
              id: note.id,
              questionText: note.questionText,
              subject: note.subject,
              knowledgePoints: note.knowledgePoints,
              masteryLevel: note.masteryLevel,
              errorType: note.errorType,
              date: '2026-12-20',
              time: '10:00',
            },
          ],
          drafts: [],
          folders: [],
          today: '2026-12-20',
          total: 1,
          overview: {
            total: 1,
            mastered: 0,
            addedToday: 0,
            subjects: [{ name: '数学', count: 1, mastered: 0, addedToday: 0 }],
          },
        },
      });
    if (url.pathname === '/api/notes/entry' && method === 'GET') return route.fulfill({ json: note });
    if (url.pathname === '/api/notes/ai-saved' && method === 'GET' && created)
      return route.fulfill({ json: created });
    if (url.pathname === '/api/tutor/entry/svg-animation') {
      calls.push({ method, path: url.pathname, body });
      if (method === 'GET')
        return route.fulfill({ json: { svgAnimation: options.svgCached ?? '' } });
      svgPosts += 1;
      const result = options.svgPost?.(svgPosts) ?? {
        status: 200,
        json: { svgAnimation: animation(`第 ${svgPosts} 版`, svgPosts === 1 ? '10s' : '4s'), cached: false },
      };
      return route.fulfill({ status: result.status ?? 200, json: result.json });
    }
    if (url.pathname === '/api/tutor/entry/similar' && method === 'POST') {
      calls.push({ method, path: url.pathname, body });
      if (options.failSimilar)
        return route.fulfill({ status: 502, json: { code: 'aiError' } });
      return route.fulfill({
        json: {
          question: {
            difficulty: (body as { difficulty?: string })?.difficulty ?? 'medium',
            questionText: '求函数 $g(x)=x^{2}-6x+5$ 在区间 $[0,4]$ 上的最小值。',
            answerText: '最小值为 -4。',
            analysis: '配方得 $g(x)=(x-3)^{2}-4$。\n顶点 $x=3$ 在区间内，所以最小值为 $-4$。',
            knowledgePoints: ['二次函数', '区间最值'],
          },
        },
      });
    }
    if (url.pathname === '/api/tutor/entry/grade' && method === 'POST') {
      calls.push({ method, path: url.pathname, body });
      if (options.failGrade) return route.fulfill({ status: 502, json: { code: 'aiError' } });
      const answer = String((body as { userAnswer?: string })?.userAnswer ?? '');
      return route.fulfill({
        json: {
          correct: answer.includes('-4'),
          reason: answer.includes('-4') ? '配方与顶点判断都正确。' : '最小值应为 -4，注意顶点在区间内。',
        },
      });
    }
    if (url.pathname === '/api/notes' && method === 'POST') {
      calls.push({ method, path: url.pathname, body });
      created = {
        ...note,
        ...(body as object),
        id: 'ai-saved',
        version: 1,
        masteryLevel: 0,
        draft: false,
        local: false,
        createdAt: Date.now(),
      };
      return route.fulfill({ status: 201, json: created });
    }
    return route.fulfill({ status: 404, json: { code: 'missing' } });
  });
  return calls;
}

test('错题详情右下角可生成、播放并重新生成错题 SVG 动画', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const calls = await install(page);
  await page.goto('/#/notes/entry');
  const footer = page.locator('.sheet-actions');
  const svgEntry = footer.getByRole('button', { name: '错题 SVG' });
  const practiceEntry = footer.getByRole('button', { name: '举一反三' });
  await expect(svgEntry).toBeVisible();
  await expect(practiceEntry).toBeVisible();
  const rightSide = await page.evaluate(() => {
    const actions = document.querySelector('.sheet-actions')!.getBoundingClientRect();
    const pick = (text: string) =>
      [...document.querySelectorAll('.sheet-actions button')].find(
        (el) => el.textContent?.trim() === text,
      )!.getBoundingClientRect();
    return {
      practice: pick('举一反三'),
      svg: pick('错题 SVG'),
      actions,
    };
  });
  expect(rightSide.practice.x).toBeGreaterThan(rightSide.actions.x + rightSide.actions.width * 0.4);
  expect(rightSide.svg.x).toBeGreaterThan(rightSide.practice.x);

  await svgEntry.click();
  const dialog = page.locator('dialog.svg-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: '错题 SVG 动画' })).toBeVisible();
  // 空缓存：打开后自动 GET 缓存，再自动 POST 生成。
  const frame = dialog.frameLocator('iframe.svg-frame');
  await expect(frame.locator('svg')).toBeVisible({ timeout: 10000 });
  await expect(frame.locator('text')).toHaveText('第 1 版');
  await expect(dialog.locator('.svg-range')).toHaveAttribute('max', '10');
  await expect(dialog.locator('.svg-play')).toHaveAttribute('aria-label', '暂停', { timeout: 5000 });
  await expect(dialog.locator('.svg-time')).toContainText('/ 0:10');
  expect(calls.filter((c) => c.path === '/api/tutor/entry/svg-animation')).toEqual([
    { method: 'GET', path: '/api/tutor/entry/svg-animation', body: undefined },
    { method: 'POST', path: '/api/tutor/entry/svg-animation', body: { lang: 'zh', regenerate: false } },
  ]);

  // 暂停 / 重播 / 拖动进度条。
  await dialog.locator('.svg-play').click();
  await expect(dialog.locator('.svg-play')).toHaveAttribute('aria-label', '播放');
  await dialog.locator('.svg-replay').click();
  await expect(dialog.locator('.svg-play')).toHaveAttribute('aria-label', '暂停');
  await dialog.locator('.svg-range').fill('2');
  await expect(dialog.locator('.svg-time')).toContainText('0:02 / 0:10');
  await expect(dialog.locator('.svg-play')).toHaveAttribute('aria-label', '播放');

  // 重新生成：保留旧动画直到新结果返回，然后替换并重载 iframe。
  await dialog.locator('.svg-regenerate').click();
  await expect(frame.locator('text')).toHaveText('第 2 版', { timeout: 10000 });
  await expect(dialog.locator('.svg-range')).toHaveAttribute('max', '4');
  expect(calls.filter((c) => c.path === '/api/tutor/entry/svg-animation').at(-1)).toEqual({
    method: 'POST',
    path: '/api/tutor/entry/svg-animation',
    body: { lang: 'zh', regenerate: true },
  });

  await dialog.locator('.dialogfoot button').filter({ hasText: '关闭' }).click();
  await expect(dialog).toHaveCount(0);
});

test('错题 SVG 有缓存时直接展示，不调用 AI 生成', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const cached = animation('缓存版', '2s');
  const calls = await install(page, { svgCached: cached });
  await page.goto('/#/notes/entry');
  await page.locator('.sheet-actions').getByRole('button', { name: '错题 SVG' }).click();
  const dialog = page.locator('dialog.svg-dialog');
  const frame = dialog.frameLocator('iframe.svg-frame');
  await expect(frame.locator('text')).toHaveText('缓存版', { timeout: 10000 });
  await expect(dialog.locator('.svg-range')).toHaveAttribute('max', '2');
  await expect(dialog.locator('.svg-regenerate')).toBeVisible();
  await expect(dialog.locator('.svg-generate')).toHaveCount(0);
  expect(calls.filter((c) => c.path === '/api/tutor/entry/svg-animation')).toEqual([
    { method: 'GET', path: '/api/tutor/entry/svg-animation', body: undefined },
  ]);
});

test('错题 SVG 生成失败时保留弹层并提供重试', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  let fail = true;
  await install(page, {
    svgPost: () =>
      fail
        ? { status: 502, json: { code: 'aiError' } }
        : { status: 200, json: { svgAnimation: animation('重试成功', '3s'), cached: false } },
  });
  await page.goto('/#/notes/entry');
  await page.locator('.sheet-actions').getByRole('button', { name: '错题 SVG' }).click();
  const dialog = page.locator('dialog.svg-dialog');
  await expect(dialog.getByRole('alert')).toContainText('暂时无法获取 AI 结果');
  await expect(dialog.locator('.svg-empty')).toBeVisible();
  fail = false;
  await dialog.locator('.svg-generate').click();
  const frame = dialog.frameLocator('iframe.svg-frame');
  await expect(frame.locator('text')).toHaveText('重试成功', { timeout: 10000 });
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});

test('举一反三：选难度、生成同类题、AI 判错后可保存并查看', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const calls = await install(page);
  await page.goto('/#/notes/entry');
  await page.locator('.sheet-actions').getByRole('button', { name: '举一反三' }).click();

  const dialog = page.locator('dialog.practice-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: '举一反三' })).toBeVisible();
  const levels = dialog.locator('.practice-difficulty');
  await expect(levels).toHaveText(['简单', '适中', '困难', '挑战']);
  await expect(dialog.locator('.practice-difficulty[aria-pressed="true"]')).toHaveText('适中');

  await dialog.getByRole('button', { name: '困难' }).click();
  await expect(dialog.locator('.practice-difficulty[aria-pressed="true"]')).toHaveText('困难');
  await dialog.locator('.practice-generate').click();

  await expect(dialog.locator('.practice-question')).toContainText('求函数');
  await expect(dialog.locator('.practice-question .katex').first()).toBeVisible();
  await expect(dialog.locator('.practice-badge')).toHaveText('困难');
  const similar = calls.filter((c) => c.path === '/api/tutor/entry/similar');
  expect(similar).toEqual([
    { method: 'POST', path: '/api/tutor/entry/similar', body: { difficulty: 'hard', lang: 'zh' } },
  ]);

  await dialog.locator('#practice-answer-input').fill('最小值为 0。');
  await dialog.locator('.practice-submit').click();
  await expect(dialog.locator('.practice-result.wrong')).toBeVisible();
  await expect(dialog.locator('.practice-result-title')).toHaveText('回答有误');
  await expect(dialog.locator('.practice-reason')).toContainText('最小值应为 -4');
  const grade = calls.filter((c) => c.path === '/api/tutor/entry/grade');
  expect(grade).toHaveLength(1);
  expect(grade[0].body).toMatchObject({
    questionText: '求函数 $g(x)=x^{2}-6x+5$ 在区间 $[0,4]$ 上的最小值。',
    answerText: '最小值为 -4。',
    analysis: '配方得 $g(x)=(x-3)^{2}-4$。\n顶点 $x=3$ 在区间内，所以最小值为 $-4$。',
    userAnswer: '最小值为 0。',
    difficulty: 'hard',
    lang: 'zh',
  });

  await dialog.locator('.practice-save').click();
  await expect(dialog.locator('.practice-saved')).toBeVisible();
  await expect(dialog.locator('.practice-view')).toBeVisible();
  const saved = calls.filter((c) => c.path === '/api/notes' && c.method === 'POST');
  expect(saved).toHaveLength(1);
  expect(saved[0].body).toEqual({
    subject: '数学',
    questionText: '求函数 $g(x)=x^{2}-6x+5$ 在区间 $[0,4]$ 上的最小值。',
    answerText: '最小值为 -4。',
    analysis: '配方得 $g(x)=(x-3)^{2}-4$。\n顶点 $x=3$ 在区间内，所以最小值为 $-4$。',
    wrongAnswerText: '最小值为 0。',
    mistakeAnalysis: '最小值应为 -4，注意顶点在区间内。',
    errorType: '计算错误',
    knowledgePoints: ['二次函数', '区间最值'],
    source: 'AI举一反三',
    userNotes: '',
    originalImageUrl: '',
  });

  await dialog.locator('.practice-view').click();
  await expect(page).toHaveURL(/#\/notes\/ai-saved$/);
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.saved-sheet')).toContainText('求函数');
});

test('举一反三：答对后保存不带错答与错因', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const calls = await install(page);
  await page.goto('/#/notes/entry');
  await page.locator('.sheet-actions').getByRole('button', { name: '举一反三' }).click();

  const dialog = page.locator('dialog.practice-dialog');
  await dialog.locator('.practice-generate').click();
  await expect(dialog.locator('.practice-question')).toBeVisible();
  await dialog.locator('#practice-answer-input').fill('最小值为 -4。');
  await dialog.locator('.practice-submit').click();
  await expect(dialog.locator('.practice-result.correct')).toBeVisible();

  await dialog.locator('.practice-save').click();
  await expect(dialog.locator('.practice-saved')).toBeVisible();
  const saved = calls.filter((c) => c.path === '/api/notes' && c.method === 'POST');
  expect(saved[0].body).toMatchObject({
    wrongAnswerText: '',
    mistakeAnalysis: '',
    source: 'AI举一反三',
  });
});
