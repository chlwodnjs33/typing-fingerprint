from copy import deepcopy
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from backend.app.main import create_app


@pytest.fixture
def client(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'test.db'}")
    with TestClient(app) as client:
        yield client


def start(client):
    token = str(uuid4()) + str(uuid4())
    session_id = str(uuid4())
    payload = {"session_id": session_id, "participant_id": "TEST_001", "token": token,
               "label": "Pilot", "prompt_set_id": "PILOT", "condition": "BASELINE",
               "metadata": {"device_type": "iPhone", "device_model": "Test", "keyboard_name": "Default", "keyboard_language": "English", "autocorrect_setting": "off", "predictive_setting": "off", "user_agent": "test", "screen_width": 390, "screen_height": 844, "device_pixel_ratio": 3, "language": "ko", "timezone": "Asia/Seoul", "timezone_offset": -540}}
    response = client.post("/api/sessions", json=payload)
    assert response.status_code == 200, response.text
    headers = {"Authorization": f"Bearer {token}"}
    trial_id = str(uuid4())
    trial = {"trial_id": trial_id, "session_id": session_id, "prompt_id": "PILOT_001", "ordinal": 0}
    assert client.post("/api/trials/start", json=trial, headers=headers).status_code == 200
    return session_id, trial_id, headers, payload


def make_event(trial_id, index, before, after, event_type="input"):
    return {"event_id": str(uuid4()), "trial_id": trial_id, "event_index": index,
            "client_timestamp_ms": index * 100.0, "wall_timestamp_ms": 1700000000000 + index * 100,
            "document_id": "test-document", "time_origin_ms": 1700000000000,
            "event_type": event_type, "text_before": before, "text_after": after,
            "selection_before_start": len(before), "selection_before_end": len(before),
            "selection_after_start": len(after), "selection_after_end": len(after),
            "target_element": "submit" if event_type == "submit" else "typing", "visibility_state": "visible"}


def post_events(client, trial_id, headers, events):
    return client.post("/api/events/batch", json={"trial_id": trial_id, "events": events}, headers=headers)


@pytest.mark.parametrize("history", [["h", "he", "hel", "hell", "hello"], ["hellp", "hell", "hello"], ["helo", "hello"], ["gello", "hello"], ["thsnk"], ["hello", "", "hello"]])
def test_replay_mutation_paths_and_idempotent_submission(client, history):
    sid, tid, headers, _ = start(client)
    events = []
    before = ""
    for i, text in enumerate(history):
        events.append(make_event(tid, i, before, text))
        before = text
    events.append(make_event(tid, len(events), before, before, "submit"))
    for _ in range(2):
        response = post_events(client, tid, headers, events)
        assert response.status_code == 200, response.text
    submit = {"submitted_text": before, "duration_ms": events[-1]["client_timestamp_ms"], "event_count": len(events)}
    for _ in range(2):
        assert client.post(f"/api/trials/{tid}/submit", json=submit, headers=headers).status_code == 200
    exported = client.get(f"/api/sessions/{sid}/export", headers=headers).json()
    assert len(exported["events"]) == len(events)
    assert exported["trials"][0]["submitted_text"] == before
    assert "token" not in exported["session"] and "token_hash" not in exported["session"]


def test_conflicting_retry_rolls_back_entire_batch(client):
    sid, tid, headers, _ = start(client)
    first = make_event(tid, 0, "", "h")
    assert post_events(client, tid, headers, [first]).status_code == 200
    conflicting = deepcopy(first)
    conflicting["text_after"] = "x"
    new = make_event(tid, 1, "h", "he")
    assert post_events(client, tid, headers, [new, conflicting]).status_code == 409
    result = client.get(f"/api/sessions/{sid}/export", headers=headers).json()
    assert len(result["events"]) == 1 and result["events"][0]["text_after"] == "h"


def test_gaps_discontinuity_and_mismatch_rejected(client):
    _, tid, headers, _ = start(client)
    events = [make_event(tid, 0, "", "h"), make_event(tid, 2, "h", "h", "submit")]
    assert post_events(client, tid, headers, events).status_code == 200
    response = client.post(f"/api/trials/{tid}/submit", json={"submitted_text": "h", "duration_ms": 200, "event_count": 2}, headers=headers)
    assert response.status_code == 409 and "gap" in response.text
    assert post_events(client, tid, headers, [make_event(tid, 1, "x", "h")]).status_code == 200
    response = client.post(f"/api/trials/{tid}/submit", json={"submitted_text": "h", "duration_ms": 200, "event_count": 3}, headers=headers)
    assert response.status_code == 409 and "discontinuity" in response.text


def test_access_and_completion_order(client):
    sid, tid, headers, request = start(client)
    assert client.get(f"/api/sessions/{sid}/export").status_code == 403
    assert client.get(f"/api/sessions/{sid}/export", headers={"Authorization": "Bearer wrong"}).status_code == 403
    assert client.post(f"/api/sessions/{sid}/complete", json={}, headers=headers).status_code == 409
    assert client.post("/api/sessions", json=request).status_code == 200
    request["metadata"]["autocorrect_setting"] = "on"
    assert client.post("/api/sessions", json=request).status_code == 409
    assert client.post("/api/trials/start", json={"trial_id": str(uuid4()), "session_id": sid, "prompt_id": "PILOT_002", "ordinal": 1}, headers=headers).status_code == 409


def test_cross_trial_and_invalid_selection_rejected(client):
    _, tid, headers, _ = start(client)
    event = make_event(str(uuid4()), 0, "", "h")
    assert post_events(client, tid, headers, [event]).status_code == 422
    event["trial_id"] = tid
    event["selection_after_end"] = 4
    assert post_events(client, tid, headers, [event]).status_code == 422


def test_completed_session_and_closed_trial(client):
    sid, tid, headers, _ = start(client)
    for ordinal in range(3):
        if ordinal:
            tid = str(uuid4())
            assert client.post("/api/trials/start", json={"trial_id": tid, "session_id": sid, "prompt_id": f"PILOT_{ordinal+1:03}", "ordinal": ordinal}, headers=headers).status_code == 200
        events = [make_event(tid, 0, "", "thsnk"), make_event(tid, 1, "thsnk", "thsnk", "submit")]
        assert post_events(client, tid, headers, events).status_code == 200
        assert client.post(f"/api/trials/{tid}/submit", json={"submitted_text": "thsnk", "duration_ms": 100, "event_count": 2}, headers=headers).status_code == 200
        assert post_events(client, tid, headers, events).status_code == 200
        assert post_events(client, tid, headers, [make_event(tid, 2, "thsnk", "thank")]).status_code == 409
    assert client.post(f"/api/sessions/{sid}/complete", json={}, headers=headers).status_code == 200
    assert client.post(f"/api/sessions/{sid}/complete", json={}, headers=headers).status_code == 200
