import { expect, test } from '@playwright/test';

test('returning participant confirms saved settings and only answers current fatigue', async ({ page }, testInfo) => {
  const phone = testInfo.project.name.startsWith('webkit') ? 'iPhone' : 'Android';
  const setup = { participant_id: 'P010', device_role: 'own', device_id: 'OWN-P010', is_lab_device: false, experimenter_id: 'E02',
    day_index: 2, status: 'ready', available_at: null,
    profile: { device_type: phone, device_model: 'Saved phone', keyboard_name: 'Gboard', autocorrect_setting: 'off', predictive_setting: 'off' },
    baseline: { handedness: 'left', usual_typing_method: 'one_thumb', usual_phone: phone, english_frequency: 'often' },
    settings: { ready: true, deletion_date: '2099-01-01', contact: 'Test researcher', prompt_count: 26, pilot: true } };
  await page.route('**/api/join', route => route.fulfill({ json: setup }));
  let submitted: Record<string, any> | undefined;
  await page.route('**/api/sessions', async route => {
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { prompts: [{ prompt_id: 'FP_PR_001', sentence: 'Sample.', set_id: 'FP_PR', order_index: 1, set_type: 'practice', block_id: 'practice' }] } });
  });
  await page.goto('/#join=test-personal-link');
  await page.getByRole('checkbox').check(); await page.getByRole('button', { name: '동의하고 계속하기' }).click();
  await expect(page.getByText(`${phone} · Saved phone`, { exact: true })).toBeVisible();
  await expect(page.getByLabel('기기 모델')).toHaveCount(0);
  await expect(page.getByLabel('주로 쓰는 손')).toHaveCount(0);
  await expect(page.getByRole('combobox')).toHaveCount(1);
  await page.getByRole('checkbox').check(); await page.getByLabel('지금 피곤한 정도').selectOption('4');
  await page.getByRole('button', { name: '입력 준비 마치기' }).click();
  await expect(page.getByRole('button', { name: '연습 시작하기' })).toBeVisible();
  expect(submitted?.participant_id).toBe('P010');
  expect(submitted?.metadata.fingerprint).toMatchObject({ day_index: 2, fatigue: 4, handedness: 'left', experimenter_id: 'E02', device_role: 'own' });
  expect(submitted?.metadata.device_model).toBe('Saved phone');
  expect(submitted?.access_code).toBeUndefined();
});

test('a waiting participant sees the schedule without selecting a day', async ({ page }) => {
  await page.route('**/api/join', route => route.fulfill({ json: {
    participant_id: 'P010', device_role: 'own', device_id: 'OWN-P010', day_index: 2, status: 'waiting', available_at: '2090-01-01T03:00:00Z',
    profile: null, baseline: null, settings: { ready: true },
  } }));
  await page.goto('/#join=test-personal-link');
  await expect(page.getByRole('heading', { name: '다음 참여를 기다리고 있어요.' })).toBeVisible();
  await expect(page.getByText(/참여 가능 시각:/)).toBeVisible();
  await expect(page.getByRole('combobox')).toHaveCount(0);
});

test('opening another participant link preserves an unfinished local draft', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '연구 참여 안내' })).toBeVisible();
  const token = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('typing-fieldnotes-v1'); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('state', 'readwrite');
    tx.objectStore('state').put({ phase: 'experiment', request: { session_id: 'preserved-draft', participant_id: 'P029', metadata: { fingerprint: { device_role: 'own', device_id: 'OWN-P029' } } }, prompts: [], ordinal: 0, active: null }, 'active');
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close();
    return btoa(JSON.stringify({ participant_id: 'P030', device_role: 'own', device_id: 'OWN-P030' })).replace(/=/g, '') + '.invalid';
  });
  await page.goto(`/#join=${token}`);
  await expect(page.getByRole('alert')).toContainText('다른 참여의 진행 중인 기록');
  const saved = await page.evaluate(() => new Promise<string>((resolve, reject) => {
    const open = indexedDB.open('typing-fieldnotes-v1'); open.onerror = () => reject(open.error);
    open.onsuccess = () => { const db = open.result; const request = db.transaction('state').objectStore('state').get('active'); request.onsuccess = () => { db.close(); resolve(request.result.request.session_id); }; };
  }));
  expect(saved).toBe('preserved-draft');
});
