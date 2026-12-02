import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, downloadJson, uuid } from './api';
import type { DeviceMetadata, FingerprintSetup, SessionRequest, StudyConfig, TypingMethod } from './types';

export const blockNames = { practice: '연습', common: '공통 문장', rotating: '날짜별 문장' };
const message = (error: unknown) => error instanceof Error ? error.message : '연결을 확인해주세요.';
export function MethodOptions() {
  return <><option value="two_thumbs">양손 엄지</option><option value="one_thumb">한 손 엄지</option><option value="index">검지</option><option value="other">기타</option></>;
}

export function FingerprintEntry({ onStart }: { onStart: (request: SessionRequest) => Promise<void> }) {
  const [config, setConfig] = useState<StudyConfig | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [day, setDay] = useState(1);
  const [role, setRole] = useState<'own' | 'other'>('own');
  const [participant, setParticipant] = useState('');
  async function load() { try { setConfig(await api('/study')); setError(''); } catch (e) { setError(message(e)); } }
  useEffect(() => { void load(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!config?.ready || !config.deletion_date) return;
    setBusy(true); setError('');
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? '').trim();
    const fingerprint: FingerprintSetup = {
      day_index: day, device_role: role, device_id: role === 'own' ? `OWN-${participant}` : value('device_id'),
      is_lab_device: role === 'other' && value('lab_device') === 'yes', experimenter_id: value('experimenter'),
      session_t0_wall_ms: Date.now(), fatigue: Number(value('fatigue')),
      handedness: value('handedness') as FingerprintSetup['handedness'],
      usual_typing_method: value('method') as TypingMethod, usual_phone: value('usual_phone') as FingerprintSetup['usual_phone'],
      english_frequency: value('english') as FingerprintSetup['english_frequency'],
      consent_deletion_date: config.deletion_date, consent_contact: config.contact,
    };
    const metadata: DeviceMetadata = {
      device_type: value('device'), device_model: value('model'), keyboard_name: value('keyboard'), keyboard_language: 'English',
      autocorrect_setting: value('autocorrect') as DeviceMetadata['autocorrect_setting'],
      predictive_setting: value('predictive') as DeviceMetadata['predictive_setting'],
      user_agent: navigator.userAgent, screen_width: screen.width, screen_height: screen.height, device_pixel_ratio: devicePixelRatio,
      language: navigator.language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, timezone_offset: new Date().getTimezoneOffset(),
      notes: value('notes'), protocol_version: 'fingerprint-v1', consent_version: 'fingerprint-v1', fingerprint,
    };
    try {
      await onStart({ session_id: uuid(), token: uuid() + uuid(), participant_id: participant, access_code: value('access'),
        label: `Day ${day} · ${role === 'own' ? '본인 기기' : '다른 기기'}`, condition: 'BASELINE', prompt_set_id: 'FINGERPRINT', metadata });
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <>
    <section className="intro"><span className="eyebrow">TYPING FINGERPRINT · PILOT</span>
      <h1>입력하는 습관에도,<br /><span>나만의 리듬.</span></h1>
      <p>입력 리듬과 수정 습관으로 사람을 구별할 수 있을까요?<br />짧은 영어 문장을 평소처럼 입력해주세요.</p>
      <div className="intro-meta"><span><i /> 가명 코드 참여</span><span>개인 휴대폰</span><span>서로 다른 날 3회</span></div>
    </section>
    <div className="protocol-strip" aria-label="실험 구성"><span>연습 <b>2</b></span><span>공통 문장 <b>12</b></span><span>날짜별 문장 <b>12</b></span></div>
    <form className="card entry-form" onSubmit={submit}>
      <div className="card-heading"><span className="step">01</span><div><h2>참여 정보</h2><p>연구자가 전달한 두 코드를 입력해주세요.</p></div></div>
      <div className="field-row"><label>참가자 코드<input name="participant" value={participant} onChange={e => setParticipant(e.target.value.toUpperCase())} placeholder="P001" pattern="P0(0[1-9]|[12][0-9]|30)" required maxLength={4} autoCapitalize="characters" autoComplete="off" /></label>
        <label>참여용 코드<input name="access" type="password" required autoComplete="off" spellCheck={false} autoCapitalize="off" /></label></div>
      <div className="field-row"><label>참여 회차<select value={day} onChange={e => { setDay(Number(e.target.value)); setRole('own'); }}><option value="1">Day 1 · 등록</option><option value="2">Day 2 · 재방문</option><option value="3">Day 3 · 검증</option></select></label>
        <label>이번에 사용하는 기기<select value={role} onChange={e => setRole(e.target.value as 'own' | 'other')}><option value="own">본인 휴대폰</option>{day === 3 && <option value="other">다른 휴대폰</option>}</select></label></div>
      <p className="settings-help">회차 사이에는 시작 시각 기준 24시간 간격을 두세요. Day 3의 두 기기 검증은 같은 날 진행할 수 있어요. 앉아서 휴대폰을 세로로 들고 입력해주세요.</p>
      {day === 3 && <div className="notice">{participant.match(/^P\d{3}$/) ? `권장 순서: ${Number(participant.slice(1)) % 2 ? '본인 휴대폰 → 다른 휴대폰' : '다른 휴대폰 → 본인 휴대폰'}. ` : ''}다른 기기에서는 연습 문장으로 먼저 적응합니다.</div>}
      {role === 'other' && <div className="field-row"><label>다른 기기 코드<input name="device_id" placeholder="예: LAB-01" pattern="[A-Za-z0-9_-]{1,64}" maxLength={64} required autoCapitalize="off" /><small>연구자가 기기마다 정한 코드</small></label><label>기기 소유<select name="lab_device"><option value="yes">연구팀 공용 기기</option><option value="no">빌린 개인 기기</option></select></label></div>}
      <div className="field-row"><label>사용 기기<select name="device" defaultValue={/Android/.test(navigator.userAgent) ? 'Android' : 'iPhone'}><option>iPhone</option><option>Android</option><option>PC / 기타</option></select></label>
        <label>기기 모델<input name="model" placeholder="예: iPhone 15 Pro" maxLength={120} required /></label></div>
      <details className="settings" open><summary>키보드 설정</summary><p className="settings-help">영문 키보드를 사용하고 자동 수정·예측 텍스트를 꺼주세요. 브라우저가 실제 키보드 설정을 확인할 수 없으므로 현재 상태를 기록합니다.</p>
        <label>키보드 종류<select name="keyboard" defaultValue="" required><option value="" disabled>선택해주세요</option><option>iPhone 기본 키보드</option><option>Gboard</option><option>삼성 키보드</option><option>기타 / 물리 키보드</option></select></label>
        <div className="field-row">{[['autocorrect', '자동 수정'], ['predictive', '예측 텍스트']].map(([name, label]) => <label key={name}>{label}<select name={name} defaultValue="" required><option value="" disabled>확인 후 선택</option><option value="off">꺼짐</option><option value="on">켜짐</option><option value="unknown">확인하지 못함</option></select></label>)}</div>
      </details>
      <div className="card-heading"><span className="step">02</span><div><h2>짧은 사전 설문</h2><p>평소 습관과 지금 상태를 알려주세요.</p></div></div>
      <div className="field-row"><label>주로 쓰는 손<select name="handedness" defaultValue="" required><option value="" disabled>선택해주세요</option><option value="right">오른손</option><option value="left">왼손</option><option value="both">양손잡이</option></select></label><label>평소 입력 방식<select name="method" defaultValue="" required><option value="" disabled>선택해주세요</option><MethodOptions /></select></label></div>
      <div className="field-row"><label>평소 쓰는 휴대폰<select name="usual_phone" defaultValue="" required><option value="" disabled>선택해주세요</option><option>iPhone</option><option>Android</option><option value="other">기타</option></select></label><label>영어 타이핑 빈도<select name="english" defaultValue="" required><option value="" disabled>선택해주세요</option><option value="rarely">거의 안 함</option><option value="sometimes">가끔</option><option value="often">자주</option></select></label></div>
      <label>지금 피곤한 정도<select name="fatigue" defaultValue="" required><option value="" disabled>선택해주세요</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}{n === 1 ? ' · 전혀 피곤하지 않음' : n === 5 ? ' · 매우 피곤함' : ''}</option>)}</select></label>
      <details className="settings"><summary>진행 정보 · 메모</summary><label>진행자 코드<input name="experimenter" defaultValue="TEAM01" maxLength={64} required /></label><label>메모<input name="notes" maxLength={500} placeholder="설정 변경이나 특이사항" /></label></details>
      <div className="consent-copy"><strong>연구 참여 안내</strong><p>이 실험 입력창의 문장·수정 과정·입력 시각·기기 정보를 저장하고 개인 식별 가능성 분석에 사용합니다. 이름 대신 가명 코드를 쓰지만, 입력 습관으로 개인이 구별될 수 있습니다. 원본 기록은 연구팀 내부에서만 보관합니다.</p><p>삭제 예정일: <b>{config?.deletion_date ?? '확인 중'}</b><br />문의·참여 철회: {config?.contact ?? '확인 중'}</p><p>참여는 자발적이며 언제든 중단할 수 있습니다. 삭제 요청 시 참가자 코드를 알려주세요.</p></div>
      <label className="consent"><input type="checkbox" required /><span>위 안내를 읽었으며 입력 습관의 개인 식별 가능성 연구에 동의합니다.</span></label>
      {error && <div className="notice error" role="alert">{error}<button type="button" className="text-button" onClick={() => void load()}>연결 다시 확인</button></div>}
      {config && !config.ready && <div className="notice">연구자의 보관 기한 설정이 필요합니다.</div>}
      <button className="primary" disabled={busy || !config?.ready}>{busy ? '참여 정보를 확인하고 있어요…' : '참여 시작하기'} <span aria-hidden="true">↗</span></button>
      <p className="form-footnote">문장 세트는 회차와 참가자 코드에 따라 자동 배정됩니다.</p>
    </form>
  </>;
}

type Overview = { settings: StudyConfig; public_url?: string; participants: string[]; sessions: { session_id: string; participant_id: string; day_index: number; device_role: string; device_id: string; started_at: string; completed: boolean; saved_trials: number; total_trials: number }[] };
export function Researcher() {
  const [key, setKey] = useState('');
  const [data, setData] = useState<Overview | null>(null);
  const [issued, setIssued] = useState<{ participant_id: string; url: string; device_role: 'own' | 'other' } | null>(null);
  const [shareBase, setShareBase] = useState('');
  const [experimenter, setExperimenter] = useState('TEAM01');
  const [otherDevice, setOtherDevice] = useState('LAB-01');
  const [lab, setLab] = useState(true);
  const [copied, setCopied] = useState(false);
  const [publicCopied, setPublicCopied] = useState(false);
  const linkInput = useRef<HTMLInputElement>(null);
  const publicInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function task(work: () => Promise<void>) { setBusy(true); setError(''); try { await work(); } catch (e) { setError(message(e)); } finally { setBusy(false); } }
  async function refresh() { const result = await api<Overview>('/admin/overview', undefined, key); setData(result); setShareBase(current => current || result.public_url || location.origin); }
  async function makeLink(participant: string, role: 'own' | 'other' = 'own') {
    const base = new URL(shareBase || location.origin);
    if (!['http:', 'https:'].includes(base.protocol)) throw new Error('공유 주소를 확인해주세요.');
    const result = await api<{ invite_token: string }>('/admin/invites', { participant_id: participant, device_role: role,
      device_id: role === 'other' ? otherDevice : '', is_lab_device: role === 'other' && lab, experimenter_id: experimenter }, key);
    base.pathname = '/'; base.search = ''; base.hash = new URLSearchParams({ join: result.invite_token }).toString();
    setIssued({ participant_id: participant, url: base.toString(), device_role: role }); setCopied(false);
  }
  async function copyLink() {
    if (!issued) return;
    try { await navigator.clipboard.writeText(issued.url); setCopied(true); }
    catch { linkInput.current?.focus(); linkInput.current?.select(); setCopied(false); }
  }
  async function copyPublicLink() {
    try {
      const url = new URL(shareBase || location.origin); url.pathname = '/'; url.search = ''; url.hash = '';
      await navigator.clipboard.writeText(url.toString()); setPublicCopied(true);
    } catch { publicInput.current?.focus(); publicInput.current?.select(); setPublicCopied(false); }
  }
  return <div className="app-shell"><header className="site-header"><div className="brand">타이핑 지문 · 연구자</div><a href="/">참여 화면</a></header><main>
    <section className="intro"><span className="eyebrow">RESEARCH DESK</span><h1>주소 하나를 보내고,<br /><span>수집을 확인하세요.</span></h1><p>공용 참여 주소를 모두에게 전달하세요.<br />참가자는 정보를 입력하고 바로 타이핑을 시작합니다.</p></section>
    {error && <div className="notice error" role="alert">{error}</div>}
    {!data ? <form className="card entry-form" onSubmit={e => { e.preventDefault(); void task(refresh); }}><label>연구자 접근 코드<input type="password" value={key} onChange={e => setKey(e.target.value)} required autoComplete="off" /></label><p className="settings-help">서버 PC의 .tools/fingerprint-admin-key.txt 파일에 있는 코드입니다. 참가자에게 공유하지 마세요.</p><button className="primary" disabled={busy}>연구자 로그인</button></form> : <>
      <div className="admin-actions"><button className="secondary" disabled={busy} onClick={() => void task(refresh)}>현황 새로고침</button><button className="text-button" onClick={() => { setKey(''); setData(null); setIssued(null); }}>로그아웃</button></div>
      <section className="card entry-form"><h2>공용 참여 링크</h2><label>공유할 웹 주소<input ref={publicInput} type="url" value={shareBase} onChange={e => { setShareBase(e.target.value); setPublicCopied(false); }} /></label><button className="primary" onClick={() => void copyPublicLink()}>{publicCopied ? '복사했어요' : '공용 참여 주소 복사'}</button><p className="settings-help">이 주소 하나를 모두에게 보내면 됩니다. 참가자 발급이나 코드 전달은 필요 없습니다. 터널 주소가 바뀌면 새 주소를 공유하세요.</p>
        <details className="settings"><summary>진행자 · 다른 기기 검증 설정</summary><label>진행자 코드<input value={experimenter} onChange={e => setExperimenter(e.target.value)} maxLength={64} /></label><label>다른 기기 코드<input value={otherDevice} onChange={e => setOtherDevice(e.target.value)} pattern="[A-Za-z0-9_-]{1,64}" maxLength={64} /></label><label className="consent"><input type="checkbox" checked={lab} onChange={e => setLab(e.target.checked)} /><span>연구팀 공용 기기입니다.</span></label><p className="settings-help">같은 기기는 같은 코드를 사용하세요. 다른 기기 링크는 Day 3 검증용이며, 그 기기에서 열어주세요.</p></details>
      </section>
      <form className="card entry-form" onSubmit={e => { e.preventDefault(); const form = new FormData(e.currentTarget); void task(async () => { await api('/admin/settings', { deletion_date: form.get('date'), contact: form.get('contact') }, key); await refresh(); }); }}><h2>동의 안내 설정</h2><label>데이터 삭제 예정일<input type="date" name="date" defaultValue={data.settings.deletion_date ?? ''} required /></label><label>문의 방법<input name="contact" defaultValue={data.settings.contact} maxLength={200} required /></label><p className="settings-help">변경 내용은 이후 참여의 동의문에 적용됩니다. 삭제는 연구자가 직접 수행하며 자동으로 실행되지 않습니다.</p><button className="secondary" disabled={busy}>안내 저장</button></form>
      <details className="card optional-invites"><summary>개별 링크 배정 · 선택</summary>
      <form className="entry-form" onSubmit={e => { e.preventDefault(); const participant = String(new FormData(e.currentTarget).get('participant')); void task(async () => { await api('/admin/participants', { participant_id: participant }, key); await refresh(); await makeLink(participant); }); }}><h2>새 참가자 초대</h2><label>발급할 참가자<select name="participant" required>{Array.from({ length: 30 }, (_, i) => `P${String(i + 1).padStart(3, '0')}`).filter(id => !data.participants.includes(id)).map(id => <option key={id}>{id}</option>)}</select></label><button className="secondary" disabled={busy || data.participants.length >= 30}>참가자 발급하고 링크 만들기</button>
        <p className="settings-help">실명 대응표는 앱 밖에서 관리하세요. 아래 목록에서 기존 참가자의 링크도 다시 만들 수 있습니다.</p>
      </form>
      </details>
      {issued && <section className="card entry-form invite-output" role="status"><h2>{issued.participant_id} · {issued.device_role === 'own' ? '개인 참여 링크' : '다른 기기 검증 링크'}</h2><label>전달할 참여 링크<input ref={linkInput} value={issued.url} readOnly onFocus={e => e.target.select()} /></label><button type="button" className="primary" onClick={() => void copyLink()}>{copied ? '복사했어요' : '참여 링크 복사'}</button><p className="settings-help">복사가 안 되면 위 링크를 선택해서 복사하세요. {issued.device_role === 'own' ? '이 링크로 들어가서 평소처럼 입력해주세요. 다음 날짜에도 같은 링크를 열면 됩니다.' : '연구자가 정한 다른 휴대폰에서 이 링크를 열어주세요.'}</p><button className="text-button" onClick={() => downloadJson(`${issued.participant_id}-${issued.device_role}-link.json`, issued)}>링크 파일로 보관</button></section>}
      <section className="card"><h2>참가자 · {data.participants.length}명</h2>{data.participants.map(id => <article className="session-row" key={id}><strong>{id}</strong><div className="participant-links"><button className="text-button" aria-label={`${id} 참여 링크`} disabled={busy} onClick={() => void task(() => makeLink(id))}>참여 링크</button><button className="text-button" aria-label={`${id} 다른 기기 링크`} disabled={busy} onClick={() => void task(() => makeLink(id, 'other'))}>다른 기기 링크</button></div></article>)}</section>
      <section className="card"><h2>수집 현황 · {data.sessions.length}회</h2><p className="settings-help">문장 26개와 사후 설문까지 저장되면 완료로 표시됩니다. JSON에 문장별 품질 플래그가 포함됩니다.</p>
        {data.sessions.length === 0 ? <p className="lead">아직 시작한 참여가 없습니다.</p> : data.sessions.map(s => <article className="session-row" key={s.session_id}><div><strong>{s.participant_id} · Day {s.day_index} · {s.device_role === 'own' ? '본인 기기' : '다른 기기'}</strong><p>{s.device_id} · {s.saved_trials}/{s.total_trials}문장 · {s.completed ? '완료' : '진행 중'}</p></div><button className="text-button" disabled={busy} onClick={() => void task(async () => downloadJson(`${s.participant_id}_D${s.day_index}_${s.device_role}_${s.session_id}_raw.json`, await api(`/admin/sessions/${s.session_id}/export`, undefined, key)))}>JSON</button></article>)}
      </section>
    </>}
  </main><footer className="site-footer">예비 수집용 · 문장 분포와 실제 기기 동작을 확인한 뒤 본 수집을 시작하세요.</footer></div>;
}
