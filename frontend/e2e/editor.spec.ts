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

// 1×1 透明 PNG，用于验证上传原图与预览。
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

type Call = { method: string; path: string; body?: Record<string, unknown> };

async function install(page: Page) {
  const calls: Call[] = [];
  const notes: Note[] = [];
  const drafts: Note[] = [{ ...draft, knowledgePoints: [...draft.knowledgePoints] }];
  const folders: Record<string, string[]> = { 数学: ['二次函数', '方程'], 物理: ['力学'] };
  let seq = 0;
  let failPost = false;
  let postDelay = 0;

  const summary = (url: URL) => {
    const subject = url.searchParams.get('subject') || '';
    const scoped = subject ? notes.filter((n) => n.subject === subject) : notes;
    const subjects = [...new Set(notes.map((n) => n.subject).filter(Boolean))].map((name) => ({
      name,
      count: notes.filter((n) => n.subject === name).length,
      mastered: notes.filter((n) => n.subject === name && n.masteryLevel === 2).length,
      addedToday: notes.filter((n) => n.subject === name).length,
    }));
    return {
      drafts: drafts.map((d) => ({
        id: d.id,
        version: d.version,
        questionText: d.questionText,
        subject: d.subject,
        updatedAt: d.createdAt,
      })),
      items: scoped.map((n) => ({
        id: n.id,
        subject: n.subject,
        questionText: n.questionText,
        knowledgePoints: n.knowledgePoints,
        masteryLevel: n.masteryLevel,
        errorType: n.errorType,
        folder: n.folder || undefined,
        date: day,
        time: '10:00',
      })),
      today: day,
      total: scoped.length,
      overview: {
        total: notes.length,
        mastered: notes.filter((n) => n.masteryLevel === 2).length,
        addedToday: notes.length,
        subjects,
      },
      folders: (folders[subject] || []).map((name) => ({ name, count: 1, mastered: 0 })),
    };
  };

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const body = req.postDataJSON?.() as Record<string, unknown> | undefined;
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
          configured: true,
        },
      });
    if (url.pathname === '/api/notes' && method === 'GET') return route.fulfill({ json: summary(url) });
    if (url.pathname === '/api/notes' && method === 'POST') {
      calls.push({ method, path: url.pathname, body });
      if (postDelay) await new Promise((r) => setTimeout(r, postDelay));
      if (failPost) return route.fulfill({ status: 500, json: { code: 'failed' } });
      const saved: Note = {
        ...blank,
        ...(body as Partial<Note>),
        id: 'n' + ++seq,
        draft: false,
        local: false,
        version: 1,
        masteryLevel: 0,
        createdAt: Date.now(),
        knowledgePoints: [...((body?.knowledgePoints as string[]) || [])],
      };
      notes.unshift(saved);
      if (saved.subject && saved.folder && saved.folder !== '未分类') {
        folders[saved.subject] = [...new Set([...(folders[saved.subject] || []), saved.folder])];
      }
      return route.fulfill({ json: saved });
    }
    const noteMatch = url.pathname.match(/^\/api\/notes\/([^/]+)$/);
    if (noteMatch) {
      const id = noteMatch[1];
      if (method === 'GET') {
        const found = drafts.find((d) => d.id === id) || notes.find((n) => n.id === id);
        return route.fulfill({ status: found ? 200 : 404, json: found || { code: 'notFound' } });
      }
      if (method === 'PUT') {
        calls.push({ method, path: url.pathname, body });
        const draftIndex = drafts.findIndex((d) => d.id === id);
        if (draftIndex >= 0) {
          drafts.splice(draftIndex, 1);
          const saved: Note = {
            ...blank,
            ...draft,
            ...(body as Partial<Note>),
            id: 'n' + ++seq,
            draft: false,
            version: 1,
            knowledgePoints: [...((body?.knowledgePoints as string[]) || [])],
          };
          notes.unshift(saved);
          return route.fulfill({ json: saved });
        }
        const index = notes.findIndex((n) => n.id === id);
        const updated: Note = {
          ...notes[index],
          ...(body as Partial<Note>),
          id,
          draft: false,
          version: (notes[index]?.version || 1) + 1,
          knowledgePoints: [...((body?.knowledgePoints as string[]) || [])],
        };
        if (index >= 0) notes[index] = updated;
        return route.fulfill({ json: updated });
      }
    }
    if (url.pathname.endsWith('/messages')) return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });

  return {
    calls,
    notes,
    drafts,
    setFailPost: (value: boolean) => (failPost = value),
    setPostDelay: (value: number) => (postDelay = value),
  };
}

async function openDraft(page: Page) {
  await page.goto('/#/notes/d1');
  await page.locator('.result-save').click();
  await expect(page.locator('dialog[open] h2')).toHaveText('保存到错题本');
}

async function openDirect(page: Page) {
  await page.goto('/');
  await page.locator('.quick-card.direct').click();
  await expect(page.locator('dialog[open] h2')).toHaveText('录入错题');
}

test('AI解析结果完整预填到录入表单，所有分组默认展开', async ({ page }) => {
  await install(page);
  await openDraft(page);
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('.editor-subtitle')).toHaveText('已根据解析结果填写，可以继续修改。');
  await expect(dialog.locator('.editor-restore')).toHaveText('恢复解析');
  await expect(dialog.locator('[name=subject]')).toHaveValue('数学');
  await expect(dialog.locator('[name=questionText]')).toHaveValue(draft.questionText);
  await expect(dialog.locator('[name=wrongAnswerText]')).toHaveValue(draft.wrongAnswerText);
  await expect(dialog.locator('[name=answerText]')).toHaveValue(draft.answerText);
  await expect(dialog.locator('[name=analysis]')).toHaveValue(draft.analysis);
  await expect(dialog.locator('[name=mistakeAnalysis]')).toHaveValue(draft.mistakeAnalysis);
  await expect(dialog.locator('[name=cause]')).toHaveValue('计算错误');
  await expect(dialog.locator('[name=tags]')).toHaveValue('二次函数、区间最值');
  await expect(dialog.locator('[name=source]')).toHaveValue(draft.source);
  await expect(dialog.locator('[name=userNotes]')).toHaveValue(draft.userNotes);
  await expect(dialog.locator('.editor-image img')).toHaveAttribute('src', /^data:image/);
  await expect(dialog.locator('.edit-block')).toHaveCount(4);
  await expect(dialog.locator('[data-group=classify]')).toBeVisible();
  await expect(dialog.locator('[data-group=notes]')).toBeVisible();
  await expect(dialog.locator('.editor-more')).toHaveCount(0);
  await expect(dialog.locator('.tag-choices .tag')).toHaveCount(2);
  const panel = await dialog.evaluate((el) => {
    const style = getComputedStyle(el);
    const body = el.querySelector('.modal-body')!;
    return {
      width: el.offsetWidth,
      radius: style.borderRadius,
      background: style.backgroundColor,
      bodyOverflow: getComputedStyle(body).overflowY,
      cols: getComputedStyle(el.querySelector('#note-editor')!).gridTemplateColumns,
      gap: getComputedStyle(el.querySelector('#note-editor')!).columnGap,
      questionHeight: (el.querySelector('[name=questionText]') as HTMLElement).offsetHeight,
      analysisHeight: (el.querySelector('[name=analysis]') as HTMLElement).offsetHeight,
    };
  });
  expect(panel.width).toBeGreaterThanOrEqual(980);
  expect(panel.width).toBeLessThanOrEqual(1080);
  expect(panel.radius).toBe('20px');
  expect(panel.background).toBe('rgb(255, 255, 255)');
  expect(panel.bodyOverflow).toBe('auto');
  expect(panel.gap).toBe('32px');
  expect(panel.cols.split(' ')).toHaveLength(2);
  expect(panel.questionHeight).toBeGreaterThanOrEqual(130);
  expect(panel.analysisHeight).toBeGreaterThanOrEqual(150);
  // 只有一个统一滚动区，页眉页脚不随内容滚动。
  await expect(dialog.locator('.modal-body')).toHaveCSS('overflow-y', 'auto');
  await expect(dialog.locator('.dialoghdr')).toHaveCSS('flex-shrink', '0');
});

test('修改预填内容后取消，原解析结果保持不变；再次打开仍是原始解析', async ({ page }) => {
  await install(page);
  await openDraft(page);
  const dialog = page.locator('dialog[open]');
  await dialog.locator('[name=questionText]').fill('被修改的题干');
  await dialog.locator('[name=analysis]').fill('被修改的思路');
  await dialog.locator('[name=answerText]').fill('被修改的答案');
  await expect(dialog.locator('.unsaved-hint')).toBeVisible();
  await dialog.locator('.foot-right .secondary').click();
  await expect(page.locator('.confirm-dialog')).toBeVisible();
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  // 仍然停留在当前解析页，原解析未被表单编辑污染。
  await expect(page.locator('.result-page')).toContainText('已知函数');
  await expect(page.locator('.result-page')).toContainText('第一步：配方');
  await page.locator('.result-save').click();
  await expect(page.locator('dialog[open] h2')).toHaveText('保存到错题本');
  const again = page.locator('dialog[open]');
  await expect(again.locator('[name=questionText]')).toHaveValue(draft.questionText);
  await expect(again.locator('[name=analysis]')).toHaveValue(draft.analysis);
  await expect(again.locator('[name=answerText]')).toHaveValue(draft.answerText);
  await expectFreshDraft(page);
});

// 重新打开后不应残留上一次的编辑内容。
async function expectFreshDraft(page: Page) {
  const again = page.locator('dialog[open]');
  await expect(again.locator('.unsaved-hint')).toHaveCount(0);
  await expect(again.locator('[name=userNotes]')).toHaveValue(draft.userNotes);
}

test('首页直接录入是空白表单，更多信息默认收起，校验失败自动定位', async ({ page }) => {
  await install(page);
  // 先看一份 AI 草稿再回首页，确认不会有任何残留。
  await openDraft(page);
  await page.keyboard.press('Escape');
  await openDirect(page);
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('.title-icon')).toHaveCount(0);
  await expect(dialog.locator('.editor-subtitle')).toHaveCount(0);
  await expect(dialog.locator('.editor-restore')).toHaveCount(0);
  await expect(dialog.locator('[name=subject]')).toHaveValue('');
  for (const name of ['questionText', 'wrongAnswerText', 'answerText', 'analysis', 'mistakeAnalysis', 'source', 'userNotes', 'tags'])
    await expect(dialog.locator(`[name=${name}]`)).toHaveValue('');
  await expect(dialog.locator('[name=cause]')).toHaveValue('待确认');
  await expect(dialog.locator('.editor-image')).toHaveCount(0);
  await expect(dialog.locator('[data-group=classify]')).toBeHidden();
  await expect(dialog.locator('[data-group=notes]')).toBeHidden();
  await expect(dialog.locator('.fix-more')).toBeHidden();
  await expect(dialog.locator('.foot-clear')).toBeDisabled();
  expect(await page.evaluate(() => document.querySelector('dialog[open]')!.textContent!.includes('已知函数'))).toBe(false);
  // 保存校验：定位到第一个错误字段并显示文字说明。
  await dialog.locator('.foot-right .primary').click();
  await expect(dialog.locator('.field-error')).toHaveCount(2);
  await expect(dialog.locator('.field-error').first()).toHaveText('请选择学科。');
  await expect(dialog.locator('[name=subject]')).toBeFocused();
  await expect(dialog.locator('[name=subject]')).toHaveAttribute('aria-invalid', 'true');
  await dialog.locator('.editor-more').click();
  await expect(dialog.locator('[data-group=classify]')).toBeVisible();
  await expect(dialog.locator('[data-group=notes]')).toBeVisible();
});

test('保存直接录入题目后，再次打开不残留上一题，首页与错题本同步刷新', async ({ page }) => {
  const store = await install(page);
  await openDirect(page);
  const dialog = page.locator('dialog[open]');
  const question = '解方程 $x^2-5x+6=0$。';
  await dialog.locator('[name=subject]').selectOption('数学');
  await dialog.locator('[name=questionText]').fill(question);
  await dialog.locator('[name=wrongAnswerText]').fill('x = 2');
  await dialog.locator('[name=answerText]').fill('x = 2 或 x = 3');
  await dialog.locator('[name=analysis]').fill('因式分解得 $(x-2)(x-3)=0$。\n所以 $x=2$ 或 $x=3$。');
  await dialog.locator('.editor-more').click();
  await dialog.locator('[name=tags]').fill('一元二次方程、因式分解');
  await dialog.locator('.studio-new-folder').click();
  await dialog.locator('[name=newFolder]').fill('方程与不等式');
  await dialog.locator('[name=source]').fill('课后练习');
  await dialog.locator('[name=userNotes]').fill('注意检查符号');
  // 上传原图 + 公式预览。
  await dialog.locator('input[type=file]').setInputFiles({ name: 'q.png', mimeType: 'image/png', buffer: png });
  await expect(dialog.locator('.editor-image img')).toHaveAttribute('src', /^data:image/);
  await expect(dialog.locator('.formula-preview .katex')).toHaveCount(1);
  await dialog.locator('.foot-right .primary').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/notes\/n1/);
  expect(store.notes).toHaveLength(1);
  expect(store.calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  const post = store.calls.find((c) => c.method === 'POST')!.body!;
  expect(post).toMatchObject({ subject: '数学', questionText: question, folder: '方程与不等式', source: '课后练习' });
  expect(post.knowledgePoints).toEqual(['一元二次方程', '因式分解']);
  expect(String(post.originalImageUrl)).toMatch(/^data:image/);
  // 首页最近录入与学科数量更新。
  await page.goto('/');
  await expect(page.locator('.recent-row')).toContainText('解方程');
  await expect(page.locator('.subject-nav a').first().locator('small')).toHaveText('1');
  // 错题本列表包含这道题。
  await page.locator('.rail-link[href="#/notebooks"]').click();
  await expect(page.locator('#main-content')).toContainText('解方程');
  // 再次打开直接录入，必须是空白状态，不残留：题干/原图/学科/答案/思路/错因/标签/知识点/备注/ID。
  await page.goto('/');
  await page.locator('.quick-card.direct').click();
  const fresh = page.locator('dialog[open]');
  await expect(fresh.locator('[name=subject]')).toHaveValue('');
  await expect(fresh.locator('[name=questionText]')).toHaveValue('');
  await expect(fresh.locator('.editor-image')).toHaveCount(0);
  await expect(fresh.locator('.tag-choices')).toHaveCount(0);
  await expect(fresh.locator('.formula-preview')).toHaveCount(0);
  await expect(fresh.locator('[data-group=classify]')).toBeHidden();
  await expect(fresh.locator('[data-group=notes]')).toBeHidden();
  await expect(fresh.locator('.foot-clear')).toBeDisabled();
  // 保存第二次时是新建（POST），不会覆盖上一道题。
  await fresh.locator('[name=subject]').selectOption('物理');
  await fresh.locator('[name=questionText]').fill('一个物体做匀速直线运动，求速度。');
  await fresh.locator('.foot-right .primary').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect.poll(() => store.notes.length).toBe(2);
  await expect.poll(() => store.notes.find((n) => n.id === 'n1')?.questionText).toBe(question);
});

test('恢复解析只恢复解析字段，不覆盖额外填写的个人备注与来源', async ({ page }) => {
  await install(page);
  await openDraft(page);
  const dialog = page.locator('dialog[open]');
  await dialog.locator('[name=questionText]').fill('临时改的题干');
  await dialog.locator('[name=analysis]').fill('临时改的思路');
  await dialog.locator('[name=tags]').fill('临时标签');
  await dialog.locator('[name=userNotes]').fill('我自己的笔记');
  await dialog.locator('[name=source]').fill('我自己补的来源');
  await dialog.locator('.editor-restore').click();
  await expect(page.locator('.confirm-dialog')).toBeVisible();
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(dialog.locator('[name=questionText]')).toHaveValue(draft.questionText);
  await expect(dialog.locator('[name=analysis]')).toHaveValue(draft.analysis);
  await expect(dialog.locator('[name=answerText]')).toHaveValue(draft.answerText);
  await expect(dialog.locator('[name=mistakeAnalysis]')).toHaveValue(draft.mistakeAnalysis);
  await expect(dialog.locator('[name=tags]')).toHaveValue('二次函数、区间最值');
  await expect(dialog.locator('[name=userNotes]')).toHaveValue('我自己的笔记');
  await expect(dialog.locator('[name=source]')).toHaveValue('我自己补的来源');
  await expect(dialog.locator('.unsaved-hint')).toBeVisible();
});

test('切换学科会刷新可选分类但保留已填知识点；可新建分类并校验无效分类名', async ({ page }) => {
  const store = await install(page);
  await openDirect(page);
  const dialog = page.locator('dialog[open]');
  await dialog.locator('[name=subject]').selectOption('数学');
  await dialog.locator('.editor-more').click();
  await expect(dialog.locator('[name=folder]')).toBeEnabled();
  await expect(dialog.locator('[name=folder] option')).toContainText(['跟随第一个知识点', '二次函数', '方程', '未分类']);
  await dialog.locator('[name=folder]').selectOption('二次函数');
  await dialog.locator('[name=tags]').fill('二次函数、最值');
  // 主动改学科：分类刷新，知识点不被静默删除。
  await dialog.locator('[name=subject]').selectOption('物理');
  await expect
    .poll(async () => dialog.locator('[name=folder] option').allTextContents())
    .toContain('力学');
  await expect(dialog.locator('[name=folder] option').first()).toHaveText('跟随第一个知识点');
  expect(await dialog.locator('[name=folder]').evaluate((el: HTMLSelectElement) => el.selectedOptions[0].textContent!.trim())).toBe(
    '跟随第一个知识点',
  );
  await expect(dialog.locator('[name=tags]')).toHaveValue('二次函数、最值');
  await expect(dialog.locator('.tag-choices .tag')).toHaveCount(2);
  // 新建分类：重名校验显示在字段旁。
  await dialog.locator('.studio-new-folder').click();
  await dialog.locator('[name=newFolder]').fill('力学');
  await dialog.locator('[name=questionText]').fill('斜面上的物块受力分析');
  await dialog.locator('.foot-right .primary').click();
  await expect(dialog.locator('#ed-folder-err')).toHaveText('该名称已存在，请直接选择。');
  await expect(dialog.locator('[name=newFolder]')).toBeFocused();
  await dialog.locator('[name=newFolder]').fill('力学进阶');
  await dialog.locator('.foot-right .primary').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const post = store.calls.find((c) => c.method === 'POST')!.body!;
  expect(post.folder).toBe('力学进阶');
  expect(post.subject).toBe('物理');
  expect(post.knowledgePoints).toEqual(['二次函数', '最值']);
});

test('清空重写需要确认并恢复空白，图片与知识点标签一起清空', async ({ page }) => {
  await install(page);
  await openDirect(page);
  const dialog = page.locator('dialog[open]');
  await dialog.locator('[name=subject]').selectOption('数学');
  await dialog.locator('[name=questionText]').fill('待清空的题目');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'q.png', mimeType: 'image/png', buffer: png });
  await expect(dialog.locator('.editor-image')).toBeVisible();
  await dialog.locator('.editor-more').click();
  await dialog.locator('[name=tags]').fill('代数、方程');
  await expect(dialog.locator('.tag-choices .tag')).toHaveCount(2);
  await dialog.locator('.foot-clear').click();
  await expect(page.locator('.confirm-dialog')).toBeVisible();
  await page.locator('.confirm-dialog .secondary').click();
  await expect(dialog.locator('[name=questionText]')).toHaveValue('待清空的题目');
  await dialog.locator('.foot-clear').click();
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(dialog.locator('[name=subject]')).toHaveValue('');
  await expect(dialog.locator('[name=questionText]')).toHaveValue('');
  await expect(dialog.locator('.editor-image')).toHaveCount(0);
  await expect(dialog.locator('[name=tags]')).toHaveValue('');
  await expect(dialog.locator('[data-group=classify]')).toBeHidden();
  await expect(dialog.locator('.foot-clear')).toBeDisabled();
  await expect(dialog.locator('.unsaved-hint')).toHaveCount(0);
});

test('保存期间禁用重复提交，多次点击只产生一条记录', async ({ page }) => {
  const store = await install(page);
  await openDirect(page);
  const dialog = page.locator('dialog[open]');
  await dialog.locator('[name=subject]').selectOption('数学');
  await dialog.locator('[name=questionText]').fill('连续点击保存测试');
  store.setPostDelay(400);
  await dialog.locator('.foot-right .primary').evaluate((el: HTMLButtonElement) => {
    el.click();
    el.click();
    el.click();
  });
  await expect(dialog.locator('.foot-right .primary')).toBeDisabled();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(store.calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  expect(store.notes).toHaveLength(1);
});

test('保存失败保留全部输入并可重新提交', async ({ page }) => {
  const store = await install(page);
  store.setFailPost(true);
  await openDirect(page);
  const dialog = page.locator('dialog[open]');
  const question = '保存失败也不能丢的题目';
  await dialog.locator('[name=subject]').selectOption('数学');
  await dialog.locator('[name=questionText]').fill(question);
  await dialog.locator('[name=answerText]').fill('答案 42');
  await dialog.locator('[name=analysis]').fill('第一步。\n第二步。');
  await dialog.locator('.foot-right .primary').click();
  await expect(dialog.locator('.dialogfoot .mini-hint.danger')).toBeVisible();
  await expect(dialog.locator('[name=questionText]')).toHaveValue(question);
  await expect(dialog.locator('[name=answerText]')).toHaveValue('答案 42');
  await expect(dialog.locator('[name=analysis]')).toHaveValue('第一步。\n第二步。');
  expect(store.notes).toHaveLength(0);
  store.setFailPost(false);
  await dialog.locator('.foot-right .primary').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(store.notes).toHaveLength(1);
  expect(store.notes[0].questionText).toBe(question);
});

test('AI预填保存后草稿转为错题，不出现重复记录', async ({ page }) => {
  const store = await install(page);
  await openDraft(page);
  const dialog = page.locator('dialog[open]');
  await dialog.locator('[name=wrongAnswerText]').fill('x = 2');
  await dialog.locator('.foot-right .primary').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect.poll(() => store.notes.length).toBe(1);
  expect(store.drafts).toHaveLength(0);
  expect(store.notes[0].draft).toBe(false);
  expect(store.notes[0].knowledgePoints).toEqual(['二次函数', '区间最值']);
  expect(store.calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
});
