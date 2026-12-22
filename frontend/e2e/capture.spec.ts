import { expect, test, type Page } from '@playwright/test';
import { blank } from '../src/model';

const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

async function install(page: Page, configured = true) {
  const student = {
    id: 's1',
    email: 'a@b.c',
    name: '林同学',
    stage: 'senior_high',
    theme: 'light',
    lang: 'zh',
    aiConsent: true,
    configured,
  };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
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
    if (url.pathname === '/api/tutor/read') return route.fulfill({ status: 422, json: { code: 'ocrFailed' } });
    if (url.pathname === '/api/tutor/solve')
      return route.fulfill({
        json: { ...blank, id: 'n1', subject: '数学', questionText: '2x + 8 = 20', version: 1, draft: true, masteryLevel: 0 },
      });
    if (url.pathname === '/api/notes/n1') return route.fulfill({ json: { ...blank, id: 'n1', subject: '数学', questionText: '2x + 8 = 20', version: 1 } });
    if (url.pathname === '/api/notes/n1/messages') return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });
  await page.goto('/');
  await expect(page.locator('.quick-card.smart')).toBeVisible();
  await page.locator('.quick-card.smart').click();
  await expect(page.locator('dialog[open]')).toBeVisible();
}

const solvedNote = (
  id: string,
  body: { questionText?: string; wrongAnswerText?: string; subject?: string },
) => ({
  ...blank,
  id,
  subject: body.subject || '数学',
  questionText: body.questionText || '',
  wrongAnswerText: body.wrongAnswerText || '',
  version: 1,
  draft: true,
  masteryLevel: 0,
  local: false,
  createdAt: Date.UTC(2026, 0, 1),
});

test('智能解析弹窗结构、模式切换保留输入与重新打开重置', async ({ page }) => {
  await install(page, true);
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('h2')).toHaveText('智能解析');
  const box = (await dialog.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(680);
  expect(box.width).toBeLessThanOrEqual(740);
  await expect(page.locator('.mode-tabs button')).toHaveText(['图片识别', '文字输入']);
  await expect(page.locator('.read-steps')).toHaveCount(0);
  await expect(page.locator('.drop-zone')).toContainText('拖入题目图片，或点击选择');
  await expect(page.locator('.drop-zone')).toContainText('也可以直接粘贴截图');
  await expect(page.locator('.pick-row button')).toHaveText(['选择文件', '选择文件夹']);
  const pickWidths = await page
    .locator('.pick-row button')
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().width));
  expect(Math.abs(pickWidths[0] - pickWidths[1])).toBeLessThan(1);
  await expect(page.locator('.image-rules')).toContainText('20 MB');
  await expect(page.locator('input[webkitdirectory]')).toHaveCount(1);
  await expect(page.locator('input[capture]')).toHaveCount(0);
  const primary = page.locator('dialog[open] .dialogfoot .primary');
  await expect(primary).toHaveText('识别题目');
  await expect(primary).toBeDisabled();
  await expect(primary).toHaveCSS('background-color', 'rgb(233, 232, 225)');

  await page.locator('.mode-tabs button').nth(1).click();
  await expect(page.locator('.read-steps')).toHaveCount(0);
  const field = page.locator('#manual-question');
  await expect(field).toHaveAttribute('placeholder', '输入题目，或直接粘贴文字');
  await expect(page.locator('.sample-btn')).toHaveCount(0);
  await expect(page.locator('.formula-hint')).toHaveCount(0);
  await field.fill('解方程 $x^2-5x+6=0$');
  await expect(page.locator('.formula-preview .katex')).toBeVisible();
  await expect(primary).toHaveText('开始解析');
  await expect(primary).toBeEnabled();

  // 切到图片识别再切回来，文字输入内容不丢失。
  await page.locator('.mode-tabs button').nth(0).click();
  await expect(page.locator('.drop-zone')).toBeVisible();
  await page.locator('.mode-tabs button').nth(1).click();
  await expect(field).toHaveValue('解方程 $x^2-5x+6=0$');

  await page.keyboard.press('Escape');
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.locator('.quick-card.smart').click();
  await expect(page.locator('.mode-tabs button.on')).toHaveText('图片识别');
  await expect(page.locator('.queue-row')).toHaveCount(0);
});

test('OCR 失败保留图片并可从失败面板重新识别或切换文字输入', async ({ page }) => {
  await install(page, true);
  await page.locator('dialog[open] input[multiple]').first().setInputFiles({ name: 'q.png', mimeType: 'image/png', buffer: png });
  const failed = page.locator('.ocr-failed');
  await expect(failed).toBeVisible();
  await expect(failed).toContainText('未识别出清晰文字');
  await expect(page.locator('.image-stage img')).toBeVisible();
  await expect(page.locator('.queue-row')).toHaveCount(1);
  await expect(page.locator('dialog[open] .dialogfoot .mini-hint')).toHaveCount(0);
  await expect(failed.getByRole('button', { name: '重新识别' })).toBeVisible();
  await failed.getByRole('button', { name: '切换文字输入' }).click();
  await expect(page.locator('#manual-question')).toBeVisible();
});

test('本地模式说明、无法解析时直接录入并带入题目文本', async ({ page }) => {
  await install(page, false);
  await page.locator('.mode-tabs button').nth(1).click();
  const field = page.locator('#manual-question');
  const primary = page.locator('dialog[open] .dialogfoot .primary');
  await field.fill('已知函数 f(x)=x²-4x+3，求最值。');
  await expect(page.locator('.parse-status.warn')).toContainText('当前题型无法本地解析');
  await expect(primary).toBeDisabled();
  await page.locator('.inline-direct').click();
  await expect(page.locator('dialog[open] h2')).toHaveText('录入错题');
  await expect(page.locator('dialog[open] [name=questionText]')).toHaveValue('已知函数 f(x)=x²-4x+3，求最值。');
  await page.keyboard.press('Escape');
  await page.locator('.confirm-dialog .confirm-accept').click().catch(() => {});

  await page.locator('.quick-card.smart').click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.locator('.mode-tabs button').nth(1).click();
  await page.locator('#manual-question').fill('2x + 8 = 20');
  await expect(page.locator('.parse-status.info')).toContainText('当前为本地模式');
  await expect(primary).toHaveText('本地解析');
  await expect(primary).toBeEnabled();
  const request = page.waitForRequest('**/api/tutor/solve');
  await primary.click();
  expect((await request).postDataJSON()).toMatchObject({ questionText: '2x + 8 = 20', wrongAnswerText: '' });
  await expect(page).toHaveURL(/#\/notes\/n1$/);
});

test('语音不支持提示、权限拒绝说明与关闭弹窗释放麦克风', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  });
  await install(page, true);
  await page.locator('.mode-tabs button').nth(1).click();
  await expect(page.locator('.voice-toggle')).toHaveCount(0);
  await expect(page.locator('.voice-note')).toContainText('当前浏览器不支持语音输入');
  await page.close();

  const denied = await page.context().newPage();
  await denied.addInitScript(() => {
    class DenyRec {
      onresult: unknown = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => this.onerror?.({ error: 'not-allowed' }), 10);
      }
      stop() {}
      abort() {}
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = DenyRec;
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = DenyRec;
  });
  await install(denied, true);
  await denied.locator('.mode-tabs button').nth(1).click();
  await denied.locator('.voice-toggle').click();
  await expect(denied.locator('.voice-note.danger')).toContainText('未获得麦克风权限');
  await expect(denied.locator('.voice-toggle')).toHaveAttribute('aria-pressed', 'false');
  await denied.close();

  const released = await page.context().newPage();
  await released.addInitScript(() => {
    (window as unknown as { __aborted?: boolean }).__aborted = false;
    class HoldRec {
      onresult: unknown = null;
      onerror: unknown = null;
      onend: unknown = null;
      start() {}
      stop() {}
      abort() {
        (window as unknown as { __aborted?: boolean }).__aborted = true;
      }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = HoldRec;
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = HoldRec;
  });
  await install(released, true);
  await released.locator('.mode-tabs button').nth(1).click();
  await released.locator('.voice-toggle').click();
  await expect(released.locator('.voice-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(released.locator('.voice-recording')).toBeVisible();
  await released.locator('dialog[open] .dialoghdr .iconbtn').click();
  await expect(released.locator('dialog[open]')).toHaveCount(0);
  expect(await released.evaluate(() => (window as unknown as { __aborted?: boolean }).__aborted)).toBe(true);
  await released.close();
});

test('识别进行中可以收起弹窗并在后台继续，任务队列可回到原队列', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  const student = {
    id: 's1',
    email: 'a@b.c',
    name: '林同学',
    stage: 'senior_high',
    theme: 'light',
    lang: 'zh',
    aiConsent: true,
    configured: true,
  };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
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
    if (url.pathname === '/api/tutor/read') {
      const count = ++reads;
      if (count === 1) await gate;
      return route.fulfill({
        json: { questionText: '识别题目' + count, wrongAnswerText: '错误答案' + count },
      });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/');
  await page.locator('.quick-card.smart').click();
  const dialog = page.locator('dialog[open]');
  await dialog.locator('.mode-tabs button').nth(1).click();
  await page.locator('#manual-question').fill('待保留的题目');
  await page.locator('.text-input .wrong-field textarea').fill('待保留的错误答案');
  await dialog.locator('.mode-tabs button').nth(0).click();
  await page.locator('dialog[open] input[multiple]').first().setInputFiles([
    { name: '1.png', mimeType: 'image/png', buffer: png },
    { name: '2.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(page.locator('.queue-row')).toHaveCount(2);
  await expect(page.locator('.queue-row').first()).toContainText('识别中');
  // 识别中右上角关闭按钮与 Esc 都可用；收起不弹确认。
  await expect(dialog.locator('.dialoghdr .iconbtn')).toBeEnabled();
  await expect(dialog.locator('.dialogfoot .secondary')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('.confirm-dialog')).toHaveCount(0);

  // 收起后照常查看历史错题，识别继续在后台进行。
  await page.locator('.rail-link[href="#/notebooks"]').click();
  await expect(page).toHaveURL(/#\/notebooks/);
  await expect(page.locator('.shell-header .page-heading .task-trigger')).toBeVisible();
  await expect(page.locator('.shell-header .tool-actions .task-trigger')).toHaveCount(0);
  const trigger = page.getByRole('button', { name: '任务队列' });
  await trigger.click();
  const panel = page.locator('#task-queue-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.task-row')).toContainText('图片识别');
  await expect(panel.locator('.task-row')).toContainText('识别中 · 0/2');
  release();
  await expect(panel.locator('.task-row')).toContainText('识别完成');

  // 点任务回到原队列，已识别内容、手工输入和当前页都保留。
  await panel.locator('.task-row').click();
  const resumed = page.locator('dialog[open]');
  await expect(resumed.locator('h2')).toHaveText('智能解析');
  await expect(page.locator('.queue-row')).toHaveCount(2);
  await expect(page.locator('.queue-row').first()).toContainText('识别完成');
  await expect(page.locator('#photo-question')).toHaveValue('识别题目1');
  await resumed.locator('.mode-tabs button').nth(1).click();
  await expect(page.locator('#manual-question')).toHaveValue('待保留的题目');
  await expect(page.locator('.text-input .wrong-field textarea')).toHaveValue('待保留的错误答案');

  // 回到弹窗后关闭需要确认，并清理已处理的任务。
  await page.keyboard.press('Escape');
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await trigger.click();
  await expect(page.locator('#task-queue-panel')).toContainText('暂无任务');
});

test('批量识别后处理其中一张，剩余图片仍保留在任务队列', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  let solves = 0;
  const student = {
    id: 's1',
    email: 'a@b.c',
    name: '林同学',
    stage: 'senior_high',
    theme: 'light',
    lang: 'zh',
    aiConsent: true,
    configured: true,
  };
  const noteFor = (id: string, n: number) => ({
    ...blank,
    id,
    subject: '数学',
    questionText: '识别题目' + n,
    wrongAnswerText: '错误答案' + n,
    version: 1,
    draft: true,
    masteryLevel: 0,
    local: false,
    createdAt: Date.UTC(2026, 0, 1),
  });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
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
    if (url.pathname === '/api/tutor/read') {
      const count = ++reads;
      if (count === 1) await gate;
      return route.fulfill({
        json: { questionText: '识别题目' + count, wrongAnswerText: '错误答案' + count },
      });
    }
    if (url.pathname === '/api/tutor/solve') {
      const count = ++solves;
      return route.fulfill({ json: noteFor('n' + count, count) });
    }
    if (/^\/api\/notes\/n\d+\/messages$/.test(url.pathname)) return route.fulfill({ json: [] });
    if (/^\/api\/notes\/n\d+$/.test(url.pathname)) {
      const id = url.pathname.split('/').pop()!;
      return route.fulfill({ json: noteFor(id, Number(id.slice(1))) });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/');
  await expect(page.locator('.shell-header .page-heading .task-trigger')).toBeVisible();
  await page.locator('.quick-card.smart').click();
  await page.locator('dialog[open] input[multiple]').first().setInputFiles([
    { name: '1.png', mimeType: 'image/png', buffer: png },
    { name: '2.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(page.locator('.queue-row')).toHaveCount(2);
  await expect(page.locator('.queue-row').first()).toContainText('识别中');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // 识别完成后从任务队列回到原队列，先处理第一张。
  const trigger = page.getByRole('button', { name: '任务队列' });
  await trigger.click();
  const panel = page.locator('#task-queue-panel');
  await expect(panel.locator('.task-row')).toContainText('识别中 · 0/2');
  release();
  await expect(panel.locator('.task-row')).toContainText('识别完成');
  await panel.locator('.task-row').click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('.queue-row')).toHaveCount(2);
  await dialog.locator('.dialogfoot .primary').click();
  await expect(page).toHaveURL(/#\/notes\/n1$/);

  // 第一张已保存为结果后，任务队列里还留着一张。
  await trigger.click();
  await expect(page.locator('#task-queue-panel .task-row')).toContainText('识别完成');
  await page.locator('#task-queue-panel .task-row').click();
  await expect(page.locator('.queue-row')).toHaveCount(1);
  await expect(page.locator('.queue-row').first()).toContainText('识别完成');
  await expect(page.locator('#photo-question')).toHaveValue('识别题目2');
  await page.locator('dialog[open] .dialogfoot .primary').click();
  await expect(page).toHaveURL(/#\/notes\/n2$/);

  // 最后一张处理完后，任务队列清空。
  await trigger.click();
  await expect(page.locator('#task-queue-panel')).toContainText('暂无任务');
});

test('一张识别完成后即可先解析，其他图片继续识别，多个解析可在后台进行', async ({ page }) => {
  let releaseRead!: () => void;
  const readGate = new Promise<void>((resolve) => {
    releaseRead = resolve;
  });
  let releaseSolve!: () => void;
  const solveGate = new Promise<void>((resolve) => {
    releaseSolve = resolve;
  });
  let reads = 0;
  const notes: Record<string, ReturnType<typeof solvedNote>> = {};
  const student = {
    id: 's1',
    email: 'a@b.c',
    name: '林同学',
    stage: 'senior_high',
    theme: 'light',
    lang: 'zh',
    aiConsent: true,
    configured: true,
  };
  const summary = {
    drafts: [],
    items: [],
    today: day,
    total: 0,
    overview: { total: 0, mastered: 0, addedToday: 0, subjects: [] },
  };
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/me') return route.fulfill({ json: student });
    if (path === '/api/notes') return route.fulfill({ json: summary });
    if (path === '/api/tutor/read') {
      const count = ++reads;
      if (count === 2) await readGate;
      return route.fulfill({
        json: { questionText: '识别题目' + count, wrongAnswerText: '错误答案' + count },
      });
    }
    if (path === '/api/tutor/solve') {
      const body = route.request().postDataJSON() as {
        questionText?: string;
        wrongAnswerText?: string;
        subject?: string;
      };
      await solveGate;
      const id = body.questionText === '手动修改后的题目' ? 'n1' : 'n2';
      notes[id] = solvedNote(id, body);
      return route.fulfill({ json: notes[id] });
    }
    if (/^\/api\/notes\/n\d+\/messages$/.test(path)) return route.fulfill({ json: [] });
    if (/^\/api\/notes\/n\d+$/.test(path)) {
      const id = path.split('/').pop()!;
      return route.fulfill({ json: notes[id] ?? solvedNote(id, { questionText: '结果' }) });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/');
  await page.locator('.quick-card.smart').click();
  const dialog = page.locator('dialog[open]');
  await dialog.locator('input[multiple]').first().setInputFiles([
    { name: '1.png', mimeType: 'image/png', buffer: png },
    { name: '2.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(page.locator('.queue-row')).toHaveCount(2);
  await expect(page.locator('.queue-row').nth(0)).toContainText('识别完成');
  await expect(page.locator('.queue-row').nth(1)).toContainText('识别中');

  // 第二张仍在识别时，第一张已完成，可以编辑并直接开始解析。
  const primary = dialog.locator('.dialogfoot .primary');
  await page.locator('.queue-row').nth(1).click();
  await expect(primary).toContainText('正在识别');
  await expect(primary).toBeDisabled();
  await page.locator('.queue-row').nth(0).click();
  await expect(primary).toContainText('开始解析');
  await expect(primary).toBeEnabled();
  const field = page.locator('#photo-question');
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue('识别题目1');
  await field.fill('手动修改后的题目');
  await primary.click();
  await expect(dialog.locator('.solve-stage')).toBeVisible();
  releaseRead();
  await dialog.locator('.dialoghdr .iconbtn').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  const trigger = page.getByRole('button', { name: '任务队列' });
  await trigger.click();
  const panel = page.locator('#task-queue-panel');
  const captureRow = panel.locator('.task-row', { hasText: '图片识别' });
  await expect(captureRow).toContainText('识别完成');
  await expect(panel.locator('.task-row', { hasText: '手动修改后的题目' })).toContainText('解析中');
  await expect(page).toHaveURL(/#\/$/);

  // 再从任务队列打开第二张并解析；两张解析都在后台同时进行。
  await captureRow.click();
  const second = page.locator('dialog[open]');
  await expect(second.locator('.queue-row')).toHaveCount(1);
  await expect(second.locator('.queue-row')).toContainText('识别完成');
  await second.locator('.dialogfoot .primary').click();
  await expect(second.locator('.solve-stage')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await trigger.click();
  const panelAgain = page.locator('#task-queue-panel');
  const firstRow = panelAgain.locator('.task-row', { hasText: '手动修改后的题目' });
  const secondRow = panelAgain.locator('.task-row', { hasText: '识别题目2' });
  await expect(firstRow).toContainText('解析中');
  await expect(secondRow).toContainText('解析中');
  // 解析中的任务可以从任务列表回到解析界面，再收起后继续后台运行。
  await firstRow.click();
  const resumed = page.locator('dialog[open]');
  await expect(resumed.locator('.solve-stage')).toBeVisible();
  await expect(page.locator('#task-queue-panel')).toHaveCount(0);
  await resumed.locator('.dialoghdr .iconbtn').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await trigger.click();
  const panelResumed = page.locator('#task-queue-panel');
  const firstAgain = panelResumed.locator('.task-row', { hasText: '手动修改后的题目' });
  const secondAgain = panelResumed.locator('.task-row', { hasText: '识别题目2' });
  await expect(firstAgain).toContainText('解析中');
  await expect(secondAgain).toContainText('解析中');
  releaseSolve();
  await expect(firstAgain).toContainText('解析完成');
  await expect(secondAgain).toContainText('解析完成');
  await expect(page).toHaveURL(/#\/$/);

  // 后台完成的解析任务点击后才打开结果，不影响其他已完成的解析任务。
  await firstAgain.click();
  await expect(page).toHaveURL(/#\/notes\/n1$/);
  await trigger.click();
  const last = page.locator('#task-queue-panel .task-row', { hasText: '识别题目2' });
  await expect(last).toContainText('解析完成');
  await last.click();
  await expect(page).toHaveURL(/#\/notes\/n2$/);
});

test('后台解析失败保留任务，点击后回到原图并重试', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let solves = 0;
  const notes: Record<string, ReturnType<typeof solvedNote>> = {};
  const student = {
    id: 's1',
    email: 'a@b.c',
    name: '林同学',
    stage: 'senior_high',
    theme: 'light',
    lang: 'zh',
    aiConsent: true,
    configured: true,
  };
  const summary = {
    drafts: [],
    items: [],
    today: day,
    total: 0,
    overview: { total: 0, mastered: 0, addedToday: 0, subjects: [] },
  };
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/me') return route.fulfill({ json: student });
    if (path === '/api/notes') return route.fulfill({ json: summary });
    if (path === '/api/tutor/read')
      return route.fulfill({ json: { questionText: '识别题目1', wrongAnswerText: '错误答案1' } });
    if (path === '/api/tutor/solve') {
      const body = route.request().postDataJSON() as {
        questionText?: string;
        wrongAnswerText?: string;
        subject?: string;
      };
      const count = ++solves;
      if (count === 1) {
        await gate;
        return route.fulfill({ status: 502, json: { code: 'aiError' } });
      }
      const id = 'n' + count;
      notes[id] = solvedNote(id, body);
      return route.fulfill({ json: notes[id] });
    }
    if (/^\/api\/notes\/n\d+\/messages$/.test(path)) return route.fulfill({ json: [] });
    if (/^\/api\/notes\/n\d+$/.test(path)) {
      const id = path.split('/').pop()!;
      return route.fulfill({ json: notes[id] ?? solvedNote(id, { questionText: '结果' }) });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/');
  await page.locator('.quick-card.smart').click();
  const dialog = page.locator('dialog[open]');
  await dialog.locator('input[multiple]').first().setInputFiles({ name: '1.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.queue-row')).toContainText('识别完成');
  await dialog.locator('.dialogfoot .primary').click();
  await expect(dialog.locator('.solve-stage')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  release();
  await expect(page).toHaveURL(/#\/$/);

  const trigger = page.getByRole('button', { name: '任务队列' });
  await trigger.click();
  const failed = page.locator('#task-queue-panel .task-row', { hasText: '识别题目1' });
  await expect(failed).toContainText('解析失败');
  await failed.click();
  const retry = page.locator('dialog[open]');
  await expect(retry.locator('#photo-question')).toHaveValue('识别题目1');
  await expect(retry.locator('.dialogfoot .mini-hint')).toContainText('当前内容已保留');
  await retry.locator('.dialogfoot .primary').click();
  await expect(page).toHaveURL(/#\/notes\/n2$/);
});
