from contextlib import asynccontextmanager
import hashlib
import hmac
import secrets
import os
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import Base, ROOT, make_engine, make_sessions
from .models import Participant, Prompt, RawEvent, StudySession, Trial, utc_now, FingerprintParticipant, FingerprintSession, StudySettings, PublicRegistration
from .fingerprint import (admin_key, authorize_admin, settings_dict, prepare_session, trial_summary,
                          V2_EVENT_FIELDS, SettingsRequest, IssueRequest, PostSurvey,
                          invite_key, make_invite, read_invite, join_plan, InviteAssignment, JoinRequest, RegistrationRequest)
from .prompts import get_prompts, import_csv
from .replay import replay
from .schemas import EventBatch, ParticipantCreate, SessionCreate, TrialStart, TrialSubmit


def session_dict(item: StudySession) -> dict:
    return {"session_id": item.session_id, "participant_id": item.participant_id,
            "label": item.label, "condition": item.condition, "prompt_set_id": item.prompt_set_id,
            "metadata": item.metadata_json, "prompts": item.prompt_snapshot,
            "started_at": item.started_at, "ended_at": item.ended_at}


def trial_dict(item: Trial) -> dict:
    return {key: getattr(item, key) for key in ("trial_id", "session_id", "prompt_id", "ordinal", "started_at", "submitted_at", "submitted_text", "duration_ms", "event_count", "is_completed")}


def create_app(database_url: str | None = None, seed: bool = True) -> FastAPI:
    engine = make_engine(database_url)
    session_factory = make_sessions(engine)

    @asynccontextmanager
    async def lifespan(_app):
        (ROOT / "data").mkdir(exist_ok=True)
        Base.metadata.create_all(engine)
        app.state.admin_key = admin_key()
        app.state.invite_key = invite_key()
        with session_factory.begin() as db:
            if not db.get(StudySettings, 1):
                from datetime import date, timedelta
                db.add(StudySettings(id=1, settings={"deletion_date": (date.today() + timedelta(days=90)).isoformat(),
                    "contact": "참여 코드를 전달한 연구자에게 문의해주세요."}))
        if seed:
            with session_factory.begin() as db:
                for path in sorted((ROOT / "data" / "prompts").glob("*.csv")):
                    import_csv(db, path)
        yield
        engine.dispose()

    app = FastAPI(title="Typing Fieldnotes API", version="0.1.0", lifespan=lifespan)
    app.state.engine = engine
    app.state.session_factory = session_factory

    def database():
        with session_factory() as db:
            yield db

    Db = Annotated[Session, Depends(database)]
    Auth = Annotated[str | None, Header(alias="Authorization")]

    def authorize(db: Session, session_id: str, authorization: str | None) -> StudySession:
        item = db.get(StudySession, session_id)
        token = (authorization or "").removeprefix("Bearer ")
        digest = hashlib.sha256(token.encode()).hexdigest()
        if not item or not hmac.compare_digest(item.token_hash, digest):
            raise HTTPException(403, "Session access denied")
        return item

    def authorized_trial(db: Session, trial_id: str, authorization: str | None) -> Trial:
        trial = db.get(Trial, trial_id)
        if not trial:
            raise HTTPException(404, "Trial not found")
        authorize(db, trial.session_id, authorization)
        return trial

    def commit(db: Session):
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "Conflicting write; retry the identical request") from None

    @app.get("/api/health")
    def health():
        return {"status": "ok", "schema_version": 2, "supported_schema_versions": [1, 2]}

    @app.get("/api/study")
    def study(db: Db):
        return settings_dict(db)

    @app.post("/api/join")
    def join(body: JoinRequest, db: Db):
        return join_plan(db, read_invite(body.invite_token, app.state.invite_key, db))

    @app.post("/api/register")
    def register(body: RegistrationRequest, db: Db):
        # Serialize SQLite allocation so simultaneous public registrations get
        # different IDs without requiring any participant-entered identifier.
        if db.get_bind().dialect.name == "sqlite":
            db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        digest = hashlib.sha256(body.token.encode()).hexdigest()
        existing = db.get(PublicRegistration, body.registration_id)
        if existing:
            if not hmac.compare_digest(existing.token_hash, digest):
                raise HTTPException(403, "참여 정보를 확인할 수 없습니다.")
            participant_id = existing.participant_id
        else:
            config = settings_dict(db)
            if not config["ready"] or (body.consent_deletion_date, body.consent_contact) != (config["deletion_date"], config["contact"]):
                raise HTTPException(409, "연구 안내가 변경되었습니다. 다시 확인해주세요.")
            used = set(db.scalars(select(FingerprintParticipant.participant_id))) | set(db.scalars(select(Participant.participant_id)))
            participant_id = next((f"P{number:03}" for number in range(1, 1000000) if f"P{number:03}" not in used), None)
            if not participant_id:
                raise HTTPException(503, "새 참여를 등록할 수 없습니다. 연구자에게 알려주세요.")
            db.add(FingerprintParticipant(participant_id=participant_id, access_hash=hashlib.sha256(secrets.token_bytes(32)).hexdigest()))
            db.flush()
            db.add(PublicRegistration(registration_id=body.registration_id, participant_id=participant_id, token_hash=digest))
            commit(db)
        assignment = InviteAssignment(participant_id=participant_id)
        return {"invite_token": make_invite(assignment, app.state.invite_key), "plan": join_plan(db, assignment)}

    @app.post("/api/admin/invites")
    def issue_invite(body: InviteAssignment, db: Db, authorization: Auth = None):
        authorize_admin(app.state.admin_key, authorization)
        if not db.get(FingerprintParticipant, body.participant_id):
            raise HTTPException(404, "먼저 참가자를 발급해주세요.")
        return {"participant_id": body.participant_id, "invite_token": make_invite(body, app.state.invite_key)}

    @app.get("/api/admin/overview")
    def admin_overview(db: Db, authorization: Auth = None):
        authorize_admin(app.state.admin_key, authorization)
        sessions = []
        for enrollment in db.scalars(select(FingerprintSession)):
            session = db.get(StudySession, enrollment.session_id)
            trials = list(db.scalars(select(Trial).where(Trial.session_id == session.session_id)))
            sessions.append({"session_id": session.session_id, "participant_id": session.participant_id,
                             "day_index": enrollment.day_index, "device_role": enrollment.device_role,
                             "device_id": enrollment.details["device_id"], "started_at": session.started_at,
                             "completed": bool(session.ended_at), "saved_trials": sum(t.is_completed for t in trials),
                             "total_trials": len(session.prompt_snapshot)})
        public_url = os.getenv("TYPING_PUBLIC_URL", "")
        state_path = ROOT / ".tools" / "public" / "state.json"
        if not public_url and state_path.exists():
            import json
            try:
                public_url = json.loads(state_path.read_text(encoding="utf-8-sig")).get("url") or ""
            except (OSError, ValueError):
                pass
        return {"settings": settings_dict(db), "public_url": public_url,
                "participants": list(db.scalars(select(FingerprintParticipant.participant_id).order_by(FingerprintParticipant.participant_id))), "sessions": sessions}

    @app.post("/api/admin/settings")
    def configure(body: SettingsRequest, db: Db, authorization: Auth = None):
        authorize_admin(app.state.admin_key, authorization)
        from datetime import date
        if body.deletion_date <= date.today() or not body.contact.strip():
            raise HTTPException(422, "미래의 삭제 예정일과 문의 방법을 입력해주세요.")
        item = db.get(StudySettings, 1)
        if not item:
            item = StudySettings(id=1, settings={})
            db.add(item)
        item.settings = body.model_dump(mode="json")
        commit(db)
        return settings_dict(db)

    @app.post("/api/admin/participants")
    def issue(body: IssueRequest, db: Db, authorization: Auth = None):
        authorize_admin(app.state.admin_key, authorization)
        if db.get(FingerprintParticipant, body.participant_id):
            raise HTTPException(409, "이미 발급한 참가자입니다. 기존 참여용 코드를 사용해주세요.")
        access = secrets.token_urlsafe(12)
        db.add(FingerprintParticipant(participant_id=body.participant_id, access_hash=hashlib.sha256(access.encode()).hexdigest()))
        commit(db)
        return {"participant_id": body.participant_id, "access_code": access}

    @app.get("/api/prompt-sets")
    def prompt_sets(db: Db):
        sets = db.scalars(select(Prompt.set_id).distinct().order_by(Prompt.set_id)).all()
        return [{"set_id": set_id, "count": len(get_prompts(db, set_id)), "pilot": True} for set_id in sets]

    @app.get("/api/prompts/set/{set_id}")
    def prompts(set_id: str, db: Db):
        return get_prompts(db, set_id)

    @app.post("/api/participants")
    def participant(body: ParticipantCreate, db: Db):
        if not db.get(Participant, body.participant_id):
            db.add(Participant(participant_id=body.participant_id))
            commit(db)
        return {"participant_id": body.participant_id}

    @app.post("/api/sessions")
    def create_session(body: SessionCreate, db: Db):
        digest = hashlib.sha256(body.token.encode()).hexdigest()
        old = db.get(StudySession, body.session_id)
        if old:
            if not hmac.compare_digest(old.token_hash, digest):
                raise HTTPException(403, "Session access denied")
            if (old.participant_id, old.label, old.condition, old.prompt_set_id, old.metadata_json) != (body.participant_id, body.label, body.condition, body.prompt_set_id, body.metadata.model_dump(exclude_none=True)):
                raise HTTPException(409, "Session ID already has different data")
            return session_dict(old)
        details = None
        if body.metadata.protocol_version == "fingerprint-v1":
            assignment = read_invite(body.invite_token, app.state.invite_key, db) if body.invite_token else None
            prompt_list, details = prepare_session(db, body, assignment)
            if assignment and db.scalar(select(PublicRegistration.registration_id).where(PublicRegistration.participant_id == body.participant_id)):
                details["entry_flow"] = "public_registration"
        else:
            if body.metadata.fingerprint or db.get(FingerprintParticipant, body.participant_id):
                raise HTTPException(422, "발급된 참가자 코드는 새 연구에서 사용해주세요.")
            prompt_list = get_prompts(db, body.prompt_set_id)
        if not prompt_list:
            raise HTTPException(422, "Unknown or empty prompt set")
        if not db.get(Participant, body.participant_id):
            db.add(Participant(participant_id=body.participant_id))
            db.flush()
        item = StudySession(session_id=body.session_id, participant_id=body.participant_id,
                            token_hash=digest, label=body.label, condition=body.condition,
                            prompt_set_id=body.prompt_set_id, metadata_json=body.metadata.model_dump(exclude_none=True),
                            prompt_snapshot=prompt_list)
        db.add(item)
        if details:
            db.flush()
            db.add(FingerprintSession(session_id=item.session_id, participant_id=item.participant_id,
                                      day_index=details["day_index"], device_role=details["device_role"], details=details))
        commit(db)
        return session_dict(item)

    @app.get("/api/sessions/{session_id}")
    def read_session(session_id: str, db: Db, authorization: Auth = None):
        item = authorize(db, session_id, authorization)
        return {**session_dict(item), "trials": [trial_dict(t) for t in db.scalars(select(Trial).where(Trial.session_id == session_id).order_by(Trial.ordinal))]}

    @app.get("/api/participants/{participant_id}")
    def read_participant(participant_id: str, session_id: str, db: Db, authorization: Auth = None):
        item = authorize(db, session_id, authorization)
        if item.participant_id != participant_id:
            raise HTTPException(403, "Participant access denied")
        return {"participant_id": participant_id}

    @app.post("/api/trials/start")
    def start_trial(body: TrialStart, db: Db, authorization: Auth = None):
        item = authorize(db, body.session_id, authorization)
        old = db.get(Trial, body.trial_id)
        if old:
            if (old.session_id, old.prompt_id, old.ordinal) != (body.session_id, body.prompt_id, body.ordinal):
                raise HTTPException(409, "Trial ID conflict")
            return trial_dict(old)
        if item.ended_at:
            raise HTTPException(409, "Session already complete")
        if body.ordinal >= len(item.prompt_snapshot) or item.prompt_snapshot[body.ordinal]["prompt_id"] != body.prompt_id:
            raise HTTPException(422, "Unexpected prompt or order")
        previous = list(db.scalars(select(Trial).where(Trial.session_id == body.session_id)))
        if len(previous) != body.ordinal or any(not t.is_completed for t in previous):
            raise HTTPException(409, "Complete the previous trial first")
        trial = Trial(**body.model_dump())
        db.add(trial)
        commit(db)
        return trial_dict(trial)

    @app.post("/api/events/batch")
    def batch_events(body: EventBatch, db: Db, authorization: Auth = None):
        trial = authorized_trial(db, body.trial_id, authorization)
        enrollment = db.get(FingerprintSession, trial.session_id)
        acknowledged = []
        for event in body.events:
            if event.trial_id != trial.trial_id:
                raise HTTPException(422, "Event belongs to another trial")
            payload = event.model_dump()
            if event.schema_version == 1:
                payload = {k: v for k, v in payload.items() if k not in V2_EVENT_FIELDS}
            if enrollment:
                session = db.get(StudySession, trial.session_id)
                if event.schema_version != 2 or event.block_id != session.prompt_snapshot[trial.ordinal]["block_id"]:
                    raise HTTPException(422, "Event schema or block does not match session")
            elif event.schema_version != 1:
                raise HTTPException(422, "Legacy sessions require schema 1 events")
            old_id = db.get(RawEvent, event.event_id)
            old_index = db.scalar(select(RawEvent).where(RawEvent.trial_id == trial.trial_id, RawEvent.event_index == event.event_index))
            if old_id or old_index:
                old = old_id or old_index
                if old.payload != payload:
                    raise HTTPException(409, "Raw event conflict; stored data cannot be overwritten")
            else:
                if trial.is_completed:
                    raise HTTPException(409, "Cannot append to a submitted trial")
                db.add(RawEvent(event_id=event.event_id, trial_id=trial.trial_id,
                                event_index=event.event_index, client_timestamp_ms=event.client_timestamp_ms,
                                event_type=event.event_type, payload=payload))
                db.flush()
            acknowledged.append(event.event_id)
        commit(db)
        return {"acked_event_ids": acknowledged}

    @app.post("/api/trials/{trial_id}/submit")
    def submit_trial(trial_id: str, body: TrialSubmit, db: Db, authorization: Auth = None):
        trial = authorized_trial(db, trial_id, authorization)
        if trial.is_completed:
            if (trial.submitted_text, trial.duration_ms, trial.event_count) != (body.submitted_text, body.duration_ms, body.event_count):
                raise HTTPException(409, "Trial was submitted with different data")
            return trial_dict(trial)
        events = [e.payload for e in db.scalars(select(RawEvent).where(RawEvent.trial_id == trial_id).order_by(RawEvent.event_index))]
        if len(events) != body.event_count:
            raise HTTPException(409, "Not all events have arrived")
        if not events or events[-1]["event_type"] != "submit" or events[-1]["client_timestamp_ms"] != body.duration_ms:
            raise HTTPException(409, "Missing or inconsistent submit event")
        if db.get(FingerprintSession, trial.session_id):
            if body.submitted_text == "":
                raise HTTPException(422, "한 글자 이상 입력해주세요.")
            if not any(e["event_type"] == "submit_attempt" and e.get("submit_accepted") for e in events):
                raise HTTPException(409, "Missing accepted submission attempt")
            for before, after in zip(events, events[1:]):
                if before["clock_segment_id"] == after["clock_segment_id"] and after["t_ms"] < before["t_ms"]:
                    raise HTTPException(409, "Session clock moved backwards within segment")
        try:
            replay(events, body.submitted_text)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        trial.submitted_text = body.submitted_text
        trial.duration_ms = body.duration_ms
        trial.event_count = body.event_count
        trial.submitted_at = utc_now()
        trial.is_completed = True
        commit(db)
        return trial_dict(trial)

    @app.post("/api/sessions/{session_id}/survey")
    def post_survey(session_id: str, body: PostSurvey, db: Db, authorization: Auth = None):
        item = authorize(db, session_id, authorization)
        enrollment = db.get(FingerprintSession, session_id)
        if not enrollment:
            raise HTTPException(422, "Fingerprint session required")
        previous = enrollment.details["survey"]["post"]
        if item.ended_at and previous != body.model_dump():
            raise HTTPException(409, "Completed survey cannot be changed")
        enrollment.details = {**enrollment.details, "survey": {**enrollment.details["survey"], "post": body.model_dump()}}
        commit(db)
        return {"saved": True}

    @app.post("/api/sessions/{session_id}/complete")
    def complete_session(session_id: str, db: Db, authorization: Auth = None):
        item = authorize(db, session_id, authorization)
        trials = list(db.scalars(select(Trial).where(Trial.session_id == session_id)))
        if len(trials) != len(item.prompt_snapshot) or any(not t.is_completed for t in trials):
            raise HTTPException(409, "Some trials are incomplete")
        enrollment = db.get(FingerprintSession, session_id)
        if enrollment and not enrollment.details["survey"]["post"]:
            raise HTTPException(409, "마지막 설문을 작성해주세요.")
        if not item.ended_at:
            item.ended_at = utc_now()
            commit(db)
        return session_dict(item)

    @app.get("/api/sessions/{session_id}/export")
    def export_session(session_id: str, db: Db, authorization: Auth = None):
        item = authorize(db, session_id, authorization)
        return export_payload(db, item)

    @app.get("/api/admin/sessions/{session_id}/export")
    def admin_export(session_id: str, db: Db, authorization: Auth = None):
        authorize_admin(app.state.admin_key, authorization)
        item = db.get(StudySession, session_id)
        if not item:
            raise HTTPException(404, "Session not found")
        return export_payload(db, item)

    def export_payload(db, item):
        session_id = item.session_id
        trials = list(db.scalars(select(Trial).where(Trial.session_id == session_id).order_by(Trial.ordinal)))
        events = list(db.scalars(select(RawEvent).join(Trial).where(Trial.session_id == session_id).order_by(Trial.ordinal, RawEvent.event_index)))
        result = {"schema_version": 1, "session": session_dict(item), "trials": [trial_dict(t) for t in trials],
                  "events": [{**e.payload, "server_received_at": e.server_received_at} for e in events]}
        enrollment = db.get(FingerprintSession, session_id)
        if enrollment:
            grouped = {}
            for event in events:
                grouped.setdefault(event.trial_id, []).append(event.payload)
            result.update(schema_version=2, survey=enrollment.details["survey"], sensors=[])
            result["session"].update({k: v for k, v in enrollment.details.items() if k != "survey"})
            result["session"].update(protocol_version="fingerprint-v1", consent_version="fingerprint-v1")
            result["trials"] = [{**trial_dict(t), **trial_summary(t, item.prompt_snapshot[t.ordinal], grouped.get(t.trial_id, []))} for t in trials]
        return result

    dist = Path(os.getenv("FRONTEND_DIST", str(ROOT / "frontend" / "dist")))
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
    return app


app = create_app()
