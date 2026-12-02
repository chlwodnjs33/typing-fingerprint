export interface Prompt { prompt_id: string; set_id: string; sentence: string; order_index: number; block_id?: string; set_type?: 'practice' | 'common' | 'rotating'; condition?: string }
export interface FingerprintSetup {
  day_index: number; device_role: 'own' | 'other'; device_id: string; is_lab_device: boolean;
  experimenter_id: string; session_t0_wall_ms: number; fatigue: number;
  handedness: 'right' | 'left' | 'both'; usual_typing_method: TypingMethod;
  usual_phone: 'iPhone' | 'Android' | 'other'; english_frequency: 'rarely' | 'sometimes' | 'often';
  consent_deletion_date: string; consent_contact: string;
}
export type TypingMethod = 'two_thumbs' | 'one_thumb' | 'index' | 'other';
export interface StudyConfig { deletion_date: string | null; contact: string; ready: boolean; prompt_count: number; pilot: boolean }
export interface DeviceMetadata {
  device_type: string; device_model: string; keyboard_name: string; keyboard_language: string;
  autocorrect_setting: 'off' | 'on' | 'unknown'; predictive_setting: 'off' | 'on' | 'unknown';
  user_agent: string; screen_width: number; screen_height: number; device_pixel_ratio: number;
  language: string; timezone: string; timezone_offset: number; notes: string;
  protocol_version: 'mobile-v1' | 'fingerprint-v1'; consent_version: 'pilot-v1' | 'fingerprint-v1';
  fingerprint?: FingerprintSetup;
}
export interface SessionRequest {
  session_id: string; participant_id: string; token: string; label: string;
  condition: 'BASELINE'; prompt_set_id: string; metadata: DeviceMetadata;
  access_code?: string;
  invite_token?: string;
}
export interface Run {
  request: SessionRequest; prompts: Prompt[];
  phase: 'creating' | 'instructions' | 'block' | 'experiment' | 'survey' | 'complete';
  ordinal: number; active: { trial_id: string; ready: boolean } | null;
  trial_ids?: string[];
  personal_link?: boolean;
  public_entry?: boolean;
}
export type EventType = 'trial_start' | 'resume' | 'beforeinput' | 'input' | 'snapshot_reconcile'
  | 'selectionchange' | 'select' | 'focus' | 'blur' | 'click' | 'pointerdown' | 'pointerup'
  | 'touchstart' | 'touchend' | 'compositionstart' | 'compositionupdate' | 'compositionend'
  | 'keydown' | 'keyup' | 'paste' | 'visibilitychange' | 'pagehide' | 'pageshow' | 'submit'
  | 'submit_attempt' | 'paste_blocked' | 'orientationchange' | 'resize' | 'block_start' | 'block_end';
export interface TypingEvent {
  schema_version: 1 | 2; event_id: string; trial_id: string; event_index: number;
  t_ms?: number; clock_segment_id?: string; block_id?: string; submit_accepted?: boolean | null;
  viewport_height?: number; viewport_width?: number; orientation?: string;
  client_timestamp_ms: number; wall_timestamp_ms: number; document_id: string; time_origin_ms: number;
  event_type: EventType; input_type: string | null; data: string | null;
  text_before: string; text_after: string | null;
  selection_before_start: number; selection_before_end: number;
  selection_after_start: number | null; selection_after_end: number | null;
  pointer_x: number | null; pointer_y: number | null; pointer_type: string | null;
  target_element: 'typing' | 'submit' | 'document'; key: string | null; code: string | null;
  shift: boolean | null; ctrl: boolean | null; alt: boolean | null; meta: boolean | null;
  repeat: boolean | null; is_composing: boolean; is_trusted: boolean | null; cancelable: boolean | null;
  visibility_state: 'visible' | 'hidden'; reconciliation_reason: string | null;
}
