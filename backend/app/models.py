from datetime import datetime, timezone
from typing import Any

from sqlalchemy import Boolean, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Participant(Base):
    __tablename__ = "participants"
    participant_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    created_at: Mapped[str] = mapped_column(default=utc_now)


class StudySession(Base):
    __tablename__ = "sessions"
    session_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    participant_id: Mapped[str] = mapped_column(ForeignKey("participants.participant_id"))
    token_hash: Mapped[str]
    label: Mapped[str]
    condition: Mapped[str]
    prompt_set_id: Mapped[str]
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON)
    prompt_snapshot: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    started_at: Mapped[str] = mapped_column(default=utc_now)
    ended_at: Mapped[str | None]


class Prompt(Base):
    __tablename__ = "prompts"
    __table_args__ = (UniqueConstraint("set_id", "order_index"),)
    prompt_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    set_id: Mapped[str]
    sentence: Mapped[str] = mapped_column(Text)
    order_index: Mapped[int] = mapped_column(Integer)


class Trial(Base):
    __tablename__ = "trials"
    __table_args__ = (UniqueConstraint("session_id", "ordinal"),)
    trial_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("sessions.session_id"))
    prompt_id: Mapped[str] = mapped_column(ForeignKey("prompts.prompt_id"))
    ordinal: Mapped[int]
    started_at: Mapped[str] = mapped_column(default=utc_now)
    submitted_at: Mapped[str | None]
    submitted_text: Mapped[str | None] = mapped_column(Text)
    duration_ms: Mapped[float | None]
    event_count: Mapped[int | None]
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False)


class RawEvent(Base):
    __tablename__ = "events"
    __table_args__ = (UniqueConstraint("trial_id", "event_index"),)
    event_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    trial_id: Mapped[str] = mapped_column(ForeignKey("trials.trial_id"), index=True)
    event_index: Mapped[int]
    client_timestamp_ms: Mapped[float]
    event_type: Mapped[str]
    payload: Mapped[dict[str, Any]] = mapped_column(JSON)
    server_received_at: Mapped[str] = mapped_column(default=utc_now)


class StudySettings(Base):
    __tablename__ = "fingerprint_settings"
    id: Mapped[int] = mapped_column(primary_key=True)
    settings: Mapped[dict[str, Any]] = mapped_column(JSON)


class FingerprintParticipant(Base):
    __tablename__ = "fingerprint_participants"
    participant_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    access_hash: Mapped[str]
    created_at: Mapped[str] = mapped_column(default=utc_now)


class FingerprintSession(Base):
    __tablename__ = "fingerprint_sessions"
    __table_args__ = (UniqueConstraint("participant_id", "day_index", "device_role"),)
    session_id: Mapped[str] = mapped_column(ForeignKey("sessions.session_id"), primary_key=True)
    participant_id: Mapped[str] = mapped_column(ForeignKey("fingerprint_participants.participant_id"))
    day_index: Mapped[int]
    device_role: Mapped[str]
    details: Mapped[dict[str, Any]] = mapped_column(JSON)


class PublicRegistration(Base):
    __tablename__ = "public_registrations"
    registration_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    participant_id: Mapped[str] = mapped_column(ForeignKey("fingerprint_participants.participant_id"), unique=True)
    token_hash: Mapped[str]
    created_at: Mapped[str] = mapped_column(default=utc_now)
