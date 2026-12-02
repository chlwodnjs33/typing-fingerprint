import { afterEach, describe, expect, it, vi } from 'vitest';
import { TypingLogger, type LoggerContext } from '../src/logger';
import type { TypingEvent } from '../src/types';

const loggers: TypingLogger[] = [];
afterEach(() => { loggers.forEach(l => l.dispose()); document.body.replaceChildren(); });
function setup(existing: TypingEvent[] = [], context?: LoggerContext) {
  const input = document.createElement('textarea'); document.body.append(input);
  const events: TypingEvent[] = [];
  const logger = new TypingLogger(input, 'test-trial-id-00001', existing, e => events.push(e), vi.fn(), context);
  loggers.push(logger);
  return { input, events, logger };
}
function mutate(input: HTMLTextAreaElement, value: string, type = 'insertText', before = true) {
  if (before) input.dispatchEvent(new InputEvent('beforeinput', { inputType: type, data: value }));
  input.value = value; input.setSelectionRange(value.length, value.length);
  input.dispatchEvent(new InputEvent('input', { inputType: type, data: value }));
}
function continuous(events: TypingEvent[]) {
  let text = '';
  for (const [index, event] of events.entries()) {
    expect(event.event_index).toBe(index); expect(event.text_before).toBe(text);
    if (event.text_after !== null) text = event.text_after;
    if (index) expect(event.client_timestamp_ms).toBeGreaterThanOrEqual(events[index - 1].client_timestamp_ms);
  }
  return text;
}
describe('native text logger', () => {
  const context: LoggerContext = { sessionId: 'fingerprint-test', sessionT0: Date.now(), blockId: 'practice', blockStart: true, blockEnd: true };
  it('records rejected attempts, blocks paste, and accepts uncorrected text in v2', () => {
    const { input, events, logger } = setup([], context);
    expect(() => logger.submit()).toThrow('한 글자');
    expect(events.at(-1)?.submit_accepted).toBe(false);
    const paste = new Event('paste', { cancelable: true }); input.dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    mutate(input, 'pasted', 'insertFromPaste', false);
    expect(input.value).toBe('');
    mutate(input, 'thsnk'); logger.submit();
    expect(continuous(events)).toBe('thsnk');
    expect(events.filter(e => e.event_type === 'submit_attempt').map(e => e.submit_accepted)).toEqual([false, true]);
    expect(events.map(e => e.event_type)).toContain('block_start');
    expect(events.map(e => e.event_type)).toContain('block_end');
    expect(events.every(e => e.schema_version === 2 && e.t_ms !== undefined && e.clock_segment_id)).toBe(true);
    expect(events.some(e => e.text_after?.includes('pasted') || e.data?.includes('pasted'))).toBe(false);
  });
  it('keeps the session clock across trials while trial clocks restart', () => {
    const first = setup([], context); mutate(first.input, 'hello'); first.logger.submit(); first.logger.dispose();
    const second = setup([], { ...context, blockStart: false });
    expect(second.events[0].t_ms!).toBeGreaterThanOrEqual(first.events.at(-1)!.t_ms!);
    expect(second.events[0].clock_segment_id).toBe(first.events[0].clock_segment_id);
  });
  it('replays deletion, range replacement and uncorrected submission', () => {
    const { input, events, logger } = setup();
    mutate(input, 'hellp'); mutate(input, 'hell', 'deleteContentBackward'); mutate(input, 'hello');
    input.setSelectionRange(0, 1); input.dispatchEvent(new Event('select'));
    mutate(input, 'gello', 'insertReplacementText');
    const last = logger.submit();
    expect(last.text_after).toBe('gello'); expect(continuous(events)).toBe('gello');
    const replacement = events.filter(e => e.event_type === 'input').at(-1)!;
    expect(replacement.selection_before_start).toBe(0); expect(replacement.selection_before_end).toBe(1);
    expect(logger.submit()).toEqual(last);
    const count = events.length; input.dispatchEvent(new Event('blur')); expect(events).toHaveLength(count);
  });
  it('captures input without beforeinput and flags unobserved mutation', () => {
    const { input, events, logger } = setup();
    mutate(input, 'helo', 'insertText', false);
    input.value = 'hello'; input.setSelectionRange(5, 5); logger.submit();
    expect(continuous(events)).toBe('hello');
    expect(events.find(e => e.event_type === 'snapshot_reconcile')?.reconciliation_reason).toBe('observed_at_submit');
  });
  it('does not record keys from other inputs', () => {
    const { events } = setup();
    const other = document.createElement('input'); document.body.append(other);
    other.dispatchEvent(new KeyboardEvent('keydown', { key: 'secret', bubbles: true }));
    expect(events.some(e => e.key === 'secret')).toBe(false);
  });
  it('restores a draft with a new time segment and retains the sequence', () => {
    const first = setup(); mutate(first.input, 'hello'); first.logger.dispose();
    const second = setup(first.events);
    expect(second.input.value).toBe('hello');
    expect(second.events[0].event_type).toBe('resume');
    expect(second.events[0].event_index).toBe(first.events.length);
    expect(continuous([...first.events, ...second.events])).toBe('hello');
  });
  it('blocks submit during composition and logs background transitions', () => {
    const { input, events, logger } = setup();
    input.dispatchEvent(new CompositionEvent('compositionstart'));
    expect(() => logger.submit()).toThrow();
    input.dispatchEvent(new CompositionEvent('compositionend'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    logger.submit();
    expect(events.map(e => e.event_type)).toContain('pagehide');
    continuous(events);
  });
});
