import { test, expect } from '@playwright/test';

test('fingerprint enrollment, block transitions, offline recovery, survey, export and shared phone cleanup', async ({ page, context }, testInfo) => {
  test.setTimeout(120000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const participant = testInfo.project.name.startsWith('webkit') ? 'P029' : 'P028';
  await page.goto('/?admin');
  await page.getByLabel('연구자 접근 코드').fill('e2e-admin-key-not-for-production');
  await page.getByRole('button', { name: '연구자 로그인' }).click();
  await page.getByLabel('공유할 웹 주소').fill('http://127.0.0.1:8001');
  await page.getByText('개별 링크 배정 · 선택', { exact: true }).click();
  await page.getByLabel('발급할 참가자').selectOption(participant);
  await page.getByRole('button', { name: '참가자 발급하고 링크 만들기', exact: true }).click();
  const invite = await page.getByLabel('전달할 참여 링크').inputValue();
  expect(invite).toContain('/#join=');
  await page.goto(invite);
  await page.screenshot({ path: testInfo.outputPath('fingerprint-entry.png'), fullPage: true });
  await expect(page.getByLabel('참가자 코드', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('참여 회차')).toHaveCount(0);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: '동의하고 계속하기' }).click();
  await page.getByLabel('기기 모델').fill('Test phone');
  await page.getByLabel('키보드 종류').selectOption('iPhone 기본 키보드');
  await page.getByRole('combobox', { name: '자동 수정', exact: true }).selectOption('off');
  await page.getByRole('combobox', { name: '예측 텍스트', exact: true }).selectOption('off');
  await page.getByLabel('주로 쓰는 손').selectOption('right');
  await page.getByLabel('평소 입력 방식').selectOption('two_thumbs');
  await page.getByLabel('평소 쓰는 휴대폰').selectOption('iPhone');
  await page.getByLabel('영어 타이핑 빈도').selectOption('sometimes');
  await page.getByLabel('지금 피곤한 정도').selectOption('2');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: '입력 준비 마치기' }).click();
  await page.getByRole('button', { name: '연습 시작하기' }).click();
  const input = page.getByLabel('나의 입력');
  await expect(input).toBeEditable();
  await page.getByRole('button', { name: '완료', exact: true }).click();
  await expect(page.getByText('한 글자 이상 입력한 뒤 완료를 눌러주세요.')).toBeVisible();
  const prevented = await input.evaluate(element => {
    const event = new Event('paste', { cancelable: true, bubbles: true }); element.dispatchEvent(event); return event.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await input.pressSequentially('thsnk');
  await context.setOffline(true);
  await page.getByRole('button', { name: '완료', exact: true }).click();
  await expect(page.getByRole('button', { name: '저장 다시 시도', exact: true })).toBeEnabled();
  await context.setOffline(false);
  await page.reload(); await page.getByRole('button', { name: '이어서 진행하기' }).click();
  await expect(input).toHaveValue('thsnk');
  await page.getByRole('button', { name: '저장 다시 시도', exact: true }).click();
  for (let index = 1; index < 26; index++) {
    if (index === 2 || index === 14) {
      await page.getByRole('button', { name: '다음 블록 시작하기' }).click();
    }
    await expect(input).toBeEditable(); await expect(input).toHaveValue('');
    await input.pressSequentially('sample');
    if (index === 2) await page.screenshot({ path: testInfo.outputPath('fingerprint-typing.png'), fullPage: true });
    await page.getByRole('button', { name: '완료', exact: true }).click();
  }
  await page.getByLabel('실제 입력 방식').selectOption('two_thumbs');
  await page.getByRole('button', { name: '설문 저장하고 마치기' }).click();
  await expect(page.getByText('SESSION COMPLETE')).toBeVisible();
  const result = await page.request.get('/api/admin/overview', { headers: { Authorization: 'Bearer e2e-admin-key-not-for-production' } });
  const session = (await result.json()).sessions.find((s: { participant_id: string }) => s.participant_id === participant);
  expect(session.completed).toBe(true);
  const exported = await (await page.request.get(`/api/admin/sessions/${session.session_id}/export`, { headers: { Authorization: 'Bearer e2e-admin-key-not-for-production' } })).json();
  expect(exported.schema_version).toBe(2);
  expect(exported.trials).toHaveLength(26);
  expect(exported.trials[0].submitted_text).toBe('thsnk');
  expect(exported.trials[0].submit_attempts).toBe(2);
  expect(exported.trials[0].quality_flags).toContain('paste_attempt');
  expect(exported.events.filter((e: { event_type: string }) => e.event_type === 'block_start')).toHaveLength(3);
  expect(exported.events.filter((e: { event_type: string }) => e.event_type === 'block_end')).toHaveLength(3);
  expect(exported.survey.post.actual_typing_method).toBe('two_thumbs');
  const cleanupStarted = Date.now();
  await page.getByRole('button', { name: '다음 참여 안내 확인' }).click();
  await expect(page.getByRole('heading', { name: '다음 참여를 기다리고 있어요.' })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/참여 가능 시각:/)).toBeVisible();
  console.log(`Completed-session cleanup (${testInfo.project.name}): ${Date.now() - cleanupStarted}ms`);
  const remaining = await page.evaluate(() => new Promise<number>((resolve, reject) => {
    const open = indexedDB.open('typing-fieldnotes-v1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const db = open.result; const request = db.transaction('events').objectStore('events').count(); request.onsuccess = () => { db.close(); resolve(request.result); }; };
  }));
  expect(remaining).toBe(0);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
