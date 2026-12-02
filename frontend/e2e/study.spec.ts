import { test, expect, type Page } from '@playwright/test';

async function enter(page: Page) {
  await page.goto('/?legacy');
  await page.getByLabel('참가자 코드').fill('E2E_001');
  await page.getByLabel('문장 세트').selectOption('PILOT');
  await page.getByRole('combobox', { name: '자동 수정', exact: true }).selectOption('off');
  await page.getByRole('combobox', { name: '예측 텍스트', exact: true }).selectOption('off');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: '참여 시작하기' }).click();
  await page.getByRole('button', { name: '첫 문장 시작하기' }).click();
  await expect(page.getByLabel('나의 입력')).toBeEditable();
}

async function activeRun(page: Page): Promise<{ request: { session_id: string; token: string }; active: { trial_id: string } }> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('typing-fieldnotes-v1');
    open.onsuccess = () => {
      const db = open.result;
      const req = db.transaction('state').objectStore('state').get('active');
      req.onsuccess = () => { db.close(); resolve(req.result); }; req.onerror = () => reject(req.error);
    };
    open.onerror = () => reject(open.error);
  }));
}

test('mobile flow preserves corrections, uncorrected text and failed-submit recovery', async ({ page, context }, testInfo) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.screenshot({ path: testInfo.outputPath('entry.png'), fullPage: true });
  await enter(page);
  const input = page.getByLabel('나의 입력');
  await input.pressSequentially('hellp'); await input.press('Backspace'); await input.pressSequentially('o');
  await expect(input).toHaveValue('hello');
  await page.screenshot({ path: testInfo.outputPath('typing.png'), fullPage: true });
  await page.getByRole('button', { name: '완료', exact: true }).click();
  await expect(input).toHaveValue('');
  await input.pressSequentially('gello');
  await input.evaluate((element: HTMLTextAreaElement) => { element.setSelectionRange(0, 1); element.dispatchEvent(new Event('select')); });
  await input.pressSequentially('h');
  await expect(input).toHaveValue('hello');
  await page.getByRole('button', { name: '완료', exact: true }).click();
  await expect(page.locator('.prompt-card p')).toHaveText('thank');
  await context.setOffline(true);
  await input.pressSequentially('thsnk');
  await page.getByRole('button', { name: '완료', exact: true }).click();
  await expect(page.getByRole('button', { name: '저장 다시 시도', exact: true })).toBeEnabled();
  await expect(page.locator('.prompt-card p')).toHaveText('thank');
  await context.setOffline(false);
  await page.reload();
  await page.getByRole('button', { name: '이어서 진행하기' }).click();
  await expect(input).toHaveValue('thsnk');
  await expect(input).not.toBeEditable();
  await page.getByRole('button', { name: '저장 다시 시도', exact: true }).click();
  await expect(page.getByText('SESSION COMPLETE')).toBeVisible();
  const saved = await activeRun(page);
  const response = await page.request.get(`/api/sessions/${saved.request.session_id}/export`, { headers: { Authorization: `Bearer ${saved.request.token}` } });
  expect(response.ok()).toBeTruthy();
  const exported = await response.json();
  expect(exported.trials.map((t: { submitted_text: string }) => t.submitted_text)).toEqual(['hello', 'hello', 'thsnk']);
  expect(new Set(exported.events.map((e: { event_id: string }) => e.event_id)).size).toBe(exported.events.length);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '내 참여 기록 다운로드' }).click();
  expect((await download).suggestedFilename()).toContain('_raw.json');
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('mid-word editing and draft reload retain text and chronology', async ({ page }) => {
  await enter(page);
  const input = page.getByLabel('나의 입력');
  await input.pressSequentially('helo'); await input.press('ArrowLeft'); await input.pressSequentially('l');
  await expect(input).toHaveValue('hello');
  await page.waitForFunction(() => new Promise(resolve => {
    const open = indexedDB.open('typing-fieldnotes-v1');
    open.onsuccess = () => { const req = open.result.transaction('outbox').objectStore('outbox').count(); req.onsuccess = () => { resolve(req.result === 0); open.result.close(); }; };
  }));
  await page.reload(); await page.getByRole('button', { name: '이어서 진행하기' }).click();
  await expect(input).toHaveValue('hello'); await expect(input).toBeEditable();
  await page.getByRole('button', { name: '완료', exact: true }).click();
  await expect(input).toHaveValue('');
  const run = await activeRun(page);
  const response = await page.request.get(`/api/sessions/${run.request.session_id}/export`, { headers: { Authorization: `Bearer ${run.request.token}` } });
  const exported = await response.json();
  expect(exported.events.some((e: { event_type: string }) => e.event_type === 'resume')).toBe(true);
  expect(exported.trials[0].submitted_text).toBe('hello');
});
