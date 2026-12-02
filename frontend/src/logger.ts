import { uuid } from './api';
import type { EventType, TypingEvent } from './types';

const documentId = uuid();
const clocks = new Map<string, { perf: number; offset: number }>();
export interface LoggerContext { sessionId: string; sessionT0: number; blockId: string; blockStart: boolean; blockEnd: boolean }

export class TypingLogger {
  readonly events: TypingEvent[];
  private text: string;
  private selection: [number, number];
  private startPerf = performance.now();
  private offset: number;
  private composing = false;
  private frozen = false;
  private removers: (() => void)[] = [];
  private pasted = false;
  private clock?: { perf: number; offset: number };

  constructor(private input: HTMLTextAreaElement, private trialId: string,
    existing: TypingEvent[], private emit: (event: TypingEvent) => void, private flush: () => void,
    private context?: LoggerContext) {
    this.events = [...existing];
    const last = existing.at(-1);
    if (context) {
      if (!clocks.has(context.sessionId)) clocks.set(context.sessionId, { perf: performance.now(), offset: Math.max(0, Date.now() - context.sessionT0, last?.t_ms ?? 0) });
      this.clock = clocks.get(context.sessionId);
    }
    const snapshot = [...existing].reverse().find(e => e.text_after !== null);
    this.text = snapshot?.text_after ?? '';
    this.selection = [snapshot?.selection_after_start ?? 0, snapshot?.selection_after_end ?? 0];
    this.offset = last ? last.client_timestamp_ms + Math.max(0, Date.now() - last.wall_timestamp_ms) : 0;
    input.value = this.text;
    input.setSelectionRange(...this.selection);
    if (last?.event_type === 'submit') { this.frozen = true; input.readOnly = true; return; }
    this.record(last ? 'resume' : 'trial_start', undefined, 'document');
    if (!last && context?.blockStart) this.record('block_start', undefined, 'document');
    const inputTypes: EventType[] = ['beforeinput', 'input', 'select', 'focus', 'blur', 'click', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'compositionstart', 'compositionupdate', 'compositionend', 'keydown', 'keyup', 'paste'];
    inputTypes.forEach(type => this.listen(input, type, event => {
      if (this.frozen) return;
      const pasteInput = (event as InputEvent).inputType?.includes('Paste');
      if (context && (type === 'paste' || (type === 'beforeinput' && pasteInput))) {
        this.reconcile('observed_at_paste');
        if (event.cancelable) event.preventDefault();
        this.pasted = !event.cancelable;
        this.record('paste_blocked', undefined, 'typing', event.cancelable ? 'prevented' : 'awaiting_rollback');
        return;
      }
      if (context && type === 'input' && (this.pasted || pasteInput)) {
        input.value = this.text; input.setSelectionRange(...this.selection); this.pasted = false;
        this.record('paste_blocked', undefined, 'typing', 'rolled_back');
        return;
      }
      if (type === 'compositionstart') this.composing = true;
      if (type === 'compositionend') this.composing = false;
      if (type !== 'input') this.reconcile(`observed_at_${type}`);
      this.record(type, event);
    }));
    this.listen(document, 'selectionchange', event => {
      if (document.activeElement === input) {
        this.reconcile('observed_at_selectionchange');
        this.record('selectionchange', event);
      }
    });
    this.listen(document, 'visibilitychange', event => {
      this.reconcile('observed_at_visibilitychange');
      this.record('visibilitychange', event, 'document');
      if (document.hidden) this.flush();
    });
    for (const type of ['pagehide', 'pageshow'] as const) this.listen(window, type, event => {
      this.reconcile(`observed_at_${type}`); this.record(type, event, 'document'); this.flush();
    });
    if (context) {
      for (const type of ['resize', 'orientationchange'] as const) this.listen(window, type, event => {
        this.reconcile(`observed_at_${type}`); this.record(type, event, 'document');
      });
      if (window.visualViewport) this.listen(window.visualViewport, 'resize', event => this.record('resize', event, 'document'));
    }
  }

  private listen(target: EventTarget, type: string, callback: (event: Event) => void) {
    target.addEventListener(type, callback, { passive: !this.context || (type !== 'paste' && type !== 'beforeinput') });
    this.removers.push(() => target.removeEventListener(type, callback));
  }
  private reconcile(reason: string) {
    if (this.input.value !== this.text) this.record('snapshot_reconcile', undefined, 'typing', reason);
  }
  private record(type: EventType, native?: Event, target: TypingEvent['target_element'] = 'typing', reason: string | null = null, accepted: boolean | null = null) {
    if (this.frozen) return;
    const inputEvent = native as InputEvent | undefined;
    const keyEvent = native instanceof KeyboardEvent ? native : null;
    const pointer = native && 'clientX' in native ? native as MouseEvent : null;
    const touch = native && 'changedTouches' in native ? (native as TouchEvent).changedTouches[0] : null;
    const beforeSelection = type === 'input' || type === 'snapshot_reconcile' ? this.selection : [this.input.selectionStart, this.input.selectionEnd];
    const after = type === 'beforeinput' ? null : this.input.value;
    const event: TypingEvent = {
      schema_version: this.context ? 2 : 1, event_id: uuid(), trial_id: this.trialId, event_index: this.events.length,
      ...(this.context && this.clock ? {
        t_ms: Math.max(this.events.at(-1)?.t_ms ?? 0, this.clock.offset + performance.now() - this.clock.perf),
        clock_segment_id: documentId, block_id: this.context.blockId, submit_accepted: accepted,
        viewport_height: window.visualViewport?.height ?? window.innerHeight,
        viewport_width: window.visualViewport?.width ?? window.innerWidth,
        orientation: screen.orientation?.type ?? (screen.width > screen.height ? 'landscape' : 'portrait'),
      } : {}),
      client_timestamp_ms: Math.max(this.events.at(-1)?.client_timestamp_ms ?? 0, this.offset + performance.now() - this.startPerf),
      wall_timestamp_ms: Date.now(), document_id: documentId, time_origin_ms: performance.timeOrigin,
      event_type: type, input_type: inputEvent?.inputType ?? null,
      data: inputEvent?.data ?? null, text_before: this.text, text_after: after,
      selection_before_start: beforeSelection[0], selection_before_end: beforeSelection[1],
      selection_after_start: after === null ? null : this.input.selectionStart,
      selection_after_end: after === null ? null : this.input.selectionEnd,
      pointer_x: pointer?.clientX ?? touch?.clientX ?? null, pointer_y: pointer?.clientY ?? touch?.clientY ?? null,
      pointer_type: native && 'pointerType' in native ? (native as PointerEvent).pointerType : touch ? 'touch' : null,
      target_element: target, key: keyEvent?.key ?? null, code: keyEvent?.code ?? null,
      shift: keyEvent?.shiftKey ?? null, ctrl: keyEvent?.ctrlKey ?? null, alt: keyEvent?.altKey ?? null,
      meta: keyEvent?.metaKey ?? null, repeat: keyEvent?.repeat ?? null,
      is_composing: inputEvent?.isComposing ?? this.composing,
      is_trusted: native?.isTrusted ?? null, cancelable: native?.cancelable ?? null,
      visibility_state: document.visibilityState === 'hidden' ? 'hidden' : 'visible', reconciliation_reason: reason,
    };
    if (after !== null) this.text = after;
    this.selection = [this.input.selectionStart, this.input.selectionEnd];
    this.events.push(event); this.emit(event);
    return event;
  }
  submit(native?: Event): TypingEvent {
    const last = this.events.at(-1);
    if (last?.event_type === 'submit') return last;
    this.reconcile('observed_at_submit');
    if (this.context) this.record('submit_attempt', native, 'submit', this.composing ? 'composition_active' : this.input.value === '' ? 'empty' : null, !this.composing && this.input.value !== '');
    if (this.composing) throw new Error('입력 중인 단어를 확정한 뒤 완료를 눌러주세요.');
    if (this.context && this.input.value === '') throw new Error('한 글자 이상 입력한 뒤 완료를 눌러주세요.');
    if (this.context?.blockEnd) this.record('block_end', undefined, 'document');
    const event = this.record('submit', native, 'submit')!;
    this.frozen = true;
    this.input.readOnly = true;
    return event;
  }
  get isFrozen() { return this.frozen; }
  dispose() { this.removers.forEach(remove => remove()); }
}
