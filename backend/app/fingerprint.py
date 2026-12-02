"""Additive fingerprint protocol: v1 sessions and tables stay intact."""
from datetime import date, datetime, timezone, timedelta
import base64
import hashlib
import hmac
import os
import secrets
from typing import Literal

from fastapi import HTTPException
from pydantic import Field, ValidationError, model_validator
from sqlalchemy import select

from .database import ROOT
from .models import FingerprintParticipant, FingerprintSession, StudySession, StudySettings
from .prompts import get_prompts
from .schemas import StrictModel

INPUT_CONFIG = {"autocomplete": "off", "autocorrect": "off", "autocapitalize": "off",
                "spellcheck": False, "inputmode": "text", "enterkeyhint": "done",
                "font_size_px": 18, "orientation": "portrait_requested"}
V2_EVENT_FIELDS = {"t_ms", "clock_segment_id", "block_id", "submit_accepted",
                   "viewport_height", "viewport_width", "orientation"}


class SettingsRequest(StrictModel):
    deletion_date: date
    contact: str = Field(min_length=1, max_length=200)


class IssueRequest(StrictModel):
    participant_id: str = Field(pattern=r"^P0(?:0[1-9]|[12][0-9]|30)$")


class PostSurvey(StrictModel):
    actual_typing_method: Literal["two_thumbs", "one_thumb", "index", "other"]


class InviteAssignment(StrictModel):
    participant_id: str = Field(pattern=r"^P[0-9]{3,6}$")
    device_role: Literal["own", "other"] = "own"
    device_id: str = Field(default="", pattern=r"^[A-Za-z0-9_-]{0,64}$")
    is_lab_device: bool = False
    experimenter_id: str = Field(default="TEAM01", min_length=1, max_length=64)

    @model_validator(mode="after")
    def device_assignment(self):
        if self.device_role == "own":
            self.device_id = f"OWN-{self.participant_id}"
            self.is_lab_device = False
        elif not self.device_id or self.device_id == f"OWN-{self.participant_id}":
            raise ValueError("다른 기기 코드를 지정해주세요.")
        return self


class JoinRequest(StrictModel):
    invite_token: str = Field(min_length=40, max_length=1200)


class RegistrationRequest(StrictModel):
    registration_id: str = Field(min_length=32, max_length=64)
    token: str = Field(min_length=64, max_length=128)
    consent_version: Literal["fingerprint-v1"]
    consent_deletion_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    consent_contact: str = Field(min_length=1, max_length=200)


def invite_key():
    supplied = os.getenv("TYPING_INVITE_KEY")
    if supplied:
        return supplied
    path = ROOT / ".tools" / "fingerprint-invite-key.txt"
    path.parent.mkdir(exist_ok=True)
    try:
        with path.open("x", encoding="utf-8") as handle:
            handle.write(secrets.token_urlsafe(32))
    except FileExistsError:
        pass
    return path.read_text(encoding="utf-8").strip()


def make_invite(assignment, key):
    payload = base64.urlsafe_b64encode(assignment.model_dump_json().encode()).decode().rstrip("=")
    signature = hmac.new(key.encode(), ("typing-join-v1:" + payload).encode(), hashlib.sha256).hexdigest()
    return payload + "." + signature


def read_invite(token, key, db):
    try:
        payload, signature = token.split(".")
        expected = hmac.new(key.encode(), ("typing-join-v1:" + payload).encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise ValueError()
        assignment = InviteAssignment.model_validate_json(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if not db.get(FingerprintParticipant, assignment.participant_id):
            raise ValueError()
        return assignment
    except (ValueError, ValidationError, UnicodeError, TypeError):
        raise HTTPException(403, "참여 링크가 올바르지 않습니다. 연구자에게 새 링크를 요청해주세요.") from None


def join_plan(db, assignment):
    history = list(db.scalars(select(FingerprintSession).where(
        FingerprintSession.participant_id == assignment.participant_id)))
    own = {s.day_index: s for s in history if s.device_role == "own"}
    day = next((n for n in (1, 2, 3) if n not in own or not db.get(StudySession, own[n].session_id).ended_at), None) if assignment.device_role == "own" else 3
    candidate = next((s for s in history if s.day_index == day and s.device_role == assignment.device_role), None)
    available_at = None
    status = "ready"
    if day is None or (candidate and db.get(StudySession, candidate.session_id).ended_at):
        status = "complete"
    elif candidate:
        status = "in_progress"
    elif day > 1:
        previous = own.get(day - 1)
        session = db.get(StudySession, previous.session_id) if previous else None
        if not session or not session.ended_at:
            status = "waiting"
        else:
            available = datetime.fromisoformat(session.started_at) + timedelta(hours=24)
            available_at = available.isoformat()
            if datetime.now(timezone.utc) < available:
                status = "waiting"
    same_device = [s for s in history if s.device_role == assignment.device_role and s.details["device_id"] == assignment.device_id]
    latest = max(same_device, key=lambda s: s.day_index, default=None)
    metadata = db.get(StudySession, latest.session_id).metadata_json if latest else None
    profile_keys = ("device_type", "device_model", "keyboard_name", "autocorrect_setting", "predictive_setting")
    baseline_source = max(history, key=lambda s: db.get(StudySession, s.session_id).started_at, default=None)
    baseline = {key: baseline_source.details[key] for key in ("handedness", "usual_typing_method", "usual_phone", "english_frequency")} if baseline_source else None
    return {**assignment.model_dump(), "day_index": day, "status": status, "available_at": available_at,
            "profile": {key: metadata[key] for key in profile_keys} if metadata else None,
            "baseline": baseline, "settings": settings_dict(db)}


def admin_key():
    supplied = os.getenv("TYPING_ADMIN_KEY")
    if supplied:
        return supplied
    path = ROOT / ".tools" / "fingerprint-admin-key.txt"
    path.parent.mkdir(exist_ok=True)
    try:
        with path.open("x", encoding="utf-8") as handle:
            handle.write(secrets.token_urlsafe(32))
    except FileExistsError:
        pass
    return path.read_text(encoding="utf-8").strip()


def authorize_admin(key, authorization):
    if not hmac.compare_digest(key, (authorization or "").removeprefix("Bearer ")):
        raise HTTPException(403, "연구자 접근 코드가 올바르지 않습니다.")


def settings_dict(db):
    item = db.get(StudySettings, 1)
    settings = item.settings if item else {"deletion_date": None, "contact": ""}
    return {**settings, "ready": bool(settings["deletion_date"] and
            settings["deletion_date"] > date.today().isoformat() and settings["contact"]),
            "protocol_version": "fingerprint-v1", "prompt_count": 26, "pilot": True}


def prepare_session(db, body, assignment=None):
    setup = body.metadata.fingerprint
    if not setup or body.metadata.consent_version != "fingerprint-v1":
        raise HTTPException(422, "새 연구의 참여 정보와 동의가 필요합니다.")
    participant = db.get(FingerprintParticipant, body.participant_id)
    digest = hashlib.sha256((body.access_code or "").encode()).hexdigest()
    if assignment:
        plan = join_plan(db, assignment)
        if body.participant_id != assignment.participant_id:
            raise HTTPException(403, "링크의 참가자 정보가 일치하지 않습니다.")
        if plan["status"] != "ready":
            raise HTTPException(409, "참여 상태가 변경되었습니다. 링크를 다시 열어 확인해주세요.")
        fields = ("day_index", "device_role", "device_id", "is_lab_device", "experimenter_id")
        if any(getattr(setup, key) != plan[key] for key in fields):
            raise HTTPException(422, "자동 배정된 참여 정보와 일치하지 않습니다.")
    elif not participant or not hmac.compare_digest(participant.access_hash, digest):
        raise HTTPException(403, "참가자 코드와 참여용 코드를 확인해주세요.")
    config = settings_dict(db)
    if not config["ready"]:
        raise HTTPException(409, "연구자가 데이터 보관 기한과 문의 방법을 먼저 설정해야 합니다.")
    if (setup.consent_deletion_date, setup.consent_contact) != (config["deletion_date"], config["contact"]):
        raise HTTPException(409, "동의 안내가 변경되었습니다. 새로고침 후 확인해주세요.")
    if body.prompt_set_id != "FINGERPRINT" or (setup.device_role == "other" and setup.day_index != 3):
        raise HTTPException(422, "다른 기기 검증은 Day 3에서 진행합니다.")
    history = list(db.scalars(select(FingerprintSession).where(
        FingerprintSession.participant_id == body.participant_id)))
    duplicate = next((s for s in history if s.day_index == setup.day_index and s.device_role == setup.device_role), None)
    if duplicate:
        raise HTTPException(409, "이미 시작한 회차입니다. 시작했던 브라우저에서 이어서 진행해주세요.")
    own_sessions = [s for s in history if s.device_role == "own"]
    original = next((s for s in own_sessions if s.day_index == 1), None)
    if setup.device_role == "own" and original and original.details["device_id"] != setup.device_id:
        raise HTTPException(422, "본인 기기 코드를 Day 1과 동일하게 입력해주세요.")
    if setup.device_role == "other" and original and original.details["device_id"] == setup.device_id:
        raise HTTPException(422, "다른 기기는 본인 기기와 다른 코드를 사용해주세요.")
    now = datetime.now(timezone.utc)
    gap = None
    if setup.day_index > 1:
        previous = next((s for s in own_sessions if s.day_index == setup.day_index - 1), None)
        previous_session = db.get(StudySession, previous.session_id) if previous else None
        if not previous_session or not previous_session.ended_at:
            raise HTTPException(409, "이전 날짜의 본인 기기 참여를 먼저 완료해주세요.")
        gap = (now - datetime.fromisoformat(previous_session.started_at)).total_seconds() / 3600
        if gap < 24:
            raise HTTPException(409, f"이전 회차 시작 후 24시간 간격이 필요합니다. 현재 {gap:.1f}시간입니다.")
    rotating = (int(body.participant_id[1:]) - 1 + setup.day_index - 1) % 3 + 1
    blocks = [{"block_id": "practice", "set_type": "practice", "set_id": "FP_PR", "order": 0},
              {"block_id": "common", "set_type": "common", "set_id": "FP_COMMON", "order": 1},
              {"block_id": "rotating", "set_type": "rotating", "set_id": f"FP_R{rotating}", "order": 2}]
    prompts = []
    for block in blocks:
        items = get_prompts(db, block["set_id"])
        if len(items) != (2 if block["set_type"] == "practice" else 12):
            raise HTTPException(503, "문장 은행을 확인해주세요.")
        prompts.extend([{**p, "block_id": block["block_id"], "set_type": block["set_type"],
                         "condition": "seated_natural"} for p in items])
    details = {**setup.model_dump(), "session_date": now.date().isoformat(),
               "hours_since_prev_session": gap, "blocks": blocks, "input_config": INPUT_CONFIG,
               "sensor_permission": "not_requested", "pilot": True,
               "recommended_day3_order": ["own", "other"] if int(body.participant_id[1:]) % 2 else ["other", "own"],
               "day3_order": 1 + sum(s.day_index == 3 for s in history) if setup.day_index == 3 else None,
               "survey": {"pre": {key: getattr(setup, key) for key in
                    ("fatigue", "handedness", "usual_typing_method", "usual_phone", "english_frequency")}, "post": None}}
    if assignment:
        details["entry_flow"] = "personal_link"
        details["baseline_reused_or_confirmed"] = bool(plan["baseline"] and all(
            getattr(setup, key) == value for key, value in plan["baseline"].items()))
        details["device_profile_reused_or_confirmed"] = bool(plan["profile"] and all(
            getattr(body.metadata, key) == value for key, value in plan["profile"].items()))
    return prompts, details


def trial_summary(trial, prompt, events):
    flags = []
    if not trial.is_completed:
        flags.append("incomplete")
    if any(e["visibility_state"] == "hidden" for e in events):
        flags.append("hidden_during_trial")
    if any(e["event_type"] in ("paste", "paste_blocked") or "Paste" in (e.get("input_type") or "") for e in events):
        flags.append("paste_attempt")
    inputs = [e for e in events if e["event_type"] == "input"]
    long_intervals = [{"from_event_id": a["event_id"], "to_event_id": b["event_id"]} for a, b in zip(inputs, inputs[1:])
                      if a.get("clock_segment_id") == b.get("clock_segment_id") and b["client_timestamp_ms"] - a["client_timestamp_ms"] > 10000]
    if long_intervals:
        flags.append("long_pause")
    if any(e["selection_before_start"] < len(e["text_before"].encode("utf-16-le")) // 2 for e in inputs):
        flags.append("cursor_moved")
    if len({e["document_id"] for e in events}) > 1 or any(e["event_type"] == "resume" for e in events):
        flags.append("clock_interrupted")
    return {"block_id": prompt["block_id"], "set_type": prompt["set_type"], "condition": prompt["condition"],
            "excluded_from_analysis": prompt["set_type"] == "practice",
            "start_t_ms": events[0].get("t_ms") if events else None,
            "submit_t_ms": events[-1].get("t_ms") if events and trial.is_completed else None,
            "matches_prompt": trial.submitted_text == prompt["sentence"] if trial.is_completed else None,
            "submit_attempts": sum(e["event_type"] == "submit_attempt" for e in events),
            "keyboard_viewport_height": events[0].get("viewport_height") if events else None,
            "quality_flags": flags, "excluded_intervals": long_intervals}
