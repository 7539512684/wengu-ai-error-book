import { expect, test, type Page } from '@playwright/test';
import { blank, type Note } from '../src/model';

// 最后一阶段回归：覆盖流程 A–H、关键异常、八档视口与可访问性。
// 所有数据都来自内存中的模拟接口，不会读写任何真实学习账号。

const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const now = Date.UTC(2026, 11, 20, 6, 0);
const photo =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="140"><rect width="360" height="140" fill="#fff"/><text x="22" y="82" font-size="30" fill="#222">x² − 5x + 6 = 0</text></svg>',
  );

type State = {
  profile: Record<string, unknown>;
  notes: Note[];
  drafts: Note[];
  requests: { method: string; path: string; body: any }[];
  solveCount: number;
  readFailures: number;
  solveFailures: number;
  saveFailures: number;
  chatReply: string;
};

type Options = {
  configured?: boolean;
  notes?: Partial<Note>[];
  drafts?: Partial<Note>[];
  readFailures?: number;
  solveFailures?: number;
  saveFailures?: number;
};

function seedFor(i: number, extra: Partial<Note> = {}): Note {
  const subjects = ['数学', '物理', '英语', '化学', '语文', '地理'];
  return {
    ...blank,
    id: 'n' + (i + 1),
    version: 1,
    draft: false,
    local: false,
    masteryLevel: 0,
    subject: subjects[i % subjects.length],
    questionText:
      i === 0
        ? '已知函数 $f(x)=x^{2}-4x+3$，求在区间 $[0,3]$ 上的最大值和最小值。'
        : `第 ${i + 1} 题：质量为 2kg 的物体从斜面顶端由静止下滑，求到达底端时的速度。`,
    wrongAnswerText: 'x = -2',
    answerText: 'x = 2 或 x = 3',
    analysis: '第一步：整理方程。\n\n第二步：因式分解。\n\n第三步：写出两个根。',
    mistakeAnalysis: '因式分解时符号写错。',
    errorType: '计算错误',
    knowledgePoints: ['二次函数', '区间最值'],
    date: day,
    time: '10:0' + (i % 10),
    createdAt: now - i * 3600000,
    ...extra,
  };
}

const makeDraft = (id: string, extra: Partial<Note> = {}): Note => ({
  ...blank,
  id,
  version: 2,
  draft: true,
  local: false,
  masteryLevel: 0,
  subject: '数学',
  questionText: '已知函数 $f(x)=x^{2}-4x+3$，求在区间 $[0,3]$ 上的最大值和最小值。',
  wrongAnswerText: '最大值为 3，最小值为 0。',
  answerText: '$f(x)=(x-2)^{2}-1$，最大值为 $3$，最小值为 $-1$。',
  analysis: '第一步：配方。\n$$f(x)=(x-2)^{2}-1$$\n第二步：比较端点与顶点。',
  mistakeAnalysis: '配方时把常数项符号写错。',
  errorType: '计算错误',
  knowledgePoints: ['二次函数', '区间最值'],
  originalImageUrl: photo,
  date: day,
  time: '11:20',
  createdAt: now,
  ...extra,
});

function overviewOf(notes: Note[]) {
  const list = notes.filter((n) => !n.draft);
  const map = new Map<string, { name: string; count: number; mastered: number; addedToday: number }>();
  for (const n of list) {
    const row = map.get(n.subject) || { name: n.subject, count: 0, mastered: 0, addedToday: 0 };
    row.count += 1;
    if (n.masteryLevel === 2) row.mastered += 1;
    if (n.date === day) row.addedToday += 1;
    map.set(n.subject, row);
  }
  return {
    total: list.length,
    mastered: list.filter((n) => n.masteryLevel === 2).length,
    addedToday: list.filter((n) => n.date === day).length,
    subjects: [...map.values()],
    archived: [],
  };
}

async function install(page: Page, options: Options = {}): Promise<State> {
  const state: State = {
    profile: {
      id: 'u-final',
      name: '林小满',
      email: 'final@example.test',
      stage: '高中',
      theme: 'light',
      lang: 'zh',
      aiConsent: true,
      configured: options.configured ?? true,
    },
    notes: options.notes ? options.notes.map((n, i) => seedFor(i, n)) : [seedFor(0), seedFor(1)],
    drafts: (options.drafts || []).map((d, i) => makeDraft(String(d.id || 'd' + (i + 1)), d)),
    requests: [],
    solveCount: 0,
    readFailures: options.readFailures ?? 0,
    solveFailures: options.solveFailures ?? 0,
    saveFailures: options.saveFailures ?? 0,
    chatReply: '换一种思路：先配方，再比较顶点和端点。',
  };
  let serial = 0;
  const json = (route: any, body: unknown, status = 200) => route.fulfill({ status, json: body });
  const all = () => [...state.notes, ...state.drafts];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const q = url.searchParams;
    const method = req.method();
    let body: any;
    try {
      body = req.postDataJSON?.();
    } catch {
      body = undefined;
    }
    state.requests.push({ method, path: p, body });
    if (p === '/api/me') {
      if (method === 'PUT') state.profile = { ...state.profile, ...body };
      return json(route, state.profile);
    }
    if (p === '/api/auth/logout') return route.fulfill({ status: 204 });
    if (p === '/api/notes' && method === 'GET') {
      let items = state.notes.filter((n) => !n.draft);
      const status = q.get('status');
      if (status === 'review') items = items.filter((n) => n.masteryLevel !== 2);
      if (status === 'mastered') items = items.filter((n) => n.masteryLevel === 2);
      const subject = q.get('subject');
      if (subject) items = items.filter((n) => n.subject === subject);
      const kw = (q.get('q') || '').trim().toLowerCase();
      if (kw)
        items = items.filter((n) =>
          [n.questionText, n.knowledgePoints.join(''), n.errorType, n.mistakeAnalysis]
            .join(' ')
            .toLowerCase()
            .includes(kw),
        );
      const total = items.length;
      const limit = Number(q.get('limit') || 20);
      const pageNo = Number(q.get('page') || 1);
      const review = state.notes.filter((n) => !n.draft && n.masteryLevel !== 2);
      const out: Record<string, unknown> = {
        items: items.slice((pageNo - 1) * limit, pageNo * limit),
        total,
        today: day,
        reviewTotal: review.length,
        overview: overviewOf(state.notes),
        folders: [
          { name: '二次函数', count: 1, mastered: 0 },
          { name: '', count: Math.max(0, state.notes.length - 1), mastered: 0 },
        ],
        drafts: state.drafts.map((d) => ({
          id: d.id,
          version: d.version,
          questionText: d.questionText,
          subject: d.subject,
          updatedAt: d.createdAt,
        })),
      };
      if (q.get('preview') === 'review' && review.length) {
        out.reviewPreview = {
          noteId: review[0].id,
          subject: review[0].subject,
          questionText: review[0].questionText,
          knowledgePoints: review[0].knowledgePoints,
          round: '',
          finished: 0,
          total: review.length,
        };
      }
      return json(route, out);
    }
    if (p === '/api/notes' && method === 'POST') {
      const newId = 'created-' + ++serial;
      const note: Note = {
        ...blank,
        ...body,
        id: newId,
        version: 1,
        draft: false,
        local: false,
        masteryLevel: 0,
        date: day,
        time: '14:30',
        createdAt: Date.now(),
      };
      state.notes.unshift(note);
      return json(route, note);
    }
    if (p === '/api/notes/sections' && method === 'POST')
      return json(route, { id: 'sec-' + ++serial, name: body?.name || '', count: 0, mastered: 0 });
    if (p === '/api/tutor/read' && method === 'POST') {
      if (state.readFailures > 0) {
        state.readFailures -= 1;
        return json(route, { code: 'aiError' }, 502);
      }
      return json(route, {
        questionText: '解方程 x² − 5x + 6 = 0',
        wrongAnswerText: 'x = 2',
      });
    }
    if (p === '/api/tutor/solve' && method === 'POST') {
      if (state.solveFailures > 0) {
        state.solveFailures -= 1;
        return json(route, { code: 'failed' }, 502);
      }
      state.solveCount += 1;
      const id = 'solved-' + state.solveCount;
      const questionText = String(body?.questionText || '');
      const textDraft: Note = {
        ...makeDraft(id),
        version: 1 + state.solveCount,
        subject: body?.subject || '数学',
        questionText,
        wrongAnswerText: body?.wrongAnswerText || '',
        originalImageUrl: body?.originalImageUrl || '',
        answerText: /3x/.test(questionText) ? 'x = 3' : /2x/.test(questionText) ? 'x = 6' : 'x = 2 或 x = 3',
        analysis: /3x/.test(questionText)
          ? '移项得 $3x=9$。\n\n两边同除以 3，得 $x=3$。'
          : '先整理方程，再进行因式分解。',
        mistakeAnalysis: body?.wrongAnswerText ? '计算时漏掉了符号。' : '',
        errorType: body?.wrongAnswerText ? '计算错误' : '待确认',
        local: state.profile.configured === false,
      };
      state.drafts.unshift(textDraft);
      return json(route, textDraft);
    }
    const chat = p.match(/^\/api\/tutor\/([^/]+)\/chat$/);
    if (chat && method === 'POST') {
      const note = all().find((n) => n.id === decodeURIComponent(chat[1]));
      return json(route, {
        role: 'assistant',
        baseVersion: note?.version || 1,
        content: state.chatReply,
        suggestion: { analysis: '配方后比较端点与顶点。', answerText: 'x = 2 或 x = 3' },
      });
    }
    const match = p.match(/^\/api\/notes\/([^/]+)$/);
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (id === 'undefined' || !all().some((n) => n.id === id)) return json(route, { code: 'notFound' }, 404);
      const draftIndex = state.drafts.findIndex((d) => d.id === id);
      if (method === 'GET') {
        return json(route, draftIndex >= 0 ? state.drafts[draftIndex] : state.notes.find((n) => n.id === id));
      }
      if (method === 'DELETE') {
        if (draftIndex >= 0) state.drafts.splice(draftIndex, 1);
        else state.notes = state.notes.filter((n) => n.id !== id);
        return route.fulfill({ status: 204 });
      }
      if (method === 'PUT') {
        if (state.saveFailures > 0) {
          state.saveFailures -= 1;
          return json(route, { code: 'failed' }, 500);
        }
        if (draftIndex >= 0) {
          const draft = state.drafts[draftIndex];
          const saved: Note = {
            ...draft,
            ...body,
            draft: false,
            local: false,
            version: draft.version + 1,
            date: day,
            time: '14:40',
            createdAt: draft.createdAt || Date.now(),
          };
          state.drafts.splice(draftIndex, 1);
          state.notes.unshift(saved);
          return json(route, saved);
        }
        const index = state.notes.findIndex((n) => n.id === id);
        const saved: Note = { ...state.notes[index], ...body, version: state.notes[index].version + 1 };
        state.notes[index] = saved;
        return json(route, saved);
      }
      if (method === 'PATCH') {
        if (draftIndex >= 0) {
          const draft = { ...state.drafts[draftIndex], ...body, version: state.drafts[draftIndex].version + 1 };
          state.drafts[draftIndex] = draft;
          return json(route, draft);
        }
        const index = state.notes.findIndex((n) => n.id === id);
        const saved: Note = { ...state.notes[index], ...body, version: state.notes[index].version + 1 };
        state.notes[index] = saved;
        return json(route, saved);
      }
    }
    if (/^\/api\/notes\/[^/]+\/messages$/.test(p)) return json(route, []);
    if (p === '/api/stats') {
      const ov = overviewOf(state.notes);
      return json(route, {
        total: ov.total,
        mastered: ov.mastered,
        days: [],
        subjects: ov.subjects,
        causes: [],
        tags: [],
        roundLimit: 5,
      });
    }
    return json(route, {});
  });
  return state;
}

const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();

// ---------------- 流程 A ----------------
test('流程 A：首页→图片识别→校对→解析结果→问问小温→保存→首页与错题本更新', async ({ page }) => {
  const state = await install(page);
  await page.goto('/');
  await expect(page.locator('.today-review')).toContainText('还有 2 道错题等你复习');
  await expect(page.locator('.recent-row')).toHaveCount(2);

  await page.locator('.quick-card.smart').click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('h2')).toHaveText('智能解析');
  // 选择图片（取消选择不产生队列或报错）
  const fileInput = dialog.locator('input[type=file]').first();
  await fileInput.setInputFiles([]);
  await expect(dialog.locator('.queue-row')).toHaveCount(0);
  // 上传后自动识别并进入校对
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 400, 160);
    ctx.fillStyle = '#111';
    ctx.font = '34px sans-serif';
    ctx.fillText('x² − 5x + 6 = 0', 30, 96);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await fileInput.setInputFiles({ name: 'question.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const proof = dialog.locator('#photo-question');
  await expect(proof).toHaveValue('解方程 x² − 5x + 6 = 0');
  await proof.fill('解方程 x² − 5x + 6 = 0，并写出因式分解过程。');
  await dialog.locator('.wrong-field textarea').fill('x = 1 或 x = 6');
  await dialog.locator('.dialogfoot .primary').click();

  // 进入解析结果页
  await expect(page).toHaveURL(/#\/notes\/solved-\d+$/);
  const draftId = page.url().split('/').pop()!;
  await expect(page.locator('.result-page')).toBeVisible();
  await expect(page.locator('.result-status')).toHaveText('尚未保存');
  await expect(page.locator('.result-solution-head')).toContainText('小温解析');
  await expect(page.locator('.result-question')).toContainText('因式分解过程');
  expect(state.requests.find((r) => r.path === '/api/tutor/solve')?.body).toMatchObject({
    questionText: '解方程 x² − 5x + 6 = 0，并写出因式分解过程。',
    wrongAnswerText: 'x = 1 或 x = 6',
    originalImageUrl: expect.stringMatching(/^data:image\//),
  });

  // 问问小温并采纳前先确认能收到回复
  await page.locator('.result-ask').click();
  const chat = page.locator('#chat');
  await expect(chat.locator('.chat-context')).toContainText('因式分解过程');
  await chat.locator('.welcome-prompts .prompt').first().click();
  await expect(chat.locator('.chat-msg:not(.me) .bubble')).toContainText('先配方', { timeout: 8000 });
  await chat.locator('.chat-close').click();
  await expect(page.locator('#chat')).toHaveCount(0);

  // 保存到错题本
  await page.locator('.result-save').click();
  const editor = page.locator('dialog[open]');
  await expect(editor.locator('h2')).toHaveText('保存到错题本');
  await expect(editor.locator('[name=subject]')).toHaveValue('数学');
  await expect(editor.locator('[name=questionText]')).toHaveValue('解方程 x² − 5x + 6 = 0，并写出因式分解过程。');
  await editor.locator('.foot-right .primary').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  // 草稿转为已保存错题
  await expect(page.locator('h1')).toHaveText('错题详情');
  expect(state.drafts).toHaveLength(0);
  expect(state.notes.map((n) => n.id)).toContain(draftId);

  // 首页与错题本同步更新
  await page.goto('/#/');
  await expect(page.locator('.today-review')).toContainText('还有 3 道错题等你复习');
  await expect(page.locator('.recent-row').first()).toContainText('因式分解过程');
  await page.goto('/#/notebooks');
  await expect(page.locator('.item').filter({ hasText: '因式分解过程' })).toHaveCount(1);
});

// ---------------- 流程 B ----------------
test('流程 B：文字输入→解析→修改题目→重新解析→保存', async ({ page }) => {
  const state = await install(page);
  await page.goto('/');
  await page.locator('.quick-card.smart').click();
  const dialog = page.locator('dialog[open]');
  await dialog.locator('.mode-tabs button').nth(1).click();
  await dialog.locator('#manual-question').fill('解方程 2x + 8 = 20');
  await dialog.locator('.wrong-field textarea').fill('x = 4');
  await dialog.locator('.dialogfoot .primary').click();
  await expect(page).toHaveURL(/#\/notes\/solved-\d+$/);
  const firstId = page.url().split('/').pop()!;
  await expect(page.locator('.result-correct')).toContainText('x = 6');
  await expect(page.locator('.result-wrong')).toContainText('x = 4');

  // 修改题目后重新解析
  await page.locator('.result-edit').click();
  const again = page.locator('dialog[open]');
  await expect(again.locator('.mode-tabs button.on')).toHaveText('文字输入');
  await expect(again.locator('#manual-question')).toHaveValue('解方程 2x + 8 = 20');
  await again.locator('#manual-question').fill('解方程 3x − 9 = 0');
  await again.locator('.dialogfoot .primary').click();
  await expect(page).not.toHaveURL(new RegExp(firstId + '$'));
  await expect(page.locator('.result-correct')).toContainText('x = 3');
  await expect(page.locator('.result-question')).toContainText('3x − 9 = 0');
  expect(state.solveCount).toBe(2);

  // 保存
  await page.locator('.result-save').click();
  const editor = page.locator('dialog[open]');
  await expect(editor.locator('[name=questionText]')).toHaveValue('解方程 3x − 9 = 0');
  await editor.locator('.foot-right .primary').click();
  await expect(page.locator('h1')).toHaveText('错题详情');
  await expect(page.locator('.question-sheet')).toContainText('3x − 9 = 0');
  await expect(page.locator('.question-sheet')).toContainText('x = 3');
});

// ---------------- 流程 C ----------------
test('流程 C：直接录入空白状态→填写保存→再次打开状态隔离', async ({ page }) => {
  await install(page);
  await page.goto('/');
  await page.locator('.quick-card.direct').click();
  let dialog = page.locator('dialog[open]');
  await expect(dialog.locator('h2')).toHaveText('录入错题');
  await expect(dialog.locator('[name=subject]')).toHaveValue('');
  await expect(dialog.locator('[name=questionText]')).toHaveValue('');
  await expect(dialog.locator('.editor-more')).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog.locator('[name=userNotes]')).toBeHidden();
  await dialog.locator('[name=subject]').selectOption('物理');
  await dialog.locator('[name=questionText]').fill('直接录入隔离测试：小车以 4 m/s 匀速行驶 10 s，求路程。');
  await dialog.locator('[name=answerText]').fill('40 m');
  await dialog.locator('.foot-right .primary').click();
  await expect(page.locator('h1')).toHaveText('错题详情');
  await expect(page.locator('.question-sheet')).toContainText('小车以 4 m/s 匀速行驶');

  // 返回首页后再次打开直接录入：必须是全新的空白表单
  await page.goto('/#/');
  await page.locator('.quick-card.direct').click();
  dialog = page.locator('dialog[open]');
  await expect(dialog.locator('[name=subject]')).toHaveValue('');
  await expect(dialog.locator('[name=questionText]')).toHaveValue('');
  await expect(dialog.locator('[name=answerText]')).toHaveValue('');
  await expect(dialog.locator('[name=userNotes]')).toHaveValue('');
  await expect(dialog.locator('.unsaved-hint')).toHaveCount(0);
  await dialog.locator('.foot-right .secondary').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

// ---------------- 流程 D ----------------
test('流程 D：解析结果打开预填表单修改后取消，解析页与直接录入都不被污染', async ({ page }) => {
  const state = await install(page, { drafts: [{ id: 'd1', questionText: '已知函数 $f(x)=x^{2}-4x+3$，求最值。', userNotes: '原始备注' }] });
  await page.goto('/#/notes/d1');
  await expect(page.locator('.result-page')).toBeVisible();
  await page.locator('.result-save').click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('[name=questionText]')).toHaveValue('已知函数 $f(x)=x^{2}-4x+3$，求最值。');
  await dialog.locator('[name=questionText]').fill('被取消的修改');
  await dialog.locator('[name=userNotes]').fill('临时备注');
  await dialog.locator('.foot-right .secondary').click();
  await expect(page.locator('.confirm-dialog')).toBeVisible();
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  // 回到解析页后仍是原始解析
  await expect(page.locator('.result-question')).toContainText('已知函数');
  await expect(page.locator('.result-question')).not.toContainText('被取消的修改');
  expect(state.drafts[0].questionText).toBe('已知函数 $f(x)=x^{2}-4x+3$，求最值。');
  expect(state.drafts[0].userNotes).toBe('原始备注');
  // 直接录入没有旧数据污染
  await page.goto('/#/');
  await page.locator('.quick-card.direct').click();
  const fresh = page.locator('dialog[open]');
  await expect(fresh.locator('[name=questionText]')).toHaveValue('');
  await expect(fresh.locator('[name=userNotes]')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

// ---------------- 流程 E ----------------
test('流程 E：全局搜索→查看结果→进入详情→返回', async ({ page }) => {
  await install(page);
  await page.goto('/');
  await page.locator('.search-trigger').click();
  const dialog = page.locator('dialog.omni');
  await expect(dialog).toBeVisible();
  await dialog.locator('input').fill('最大值');
  await expect(dialog.locator('.hit')).toHaveCount(1);
  await expect(dialog.locator('.hit .search-hit').first()).toHaveText('最大值');
  // 方向键选中第一条结果后回车进入详情
  await dialog.locator('input').press('ArrowDown');
  await expect(dialog.locator('.hit').first()).toHaveAttribute('aria-selected', 'true');
  await dialog.locator('input').press('Enter');
  await expect(page).toHaveURL(/#\/notes\/n1\?/);
  await expect(page.locator('h1')).toHaveText('错题详情');
  await expect(page.locator('.question-sheet')).toContainText('已知函数');
  // 返回来源列表（带关键词的错题本）
  await page.locator('.detail-tools .back').click();
  await expect(page).toHaveURL(/#\/notebooks\?q=/);
  await expect(page.locator('.item')).toHaveCount(1);
  // 无结果
  await page.goto('/#/');
  await page.locator('.search-trigger').click();
  await dialog.locator('input').fill('不存在的关键词xyz');
  await expect(dialog.locator('.search-empty')).toContainText('没有找到相关错题');
});

// ---------------- 流程 F ----------------
test('流程 F：未保存解析离开后从首页草稿恢复、继续编辑并明确删除', async ({ page }) => {
  const state = await install(page, { drafts: [{ id: 'd1', questionText: '未保存解析草稿题', knowledgePoints: ['二次函数'] }] });
  await page.goto('/#/notes/d1');
  await expect(page.locator('.result-status')).toHaveText('尚未保存');
  await expect(page.locator('.result-question')).toContainText('未保存解析草稿题');
  // 离开页面
  await page.getByRole('navigation').getByRole('link', { name: '今天' }).click();
  await expect(page).toHaveURL(/#\/$/);
  const drafts = page.locator('.home-drafts');
  await expect(drafts).toContainText('未保存解析草稿题');
  await expect(drafts).toContainText('数学');
  // 从草稿恢复并继续保存
  await drafts.locator('.draft-edit').click();
  await expect(page).toHaveURL(/#\/notes\/d1$/);
  await expect(page.locator('.result-question')).toContainText('未保存解析草稿题');
  // 明确删除草稿（二次确认）
  await page.locator('.delete-draft').click();
  await expect(page.locator('.confirm-dialog')).toContainText('确定删除这份草稿');
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.home-drafts')).toHaveCount(0);
  expect(state.drafts).toHaveLength(0);
});

// ---------------- 流程 G ----------------
test('流程 G：OCR失败重试、解析失败保留输入、保存失败保留表单', async ({ page }) => {
  const state = await install(page, { readFailures: 1, solveFailures: 1, saveFailures: 1 });
  await page.goto('/');
  await page.locator('.quick-card.smart').click();
  const dialog = page.locator('dialog[open]');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 120;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 320, 120);
    ctx.fillStyle = '#111';
    ctx.font = '30px sans-serif';
    ctx.fillText('2x + 8 = 20', 30, 74);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await dialog.locator('input[type=file]').first().setInputFiles({
    name: 'fail.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  // OCR 失败：保留图片与失败提示，提供重新识别（失败面板内）
  const failed = dialog.locator('.ocr-failed');
  await expect(failed).toBeVisible();
  const retry = failed.getByRole('button', { name: '重新识别' });
  await expect(retry).toBeVisible();
  await expect(dialog.locator('.queue-row')).toHaveCount(1);
  await expect(dialog.locator('.queue-row img')).toBeVisible();
  await retry.click();
  await expect(dialog.locator('#photo-question')).toHaveValue('解方程 x² − 5x + 6 = 0');
  // 解析失败：保留输入与弹窗，可重试
  await dialog.locator('.dialogfoot .primary').click();
  await expect(dialog.locator('[role=alert]').first()).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#photo-question')).toHaveValue('解方程 x² − 5x + 6 = 0');
  await dialog.locator('.dialogfoot .primary').click();
  await expect(page.locator('.result-page')).toBeVisible();
  // 保存失败：保留表单输入，可再次提交
  await page.locator('.result-save').click();
  const editor = page.locator('dialog[open]');
  await editor.locator('[name=userNotes]').fill('保存失败也不能丢的备注');
  await editor.locator('.foot-right .primary').click();
  await expect(editor.locator('[role=alert]')).toBeVisible();
  await expect(editor).toBeVisible();
  await expect(editor.locator('[name=userNotes]')).toHaveValue('保存失败也不能丢的备注');
  state.saveFailures = 0;
  await editor.locator('.foot-right .primary').click();
  await expect(page.locator('h1')).toHaveText('错题详情');
  await expect(page.locator('.question-sheet')).toContainText('保存失败也不能丢的备注');
});

test('流程 G：AI 未配置时使用本地解析并明确标注，语音权限失败有说明', async ({ page }) => {
  await install(page, { configured: false });
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: any = null;
      onerror: any = null;
      onend: any = null;
      start() {
        setTimeout(() => this.onerror?.({ error: 'not-allowed' }), 10);
      }
      stop() {}
      abort() {}
    }
    (window as any).SpeechRecognition = FakeRecognition;
  });
  await page.goto('/');
  await page.locator('.quick-card.smart').click();
  const dialog = page.locator('dialog[open]');
  await dialog.locator('.mode-tabs button').nth(1).click();
  await dialog.locator('#manual-question').fill('解方程 x² − 5x + 6 = 0。');
  await expect(dialog.locator('#manual-question')).toHaveValue('解方程 x² − 5x + 6 = 0。');
  await expect(dialog.locator('.parse-status')).toContainText('未配置 AI');
  await expect(dialog.locator('.dialogfoot .primary')).toHaveText('本地解析');
  await dialog.locator('.dialogfoot .primary').click();
  await expect(page.locator('.result-solution-head')).toContainText('本地解析');
  await expect(page.locator('.result-solution-head')).toContainText('未调用 AI 模型');
  // 语音权限失败提示
  await page.goto('/#/');
  await page.locator('.quick-card.smart').click();
  const again = page.locator('dialog[open]');
  await again.locator('.mode-tabs button').nth(1).click();
  await again.locator('.voice-toggle').click();
  await expect(again.locator('.voice-note.danger')).toContainText('麦克风');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

// ---------------- 流程 H ----------------
test('流程 H：新用户空状态、待复习、今日完成与暂无复习安排', async ({ page }) => {
  const state = await install(page, { notes: [] });
  const setNotes = async (notes: Note[]) => {
    state.notes = notes;
    await page.goto('/#/');
    await page.reload();
    await expect(page.locator('.today-review')).toBeVisible();
  };
  // 新用户无错题
  await page.goto('/');
  await expect(page.locator('.review-title')).toHaveText('从第一道错题开始');
  await expect(page.locator('.review-desc')).toContainText('拍下题目');
  await expect(page.locator('.review-action')).toHaveText('添加错题');
  await expect(page.locator('.home-recent')).toContainText('录入的错题会显示在这里');
  // 存在待复习题
  await setNotes([seedFor(0), seedFor(1)]);
  await expect(page.locator('.today-review')).toContainText('还有 2 道错题等你复习');
  await expect(page.locator('.review-action')).toHaveText('开始复习');
  await expect(page.locator('.question-pager')).toContainText('01');
  // 今日复习完成
  await setNotes([seedFor(0, { masteryLevel: 2 }), seedFor(1, { masteryLevel: 2 })]);
  await expect(page.locator('.review-title')).toHaveText('今天的复习完成了');
  await expect(page.locator('.review-action')).toHaveText('查看错题本');
  // 暂无复习安排（还有待复习题但当前没有排程）
  await setNotes([seedFor(0), seedFor(1)]);
  state.notes = state.notes.map((n) => ({ ...n }));
  await page.route('**/api/notes?*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/api/notes' || url.searchParams.get('preview') !== 'review') return route.fallback();
    return route.fulfill({
      json: {
        items: state.notes,
        total: state.notes.length,
        today: day,
        reviewTotal: 2,
        overview: overviewOf(state.notes),
        folders: [],
        drafts: [],
      },
    });
  });
  await page.reload();
  await expect(page.locator('.review-title')).toHaveText('今天暂时没有复习任务');
  await expect(page.locator('.review-action')).toHaveText('查看错题本');
});

// ---------------- 响应式与可访问性 ----------------
const sizes = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [1280, 720],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [375, 812],
] as const;

test('八档视口：无横向溢出、无未命名按钮/无标签输入框、弹窗不超出视口', async ({ page }) => {
  test.setTimeout(120000);
  await install(page, { drafts: [{ id: 'd1' }] });
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    for (const path of ['/#/', '/#/notebooks', '/#/notes/n1', '/#/notes/d1']) {
      await page.goto(path);
      await page.waitForTimeout(path.includes('notes') ? 500 : 700);
      const info = await page.evaluate(() => {
        const vw = innerWidth;
        const visible = (el: Element) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
        };
        const unnamed = [...document.querySelectorAll('.wg button, .wg a[href]')]
          .filter(visible)
          .filter((el) => !((el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim() || el.querySelector('img[alt]')))
          .map((el) => el.outerHTML.slice(0, 80));
        const unlabeled = [...document.querySelectorAll('.wg input:not([type=hidden]), .wg select, .wg textarea')]
          .filter(visible)
          .filter((el) => !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.closest('label') && !(el.id && document.querySelector(`label[for="${el.id}"]`)))
          .map((el) => el.getAttribute('name') || el.id || el.outerHTML.slice(0, 60));
        const fab = document.querySelector('.tutor-button')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > vw + 1,
          unnamed,
          unlabeled,
          rail: document.querySelector('.rail')?.getBoundingClientRect().width ?? 0,
          fabInside: !fab || (fab.left >= 0 && fab.right <= vw + 1 && fab.bottom <= innerHeight + 1),
        };
      });
      expect(info.overflow, `${w}x${h} ${path} 横向溢出`).toBe(false);
      expect(info.unnamed, `${w}x${h} ${path} 未命名控件`).toEqual([]);
      expect(info.unlabeled, `${w}x${h} ${path} 无标签输入框`).toEqual([]);
      expect(info.fabInside, `${w}x${h} ${path} 悬浮助手超出视口`).toBe(true);
      if (w >= 1280) expect(info.rail).toBe(228);
      if (w > 760 && w <= 1060) expect(info.rail).toBe(72);
      if (w <= 760) expect(info.rail).toBe(0);
    }
    // 直接录入弹窗完整落在视口内，底部操作可见
    await page.goto('/#/');
    await page.waitForSelector('.quick-card.direct');
    await page.locator('.quick-card.direct').click();
    const dlg = page.locator('dialog[open]');
    await expect(dlg).toBeVisible();
    const rect = await dlg.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, sw: el.scrollWidth, cw: el.clientWidth };
    });
    expect(rect.top).toBeGreaterThanOrEqual(0);
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(w + 1);
    expect(rect.bottom).toBeLessThanOrEqual(h + 1);
    expect(rect.sw).toBeLessThanOrEqual(rect.cw + 1);
    const foot = await dlg.locator('.dialogfoot').boundingBox();
    const primary = await dlg.locator('.foot-right .primary').boundingBox();
    expect(foot).not.toBeNull();
    expect(primary!.y + primary!.height).toBeLessThanOrEqual(h);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    // 搜索弹窗在移动端铺满视口且可关闭
    if (w <= 760) {
      await page.locator('.search-trigger').click();
      const omni = page.locator('dialog.omni');
      await expect(omni).toBeVisible();
      const box = await omni.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.width).toBeLessThanOrEqual(w + 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(h + 1);
      await page.keyboard.press('Escape');
      await expect(omni).toHaveCount(0);
    }
  }
});

test('可访问性：跳过导航、键盘焦点环、错误关联与关闭确认', async ({ page }) => {
  await install(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.today-review')).toBeVisible();
  // 跳过导航链接在键盘聚焦时出现
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  const skipTop = await page.locator('.skip-link').evaluate((el) => el.getBoundingClientRect().top);
  expect(skipTop).toBeGreaterThanOrEqual(0);
  // 强制减少动效时弹窗不使用动画
  await page.locator('.quick-card.direct').click();
  const dlg = page.locator('dialog[open]');
  await expect(dlg).toBeVisible();
  expect(await dlg.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  // 提交空表单：错误文案与字段关联，焦点回到第一个错误字段
  await dlg.locator('.foot-right .primary').click();
  const subject = dlg.locator('[name=subject]');
  await expect(subject).toHaveAttribute('aria-invalid', 'true');
  await expect(subject).toHaveAttribute('aria-describedby', 'ed-subject-err');
  await expect(dlg.locator('#ed-subject-err')).toBeVisible();
  await expect(subject).toBeFocused();
  // 关闭弹窗（无编辑不弹确认）并恢复页面
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.locator('.quick-card.smart').click();
  await page.locator('dialog[open] .mode-tabs button').nth(1).click();
  await expect(page.locator('dialog[open] .mode-tabs button.on')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('dialog[open] .mode-tabs')).toHaveAttribute('role', 'tablist');
});
