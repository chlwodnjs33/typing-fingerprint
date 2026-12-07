import { useEffect, useState, type FormEvent } from 'react';
import { api, uuid } from './api';
import { MethodOptions } from './Fingerprint';
import { PersonalLink } from './PersonalLink';
import { browserParticipant, prepareRegistration, saveBrowserParticipant } from './registration';
import type { DeviceMetadata, FingerprintSetup, SessionRequest, StudyConfig } from './types';

type Baseline = Pick<FingerprintSetup, 'handedness' | 'usual_typing_method' | 'usual_phone' | 'english_frequency'>;
type Profile = Pick<DeviceMetadata, 'device_type' | 'device_model' | 'keyboard_name' | 'autocorrect_setting' | 'predictive_setting'>;
export interface JoinPlan {
  participant_id: string; device_role: 'own' | 'other'; device_id: string; is_lab_device: boolean; experimenter_id: string;
  day_index: number | null; status: 'ready' | 'waiting' | 'in_progress' | 'complete'; available_at: string | null;
  profile: Profile | null; baseline: Baseline | null; settings: StudyConfig;
}
export function personalInvite() { return new URLSearchParams(location.hash.slice(1)).get('join') ?? ''; }

export function InviteEntry({ token: suppliedToken, onStart }: { token: string; onStart: (request: SessionRequest) => Promise<void> }) {
  const [token, setToken] = useState(suppliedToken);
  const [plan, setPlan] = useState<JoinPlan | null>(null);
  const [stage, setStage] = useState<'consent' | 'survey'>('consent');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editDevice, setEditDevice] = useState(false);
  const [editBaseline, setEditBaseline] = useState(false);
  const family = /Android/.test(navigator.userAgent) ? 'Android' : /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : 'PC / 기타';
  function usePlan(result: JoinPlan) {
    setPlan(result); setEditDevice(!result.profile || result.profile.device_type !== family); setEditBaseline(!result.baseline);
  }
  async function load(activeToken = token) {
    setLoading(true); setError('');
    try {
      setToken(activeToken);
      if (activeToken) usePlan(await api<JoinPlan>('/join', { invite_token: activeToken }));
      else usePlan({ participant_id: '', day_index: 1, device_role: 'own', device_id: '', is_lab_device: false,
        experimenter_id: 'TEAM01', status: 'ready', available_at: null, profile: null, baseline: null,
        settings: await api<StudyConfig>('/study') });
    } catch (e) { setError(e instanceof Error ? e.message : '연결을 확인해주세요.'); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    try { void load(suppliedToken || browserParticipant()?.invite_token || ''); }
    catch (e) { setError(e instanceof Error ? e.message : '저장된 참여 정보를 읽을 수 없어요.'); setLoading(false); }
  }, [suppliedToken]);
  async function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!plan?.settings.deletion_date) return;
    setBusy(true); setError('');
    try {
      if (!plan.participant_id) {
        const identity = prepareRegistration();
        const result = await api<{ invite_token: string; plan: JoinPlan }>('/register', { registration_id: identity.registration_id,
          token: identity.token, consent_version: 'fingerprint-v1', consent_deletion_date: plan.settings.deletion_date,
          consent_contact: plan.settings.contact });
        saveBrowserParticipant({ ...identity, invite_token: result.invite_token });
        setToken(result.invite_token); usePlan(result.plan);
      }
      setStage('survey'); window.scrollTo(0, 0);
    } catch (e) { setError(e instanceof Error ? e.message : '참여 준비를 마치지 못했어요. 다시 시도해주세요.'); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!plan || !plan.day_index || !plan.settings.deletion_date) return;
    setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    const baseline: Baseline = editBaseline ? {
      handedness: value('handedness') as Baseline['handedness'], usual_typing_method: value('method') as Baseline['usual_typing_method'],
      usual_phone: value('usual_phone') as Baseline['usual_phone'], english_frequency: value('english') as Baseline['english_frequency'],
    } : plan.baseline!;
    const profile: Profile = editDevice ? {
      device_type: value('device'), device_model: value('model'), keyboard_name: value('keyboard'),
      autocorrect_setting: value('autocorrect') as Profile['autocorrect_setting'], predictive_setting: value('predictive') as Profile['predictive_setting'],
    } : plan.profile!;
    const metadata: DeviceMetadata = {
      ...profile, keyboard_language: 'English', user_agent: navigator.userAgent, screen_width: screen.width, screen_height: screen.height,
      device_pixel_ratio: devicePixelRatio, language: navigator.language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      timezone_offset: new Date().getTimezoneOffset(), notes: '', protocol_version: 'fingerprint-v1', consent_version: 'fingerprint-v1',
      fingerprint: { ...baseline, day_index: plan.day_index, device_role: plan.device_role, device_id: plan.device_id,
        is_lab_device: plan.is_lab_device, experimenter_id: plan.experimenter_id, session_t0_wall_ms: Date.now(), fatigue: Number(value('fatigue')),
        consent_deletion_date: plan.settings.deletion_date, consent_contact: plan.settings.contact },
    };
    try {
      await onStart({ session_id: uuid(), token: uuid() + uuid(), participant_id: plan.participant_id, invite_token: token,
        label: `Day ${plan.day_index} · ${plan.device_role === 'own' ? '본인 기기' : '다른 기기'}`, condition: 'BASELINE', prompt_set_id: 'FINGERPRINT', metadata });
    } catch (e) { setError(e instanceof Error ? e.message : '시작하지 못했어요.'); }
    finally { setBusy(false); }
  }
  const errors = error && <div className="notice error" role="alert">{error}<button className="text-button" onClick={() => void load()} type="button">다시 확인</button></div>;
  if (loading) return <div className="loading" role="status">나의 참여 일정을 확인하고 있어요…</div>;
  if (!plan) return <section className="card recovery"><h1>참여 준비를<br />확인해주세요.</h1>{errors}</section>;
  const dayLabel = plan.day_index ? `${plan.day_index}번째 참여` : '참여 완료';
  const identity = <span className="session-chip">{suppliedToken ? `${plan.participant_id} · ` : ''}{dayLabel}{plan.device_role === 'other' ? ' · 다른 휴대폰' : ''}</span>;
  if (plan.status !== 'ready' || !plan.settings.ready) return <section className="card instruction-card">
    {identity}<h1>{plan.status === 'complete' ? <>참여해주셔서<br />감사합니다.</> : plan.status === 'in_progress' ? <>진행 중인 참여가<br />있어요.</> : <>다음 참여를<br />기다리고 있어요.</>}</h1>
    <p className="lead">{!plan.settings.ready ? '연구자의 연구 안내 설정이 필요합니다. 연구자에게 알려주세요.' : plan.status === 'complete' ? (plan.device_role === 'own' ? '세 번의 참여를 모두 마쳤어요. 참여해주셔서 감사합니다!' : '다른 휴대폰에서의 검증을 마쳤어요.') : plan.status === 'in_progress' ? '시작했던 휴대폰의 같은 브라우저에서 이 링크를 열어 이어서 진행해주세요.' : plan.available_at ? `참여 가능 시각: ${new Date(plan.available_at).toLocaleString('ko-KR')}. 그때 같은 링크를 다시 열어주세요.` : '이전 날짜의 본인 휴대폰 참여를 먼저 완료해주세요.'}</p>
    {plan.status === 'waiting' && plan.device_role === 'own' && <PersonalLink token={token} />}
    {errors}<button className="secondary" onClick={() => void load()}>참여 일정 다시 확인</button>
  </section>;
  return <>
    <section className="intro"><span className="eyebrow">TYPING FINGERPRINT · {stage === 'consent' ? '01 / 02' : '02 / 02'}</span><h1>{stage === 'consent' ? <>반가워요.<br /><span>평소처럼 입력해주세요.</span></> : <>시작 전에,<br /><span>잠깐만 알려주세요.</span></>}</h1><p>{stage === 'consent' ? '짧은 영어 문장을 입력하는 연구입니다. 간단한 정보를 입력하면 바로 시작할 수 있어요.' : plan.profile ? '지난 기기 정보와 평소 습관을 불러왔어요. 오늘 상태만 확인하면 돼요.' : '처음 한 번만 휴대폰과 평소 습관을 알려주세요. 다음 참여에서는 다시 사용할게요.'}</p>{identity}</section>
    <div className="protocol-strip"><span>연습 <b>2</b></span><span>본 실험 <b>24</b></span><span>마지막 설문 <b>1</b></span></div>
    {stage === 'consent' ? <form className="card entry-form" onSubmit={begin}>
      <h2>연구 참여 안내</h2><div className="consent-copy"><p>이 입력창에서 입력한 문장, 수정 과정, 입력 시각과 기기 정보를 저장하고, 입력 습관으로 개인을 구별할 수 있는지 분석합니다.</p><p>이름 대신 자동으로 부여되는 참여 번호를 사용하지만 입력 습관으로 개인이 구별될 수 있습니다. 원본 기록은 연구팀 내부에서만 보관합니다.</p><p>삭제 예정일: <b>{plan.settings.deletion_date}</b><br />문의·참여 철회: {plan.settings.contact}</p><p>참여는 자발적이며 언제든 중단할 수 있습니다. 삭제 요청 시 {plan.participant_id ? `참여 번호 ${plan.participant_id}` : '완료 화면의 참여 번호'}를 알려주세요.</p><p>다음 참여도 같은 휴대폰의 같은 브라우저로 접속해주세요. 이 브라우저에 참여 연결 정보를 저장합니다.</p></div>
      <label className="consent"><input type="checkbox" required /><span>안내를 읽었으며 개인 식별 가능성 연구에 동의합니다.</span></label>{errors}<button className="primary" disabled={busy}>{busy ? '참여를 준비하고 있어요…' : '동의하고 계속하기'} <span aria-hidden="true">↗</span></button>
    </form> : <form className="card entry-form" onSubmit={submit}>
      <div className="device-summary"><h2>{plan.device_role === 'own' ? '이번에도 본인 휴대폰으로' : '안내받은 다른 휴대폰으로'}</h2><p>앉아서 휴대폰을 세로로 들고 영문 키보드를 사용해주세요. 자동 수정·예측 텍스트는 꺼주세요.</p></div>
      {plan.profile && <div className="saved-profile"><strong>{plan.profile.device_type} · {plan.profile.device_model}</strong><p>{plan.profile.keyboard_name}</p><button type="button" className="text-button" onClick={() => setEditDevice(!editDevice)}>{editDevice ? '이전 기기 정보 사용' : '기기·키보드 정보 수정'}</button></div>}
      {editDevice && <div className="entry-form"><div className="field-row"><label>사용 기기<select name="device" defaultValue={plan.profile?.device_type ?? family}><option>iPhone</option><option>Android</option><option>PC / 기타</option></select></label><label>기기 모델<input name="model" defaultValue={plan.profile?.device_model ?? ''} placeholder="예: iPhone 15 Pro" maxLength={120} required /></label></div>
        <label>키보드 종류<select name="keyboard" defaultValue={plan.profile?.keyboard_name ?? ''} required><option value="" disabled>선택해주세요</option><option>iPhone 기본 키보드</option><option>Gboard</option><option>삼성 키보드</option><option>기타 / 물리 키보드</option></select></label>
        <div className="field-row">{([['autocorrect', '자동 수정', plan.profile?.autocorrect_setting], ['predictive', '예측 텍스트', plan.profile?.predictive_setting]] as const).map(([name, label, previous]) => <label key={name}>{label}<select name={name} defaultValue={previous ?? ''} required><option value="" disabled>현재 상태 확인</option><option value="off">꺼짐</option><option value="on">켜짐</option><option value="unknown">확인하지 못함</option></select></label>)}</div>
      </div>}
      <label className="consent"><input type="checkbox" required /><span>{plan.profile && !editDevice ? '같은 휴대폰·키보드를 사용하며, 위 설정이 현재도 맞는지 확인했습니다.' : '이번에 사용하는 휴대폰과 키보드 정보를 확인했습니다.'}</span></label>
      <label>지금 피곤한 정도<select name="fatigue" required defaultValue=""><option value="" disabled>선택해주세요</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}{n === 1 ? ' · 전혀 피곤하지 않음' : n === 5 ? ' · 매우 피곤함' : ''}</option>)}</select></label>
      {plan.baseline && <div className="saved-profile"><p>평소 습관은 이전 응답을 사용합니다.</p><button className="text-button" type="button" onClick={() => setEditBaseline(!editBaseline)}>{editBaseline ? '이전 응답 사용' : '평소 습관 수정'}</button></div>}
      {editBaseline && <><h2>평소 입력 습관</h2><div className="field-row"><label>주로 쓰는 손<select name="handedness" defaultValue={plan.baseline?.handedness ?? ''} required><option value="" disabled>선택해주세요</option><option value="right">오른손</option><option value="left">왼손</option><option value="both">양손잡이</option></select></label><label>평소 입력 방식<select name="method" defaultValue={plan.baseline?.usual_typing_method ?? ''} required><option value="" disabled>선택해주세요</option><MethodOptions /></select></label></div>
        <div className="field-row"><label>평소 쓰는 휴대폰<select name="usual_phone" defaultValue={plan.baseline?.usual_phone ?? ''} required><option value="" disabled>선택해주세요</option><option>iPhone</option><option>Android</option><option value="other">기타</option></select></label><label>영어 타이핑 빈도<select name="english" defaultValue={plan.baseline?.english_frequency ?? ''} required><option value="" disabled>선택해주세요</option><option value="rarely">거의 안 함</option><option value="sometimes">가끔</option><option value="often">자주</option></select></label></div></>}
      <p className="settings-help">평소 속도로 입력하고 오타도 평소처럼 수정해주세요. 문장 입력을 마치면 완료를 누르세요. 정답과 달라도 제출할 수 있습니다.</p>
      {errors}<button className="primary" disabled={busy}>{busy ? '준비하고 있어요…' : suppliedToken ? '입력 준비 마치기' : '타이핑 시작하기'} <span aria-hidden="true">↗</span></button><button className="text-button" type="button" onClick={() => { setStage('consent'); window.scrollTo(0, 0); }}>연구 안내 다시 보기</button>
    </form>}
  </>;
}
