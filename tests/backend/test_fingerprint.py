from copy import deepcopy
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.app.models import StudySession, FingerprintParticipant, PublicRegistration
from test_api import make_event, post_events


@pytest.fixture
def study(tmp_path, monkeypatch):
    monkeypatch.setenv("TYPING_ADMIN_KEY", "test-admin-key-only")
    monkeypatch.setenv("TYPING_INVITE_KEY", "test-invite-signing-key-only")
    app = create_app(f"sqlite:///{tmp_path / 'fingerprint.db'}")
    with TestClient(app) as client:
        yield client


ADMIN = {"Authorization": "Bearer test-admin-key-only"}


def request_for(client, participant="P001"):
    issued = client.post("/api/admin/participants", json={"participant_id": participant}, headers=ADMIN)
    assert issued.status_code == 200, issued.text
    config = client.get("/api/study").json()
    return {"session_id": str(uuid4()), "participant_id": participant, "token": str(uuid4()) + str(uuid4()),
            "access_code": issued.json()["access_code"], "label": "Day 1", "prompt_set_id": "FINGERPRINT", "condition": "BASELINE",
            "metadata": {"device_type": "iPhone", "device_model": "Test", "keyboard_name": "Default", "keyboard_language": "English",
                         "autocorrect_setting": "off", "predictive_setting": "off", "user_agent": "test", "screen_width": 390,
                         "screen_height": 844, "device_pixel_ratio": 3, "language": "ko", "timezone": "Asia/Seoul", "timezone_offset": -540,
                         "protocol_version": "fingerprint-v1", "consent_version": "fingerprint-v1",
                         "fingerprint": {"day_index": 1, "device_role": "own", "device_id": f"OWN-{participant}", "is_lab_device": False,
                                         "experimenter_id": "TEAM01", "session_t0_wall_ms": 1793500000000, "fatigue": 2, "handedness": "right",
                                         "usual_typing_method": "two_thumbs", "usual_phone": "iPhone", "english_frequency": "sometimes",
                                         "consent_deletion_date": config["deletion_date"], "consent_contact": config["contact"]}}}


def create(client, body):
    response = client.post("/api/sessions", json=body)
    assert response.status_code == 200, response.text
    return response.json(), {"Authorization": f"Bearer {body['token']}"}


def test_auth_idempotency_assignment_and_export(study):
    assert study.get("/api/admin/overview").status_code == 403
    assert study.post("/api/admin/participants", json={"participant_id": "P001"}).status_code == 403
    body = request_for(study)
    wrong = deepcopy(body); wrong["access_code"] = "wrong"
    assert study.post("/api/sessions", json=wrong).status_code == 403
    result, headers = create(study, body)
    assert len(result["prompts"]) == 26
    assert [p["set_type"] for p in result["prompts"]] == ["practice"] * 2 + ["common"] * 12 + ["rotating"] * 12
    assert result["prompts"][-1]["set_id"] == "FP_R1"
    assert study.post("/api/sessions", json=body).status_code == 200
    duplicate = {**body, "session_id": str(uuid4())}
    assert study.post("/api/sessions", json=duplicate).status_code == 409
    exported = study.get(f"/api/sessions/{body['session_id']}/export", headers=headers).json()
    assert exported["schema_version"] == 2
    assert exported["session"]["input_config"]["autocorrect"] == "off"
    assert "access_code" not in str(exported) and "token" not in exported["session"]
    second, _ = create(study, request_for(study, "P002"))
    assert second["prompts"][-1]["set_id"] == "FP_R2"


def test_previous_day_gap_and_paired_device_assignment(study):
    body = request_for(study)
    create(study, body)
    next_body = deepcopy(body)
    next_body["session_id"] = str(uuid4())
    next_body["metadata"]["fingerprint"]["day_index"] = 2
    assert study.post("/api/sessions", json=next_body).status_code == 409
    # Test clock manipulation is isolated to this test database, never research data.
    with study.app.state.session_factory.begin() as db:
        session = db.get(StudySession, body["session_id"])
        session.ended_at = datetime.now(timezone.utc).isoformat()
    assert study.post("/api/sessions", json=next_body).status_code == 409
    with study.app.state.session_factory.begin() as db:
        db.get(StudySession, body["session_id"]).started_at = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    day2, _ = create(study, next_body)
    assert day2["prompts"][-1]["set_id"] == "FP_R2"
    with study.app.state.session_factory.begin() as db:
        session = db.get(StudySession, next_body["session_id"])
        session.started_at = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
        session.ended_at = datetime.now(timezone.utc).isoformat()
    day3 = deepcopy(next_body); day3["session_id"] = str(uuid4()); day3["metadata"]["fingerprint"]["day_index"] = 3
    other = deepcopy(day3); other["session_id"] = str(uuid4()); other["metadata"]["fingerprint"].update(device_role="other", device_id="LAB-01", is_lab_device=True)
    other_result, _ = create(study, other)  # Other phone may go first on the same day.
    own_result, _ = create(study, day3)
    assert own_result["prompts"] == other_result["prompts"]
    assert own_result["prompts"][-1]["set_id"] == "FP_R3"


def v2_event(tid, index, before, after, kind, block="practice"):
    return {**make_event(tid, index, before, after, kind), "schema_version": 2, "t_ms": 5000 + index * 100,
            "clock_segment_id": "document-1", "block_id": block, "viewport_height": 844,
            "submit_accepted": True if kind == "submit_attempt" else None}


def test_v2_quality_wrong_text_empty_and_survey_gate(study):
    body = request_for(study); result, headers = create(study, body); sid = body["session_id"]
    for ordinal, prompt in enumerate(result["prompts"]):
        tid = str(uuid4())
        assert study.post("/api/trials/start", json={"trial_id": tid, "session_id": sid, "prompt_id": prompt["prompt_id"], "ordinal": ordinal}, headers=headers).status_code == 200
        block = prompt["block_id"]
        events = [v2_event(tid, 0, "", "", "trial_start", block), v2_event(tid, 1, "", "typo", "input", block),
                  v2_event(tid, 2, "typo", "typo", "paste_blocked", block), v2_event(tid, 3, "typo", "typo", "submit_attempt", block),
                  v2_event(tid, 4, "typo", "typo", "submit", block)]
        if ordinal == 0:
            invalid = deepcopy(events[0]); invalid["block_id"] = "wrong"
            assert post_events(study, tid, headers, [invalid]).status_code == 422
            events[2]["visibility_state"] = "hidden"
        assert post_events(study, tid, headers, events).status_code == 200
        assert study.post(f"/api/trials/{tid}/submit", json={"submitted_text": "", "duration_ms": 400, "event_count": 5}, headers=headers).status_code == 422
        assert study.post(f"/api/trials/{tid}/submit", json={"submitted_text": "typo", "duration_ms": 400, "event_count": 5}, headers=headers).status_code == 200
    assert study.post(f"/api/sessions/{sid}/complete", json={}, headers=headers).status_code == 409
    assert study.post(f"/api/sessions/{sid}/survey", json={"actual_typing_method": "two_thumbs"}, headers=headers).status_code == 200
    assert study.post(f"/api/sessions/{sid}/complete", json={}, headers=headers).status_code == 200
    exported = study.get(f"/api/admin/sessions/{sid}/export", headers=ADMIN).json()
    trial = exported["trials"][0]
    assert trial["quality_flags"] == ["hidden_during_trial", "paste_attempt"]
    assert trial["submit_attempts"] == 1 and trial["matches_prompt"] is False and trial["excluded_from_analysis"]
    assert exported["survey"]["post"]["actual_typing_method"] == "two_thumbs"
    assert study.post(f"/api/sessions/{sid}/survey", json={"actual_typing_method": "index"}, headers=headers).status_code == 409


def get_invite(client, participant="P001", **assignment):
    response = client.post("/api/admin/invites", json={"participant_id": participant, **assignment}, headers=ADMIN)
    assert response.status_code == 200, response.text
    return response.json()["invite_token"]


def test_personal_link_auth_assignment_waiting_and_profile_reuse(study):
    body = request_for(study)
    assert study.post("/api/admin/invites", json={"participant_id": "P001"}).status_code == 403
    invite = get_invite(study)
    # Recreating a link does not replace a participant or require their old code.
    assert get_invite(study) == invite
    assert study.post("/api/join", json={"invite_token": invite + "x"}).status_code == 403
    assert study.post("/api/join", json={"invite_token": invite.split('.')[0] + '.한글'}).status_code == 403
    plan = study.post("/api/join", json={"invite_token": invite}).json()
    assert plan["status"] == "ready" and plan["day_index"] == 1 and plan["profile"] is None
    del body["access_code"]
    body["invite_token"] = invite
    tampered = deepcopy(body); tampered["metadata"]["fingerprint"]["day_index"] = 3
    assert study.post("/api/sessions", json=tampered).status_code == 422
    wrong_person = deepcopy(body); wrong_person["participant_id"] = "P002"
    assert study.post("/api/sessions", json=wrong_person).status_code == 403
    create(study, body)
    assert study.post("/api/join", json={"invite_token": invite}).json()["status"] == "in_progress"
    with study.app.state.session_factory.begin() as db:
        db.get(StudySession, body["session_id"]).ended_at = datetime.now(timezone.utc).isoformat()
    waiting = study.post("/api/join", json={"invite_token": invite}).json()
    assert waiting["status"] == "waiting" and waiting["day_index"] == 2 and waiting["available_at"]
    with study.app.state.session_factory.begin() as db:
        db.get(StudySession, body["session_id"]).started_at = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    returning = study.post("/api/join", json={"invite_token": invite}).json()
    assert returning["status"] == "ready" and returning["day_index"] == 2
    assert returning["profile"]["device_model"] == "Test"
    assert returning["baseline"]["handedness"] == "right"
    other = get_invite(study, device_role="other", device_id="LAB-01", is_lab_device=True, experimenter_id="E02")
    other_plan = study.post("/api/join", json={"invite_token": other}).json()
    assert other_plan["day_index"] == 3 and other_plan["status"] == "waiting"
    assert other_plan["profile"] is None and other_plan["baseline"] is not None
    assert "token" not in str(returning["profile"]) and "access_code" not in str(returning)


def test_other_phone_link_and_completion_are_server_assigned(study):
    body = request_for(study)
    invite = get_invite(study)
    body.pop("access_code"); body["invite_token"] = invite
    for day in (1, 2, 3):
        body["session_id"] = str(uuid4()); body["metadata"]["fingerprint"]["day_index"] = day
        create(study, body)
        with study.app.state.session_factory.begin() as db:
            session = db.get(StudySession, body["session_id"])
            session.ended_at = datetime.now(timezone.utc).isoformat()
            session.started_at = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    assert study.post("/api/join", json={"invite_token": invite}).json()["status"] == "complete"
    other = get_invite(study, device_role="other", device_id="LAB-01", is_lab_device=True)
    plan = study.post("/api/join", json={"invite_token": other}).json()
    assert plan["status"] == "ready" and plan["day_index"] == 3
    wrong = deepcopy(body); wrong["session_id"] = str(uuid4()); wrong["invite_token"] = other
    assert study.post("/api/sessions", json=wrong).status_code == 422
    wrong["metadata"]["fingerprint"].update(device_role="other", device_id="LAB-01", is_lab_device=True)
    result, _ = create(study, wrong)
    assert len(result["prompts"]) == 26


def registration_request(client):
    config = client.get('/api/study').json()
    return {"registration_id": str(uuid4()), "token": str(uuid4()) + str(uuid4()), "consent_version": "fingerprint-v1",
            "consent_deletion_date": config["deletion_date"], "consent_contact": config["contact"]}


def test_public_registration_needs_no_code_and_retries_keep_the_same_person(study):
    body = request_for(study)  # An existing, manually issued person is preserved.
    payload = registration_request(study)
    response = study.post('/api/register', json=payload)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result['plan']['participant_id'] == 'P002'
    assert result['plan']['day_index'] == 1 and result['plan']['status'] == 'ready'
    assert study.post('/api/register', json=payload).json() == result
    wrong = {**payload, 'token': str(uuid4()) + str(uuid4())}
    assert study.post('/api/register', json=wrong).status_code == 403
    body['participant_id'] = 'P002'; body.pop('access_code'); body['invite_token'] = result['invite_token']
    body['metadata']['fingerprint']['device_id'] = 'OWN-P002'
    session, headers = create(study, body)
    exported = study.get(f"/api/sessions/{session['session_id']}/export", headers=headers).json()
    assert exported['session']['entry_flow'] == 'public_registration'
    assert study.post('/api/register', json=payload).json()['plan']['status'] == 'in_progress'


def test_public_registration_checks_consent_and_is_not_limited_to_30_people(study):
    payload = registration_request(study)
    stale = {**payload, 'consent_contact': 'Outdated consent'}
    assert study.post('/api/register', json=stale).status_code == 409
    with study.app.state.session_factory.begin() as db:
        assert db.get(PublicRegistration, payload['registration_id']) is None
        for number in range(1, 31):
            db.add(FingerprintParticipant(participant_id=f'P{number:03}', access_hash='unusable-test-hash'))
    result = study.post('/api/register', json=payload)
    assert result.status_code == 200, result.text
    assert result.json()['plan']['participant_id'] == 'P031'
    assert study.post('/api/join', json={'invite_token': result.json()['invite_token']}).status_code == 200


def test_concurrent_public_registrations_allocate_distinct_people(study):
    from concurrent.futures import ThreadPoolExecutor
    requests = [registration_request(study) for _ in range(4)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        responses = list(pool.map(lambda body: study.post('/api/register', json=body), requests))
    assert all(response.status_code == 200 for response in responses), [r.text for r in responses]
    participants = [r.json()['plan']['participant_id'] for r in responses]
    assert len(set(participants)) == 4
