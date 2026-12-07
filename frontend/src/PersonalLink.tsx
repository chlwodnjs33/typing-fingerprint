import { useState } from 'react';
import { browserParticipant } from './registration';

/** The participant's own return link: opening it on the same phone continues their study in any browser. */
export function personalLinkUrl(token = new URLSearchParams(location.hash.slice(1)).get('join') || safeStoredToken()) {
  if (!token) return '';
  const url = new URL(location.origin);
  url.hash = new URLSearchParams({ join: token }).toString();
  return url.toString();
}

function safeStoredToken() {
  try { return browserParticipant()?.invite_token ?? ''; } catch { return ''; }
}

export function PersonalLink({ token }: { token?: string }) {
  const url = personalLinkUrl(token || undefined);
  const [status, setStatus] = useState('');
  if (!url) return null;
  async function copy() {
    try { await navigator.clipboard.writeText(url); setStatus('복사했어요. 카톡 ‘나와의 채팅’에 붙여넣어 두세요.'); }
    catch { setStatus('복사가 안 되면 위 주소를 길게 눌러 복사해주세요.'); }
  }
  async function share() {
    try { await navigator.share({ title: '타이핑 연구 · 내 참여 링크', url }); } catch { /* closed by the participant */ }
  }
  return <div className="personal-link">
    <strong>내 전용 참여 링크</strong>
    <p>다음 참여는 이 링크로 들어오세요. <b>같은 휴대폰</b>이면 카톡·사파리·크롬 어디서 열어도 이어집니다. 카톡 ‘나와의 채팅’에 보내 두고, 다른 사람에게는 보내지 마세요.</p>
    <input readOnly value={url} aria-label="내 전용 참여 링크" onFocus={e => e.currentTarget.select()} />
    <div className="link-actions">
      <button type="button" className="secondary" onClick={() => void copy()}>링크 복사</button>
      {typeof navigator.share === 'function' && <button type="button" className="secondary" onClick={() => void share()}>보내기</button>}
    </div>
    {status && <p role="status">{status}</p>}
  </div>;
}
