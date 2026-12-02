import { api } from './api';
import { acknowledge, keepRecoveryTail, persistEvents, trialEvents } from './storage';
import type { TypingEvent } from './types';

export type SaveStatus = 'saved' | 'saving' | 'offline' | 'storage-error';

export class EventBuffer {
  private unsaved: TypingEvent[] = [];
  private writing: Promise<void> | null = null;
  private uploading: Promise<void> | null = null;
  private timer: number;
  private disposed = false;
  constructor(private trialId: string, private token: string, private onStatus: (status: SaveStatus) => void) {
    this.timer = window.setInterval(() => { void this.flush().catch(() => undefined); }, 2000);
  }
  add(event: TypingEvent) {
    this.unsaved.push(event);
    if (event.event_type === 'pagehide' || (event.event_type === 'visibilitychange' && event.visibility_state === 'hidden')) {
      try { keepRecoveryTail(this.trialId, this.unsaved); }
      catch { this.onStatus('storage-error'); }
    }
    void this.persist().then(async () => {
      if ((await trialEvents(this.trialId, true)).length >= 50) await this.flush();
    }).catch(() => undefined);
  }
  async persist(): Promise<void> {
    if (this.writing) { await this.writing; if (this.unsaved.length) return this.persist(); return; }
    this.writing = (async () => {
      while (this.unsaved.length) {
        const chunk = this.unsaved.slice();
        try { await persistEvents(chunk); }
        catch (error) { this.onStatus('storage-error'); throw error; }
        this.unsaved.splice(0, chunk.length);
      }
    })();
    try { await this.writing; } finally { this.writing = null; }
  }
  async flush(): Promise<void> {
    if (this.uploading) { await this.uploading; return this.flush(); }
    this.uploading = (async () => {
      await this.persist();
      let pending = await trialEvents(this.trialId, true);
      if (pending.length) this.onStatus('saving');
      while (pending.length) {
        const chunk = pending.slice(0, 200);
        try {
          const result = await api<{ acked_event_ids: string[] }>('/events/batch', { trial_id: this.trialId, events: chunk }, this.token);
          const sent = new Set(chunk.map(e => e.event_id));
          const acked = result.acked_event_ids.filter(id => sent.has(id));
          if (new Set(acked).size !== chunk.length) throw new Error('Incomplete server acknowledgment');
          await acknowledge(acked);
        } catch (error) { this.onStatus('offline'); throw error; }
        pending = await trialEvents(this.trialId, true);
      }
      if (!this.disposed) this.onStatus('saved');
    })();
    try { await this.uploading; } finally { this.uploading = null; }
  }
  dispose() { this.disposed = true; clearInterval(this.timer); }
}
