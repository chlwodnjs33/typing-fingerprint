import sys
from pathlib import Path

import pytest

pytest.importorskip("sklearn")
import numpy as np  # noqa: E402
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "analysis"))

from evaluate import equal_error_rate, evaluate_split, make_splits  # noqa: E402
from keystroke import keystrokes_from_events, records_from_export, sample_features  # noqa: E402
from synthetic import generate  # noqa: E402


def typed(steps):
    """steps: (event_type, t, before, after, key)."""
    return [{"event_index": i, "event_type": kind, "client_timestamp_ms": t, "text_before": before,
             "text_after": after, "key": key, "clock_segment_id": "doc"} for i, (kind, t, before, after, key) in enumerate(steps)]


def test_correction_and_shift_are_reconstructed_from_text_changes():
    events = typed([("focus", 0, "", "", None), ("keydown", 900, "", "", "Shift"), ("input", 1080, "", "H", None),
                    ("input", 1300, "H", "Hi", None), ("input", 1500, "Hi", "Hip", None),
                    ("input", 2000, "Hip", "Hi", None), ("input", 2200, "Hi", "Hi!", None), ("submit", 2300, "Hi!", "Hi!", None)])
    strokes, start = keystrokes_from_events(events)
    assert [s.kind for s in strokes] == ["char", "char", "char", "delete", "char"]
    assert [s.char for s in strokes if s.kind == "char"] == ["H", "i", "p", "!"]
    assert strokes[0].shift_ms == 180 and start == 1080


def test_android_composition_updates_count_as_single_characters():
    events = typed([("input", 0, "", "h", None), ("input", 150, "h", "he", None), ("input", 300, "he", "hel", None),
                    ("input", 480, "hel", "hell", None), ("input", 700, "hell", "hello", None)])
    strokes, _ = keystrokes_from_events(events)
    assert "".join(s.char for s in strokes) == "hello"


def test_intervals_never_cross_clock_segments_and_hold_time_is_not_a_feature():
    events = typed([("input", 0, "", "a", None), ("input", 200, "a", "ab", None)])
    events += [{**typed([("input", 90000, "ab", "abc", None)])[0], "event_index": 2, "clock_segment_id": "reload"}]
    strokes, _ = keystrokes_from_events(events)
    data = {"schema_version": 2, "session": {"session_id": "s", "participant_id": "P1", "day_index": 1,
            "device_role": "own", "device_id": "OWN-P1", "prompts": [{"prompt_id": "p", "sentence": "abc", "set_type": "common"}]},
            "trials": [{"trial_id": "t", "ordinal": 0, "prompt_id": "p", "submitted_text": "abc", "is_completed": True}],
            "events": [{**e, "trial_id": "t"} for e in events]}
    features = sample_features(records_from_export(data), ["ab", "bc"])
    assert features["iki_median_ms"] == 200 and features["dg_bc_ms"] != features["dg_bc_ms"]  # NaN
    assert not any("hold" in name or "viewport" in name for name in features)


def test_equal_error_rate_bounds():
    assert equal_error_rate([0.9, 0.8], [0.1, 0.2]) == 0
    assert equal_error_rate([0.5, 0.5], [0.5, 0.5]) == 0.5


def synthetic_records(separability, n=10):
    return [r for data in generate(n, separability, seed=3) for r in records_from_export(data)]


def run(separability, model="logreg", k=6):
    splits, _ = make_splits(synthetic_records(separability), "cross_day", final=True)
    report = evaluate_split(splits[0], ks=(k,), models=(model,), bootstrap=200)
    return report, report["results"][0]


def test_practice_excluded_and_days_split_without_overlap():
    report, _ = run(1.0)
    assert report["n_users"] == 10 and report["n_train_sentences"] == 10 * 2 * 24 and report["n_test_sentences"] == 10 * 24


def test_signal_is_detected_and_no_signal_stays_near_chance():
    _, strong = run(1.0)
    _, none = run(0.0)
    assert strong["top1"] > 0.8
    assert none["top1"] < 0.35 and none["eer"] > 0.3


def test_final_day3_protocols_need_explicit_flag_and_dev_uses_day1_to_day2():
    records = synthetic_records(1.0, n=3)
    splits, notes = make_splits(records)
    assert [s.name for s in splits] == ["within_session", "dev"] and any("--final" in n for n in notes)
    dev = splits[1]
    assert {r.day for r in dev.train} == {1} and {r.day for r in dev.test} == {2}
    final, _ = make_splits(records, final=True)
    assert [s.name for s in final] == ["within_session", "dev", "cross_day", "cross_device"]
    assert {r.day for r in final[2].train} == {1, 2} and {r.device_role for r in final[3].test} == {"other"}


def test_fixed_text_alignment_keeps_matched_positions_only():
    events = typed([("input", 100, "", "a", None), ("input", 300, "a", "ab", None), ("input", 700, "ab", "abd", None)])
    data = {"schema_version": 2, "session": {"session_id": "s", "participant_id": "P1", "day_index": 1,
            "device_role": "own", "device_id": "OWN-P1", "prompts": [{"prompt_id": "p", "sentence": "abcd", "set_type": "common"}]},
            "trials": [{"trial_id": "t", "ordinal": 0, "prompt_id": "p", "submitted_text": "abd", "is_completed": True}],
            "events": [{**e, "trial_id": "t"} for e in events]}
    from keystroke import aligned_intervals
    v = aligned_intervals(records_from_export(data)[0])
    assert v[0] == pytest.approx(np.log(200)) and np.isnan(v[1]) and np.isnan(v[2])  # 'c' was never typed


def test_relative_features_are_added():
    report, _ = run(1.0)
    assert report["n_features"] > 51
    features = sample_features(synthetic_records(1.0, n=1)[5:6], ["th"])
    assert features["rel_dg_th"] == pytest.approx(features["dg_th_ms"] / features["iki_median_ms"])


def test_fixed_text_scores_only_common_sentences_and_detects_signal():
    report, result = run(1.0, model="fixed_text", k=12)
    assert result["decisions"] == 10  # one common block per test session; rotating blocks are not scored
    assert result["top1"] > 0.8
    _, none = run(0.0, model="fixed_text", k=12)
    assert none["top1"] < 0.4


def test_bootstrap_interval_contains_point_estimate():
    _, result = run(1.0, model="manhattan", k=1)
    low, high = result["top1_ci"]
    assert low <= result["top1"] <= high and result["eer_ci"][0] <= result["eer"] <= result["eer_ci"][1]
