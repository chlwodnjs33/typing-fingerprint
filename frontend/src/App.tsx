import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, downloadJson, uuid } from './api';
import { EventBuffer, type SaveStatus } from './buffer';
import { TypingLogger } from './logger';
import { clearRun, clearCompletedRun, getRun, recoverTail, saveRun, trialEvents } from './storage';
import { FingerprintEntry, Researcher, MethodOptions, blockNames } from './Fingerprint';
import { InviteEntry, personalInvite } from './InviteEntry';
import { PersonalLink } from './PersonalLink';
import type { DeviceMetadata, Prompt, Run, SessionRequest } from './types';

const Arrow = () => <span aria-hidden="true">↗</span>;
const errorMessage = (error: unknown) => error instanceof Error ? error.message : '알 수 없는 오류';

function ErrorNotice({ children }: { children: React.ReactNode }) {
  return <div className="notice error" role="alert">{children}</div>;
}

function Entry({ onStart }: { onStart: (request: SessionRequest) => Promise<void> }) {
  const [sets, setSets] = useState<{ set_id: string; count: number }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function loadSets() {
    try { setSets(await api('/prompt-sets')); setError(''); }
    catch { setError('서버에 연결하지 못했어요. 연결을 확인한 뒤 다시 시도해주세요.'); }
  }
  useEffect(() => { void loadSets(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    const values = new FormData(event.currentTarget);
    const value = (key: string) => String(values.get(key) ?? '').trim();
    const metadata: DeviceMetadata = {
      device_type: value('device'), device_model: value('model'), keyboard_name: value('keyboard'),
      keyboard_language: 'English', autocorrect_setting: value('autocorrect') as DeviceMetadata['autocorrect_setting'],
      predictive_setting: value('predictive') as DeviceMetadata['predictive_setting'],
      user_agent: navigator.userAgent, screen_width: screen.width, screen_height: screen.height,
      device_pixel_ratio: devicePixelRatio, language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, timezone_offset: new Date().getTimezoneOffset(),
      notes: value('notes'), protocol_version: 'mobile-v1', consent_version: 'pilot-v1',
    };
    try { await onStart({ session_id: uuid(), token: uuid() + uuid(), participant_id: value('participant'),
      label: value('session'), condition: 'BASELINE', prompt_set_id: value('set'), metadata }); }
    catch (err) { setError(`시작하지 못했어요. ${errorMessage(err)}`); }
    finally { setBusy(false); }
  }
  return <>
    <section className="intro">
      <span className="eyebrow">MOBILE TYPING STUDY</span>
      <h1>평소의 타이핑을,<br /><span>그대로.</span></h1>
      <p>짧은 영어 문장을 입력해주세요.<br />여러분의 자연스러운 입력 과정을 연구합니다.</p>
      <div className="intro-meta"><span><i /> 익명 참여</span><span>영문 키보드</span><span>문장 따라 쓰기</span></div>
    </section>
    <form className="card entry-form" onSubmit={submit}>
      <div className="card-heading"><span className="step">01</span><div><h2>참여 준비</h2><p>연구자가 안내한 정보를 입력해주세요.</p></div></div>
      <label>참가자 코드<input name="participant" placeholder="예: U001" pattern="[A-Za-z0-9_-]{1,32}" maxLength={32} required autoComplete="off" autoCapitalize="off" spellCheck={false} /><small>이름 대신 안내받은 코드를 사용해주세요.</small></label>
      <div className="field-row"><label>참여 회차<select name="session"><option>Day 1</option><option>Day 2</option><option>Day 3</option><option>Pilot</option></select></label>
        <label>문장 세트<select name="set" required defaultValue="A">{sets.map(set => <option key={set.set_id} value={set.set_id}>{set.set_id === 'PILOT' ? '기기 확인' : `Set ${set.set_id}`} · {set.count}문장</option>)}</select></label></div>
      <div className="field-row"><label>사용 기기<select name="device" defaultValue={/Android/.test(navigator.userAgent) ? 'Android' : 'iPhone'}><option>iPhone</option><option>Android</option><option>PC / 기타</option></select></label>
        <label>기기 모델 <span className="optional">선택</span><input name="model" placeholder="예: iPhone 16" maxLength={120} /></label></div>
      <details className="settings" open><summary>키보드 설정 확인 <span>실험 환경</span></summary>
        <p className="settings-help">영문 키보드로 전환해주세요. 자동 수정·예측 텍스트는 연구자의 안내에 맞추고, 현재 설정을 선택해주세요.</p>
        <label>키보드 종류<select name="keyboard"><option>iPhone 기본 키보드</option><option>Gboard</option><option>삼성 키보드</option><option>기타 / 물리 키보드</option></select></label>
        <div className="field-row"><label>자동 수정<select name="autocorrect" defaultValue="unknown"><option value="unknown">확인하지 못함</option><option value="off">꺼짐</option><option value="on">켜짐</option></select></label>
          <label>예측 텍스트<select name="predictive" defaultValue="unknown"><option value="unknown">확인하지 못함</option><option value="off">꺼짐</option><option value="on">켜짐</option></select></label></div>
        <label>메모 <span className="optional">선택</span><input name="notes" placeholder="기기 또는 설정에 관한 메모" maxLength={500} /></label>
      </details>
      <label className="consent"><input type="checkbox" required /><span>입력 문장, 수정 과정, 입력 시각 및 기기 정보가 연구용으로 저장되는 것에 동의합니다.</span></label>
      {error && <ErrorNotice>{error} {!sets.length && <button type="button" className="text-button" onClick={() => void loadSets()}>연결 다시 확인</button>}</ErrorNotice>}
      <button className="primary" disabled={busy || !sets.length}>{busy ? '준비하고 있어요…' : '참여 시작하기'} <Arrow /></button>
      <p className="form-footnote">이 실험의 문장 입력창에서만 입력 과정을 기록합니다.</p>
    </form>
  </>;
}

function Instructions({ run, onBegin, busy, error }: { run: Run; onBegin: () => void; busy: boolean; error: string }) {
  return <section className="card instruction-card">
    <span className="eyebrow">BEFORE YOU BEGIN</span><h1>편하게,<br />평소처럼 입력하세요.</h1>
    <p className="lead">영어 문장 {run.prompts.length}개가 한 문장씩 표시됩니다.{run.request.metadata.fingerprint && <> 연습 2개 → 공통 12개 → 날짜별 12개 순서로 진행합니다. 연습은 분석에서 제외됩니다.</>}</p>
    <ol className="instructions"><li><span>01</span><div><strong>평소의 속도로</strong><p>일부러 천천히 입력하거나 오타를 만들지 않아도 돼요.</p></div></li>
      <li><span>02</span><div><strong>수정도 평소처럼</strong><p>오타가 생기면 평소처럼 수정해도 됩니다. 정답과 다르더라도 제출할 수 있어요.{run.request.metadata.fingerprint && ' 붙여넣기는 사용할 수 없습니다.'}</p></div></li>
      <li><span>03</span><div><strong>끝나면 완료 버튼</strong><p>문장 입력이 끝났다고 생각되면 완료를 눌러주세요.</p></div></li></ol>
    <div className="note"><span aria-hidden="true">↳</span><p>제시된 문장만 입력해주세요.<br />이름이나 개인 메시지는 입력하지 마세요.</p></div>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <button className="primary" onClick={onBegin} disabled={busy}>{busy ? '준비하고 있어요…' : run.personal_link ? '연습 시작하기' : '첫 문장 시작하기'} <Arrow /></button>
    <p className="form-footnote">{run.request.participant_id} · {run.request.label} · Set {run.request.prompt_set_id}</p>
  </section>;
}

function Experiment({ run, onDone }: { run: Run; onDone: () => Promise<void> }) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const logger = useRef<TypingLogger | null>(null);
  const buffer = useRef<EventBuffer | null>(null);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [error, setError] = useState('');
  const prompt = run.prompts[run.ordinal];
  useEffect(() => {
    let cancelled = false;
    void recoverTail(run.active!.trial_id).then(() => trialEvents(run.active!.trial_id)).then(events => {
      if (cancelled || !textarea.current) return;
      const queue = new EventBuffer(run.active!.trial_id, run.request.token, setStatus);
      buffer.current = queue;
      logger.current = new TypingLogger(textarea.current, run.active!.trial_id, events,
        event => queue.add(event), () => { void queue.flush().catch(() => undefined); }, run.request.metadata.fingerprint ? {
          sessionId: run.request.session_id, sessionT0: run.request.metadata.fingerprint.session_t0_wall_ms,
          blockId: prompt.block_id!, blockStart: run.ordinal === 0 || run.prompts[run.ordinal - 1].block_id !== prompt.block_id,
          blockEnd: run.ordinal === run.prompts.length - 1 || run.prompts[run.ordinal + 1].block_id !== prompt.block_id,
        } : undefined);
      setFrozen(logger.current.isFrozen); setReady(true);
    }).catch(() => setError('이 기기의 저장 공간을 열 수 없어요. 브라우저 저장 설정을 확인해주세요.'));
    return () => { cancelled = true; logger.current?.dispose(); buffer.current?.dispose(); };
  }, [run.active, run.request.token]);

  async function submit(event: React.MouseEvent<HTMLButtonElement>) {
    if (!logger.current || !buffer.current || busy) return;
    setBusy(true); setError('');
    try {
      const finalEvent = logger.current.submit(event.nativeEvent); setFrozen(true);
      await buffer.current.flush();
      await api(`/trials/${run.active!.trial_id}/submit`, {
        submitted_text: finalEvent.text_after, duration_ms: finalEvent.client_timestamp_ms,
        event_count: finalEvent.event_index + 1,
      }, run.request.token);
      await onDone();
    } catch (err) { setError(err instanceof ApiError && err.status === 409 ? '기록의 일관성을 확인하지 못했어요. 아래에서 문장 기록을 백업하고 연구자에게 알려주세요.' : logger.current.isFrozen ? '아직 제출이 완료되지 않았어요. 연결을 확인한 뒤 다시 시도해주세요. 입력 내용은 유지됩니다.' : errorMessage(err)); }
    finally { setBusy(false); }
  }
  const progress = run.ordinal / run.prompts.length * 100;
  return <section className="experiment">
    <div className="trial-meta"><span>문장 <strong>{String(run.ordinal + 1).padStart(2, '0')}</strong><span className="muted"> / {String(run.prompts.length).padStart(2, '0')}</span></span><span>{prompt.set_type ? blockNames[prompt.set_type] : `Set ${run.request.prompt_set_id}`}</span></div>
    {prompt.set_type === 'practice' && <p className="practice-note">키보드 적응을 위한 연습입니다. 분석에는 포함하지 않아요.</p>}
    <div className="progress" role="progressbar" aria-label="문장 진행률" aria-valuenow={run.ordinal} aria-valuemin={0} aria-valuemax={run.prompts.length}><i style={{ width: `${progress}%` }} /></div>
    <div className="prompt-card"><span className="eyebrow">아래 문장을 입력해주세요</span><p lang="en">{prompt.sentence}</p></div>
    <label className="typing-label" htmlFor="typing-box">나의 입력 <span>평소처럼 입력하세요</span></label>
    <textarea id="typing-box" ref={textarea} className="typing-box" placeholder="여기를 눌러 입력하세요" lang="en" inputMode="text"
      autoComplete="off" autoCapitalize="off" autoCorrect={!run.request.metadata.fingerprint && run.request.metadata.autocorrect_setting === 'on' ? 'on' : 'off'} spellCheck={false} enterKeyHint="done"
      readOnly={!ready || frozen || status === 'storage-error'} aria-describedby="typing-help" />
    <div className="submit-area">
      <p id="typing-help" className="typing-help">입력이 끝났다고 생각되면 완료를 눌러주세요.</p>
      {status === 'storage-error' && <ErrorNotice>기기에 저장하지 못해 입력을 잠시 멈췄어요. <button className="text-button" onClick={() => void buffer.current?.flush().catch(() => undefined)}>저장 다시 시도</button></ErrorNotice>}
      {(status === 'offline' || error || frozen) && <div className="notice" role="status">{error || (frozen ? '제출할 문장을 보관 중이에요. 완료를 눌러 저장을 마쳐주세요.' : '연결을 기다리고 있어요. 입력 내용은 이 기기에 보관됩니다.')}</div>}
      <button className="primary" onClick={submit} disabled={!ready || busy || status === 'storage-error'}>{busy ? '저장하고 있어요…' : frozen ? '저장 다시 시도' : '완료'} <Arrow /></button>
      <div className="trial-footer"><span>{run.request.participant_id} · {run.request.label}</span><span className="quiet">{status === 'saving' ? '저장 중' : status === 'offline' ? '기기에 보관 중' : '자동 저장'}</span></div>
      {(error || status === 'storage-error') && <button className="text-button backup" onClick={() => downloadJson(`typing-backup-${run.active!.trial_id}.json`, { schema_version: run.request.metadata.fingerprint ? 2 : 1, trial_id: run.active!.trial_id, events: logger.current?.events })}>이 문장 기록 백업</button>}
    </div>
  </section>;
}

export default function App() {
  const [fragment, setFragment] = useState(location.hash);
  useEffect(() => {
    const changed = () => setFragment(location.hash);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  return new URLSearchParams(location.search).has('admin') ? <Researcher /> : <StudyApp key={fragment} />;
}

function StudyApp() {
  const inviteToken = personalInvite();
  const publicEntry = !inviteToken && !new URLSearchParams(location.search).has('manual') && !new URLSearchParams(location.search).has('legacy');
  const [run, setRun] = useState<Run | null>(null);
  const [booting, setBooting] = useState(true);
  const [resumable, setResumable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState('');
  useEffect(() => {
    void getRun().then(async saved => {
      if (saved?.phase === 'complete' && (inviteToken || publicEntry)) { await clearCompletedRun(saved); return; }
      if (saved && inviteToken) {
        // Routing guard only; the server verifies the signature before a new session.
        // Keep an unfinished local draft when a different person's link is opened.
        try {
          const payload = inviteToken.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
          const assignment = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
          const setup = saved.request.metadata.fingerprint;
          if (assignment.participant_id !== saved.request.participant_id || assignment.device_role !== setup?.device_role || assignment.device_id !== setup?.device_id) {
            setFatal('이 기기에 다른 참여의 진행 중인 기록이 있습니다. 시작했던 참여를 먼저 마친 뒤 새 링크를 열어주세요.'); return;
          }
        } catch { setFatal('참여 링크를 확인해주세요. 기존 진행 기록은 이 기기에 보존되어 있습니다.'); return; }
      }
      if (saved) { setRun(saved); setResumable(saved.phase !== 'complete'); }
    })
      .catch(() => setFatal('브라우저 저장 공간을 사용할 수 없어요. 일반 브라우저 창에서 다시 열어주세요.'))
      .finally(() => setBooting(false));
  }, []);
  useEffect(() => {
    const viewport = window.visualViewport;
    const resize = () => {
      document.documentElement.classList.toggle('keyboard-open', Boolean(viewport && viewport.height < window.innerHeight * 0.8 && document.activeElement instanceof HTMLTextAreaElement));
    };
    viewport?.addEventListener('resize', resize);
    document.addEventListener('focusin', resize);
    document.addEventListener('focusout', resize);
    return () => { viewport?.removeEventListener('resize', resize); document.removeEventListener('focusin', resize); document.removeEventListener('focusout', resize); };
  }, []);
  async function persist(next: Run) { await saveRun(next); setRun(next); return next; }
  async function create(request: SessionRequest) {
    setError(''); setBusy(true);
    const pending: Run = { request, prompts: [], phase: 'creating', ordinal: 0, active: null, personal_link: Boolean(request.invite_token), public_entry: publicEntry };
    try { await saveRun(pending); await finishCreate(pending); }
    catch (err) {
      const saved = await getRun();
      if (err instanceof ApiError && err.status < 500 && saved?.phase === 'creating') { await clearRun(); setRun(null); setError(errorMessage(err)); }
      else { setRun(saved ?? pending); setError(errorMessage(err)); }
      throw err;
    }
    finally { setBusy(false); }
  }
  async function finishCreate(current: Run) {
    const result = await api<{ prompts: Prompt[] }>('/sessions', current.request);
    const prepared = await persist({ ...current, request: { ...current.request, access_code: undefined, invite_token: undefined }, prompts: result.prompts, phase: current.public_entry ? 'experiment' : 'instructions' });
    if (current.public_entry) await ensureTrial(prepared);
  }
  async function ensureTrial(current: Run) {
    let next = current;
    if (!next.active) { const trialId = uuid(); next = await persist({ ...next, phase: 'experiment', trial_ids: [...(next.trial_ids ?? []), trialId], active: { trial_id: trialId, ready: false } }); }
    await api('/trials/start', { trial_id: next.active!.trial_id, session_id: next.request.session_id,
      prompt_id: next.prompts[next.ordinal].prompt_id, ordinal: next.ordinal }, next.request.token);
    await persist({ ...next, active: { ...next.active!, ready: true } });
  }
  async function advance() {
    if (!run) return;
    const next = await persist({ ...run, ordinal: run.ordinal + 1, active: null });
    if (next.ordinal === next.prompts.length) {
      if (next.request.metadata.fingerprint) await persist({ ...next, phase: 'survey' });
      else await complete(next);
    } else if (next.prompts[next.ordinal].block_id && next.prompts[next.ordinal].block_id !== next.prompts[next.ordinal - 1].block_id) {
      await persist({ ...next, phase: 'block' });
    } else await ensureTrial(next);
  }
  async function complete(current: Run) {
    await api(`/sessions/${current.request.session_id}/complete`, {}, current.request.token);
    await persist({ ...current, phase: 'complete' });
  }
  async function continueRun() {
    if (!run) return;
    setBusy(true); setError('');
    try {
      if (run.phase === 'creating') await finishCreate(run);
      else if (run.ordinal === run.prompts.length) {
        if (run.request.metadata.fingerprint) await persist({ ...run, phase: 'survey' });
        else await complete(run);
      }
      else if (run.phase !== 'experiment' || !run.active?.ready) await ensureTrial(run);
      setResumable(false);
    } catch (err) { setError(`연결을 확인하고 다시 시도해주세요. (${errorMessage(err)})`); }
    finally { setBusy(false); }
  }
  async function exportData() {
    if (!run) return;
    setBusy(true); setError('');
    try { downloadJson(`${run.request.participant_id}_${run.request.label}_raw.json`, await api(`/sessions/${run.request.session_id}/export`, undefined, run.request.token)); }
    catch { setError('기록을 내려받지 못했어요. 연결을 확인하고 다시 시도해주세요.'); }
    finally { setBusy(false); }
  }
  async function finishSurvey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!run) return;
    const value = new FormData(event.currentTarget).get('actual_method');
    setBusy(true); setError('');
    try { await api(`/sessions/${run.request.session_id}/survey`, { actual_typing_method: value }, run.request.token); await complete(run); }
    catch (err) { setError(messageForSurvey(err)); }
    finally { setBusy(false); }
  }
  const messageForSurvey = (err: unknown) => `저장을 마치지 못했어요. 다시 시도해주세요. ${errorMessage(err)}`;
  async function leaveCompleted() {
    if (!run) return;
    setBusy(true); setError('');
    try {
      await clearCompletedRun(run);
      if (run.personal_link && run.request.metadata.fingerprint?.device_role === 'other') history.replaceState(null, '', location.pathname);
      setRun(null); setResumable(false);
    }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }
  return <div className="app-shell">
    <header className="site-header"><div className="brand"><span className="brand-mark" aria-hidden="true">t<span>.</span></span><span>타이핑 노트<small>TYPING FIELDNOTES</small></span></div><span className="study-badge"><i /> RESEARCH</span></header>
    <main>
      {fatal ? <ErrorNotice>{fatal}</ErrorNotice> : booting ? <div className="loading" role="status">참여 기록을 확인하고 있어요…</div>
        : !run ? <>{error && <ErrorNotice>{error}</ErrorNotice>}{new URLSearchParams(location.search).has('legacy') ? <Entry onStart={create} /> : new URLSearchParams(location.search).has('manual') ? <FingerprintEntry onStart={create} /> : <InviteEntry key={inviteToken} token={inviteToken} onStart={create} />}</>
        : resumable || run.phase === 'creating' ? <section className="card recovery"><span className="eyebrow">WELCOME BACK</span><h1>이어서 입력할까요?</h1><p>{run.request.participant_id} · {run.request.label}<br />이 기기에 이전 참여 기록이 남아 있어요.</p>{error && <ErrorNotice>{error}</ErrorNotice>}<button className="primary" disabled={busy} onClick={() => void continueRun()}>{busy ? '확인하고 있어요…' : '이어서 진행하기'} <Arrow /></button></section>
        : run.phase === 'instructions' ? <Instructions run={run} onBegin={() => void continueRun()} busy={busy} error={error} />
        : run.phase === 'block' ? <section className="card instruction-card"><span className="eyebrow">NEXT BLOCK</span><h1>{blockNames[run.prompts[run.ordinal].set_type!]}을<br />시작할게요.</h1><p className="lead">잠깐 쉬어도 괜찮아요. 준비가 되면 아래 버튼을 눌러 평소처럼 입력해주세요.</p>{error && <ErrorNotice>{error}</ErrorNotice>}<button className="primary" disabled={busy} onClick={() => void continueRun()}>다음 블록 시작하기 <Arrow /></button></section>
        : run.phase === 'survey' ? <form className="card entry-form instruction-card" onSubmit={finishSurvey}><span className="eyebrow">ONE LAST QUESTION</span><h1>마지막으로<br />알려주세요.</h1><p className="lead">이번 참여에서 주로 어떤 방식으로 입력했나요?</p><label>실제 입력 방식<select name="actual_method" defaultValue="" required><option value="" disabled>선택해주세요</option><MethodOptions /></select></label>{error && <ErrorNotice>{error}</ErrorNotice>}<button className="primary" disabled={busy}>{busy ? '저장 중…' : '설문 저장하고 마치기'} <Arrow /></button></form>
        : run.phase === 'complete' ? <section className="card complete">
          <div className="complete-mark" aria-hidden="true">✓</div><span className="eyebrow">SESSION COMPLETE</span><h1>참여해주셔서<br />감사합니다.</h1>
          <p>입력한 {run.prompts.length}개 문장의 기록이<br />모두 저장되었습니다.</p>
          {run.personal_link && run.request.metadata.fingerprint?.device_role === 'own' && (run.request.metadata.fingerprint.day_index < 3 ? <><div className="notice">다음 참여는 24시간 뒤에 열려요. 아래 내 전용 링크를 지금 저장해 두세요.</div><PersonalLink /></> : <div className="notice">세 번의 참여를 모두 마쳤어요. 참여해주셔서 감사합니다!</div>)}
          <div className="receipt"><div><span>참가자 코드</span><strong>{run.request.participant_id}</strong></div><div><span>참여 회차</span><strong>{run.request.label}</strong></div><div><span>문장 세트</span><strong>{run.request.metadata.fingerprint ? '연습 2 · 공통 12 · 날짜별 12' : `Set ${run.request.prompt_set_id}`}</strong></div></div>
          {error && <ErrorNotice>{error}</ErrorNotice>}<button className="secondary" onClick={() => void exportData()} disabled={busy}>내 참여 기록 다운로드 <span aria-hidden="true">↓</span></button>
          <button className="text-button" disabled={busy} onClick={() => void leaveCompleted()}>{run.personal_link && run.request.metadata.fingerprint?.device_role === 'own' ? '다음 참여 안내 확인' : '기기에서 참여 정보 지우고 나가기'}</button>
          <p className="form-footnote">공용 기기에서는 참여 정보를 지운 뒤 다음 참가자에게 전달해주세요. 서버의 연구 기록은 보존됩니다.</p>
        </section>
        : run.active?.ready ? <Experiment key={run.active.trial_id} run={run} onDone={advance} />
        : <section className="card recovery"><h2>{run.ordinal === run.prompts.length ? '마지막 저장을 마칠게요.' : '다음 문장을 준비할게요.'}</h2><p>연결이 필요합니다. 저장된 문장부터 이어서 진행합니다.</p>{error && <ErrorNotice>{error}</ErrorNotice>}<button className="primary" disabled={busy} onClick={() => void continueRun()}>{busy ? '준비 중…' : '계속하기'} <Arrow /></button></section>}
    </main>
    <footer className="site-footer"><span>작은 입력, 더 나은 이해.</span><span>TYPING FINGERPRINT / 02</span></footer>
  </div>;
}
