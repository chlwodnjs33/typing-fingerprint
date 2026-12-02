import { openDB, type DBSchema } from 'idb';
import type { Run, TypingEvent } from './types';

interface StudyDB extends DBSchema {
  state: { key: string; value: Run };
  events: { key: string; value: TypingEvent; indexes: { trial: string } };
  outbox: { key: string; value: TypingEvent; indexes: { trial: string } };
}

export const dbPromise = openDB<StudyDB>('typing-fieldnotes-v1', 1, {
  upgrade(db) {
    db.createObjectStore('state');
    for (const name of ['events', 'outbox'] as const) {
      db.createObjectStore(name, { keyPath: 'event_id' }).createIndex('trial', 'trial_id');
    }
  },
});

export async function getRun() { return (await dbPromise).get('state', 'active'); }
export async function saveRun(run: Run) { await (await dbPromise).put('state', run, 'active'); }
export async function clearRun() { await (await dbPromise).delete('state', 'active'); }

export async function clearCompletedRun(run: Run) {
  if (run.phase !== 'complete') throw new Error('완료된 참여만 정리할 수 있습니다.');
  const db = await dbPromise;
  const tx = db.transaction(['state', 'events', 'outbox'], 'readwrite');
  // Remove only this completed session's local trials; server records are untouched.
  const active = await tx.objectStore('state').get('active');
  if (active?.request.session_id !== run.request.session_id) throw new Error('참여 정보가 변경되었습니다.');
  const owned = new Set(run.trial_ids ?? (run.active ? [run.active.trial_id] : []));
  const groups = await Promise.all((['events', 'outbox'] as const).map(async name => ({
    name, rows: await tx.objectStore(name).getAll(),
  })));
  // The usual case contains only this session: clear in one request. Preserve
  // unrelated legacy/draft records with selective deletion in the same transaction.
  for (const group of groups) {
    if (group.rows.every(row => owned.has(row.trial_id))) void tx.objectStore(group.name).clear();
    else for (const row of group.rows) if (owned.has(row.trial_id)) void tx.objectStore(group.name).delete(row.event_id);
  }
  void tx.objectStore('state').delete('active');
  await tx.done;
  for (const trial of owned) sessionStorage.removeItem(`typing-tail:${trial}`);
}

export async function persistEvents(events: TypingEvent[]) {
  if (!events.length) return;
  const db = await dbPromise;
  const tx = db.transaction(['events', 'outbox'], 'readwrite');
  for (const event of events) {
    void tx.objectStore('events').put(event);
    void tx.objectStore('outbox').put(event);
  }
  await tx.done;
}
export async function trialEvents(trialId: string, outbox = false) {
  const db = await dbPromise;
  const events = await db.getAllFromIndex(outbox ? 'outbox' : 'events', 'trial', trialId);
  return events.sort((a, b) => a.event_index - b.event_index);
}
export async function acknowledge(ids: string[]) {
  const db = await dbPromise;
  const tx = db.transaction('outbox', 'readwrite');
  ids.forEach(id => { void tx.store.delete(id); });
  await tx.done;
}

export function keepRecoveryTail(trialId: string, events: TypingEvent[]) {
  // Page lifecycle handlers cannot await IndexedDB. A small synchronous journal
  // preserves in-flight writes across a normal reload in this browser tab.
  if (events.length) sessionStorage.setItem(`typing-tail:${trialId}`, JSON.stringify(events));
}

export async function recoverTail(trialId: string) {
  const key = `typing-tail:${trialId}`;
  const raw = sessionStorage.getItem(key);
  if (!raw) return;
  const events = JSON.parse(raw) as TypingEvent[];
  if (!Array.isArray(events) || events.some(e => e.trial_id !== trialId)) throw new Error('Recovery journal mismatch');
  await persistEvents(events);
  if (sessionStorage.getItem(key) === raw) sessionStorage.removeItem(key);
}
