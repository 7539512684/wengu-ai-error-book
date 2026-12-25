import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('隔离库 · 循环书架、增删归档、自定义封面与跨页归类', async ({ page }) => {
  test.skip(process.env.WENGU_STUDIO_TEST !== 'isolated', 'Only run with a disposable test database.');
  test.setTimeout(95000);
  page.setDefaultTimeout(6500);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
  const post = async (path: string, data: unknown) => {
    const r = await page.request.post('/api/' + path, { data, headers: { 'X-Wengu': '1' } });
    expect(r.ok(), path + ' ' + r.status()).toBeTruthy();
  };
  const account = { email: randomUUID() + '@example.test', password: randomUUID(), name: '测试' };
  await post('auth/register', account);
  await post('auth/login', account);
  const names = ['数学', '英语', '物理', '化学', '语文', '地理'];
  const categories = ['概率与统计', '方程', '函数', '几何', '数列'];
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < [8, 5, 4, 3, 2, 1][i]; j++)
      await post('notes', {
        subject: names[i],
        questionText: '第 ' + (j + 1) + ' 道练习题，测试学科和文件夹联动。',
        knowledgePoints: [categories[j % 5], '其他'],
      });
  const el = (s: string) => page.locator(s),
    btn = (name: string) => page.getByRole('button', { name, exact: true }),
    go = async (name: string) => btn(name).click();
  const dialog = el('dialog[open]');
  const shot = async (name: string) => {
    if (process.env.WENGU_ART_DIR)
      await page.screenshot({ path: process.env.WENGU_ART_DIR + '/' + name + '.png' });
  };
  const front = el('.wb-slot[aria-pressed=true]');
  const info = async () =>
    await (await page.request.get('/api/notes?subject=' + encodeURIComponent('数学') + '&sections=1')).json();
  await page.setViewportSize({ width: 1700, height: 1050 });
  await page.goto('/#/notebooks');
  await expect(front).toHaveAccessibleName('打开数学错题本');
  await expect(el('.subject-nav a')).toHaveCount(6);
  await expect.poll(() => el('.wb-slot').count()).toBeGreaterThan(12);
  await page.waitForTimeout(310);
  await shot('shelf');
  await el('.wb-slot[data-slot="6"]').click();
  await expect(el('.wb-rolling')).toHaveCount(0);
  await expect(front).toHaveAccessibleName('打开数学错题本');
  await page.setViewportSize({ width: 1366, height: 940 });
  await front.click();
  await expect(el('.wb-stage')).toHaveCount(0);
  await expect(el('.volume')).toHaveCount(6);
  await shot('inside');
  const row = el('.studio-row').first(),
    folders = el('.shelf-book');
  const rows = (await info()).items;
  const id = rows[0].id;
  const dest = btn('几何');
  await row.dragTo(dest);
  await expect(el('.studio-toast')).toContainText('几何', { timeout: 4500 });
  await shot('moved');
  expect((await info()).items.find((n: { id: string }) => n.id === id).folder).toBe('几何');
  await go('撤销');
  await expect(el('.studio-toast')).toHaveCount(0);
  await expect
    .poll(async () => (await info()).items.find((n: { id: string }) => n.id === id).folder)
    .toBe(rows[0].folder);
  await go('新建分类');
  await dialog.locator('input').fill('代数');
  await go('创建分类');
  await expect(btn('代数')).toBeVisible();
  await go('批量移动');
  await el('.studio-row').first().click();
  await el('.page-buttons').getByText('2', { exact: true }).click();
  await expect(el('.studio-row')).toHaveCount(2);
  await el('.studio-row').nth(1).click();
  await go('移动到…');
  await dialog.getByText('代数', { exact: true }).click();
  await expect(btn('代数')).toContainText('2 道题');
  await el('.page-buttons').getByText('1', { exact: true }).click();
  await expect(el('.studio-row')).toHaveCount(6);
  await btn('代数').hover();
  await go('管理代数');
  await dialog.locator('input').fill('代数进阶');
  await go('雾蓝');
  await go('保存修改');
  await expect(btn('代数进阶')).toContainText('2 道题');
  await page.reload();
  await expect(btn('代数进阶')).toContainText('2 道题');
  await btn('代数进阶').dragTo(folders.first());
  await expect(folders.first()).toHaveAccessibleName('代数进阶');
  if ((await btn('代数进阶').getAttribute('aria-pressed')) !== 'true') await btn('代数进阶').click();
  await expect(btn('代数进阶')).toHaveAttribute('aria-pressed', 'true');
  await go('管理分类');
  await go('编辑代数进阶');
  await go('合并分类');
  await dialog.locator('select').selectOption({ label: '方程' });
  await go('确认合并');
  await expect(btn('代数进阶')).toHaveCount(0);
  await expect(btn('方程')).toHaveAttribute('aria-pressed', 'true');
  await el('.wb-title .primary').click();
  await expect(el('select[name=folder]')).toHaveValue('方程');
  await dialog.locator('.studio-new-folder').click();
  await dialog.locator('input[name=newFolder]').fill('新知识点');
  await dialog.locator('[name=questionText]').fill('联动测试题');
  await dialog.locator('.dialogfoot .primary').click();
  await expect(page).toHaveURL(/notes\//);
  expect((await info()).folders.find((f: { name: string }) => f.name === '新知识点')?.count).toBe(1);
  await page.goto('/#/notebooks');
  await go('新增学科');
  await dialog.getByRole('textbox', { name: '学科名称' }).fill('生物');
  await page.waitForTimeout(300);
  await shot('bio');
  await go('添加到书架');
  await expect(el('.wb-name b')).toHaveText('生物错题本');
  await expect(el('.subject-nav a')).toHaveCount(7);
  await page.reload();
  await expect(el('.wb-name b')).toHaveText('生物错题本');
  await go('管理书架');
  await go('管理生物');
  await go('修改封面与名称');
  await go('本地图片');
  const image = await page.screenshot();
  await dialog
    .locator('input[type=file]')
    .setInputFiles({ name: 'example.png', mimeType: 'image/png', buffer: image });
  await expect(dialog.locator('input[type=range]')).toBeVisible();
  await go('保存修改');
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(front).toHaveAccessibleName('打开生物错题本');
  const summary = await info(),
    bio = summary.overview.subjects.find((b: { name: string }) => b.name === '生物');
  expect(bio.design).toBe('photo');
  expect((await page.request.get('/api/library/' + bio.id + '/cover')).ok()).toBeTruthy();
  await go('管理书架');
  await go('管理生物');
  await expect(dialog.getByRole('button', { name: '导出错题', exact: true })).toHaveCount(0);
  await go('归档错题本');
  await go('确认归档');
  await expect(el('.subject-nav a')).toHaveCount(6);
  await go('管理书架');
  await go('已归档 · 1');
  await go('恢复');
  await expect(el('.subject-nav a')).toHaveCount(7);
  await go('管理书架');
  await go('管理生物');
  await go('删除错题本');
  await go('确认删除');
  await expect(el('.subject-nav a')).toHaveCount(6);
  expect((await info()).overview.total).toBe(24);
  expect(errors).toEqual([]);
});
