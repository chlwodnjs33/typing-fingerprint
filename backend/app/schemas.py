from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class ParticipantCreate(StrictModel):
    participant_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,32}$")


class FingerprintSetup(StrictModel):
    day_index: int = Field(ge=1, le=3)
    device_role: Literal["own", "other"]
    device_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")
    is_lab_device: bool
    experimenter_id: str = Field(min_length=1, max_length=64)
    session_t0_wall_ms: float = Field(gt=0)
    fatigue: int = Field(ge=1, le=5)
    handedness: Literal["right", "left", "both"]
    usual_typing_method: Literal["two_thumbs", "one_thumb", "index", "other"]
    usual_phone: Literal["iPhone", "Android", "other"]
    english_frequency: Literal["rarely", "sometimes", "often"]
    consent_deletion_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    consent_contact: str = Field(min_length=1, max_length=200)


class DeviceMetadata(StrictModel):
    device_type: str = Field(max_length=80)
    device_model: str = Field(default="", max_length=120)
    keyboard_name: str = Field(max_length=120)
    keyboard_language: str = Field(max_length=80)
    autocorrect_setting: Literal["off", "on", "unknown"]
    predictive_setting: Literal["off", "on", "unknown"]
    user_agent: str = Field(max_length=1000)
    screen_width: int = Field(gt=0, le=20000)
    screen_height: int = Field(gt=0, le=20000)
    device_pixel_ratio: float = Field(gt=0, le=20)
    language: str = Field(max_length=80)
    timezone: str = Field(max_length=100)
    timezone_offset: int = Field(ge=-840, le=840)
    notes: str = Field(default="", max_length=500)
    protocol_version: Literal["mobile-v1", "fingerprint-v1"] = "mobile-v1"
    consent_version: Literal["pilot-v1", "fingerprint-v1"] = "pilot-v1"
    fingerprint: FingerprintSetup | None = None


class SessionCreate(StrictModel):
    session_id: str = Field(min_length=16, max_length=64)
    participant_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,32}$")
    token: str = Field(min_length=32, max_length=128)
    label: str = Field(min_length=1, max_length=80)
    condition: Literal["BASELINE"] = "BASELINE"
    prompt_set_id: str = Field(min_length=1, max_length=64)
    metadata: DeviceMetadata
    access_code: str | None = Field(default=None, max_length=128)
    invite_token: str | None = Field(default=None, max_length=1200)


class TrialStart(StrictModel):
    trial_id: str = Field(min_length=16, max_length=64)
    session_id: str = Field(max_length=64)
    prompt_id: str = Field(max_length=64)
    ordinal: int = Field(ge=0)


class TypingEvent(StrictModel):
    schema_version: Literal[1, 2] = 1
    event_id: str = Field(min_length=16, max_length=64)
    trial_id: str = Field(max_length=64)
    event_index: int = Field(ge=0)
    client_timestamp_ms: float = Field(ge=0)
    wall_timestamp_ms: float = Field(ge=0)
    document_id: str = Field(max_length=64)
    time_origin_ms: float = Field(ge=0)
    event_type: Literal["trial_start", "resume", "beforeinput", "input", "snapshot_reconcile", "selectionchange", "select", "focus", "blur", "click", "pointerdown", "pointerup", "touchstart", "touchend", "compositionstart", "compositionupdate", "compositionend", "keydown", "keyup", "paste", "visibilitychange", "pagehide", "pageshow", "submit", "submit_attempt", "paste_blocked", "orientationchange", "resize", "block_start", "block_end"]
    t_ms: float | None = Field(default=None, ge=0)
    clock_segment_id: str | None = Field(default=None, max_length=64)
    block_id: str | None = Field(default=None, max_length=64)
    submit_accepted: bool | None = None
    viewport_height: float | None = Field(default=None, ge=0)
    viewport_width: float | None = Field(default=None, ge=0)
    orientation: str | None = Field(default=None, max_length=40)
    input_type: str | None = Field(default=None, max_length=120)
    data: str | None = Field(default=None, max_length=20000)
    text_before: str = Field(max_length=20000)
    text_after: str | None = Field(default=None, max_length=20000)
    selection_before_start: int = Field(ge=0)
    selection_before_end: int = Field(ge=0)
    selection_after_start: int | None = Field(default=None, ge=0)
    selection_after_end: int | None = Field(default=None, ge=0)
    pointer_x: float | None = None
    pointer_y: float | None = None
    pointer_type: str | None = Field(default=None, max_length=30)
    target_element: Literal["typing", "submit", "document"]
    key: str | None = Field(default=None, max_length=120)
    code: str | None = Field(default=None, max_length=120)
    shift: bool | None = None
    ctrl: bool | None = None
    alt: bool | None = None
    meta: bool | None = None
    repeat: bool | None = None
    is_composing: bool = False
    is_trusted: bool | None = None
    cancelable: bool | None = None
    visibility_state: Literal["visible", "hidden"]
    reconciliation_reason: str | None = Field(default=None, max_length=120)

    @model_validator(mode="after")
    def valid_selection(self):
        if self.schema_version == 2:
            if self.t_ms is None or not self.clock_segment_id or not self.block_id:
                raise ValueError("Fingerprint events require clock and block fields")
            if self.event_type == "submit_attempt" and self.submit_accepted is None:
                raise ValueError("Submit attempts require acceptance state")
        # DOM selection offsets count UTF-16 code units, not Python code points.
        before_length = len(self.text_before.encode("utf-16-le")) // 2
        if not 0 <= self.selection_before_start <= self.selection_before_end <= before_length:
            raise ValueError("Invalid before selection")
        if self.text_after is not None:
            after_length = len(self.text_after.encode("utf-16-le")) // 2
            if self.selection_after_start is None or self.selection_after_end is None:
                raise ValueError("After snapshot requires selection")
            if not 0 <= self.selection_after_start <= self.selection_after_end <= after_length:
                raise ValueError("Invalid after selection")
        return self


class EventBatch(StrictModel):
    trial_id: str = Field(max_length=64)
    events: list[TypingEvent] = Field(min_length=1, max_length=500)


class TrialSubmit(StrictModel):
    submitted_text: str = Field(max_length=20000)
    duration_ms: float = Field(ge=0)
    event_count: int = Field(ge=1)
