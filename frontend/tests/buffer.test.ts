import { afterEach, expect, it, vi } from 'vitest';
import { EventBuffer } from '../src/buffer';
import { TypingLogger } from '../src/logger';
import { keepRecoveryTail, recoverTail, trialEvents } from '../src/storage';
import { uuid } from '../src/api';

afterEach(() => { vi.unstubAllGlobals(); });
it('keeps the outbox after a failed upload and removes only acknowledged records on retry', async () => {
  const trialId = uuid(); const onStatus = vi.fn();
  const buffer = new EventBuffer(trialId, 'token', onStatus);
  const input = document.createElement('textarea');
  const logger = new TypingLogger(input, trialId, [], e => buffer.add(e), vi.fn());
  logger.dispose();
  const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
  vi.stubGlobal('fetch', fetchMock);
  await expect(buffer.flush()).rejects.toThrow('offline');
  const pending = await trialEvents(trialId, true);
  expect(pending).toHaveLength(1);
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ acked_event_ids: pending.map(e => e.event_id) }) });
  await buffer.flush();
  expect(await trialEvents(trialId, true)).toHaveLength(0);
  expect(await trialEvents(trialId)).toHaveLength(1);
  buffer.dispose(); logger.dispose();
});

it('recovers a pagehide journal and safely requeues identical records', async () => {
  const trialId = uuid();
  const input = document.createElement('textarea');
  const logger = new TypingLogger(input, trialId, [], () => undefined, vi.fn());
  logger.dispose();
  keepRecoveryTail(trialId, logger.events);
  await recoverTail(trialId);
  expect(await trialEvents(trialId)).toEqual(logger.events);
  expect(sessionStorage.getItem(`typing-tail:${trialId}`)).toBeNull();
  keepRecoveryTail(trialId, logger.events);
  await recoverTail(trialId);
  expect(await trialEvents(trialId, true)).toHaveLength(logger.events.length);
});
