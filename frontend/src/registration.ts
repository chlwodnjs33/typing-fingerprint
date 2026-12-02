import { uuid } from './api';

export interface BrowserParticipant { registration_id: string; token: string; invite_token?: string }
const key = 'typing-browser-participant-v1';

export function browserParticipant(): BrowserParticipant | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const item = JSON.parse(raw) as BrowserParticipant;
  if (typeof item.registration_id !== 'string' || typeof item.token !== 'string') throw new Error('저장된 참여 정보를 읽지 못했습니다. 연구자에게 알려주세요.');
  return item;
}
export function prepareRegistration(): BrowserParticipant {
  const item = browserParticipant() ?? { registration_id: uuid(), token: uuid() + uuid() };
  // Persist before sending: a lost server response must not create another person.
  saveBrowserParticipant(item);
  return item;
}
export function saveBrowserParticipant(item: BrowserParticipant) { localStorage.setItem(key, JSON.stringify(item)); }
