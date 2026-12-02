import { test, expect } from '@playwright/test';

test('completed local journals can be removed without waiting for network', async ({ page }) => {
  await page.goto('/?manual');
  await expect(page.getByLabel('참가자 코드', { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('typing-fieldnotes-v1'); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
    });
    const tx = db.transaction(['state', 'events'], 'readwrite');
    const trials = Array.from({ length: 26 }, (_, i) => `cleanup-${i}`);
    tx.objectStore('state').put({ phase: 'complete', request: { session_id: 'cleanup', participant_id: 'TEST', label: 'Test', prompt_set_id: 'PILOT', metadata: {} }, prompts: [], ordinal: 0, active: null, trial_ids: trials }, 'active');
    for (let i = 0; i < 1000; i++) tx.objectStore('events').put({ event_id: `event-${i}`, trial_id: trials[i % 26], event_index: i });
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close();
  });
  await page.reload();
  await page.evaluate(() => {
    const stats: Record<string, number> = {};
    (window as unknown as { cleanupStats: object }).cleanupStats = stats;
    for (const [prototype, methods] of [[IDBObjectStore.prototype, ['get', 'getAll', 'delete', 'clear']], [IDBIndex.prototype, ['getAllKeys']]] as const) {
      for (const method of methods) {
        const object = prototype as unknown as Record<string, (...args: unknown[]) => IDBRequest>;
        const original = object[method];
        object[method] = function (...args: unknown[]) {
          stats[`${method}_started`] = (stats[`${method}_started`] ?? 0) + 1;
          const request = original.apply(this, args);
          request.addEventListener('success', () => { stats[`${method}_success`] = (stats[`${method}_success`] ?? 0) + 1; });
          request.addEventListener('error', () => { stats[`${method}_error`] = (stats[`${method}_error`] ?? 0) + 1; });
          return request;
        };
      }
    }
  });
  const start = Date.now();
  await page.getByRole('button', { name: '기기에서 참여 정보 지우고 나가기' }).click();
  try { await expect(page.getByLabel('참가자 코드', { exact: true })).toBeVisible({ timeout: 15000 }); }
  finally { console.log('cleanup', Date.now() - start, await page.evaluate(() => (window as unknown as { cleanupStats: object }).cleanupStats)); }
});
