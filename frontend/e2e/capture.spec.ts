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

test('智能解析弹窗结构、模式切换保留输入与重新打开重置', async ({ page }) => {
  await install(page, true);
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('h2')).toHaveText('智能解析');
  const box = (await dialog.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(680);
  expect(box.width).toBeLessThanOrEqual(740);
  await expect(page.locator('.mode-tabs button')).toHaveText(['图片识别', '文字输入']);
  await expect(page.locator('.read-steps li')).toHaveText(['1选择图片', '2识别与校对', '3解析']);
  await expect(page.locator('.drop-zone')).toContainText('拖入题目图片，或点击选择');
  await expect(page.locator('.drop-zone')).toContainText('也可以直接粘贴截图');
  await expect(page.locator('.pick-row button')).toHaveText(['选择文件', '选择文件夹', '拍照']);
  await expect(page.locator('.image-rules')).toContainText('20 MB');
  await expect(page.locator('input[webkitdirectory]')).toHaveCount(1);
  await expect(page.locator('input[capture]')).toHaveAttribute('capture', 'environment');
  const primary = page.locator('dialog[open] .dialogfoot .primary');
  await expect(primary).toHaveText('识别题目');
  await expect(primary).toBeDisabled();
  await expect(primary).toHaveCSS('background-color', 'rgb(233, 232, 225)');

  await page.locator('.mode-tabs button').nth(1).click();
  await expect(page.locator('.read-steps')).toHaveCount(0);
  const field = page.locator('#manual-question');
  await expect(field).toHaveAttribute('placeholder', '输入题目，或直接粘贴文字');
  await field.fill('解方程 $x^2-5x+6=0$');
  await expect(page.locator('.formula-preview .katex')).toBeVisible();
  await expect(primary).toHaveText('开始解析');
  await expect(primary).toBeEnabled();

  // 切到图片识别再切回来，文字输入内容不丢失。
  await page.locator('.mode-tabs button').nth(0).click();
  await expect(page.locator('.drop-zone')).toBeVisible();
  await page.locator('.mode-tabs button').nth(1).click();
  await expect(field).toHaveValue('解方程 $x^2-5x+6=0$');

  await page.locator('.sample-btn').click();
  await page.locator('.confirm-dialog .confirm-accept').click();
  await expect(field).toHaveValue('解方程 x² − 5x + 6 = 0。');
  await expect(page.locator('.formula-preview .katex')).toBeVisible();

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
  await released.locator('dialog[open] .dialogfoot .secondary').click();
  await expect(released.locator('dialog[open]')).toHaveCount(0);
  expect(await released.evaluate(() => (window as unknown as { __aborted?: boolean }).__aborted)).toBe(true);
  await released.close();
});
