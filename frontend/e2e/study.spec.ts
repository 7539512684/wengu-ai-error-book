import { expect, test, type Page } from '@playwright/test';
import { blank, type Note } from '../src/model';

// These tests use synthetic questions and a mock model. No student data or network AI is needed.
const question = '解方程 $x^{2}-5x+6=0$';
const note: Note = {
  ...blank,
  id: 'q',
  version: 1,
  createdAt: Date.UTC(2026, 0, 1),
  masteryLevel: 0,
  draft: true,
  local: false,
  subject: '数学',
  questionText: question,
  wrongAnswerText: 'x = -2',
  answerText: '2，3',
  analysis: '先看系数。\n\n$$x^2-5x+6=0$$\n\n解得两个根。',
  knowledgePoints: ['一元二次方程'],
};
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
const noOverflow = async (page: Page) => {
  await expect
    .poll(() =>
      page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll<HTMLElement>(
            'dialog[open], .modal-body, .chat-drawer, .solution-panel',
          ),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
    )
    .toBeTruthy();
};
async function imageFile(page: Page, name: string, text: string) {
  const base64 = await page.evaluate((label) => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111';
    ctx.font = '38px sans-serif';
    ctx.fillText(label, 40, 130);
    return canvas.toDataURL('image/png').split(',')[1];
  }, text);
  return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path === '/api/me')
      return route.fulfill({
        json: {
          name: '林小满',
          id: 'test',
          email: 'student@example.test',
          stage: '高中',
          theme: 'dark',
          lang: 'zh',
          configured: true,
          aiConsent: true,
        },
      });
    if (path === '/api/notes')
      return route.fulfill({
        json: {
          items: [],
          drafts: [],
          total: 0,
          today: '2026-01-01',
          overview: { total: 0, mastered: 0, addedToday: 0, subjects: [] },
        },
      });
    if (path === '/api/tutor/read')
      return route.fulfill({ json: { questionText: '2x + 8 = 2O', wrongAnswerText: '7' } });
    if (path === '/api/tutor/solve') return route.fulfill({ json: note });
    if (path === '/api/notes/q/messages') return route.fulfill({ json: [] });
    if (path === '/api/tutor/q/chat')
      return route.fulfill({
        json: {
          baseVersion: note.version,
          role: 'assistant',
          content: '可以用因式分解。先考虑把多项式写成两个一次因式的乘积，再利用零乘积性质。',
          suggestion: { analysis: '用因式分解法。', answerText: 'x = 2 或 x = 3' },
        },
      });
    if (path === '/api/notes/q') {
      if (req.method() === 'PATCH')
        return route.fulfill({ json: { ...note, ...req.postDataJSON(), version: 2 } });
      return route.fulfill({ json: note });
    }
    return route.fulfill({ status: 404, json: {} });
  });
});

test('手动录入预览公式，取消离开保留输入，切换拍照上传与手动填写后仍带入已填内容', async ({ page }) => {
  await page.goto('/');
  await page.locator('.choice-write').click();
  const field = page.locator('[name=questionText]');
  await field.fill(question);
  await expect(page.locator('.formula-preview .katex')).toBeVisible();
  await page.evaluate(() => {
    location.hash = '/notebooks';
  });
  await expect(page.getByRole('alertdialog')).toContainText('未保存');
  await page.locator('.confirm-dialog .secondary').click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(field).toHaveValue(question);
  await button(page, '改为拍照上传').click();
  await expect(page.locator('.capture-modal')).toBeVisible();
  await button(page, '改为手动填写').click();
  await expect(page.locator('[name=questionText]')).toHaveValue(question);
  await expect(page.locator('.edit-block')).toHaveCount(4);
  await expect(button(page, '确认保存')).toBeDisabled();
  await page.locator('[name=subject]').selectOption('数学');
  await page.locator('[name=tags]').fill('代数、代数，移项');
  await expect(page.locator('.tag-choices button')).toHaveCount(2);
  await button(page, '删除 移项').click();
  await expect(page.locator('[name=tags]')).toHaveValue('代数');
  await page.keyboard.press('Escape');
  await page.locator('.confirm-dialog .secondary').click();
  await expect(page.locator('[name=questionText]')).toHaveValue(question);
  await button(page, '取消').click();
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('语音识别实时转写并插入题目光标处，停止后保留文本', async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onresult: ((event: any) => void) | null = null;
      onerror: ((event: any) => void) | null = null;
      onend: (() => void) | null = null;
      results: any[] = [];
      start() {
        (window as any).__voice = this;
        this.onstart?.();
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
      emit(text: string, final: boolean) {
        const last = this.results[this.results.length - 1];
        if (final) {
          if (last && !last.isFinal) {
            last[0] = { transcript: text };
            last.isFinal = true;
          } else {
            const item: any = [{ transcript: text }];
            item.isFinal = true;
            this.results.push(item);
          }
        } else {
          if (last && !last.isFinal) last[0] = { transcript: text };
          else {
            const item: any = [{ transcript: text }];
            item.isFinal = false;
            this.results.push(item);
          }
        }
        this.onresult?.({ results: this.results });
      }
    }
    (window as any).SpeechRecognition = FakeRecognition;
    (window as any).webkitSpeechRecognition = FakeRecognition;
  });
  await page.goto('/');
  await page.locator('.choice-write').click();
  const editor = page.locator('.editor-modal');
  const field = editor.locator('[name=questionText]');
  await field.fill('前缀后缀');
  await field.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(2, 2);
  });
  const bar = editor.locator('.voice-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('点击语音输入题目');
  await expect(bar).toContainText('语音识别文本将插入当前光标处');
  await expect(bar).toHaveAttribute('aria-pressed', 'false');
  await bar.click();
  await expect(bar).toHaveAttribute('aria-pressed', 'true');
  await expect(bar).toContainText('正在聆听，点击停止');
  await page.evaluate(() => (window as any).__voice.emit('正在', false));
  await expect(field).toHaveValue('前缀正在后缀');
  await page.evaluate(() => (window as any).__voice.emit('正在输入', true));
  await expect(field).toHaveValue('前缀正在输入后缀');
  await page.evaluate(() => (window as any).__voice.emit('内容', false));
  await expect(field).toHaveValue('前缀正在输入内容后缀');
  await bar.click();
  await expect(bar).toHaveAttribute('aria-pressed', 'false');
  await expect(bar).toContainText('点击语音输入题目');
  await expect(field).toHaveValue('前缀正在输入内容后缀');
  await page.evaluate(() => (window as any).__voice.emit('最后', true));
  await expect(field).toHaveValue('前缀正在输入内容后缀');
  await bar.click();
  await page.evaluate(() => {
    const voice = (window as any).__voice;
    voice.onerror?.({ error: 'not-allowed' });
    voice.onend?.();
  });
  await expect(editor.locator('.voice-error')).toContainText('麦克风权限被拒绝');
  await expect(bar).toHaveAttribute('aria-pressed', 'false');
});

test('AI解答打开助手，采纳结果返回编辑页，关闭助手保留原内容', async ({ page }) => {
  let draftSeq = 0;
  const drafts = new Map<string, any>();
  const draftBodies: any[] = [];
  const chatBodies: any[] = [];
  const deleted: string[] = [];
  await page.route(/\/api\/notes\/draft$/, async (route) => {
    const body = route.request().postDataJSON();
    draftBodies.push(body);
    const id = 'ai-draft-' + ++draftSeq;
    const draft = {
      ...note,
      ...body,
      id,
      draft: true,
      version: 1,
      local: false,
      masteryLevel: 0,
      knowledgePoints: body.knowledgePoints ?? [],
    };
    drafts.set(id, draft);
    return route.fulfill({ json: draft });
  });
  await page.route(/\/api\/notes\/ai-draft-\d+(?:\/messages)?(?:\?.*)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const id = url.pathname.split('/').pop()!;
    if (request.method() === 'DELETE') {
      deleted.push(id);
      return route.fulfill({ status: 204 });
    }
    if (url.pathname.endsWith('/messages')) return route.fulfill({ json: [] });
    const draft = drafts.get(id);
    return draft ? route.fulfill({ json: draft }) : route.fulfill({ status: 404, json: {} });
  });
  await page.route(/\/api\/tutor\/ai-draft-\d+\/chat$/, async (route) => {
    chatBodies.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        role: 'assistant',
        content: '把方程因式分解后即可得到两个根。',
        baseVersion: 1,
        suggestion: {
          answerText: 'x = 2 或 x = 3',
          analysis: '由 $x^{2}-5x+6=0$ 得 $(x-2)(x-3)=0$，所以 x=2 或 x=3。',
          mistakeAnalysis: '移项时注意符号。',
        },
      },
    });
  });
  await page.goto('/');
  await page.locator('.choice-write').click();
  const editor = page.locator('.editor-modal');
  const aiLinks = editor.locator('.ai-solve');
  await expect(aiLinks).toHaveCount(2);
  await aiLinks.first().click();
  await expect(editor.getByRole('alert')).toContainText('请先选择学科并填写题目');
  await expect(editor).toBeVisible();
  await editor.locator('[name=subject]').selectOption('数学');
  const qText = '解方程 $x^{2}-5x+6=0$';
  await editor.locator('[name=questionText]').fill(qText);
  await editor.locator('[name=wrongAnswerText]').fill('x = -2, x = -3');
  await aiLinks.nth(1).click();
  await expect(page.locator('#chat')).toBeVisible();
  await expect(page.locator('#chat .chat-context')).toHaveText(qText);
  await expect(page.locator('#chat .bubble.me')).toContainText('请解答这道题');
  await expect(page.locator('#chat .suggestion')).toBeVisible();
  await expect(page.locator('#chat .suggestion')).toContainText('采纳后将返回录入页');
  const removed = page.waitForRequest(
    (request) => request.method() === 'DELETE' && request.url().includes('/api/notes/ai-draft-1'),
  );
  await page.getByRole('button', { name: '采纳建议', exact: true }).click();
  await removed;
  await expect(page.locator('#note-editor')).toBeVisible();
  await expect(page.locator('#note-editor [name=answerText]')).toHaveValue('x = 2 或 x = 3');
  await expect(page.locator('#note-editor [name=analysis]')).toHaveValue(
    '由 $x^{2}-5x+6=0$ 得 $(x-2)(x-3)=0$，所以 x=2 或 x=3。',
  );
  await expect(page.locator('#note-editor [name=questionText]')).toHaveValue(qText);
  await expect(page.locator('#note-editor [name=subject]')).toHaveValue('数学');
  await expect(page.locator('#note-editor [name=wrongAnswerText]')).toHaveValue('x = -2, x = -3');
  expect(draftBodies).toHaveLength(1);
  expect(draftBodies[0].questionText).toBe(qText);
  expect(chatBodies).toHaveLength(1);
  expect(chatBodies[0].message).toContain('请解答这道题');
  await expect.poll(() => [...deleted]).toEqual(['ai-draft-1']);
  await page.locator('.editor-modal .ai-solve').nth(1).click();
  await expect(page.locator('#chat')).toBeVisible();
  await expect(page.locator('#chat .chat-context')).toHaveText(qText);
  const removedSecond = page.waitForRequest(
    (request) => request.method() === 'DELETE' && request.url().includes('/api/notes/ai-draft-2'),
  );
  await page.locator('#chat .chat-title button[aria-label="关闭"]').click();
  await removedSecond;
  await expect(page.locator('#note-editor')).toBeVisible();
  await expect(page.locator('#note-editor [name=answerText]')).toHaveValue('x = 2 或 x = 3');
  await expect(page.locator('#note-editor [name=analysis]')).toHaveValue(
    '由 $x^{2}-5x+6=0$ 得 $(x-2)(x-3)=0$，所以 x=2 或 x=3。',
  );
  await expect.poll(() => [...deleted]).toEqual(['ai-draft-1', 'ai-draft-2']);
});

test('手机拖放、旋转裁剪、粘贴图片，选择识别结果校对后再提交解析', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await page.locator('.choice-upload').click();
  const sources = page.locator('.capture-modal .source-actions .source-btn');
  await expect(sources).toHaveCount(3);
  await expect(sources.nth(0)).toHaveText('选择文件');
  await expect(sources.nth(1)).toHaveText('选择文件夹');
  await expect(sources.nth(2)).toHaveText('拍照');
  const boxes = await sources.evaluateAll((els) =>
    els.map((el) => {
      const box = el.getBoundingClientRect();
      return { cls: el.className, w: Math.round(box.width), h: Math.round(box.height) };
    }),
  );
  expect(boxes.map((box) => box.cls)).toEqual([
    'secondary source-btn',
    'secondary source-btn',
    'secondary source-btn',
  ]);
  expect(new Set(boxes.map((box) => box.w)).size).toBe(1);
  expect(new Set(boxes.map((box) => box.h)).size).toBe(1);
  await expect(page.locator('input[capture]')).toHaveAttribute('capture', 'environment');
  await expect(page.locator('input[webkitdirectory]')).toHaveAttribute('webkitdirectory', '');
  await expect(page.locator('.capture-modal input[type=file][multiple]:not([webkitdirectory])')).toHaveAttribute(
    'multiple',
    '',
  );
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer(),
      canvas = document.createElement('canvas');
    canvas.width = 500;
    canvas.height = 250;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '42px sans-serif';
    ctx.fillText('2x + 8 = 20', 80, 120);
    const bytes = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), (c) => c.charCodeAt(0));
    transfer.items.add(new File([bytes], 'equation.png', { type: 'image/png' }));
    return transfer;
  });
  await page.locator('.drop-zone').dispatchEvent('drop', { dataTransfer: data });
  await expect(page.locator('.queue-item')).toHaveAttribute('data-status', 'done');
  await noOverflow(page);
  await button(page, '校对').click();
  await button(page, '裁剪与旋转').click();
  await button(page, '向右旋转 90°').click();
  await button(page, '应用').click();
  const rotated = page.locator('.image-stage img');
  await expect(rotated).toBeVisible();
  const ratio = await rotated.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return img.naturalHeight / img.naturalWidth;
  });
  expect(ratio).toBeCloseTo(2, 1);
  await button(page, '返回识别列表').click();
  await button(page, '移除图片').click();
  await expect(page.locator('.queue-item')).toHaveCount(0);
  await page.locator('.drop-zone').evaluate((el, clipboardData) => {
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, data);
  await expect(page.locator('.queue-item')).toHaveAttribute('data-status', 'done');
  await button(page, '校对').click();
  const field = page.locator('#question-text');
  await expect(field).toHaveValue('2x + 8 = 2O');
  await field.fill('2x + 8 = 20');
  await button(page, '重新识别').click();
  await page.locator('.confirm-dialog .secondary').click();
  await expect(field).toHaveValue('2x + 8 = 20');
  await noOverflow(page);
  const submit = page.waitForRequest('**/api/tutor/solve');
  await button(page, '开始解析').click();
  expect((await submit).postDataJSON()).toMatchObject({
    questionText: '2x + 8 = 20',
    wrongAnswerText: '7',
    originalImageUrl: expect.stringMatching(/^data:image\/jpeg/),
  });
  await expect(page.locator('.solution-panel')).toBeVisible();
  await noOverflow(page);
});

test('三个来源按钮分别触发对应选择器，选择文件夹可一次加入多张图片', async ({ page }) => {
  let reads = 0;
  await page.route('**/api/tutor/read', async (route) => {
    const n = ++reads;
    await new Promise((resolve) => setTimeout(resolve, 220));
    return route.fulfill({
      json: { questionText: `文件夹题目 ${n}`, wrongAnswerText: '' },
    });
  });
  await page.goto('/');
  const files = [
    await imageFile(page, '第一页.png', '2x + 8 = 20'),
    await imageFile(page, '第二页.png', '3x - 6 = 9'),
  ];
  await page.locator('.choice-upload').click();
  await expect(page.locator('.capture-modal .source-actions')).toBeVisible();
  await page.evaluate(() => {
    const inputs = [...document.querySelectorAll<HTMLInputElement>('.capture-modal input[type=file]')];
    (window as unknown as { __picks: number[] }).__picks = [0, 0, 0];
    inputs.forEach((input, i) => {
      input.click = () => {
        (window as unknown as { __picks: number[] }).__picks[i] += 1;
      };
    });
  });
  await page.getByRole('button', { name: '选择文件', exact: true }).click();
  await page.getByRole('button', { name: '选择文件夹', exact: true }).click();
  await page.getByRole('button', { name: '拍照', exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __picks: number[] }).__picks)).toEqual([
    1, 1, 1,
  ]);
  const folder = page.locator('.capture-modal input[webkitdirectory]');
  await folder.evaluate((el, payload) => {
    const transfer = new DataTransfer();
    for (const item of payload) {
      const bytes = Uint8Array.from(atob(item.b64), (c) => c.charCodeAt(0));
      const file = new File([bytes], item.name, { type: 'image/png' });
      Object.defineProperty(file, 'webkitRelativePath', { value: '试卷/' + item.name });
      transfer.items.add(file);
    }
    Object.defineProperty(el, 'files', { value: transfer.files, configurable: true });
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, files.map((file) => ({ name: file.name, b64: file.buffer.toString('base64') })));
  await expect(page.locator('.queue-item')).toHaveCount(2);
  await expect(page.locator('.queue-item[data-status="done"]')).toHaveCount(2, { timeout: 10000 });
  expect(reads).toBe(2);
  await expect(page.locator('.queue-item').nth(0)).toContainText('文件夹题目 1');
  await expect(page.locator('.queue-item').nth(1)).toContainText('文件夹题目 2');
  await page.locator('.queue-remove').first().click();
  await page.locator('.queue-remove').first().click();
  await expect(page.locator('.queue-item')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.capture-modal')).toHaveCount(0);
});

test('多图依次识别并显示进度，识别后可选择题目校对，逐题解析保留识别队列', async ({ page }) => {
  let reads = 0;
  const calls: { start: number; end: number }[] = [];
  await page.route('**/api/tutor/read', async (route) => {
    const n = ++reads;
    const start = Date.now();
    await new Promise((resolve) => setTimeout(resolve, n === 1 ? 900 : 550));
    calls.push({ start, end: Date.now() });
    return route.fulfill({
      json: {
        questionText: n === 1 ? '第一题题干' : '第二题题干',
        wrongAnswerText: n === 1 ? '错解一' : '',
      },
    });
  });
  let solves = 0;
  await page.route('**/api/tutor/solve', async (route) => {
    solves += 1;
    return route.fulfill({
      json: { ...note, questionText: route.request().postDataJSON().questionText },
    });
  });
  await page.goto('/');
  const files = [
    await imageFile(page, '第一题.png', '2x + 8 = 20'),
    await imageFile(page, '第二题.png', '3x - 6 = 9'),
  ];
  await page.locator('.choice-upload').click();
  await page
    .locator('.capture-modal input[type=file][multiple]:not([webkitdirectory])')
    .setInputFiles(files);
  await expect(page.locator('.queue-item')).toHaveCount(2);
  const first = page.locator('.queue-item').nth(0);
  const second = page.locator('.queue-item').nth(1);
  await expect(first).toHaveAttribute('data-status', 'reading');
  await expect(second).toHaveAttribute('data-status', 'pending');
  await expect(first).toContainText('OCR 识别中');
  await expect(second).toContainText('等待识别');
  await expect(first.locator('[role=progressbar]')).toHaveAttribute('aria-valuenow', /^[1-9]\d?$/);
  await expect(first).toHaveAttribute('data-status', 'done', { timeout: 15000 });
  await expect(second).toHaveAttribute('data-status', 'done', { timeout: 15000 });
  expect(calls).toHaveLength(2);
  expect(calls[1].start).toBeGreaterThanOrEqual(calls[0].end - 20);
  await expect(first.locator('[role=progressbar]')).toHaveAttribute('aria-valuenow', '100');
  await expect(first).toContainText('识别完成');
  await expect(page.locator('.queue-item').getByRole('button', { name: '校对', exact: true })).toHaveCount(2);
  await expect(page.getByRole('button', { name: '校对题目', exact: true })).toBeEnabled();
  await noOverflow(page);

  await first.getByRole('button', { name: '校对', exact: true }).click();
  await expect(page.locator('#question-text')).toHaveValue('第一题题干');
  await page.locator('#question-text').fill('第一题（已校对）');
  await button(page, '返回识别列表').click();
  await expect(first).toContainText('第一题（已校对）');

  await second.getByRole('button', { name: '校对', exact: true }).click();
  await expect(page.locator('#question-text')).toHaveValue('第二题题干');
  await button(page, '开始解析').click();
  await expect(second).toHaveAttribute('data-status', 'solved');
  await expect(first).toHaveAttribute('data-status', 'done');
  await expect(page.locator('.capture-modal')).toBeVisible();
  await expect(second).toContainText('已解析');
  await expect(page.locator('.capture-modal')).toContainText('已生成解析草稿，可继续校对其他题目');
  await expect(page.locator('.queue-item').getByRole('button', { name: '校对', exact: true })).toHaveCount(1);
  await second.getByRole('button', { name: '查看解析', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toContainText('还有未处理的题目');
  await page.locator('.confirm-dialog .secondary').click();
  await expect(page.locator('.capture-modal')).toBeVisible();

  await first.getByRole('button', { name: '校对', exact: true }).click();
  await expect(page.locator('#question-text')).toHaveValue('第一题（已校对）');
  await button(page, '开始解析').click();
  await expect(page).toHaveURL(/\/notes\/q$/);
  await expect(page.locator('.solution-panel')).toBeVisible();
  expect(solves).toBe(2);
  await noOverflow(page);
});

test('识别失败可单独重试，其余已识别题目不受影响', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/tutor/read', async (route) => {
    calls += 1;
    if (calls === 1) return route.fulfill({ status: 500, json: { error: 'aiError' } });
    return route.fulfill({
      json: {
        questionText: calls === 2 ? '第二题正常识别' : '第一题重试成功',
        wrongAnswerText: '',
      },
    });
  });
  await page.goto('/');
  const files = [
    await imageFile(page, '第一题.png', '2x + 8 = 20'),
    await imageFile(page, '第二题.png', '3x - 6 = 9'),
  ];
  await page.locator('.choice-upload').click();
  await page
    .locator('.capture-modal input[type=file][multiple]:not([webkitdirectory])')
    .setInputFiles(files);
  const first = page.locator('.queue-item').nth(0);
  const second = page.locator('.queue-item').nth(1);
  await expect(first).toHaveAttribute('data-status', 'error');
  await expect(second).toHaveAttribute('data-status', 'done');
  await expect(first).toContainText('识别失败');
  await expect(second).toContainText('识别完成');
  await expect(second.getByRole('button', { name: '校对', exact: true })).toBeEnabled();
  await expect(first.getByRole('button', { name: '重试', exact: true })).toBeVisible();
  await first.getByRole('button', { name: '重试', exact: true }).click();
  await expect(first).toHaveAttribute('data-status', 'done');
  await expect(first).toContainText('第一题重试成功');
  expect(calls).toBe(3);
  await page.locator('.queue-remove').first().click();
  await page.locator('.queue-remove').first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.capture-modal')).toHaveCount(0);
});

test('解析分步显示，聊天可跳过逐字效果，草稿仅更新勾选的字段', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#/notes/q');
  await expect(page.locator('.solution-steps li')).toHaveCount(3);
  await expect(page.locator('.solution-steps .katex-display')).toBeVisible();
  await button(page, '继续追问').click();
  await expect(page.locator('#chat .prompt')).toHaveCount(5);
  await button(page, '换一种解法').click();
  await button(page, '显示全文').click();
  await page.locator('.patch-choice input[value=answerText]').uncheck();
  await page.locator('.patch-choice input[value=analysis]').uncheck();
  await expect(button(page, '采纳建议')).toBeDisabled();
  await page.locator('.patch-choice input[value=analysis]').check();
  const patch = page.waitForRequest((req) => req.method() === 'PATCH');
  await button(page, '采纳建议').click();
  expect((await patch).postDataJSON()).toEqual({ version: 1, analysis: '用因式分解法。' });
  await expect(page.locator('.solution-steps')).toContainText('用因式分解法。');
  await expect(page.locator('.answer-box')).toContainText(note.answerText);
});

test('桌面小温点击才出现，独立右栏让出主区，关闭后恢复', async ({ page }) => {
  await page.goto('/#/notes/q');
  await expect(page.locator('.work')).toBeVisible();
  const launcher = page.locator('.tutor-button');
  const body = page.locator('.workspace-body');
  const initial = (await body.boundingBox())!.width;
  await launcher.hover();
  await expect(page.locator('#chat')).toHaveCount(0);
  await launcher.click();
  const aside = page.locator('aside#chat');
  await expect(aside).toBeVisible();
  await expect(launcher).toBeHidden();
  for (const width of [1366, 1280, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(aside).toBeVisible();
    await expect
      .poll(async () => {
        const [center, right] = await Promise.all([body.boundingBox(), aside.boundingBox()]);
        return center!.x + center!.width < right!.x && right!.x + right!.width <= width;
      })
      .toBeTruthy();
    await noOverflow(page);
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.locator('.rail-row .rail-link').nth(1).hover();
  await expect(page.locator('#rail-shortcuts')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(aside).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(aside).toHaveCount(0);
  await expect(launcher).toBeVisible();
  await expect.poll(async () => (await body.boundingBox())!.width).toBe(initial);
});

test('流式正文跨字节到达，先出字，最后才显示可采纳建议', async ({ page }) => {
  // A controlled server boundary: hold the final event until the first text is on screen.
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = async (url, options) => {
      if (!String(url).endsWith('/tutor/q/chat')) return original(url, options);
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          const prefix = '先看这个式子，';
          const line = (data: unknown) => encoder.encode(JSON.stringify(data) + '\n');
          const first = line({ delta: prefix });
          controller.enqueue(first.slice(0, 11));
          controller.enqueue(first.slice(11));
          window.addEventListener(
            'finish-tutor-stream',
            () => {
              const rest = '令 $x=2$，再验算。';
              controller.enqueue(line({ delta: rest }));
              controller.enqueue(
                line({
                  done: {
                    role: 'assistant',
                    baseVersion: 1,
                    content: prefix + rest,
                    suggestion: { answerText: '2' },
                  },
                }),
              );
              controller.close();
            },
            { once: true },
          );
        },
      });
      return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson;charset=UTF-8' } });
    };
  });
  await page.goto('/#/notes/q');
  await expect(page.locator('.work')).toBeVisible();
  await page.locator('.tutor-button').click();
  await button(page, '请验算答案').click();
  await expect(page.locator('.live-reply')).toContainText('先看这个式子');
  await expect(page.locator('.suggestion')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('finish-tutor-stream')));
  await expect(page.locator('.bubble .katex')).toBeVisible();
  await expect(page.locator('.patch-choice')).toContainText('2');
  await expect(page.locator('.bubble.me')).toHaveCount(1);
  await expect(page.locator('.live-reply')).toHaveCount(0);
});

test('长回复按字显示且不会在 3.8 秒内整段跳出，断流后可重试', async ({ page }) => {
  const content = '一个字一个字地读完这一段。'.repeat(80);
  let calls = 0;
  await page.route('**/api/tutor/q/chat', (route) => {
    expect(route.request().postDataJSON().stream).toBe(true);
    if (!calls++)
      return route.fulfill({
        contentType: 'application/x-ndjson',
        body: JSON.stringify({ delta: '未完成' }) + '\n',
      });
    return route.fulfill({ json: { role: 'assistant', content, baseVersion: 1 } });
  });
  await page.goto('/#/notes/q');
  await expect(page.locator('.work')).toBeVisible();
  await page.locator('.tutor-button').click();
  const input = page.locator('#chat textarea');
  await input.fill('继续讲');
  await input.press('Enter');
  await expect(page.locator('#chat [role=alert]')).toContainText('中断');
  await expect(input).toHaveValue('继续讲');
  await input.press('Enter');
  const live = page.locator('.live-reply .typing-copy');
  await expect(live).toContainText('一个字');
  const early = (await live.innerText()).length;
  expect(early).toBeLessThan(25);
  await expect.poll(async () => (await live.innerText()).length).toBeGreaterThan(early + 4);
  await button(page, '显示全文').click();
  await expect(page.locator('.bubble').last()).toHaveText(content);
});

test('已入本的题目会先带入表单，能恢复原文和保留未发消息', async ({ page }) => {
  await page.route('**/api/notes/q', (r) => r.fulfill({ json: { ...note, draft: false } }));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/notes/q');
  await button(page, '继续追问').click();
  const field = page.locator('#chat textarea');
  await field.fill('先保留这条问题');
  await page.keyboard.press('Escape');
  await page.locator('.confirm-dialog .secondary').click();
  await expect(field).toHaveValue('先保留这条问题');
  await field.fill('');
  await button(page, '换一种解法').click();
  await noOverflow(page);
  await button(page, '带入编辑表单').click();
  const analysis = page.locator('[name=analysis]');
  await expect(analysis).toHaveValue('用因式分解法。');
  await expect(page.locator('.unsaved-hint')).toBeVisible();
  await noOverflow(page);
  await button(page, '恢复原内容').click();
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(analysis).toHaveValue(note.analysis);
  await expect(page.locator('.unsaved-hint')).toHaveCount(0);
  await button(page, '取消').click();
  await expect(page.locator('.solution-steps')).toContainText('先看系数');
});

test('过期建议只供参考，旧消息不可覆盖新版解析', async ({ page }) => {
  await page.route('**/api/notes/q/messages', (r) =>
    r.fulfill({
      json: [
        {
          role: 'assistant',
          baseVersion: 0,
          content: '试试另一种方法。',
          suggestion: { analysis: '旧版步骤' },
        },
      ],
    }),
  );
  await page.goto('/#/notes/q');
  await button(page, '继续追问').click();
  await expect(page.locator('.suggestion')).toContainText('仅供参考');
  await expect(page.locator('.suggestion :is(button,input)')).toHaveCount(0);
});
