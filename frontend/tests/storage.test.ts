import { expect, it } from 'vitest';
import { clearCompletedRun, dbPromise, getRun, persistEvents, saveRun, trialEvents } from '../src/storage';
import type { Run, TypingEvent } from '../src/types';

it('clears only a completed session and preserves unrelated drafts', async () => {
  const run = { phase: 'complete', request: { session_id: 'completed' }, trial_ids: ['owned-trial'] } as Run;
  const event = (id: string, trial: string) => ({ event_id: id, trial_id: trial, event_index: 0 }) as TypingEvent;
  await persistEvents([event('owned-event', 'owned-trial'), event('unrelated-event', 'other-trial')]);
  await saveRun(run);
  await clearCompletedRun(run);
  expect(await getRun()).toBeUndefined();
  expect(await trialEvents('owned-trial')).toEqual([]);
  expect(await trialEvents('owned-trial', true)).toEqual([]);
  expect(await trialEvents('other-trial')).toHaveLength(1);
  expect(await trialEvents('other-trial', true)).toHaveLength(1);
});

it('refuses cleanup before completion or when another session owns the screen', async () => {
  const run = { phase: 'experiment', request: { session_id: 'draft' }, trial_ids: [] } as unknown as Run;
  await saveRun(run);
  await expect(clearCompletedRun(run)).rejects.toThrow();
  await expect(clearCompletedRun({ ...run, phase: 'complete', request: { ...run.request, session_id: 'other' } })).rejects.toThrow();
  expect((await getRun())?.request.session_id).toBe('draft');
  await (await dbPromise).clear('state');
});
