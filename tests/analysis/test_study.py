import math
import sys
from pathlib import Path

import pytest

pytest.importorskip("sklearn")
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "analysis"))

from keystroke import records_from_export  # noqa: E402
from milestone import error_episodes, milestone_features  # noqa: E402
from study import make_splits, prepare, run  # noqa: E402
from synthetic import generate  # noqa: E402

PROMPT = "I usually drink coffee before class."


def trial(prompt, texts, start=0, step=100):
    """texts: successive input-box contents; times given as (t, text) or spaced by step."""
    events, before = [], ""
    for i, item in enumerate(texts):
        t, text = item if isinstance(item, tuple) else (start + i * step, item)
        events.append({"event_index": i, "event_type": "input", "client_timestamp_ms": t, "text_before": before,
                       "text_after": text, "key": None, "clock_segment_id": "doc", "trial_id": "t"})
        before = text
    data = {"schema_version": 2, "session": {"session_id": "s", "participant_id": "P1", "day_index": 1,
            "device_role": "own", "device_id": "OWN-P1", "prompts": [{"prompt_id": "p", "sentence": prompt, "set_type": "common"}]},
            "trials": [{"trial_id": "t", "ordinal": 0, "prompt_id": "p", "submitted_text": before, "is_completed": True}],
            "events": events}
    return records_from_export(data)[0]


def test_milestone_slide_example_error_episode():
    # Slide 6: "I usa" (0 ms) -> "I usall" (906) -> first delete "I usal" (1319) -> back to "I us" (1853)
    # The prompt is cut to what was typed, so the unfinished rest is not a left-in error.
    record = trial("I usu", [(-300, "I"), (-200, "I "), (-150, "I u"), (-100, "I us"), (0, "I usa"), (500, "I usal"),
                            (906, "I usall"), (1319, "I usal"), (1600, "I usa"), (1853, "I us"), (2100, "I usu")])
    episodes, inserts = error_episodes(record)
    assert len(episodes) == 1 and inserts == 8
    f = milestone_features([record])
    assert f["x9_error_to_delete_ms"] == 1319 and f["x10_extra_before_delete"] == 2
    assert f["x11_error_to_recovery_ms"] == 1853 and f["x12_immediate_delete"] == 0
    assert f["x5_errors_per_100"] == pytest.approx(100 / 8)


def test_single_backspace_is_both_first_delete_and_recovery():
    f = milestone_features([trial("abc", [(0, "a"), (100, "ab"), (200, "abx"), (500, "ab"), (700, "abc")])])
    assert f["x9_error_to_delete_ms"] == 300 and f["x11_error_to_recovery_ms"] == 300
    assert f["x10_extra_before_delete"] == 0 and f["x12_immediate_delete"] == 1


def test_uncorrected_error_counts_but_has_no_timing_and_correct_deletes_are_not_errors():
    f = milestone_features([trial("abc", ["a", "ab", "abx"])])
    assert f["x5_errors_per_100"] == pytest.approx(100 / 3) and math.isnan(f["x11_error_to_recovery_ms"])
    g = milestone_features([trial("abc", ["a", "ab", "a", "ab", "abc"])])
    assert g["x5_errors_per_100"] == 0 and g["x6_delete_ratio"] == pytest.approx(1 / 5)
    assert math.isnan(g["x9_error_to_delete_ms"])


def test_left_in_typo_does_not_swallow_a_later_fixed_typo():
    # "b" -> "x" is never fixed; later "dq" -> "d" -> "def" is a separate typo fixed at once.
    texts = ["a", "ax", "axc", "axc ", "axc d", (900, "axc dq"), (1300, "axc d"), (1400, "axc de"), (1500, "axc def")]
    f = milestone_features([trial("abc def", texts)])
    assert f["x5_errors_per_100"] == pytest.approx(100 * 2 / 8)  # 1 timed + 1 left in, 8 insertions
    assert f["x9_error_to_delete_ms"] == 400 and f["x10_extra_before_delete"] == 0 and f["x12_immediate_delete"] == 1


def test_lowercase_start_is_not_an_open_episode():
    texts = ["i", "i ", "i u", "i ux", "i u", "i us"]
    episodes, _ = error_episodes(trial("I us", texts))
    assert len(episodes) == 1 and episodes[0].first_delete is not None and episodes[0].recovery is not None
    assert milestone_features([trial("I us", texts)])["x5_errors_per_100"] == pytest.approx(100 / 5)


def records(separability, n=8, days=(1, 2, 3)):
    return [r for data in generate(n, separability, seed=5, days=days) for r in records_from_export(data)]


def test_bundles_use_unseen_rotating_sentences_and_never_share_sessions():
    splits, notes = make_splits(records(1.0, n=4))
    assert [s.name for s in splits] == ["same_day", "dev"] and any("--final" in n for n in notes)
    prep = prepare(splits[1], per_session=10)
    assert len(prep.test) == 4 * 2  # 12 rotating sentences -> two disjoint 5-sentence bundles per person
    assert all(len(b.trials) == 5 and {t.block for t in b.trials} == {"rotating"} for b in prep.test)
    assert {b.session_id for b in prep.train}.isdisjoint({b.session_id for b in prep.test})
    assert {b.day for b in prep.train} == {1} and {b.day for b in prep.test} == {2}
    same_day = prepare(splits[0], per_session=10)
    assert all({t.block for t in b.trials} == {"common"} for b in same_day.train)


def test_no_signal_stays_near_chance_and_signal_is_found():
    kwargs = dict(sets=("C",), families=("logreg",), per_session=20, n_boot=0)
    none = run(records(0.0, days=(1, 2)), **kwargs)["reports"][1]["table"]["C"]["logreg"]["top1"]
    strong = run(records(1.0, days=(1, 2)), **kwargs)["reports"][1]["table"]["C"]["logreg"]["top1"]
    chance = 1 / 8
    assert none < 2.5 * chance and strong > 3 * chance


def test_final_uses_day2_choices_only():
    result = run(records(1.0, n=4), final=True, sets=("A", "C"), families=("logreg", "rf"), per_session=10, n_boot=100)
    by_name = {r["split"]: r for r in result["reports"]}
    assert set(by_name) == {"same_day", "dev", "cross_day", "cross_day_d1"}
    dev = by_name["dev"]
    for name in ("cross_day", "cross_day_d1"):
        final = by_name[name]
        assert final["selected_family"] == dev["selected_family"]
        for s in ("A", "C"):
            for f in ("logreg", "rf"):
                assert final["table"][s][f]["params"] == dev["table"][s][f]["params"]
    main = [c for c in by_name["cross_day"]["comparisons"] if c["a"] == "C" and c["b"] == "A" and c["selected"]]
    assert len(main) == 1 and main[0]["ci"][0] <= main[0]["diff"] <= main[0]["ci"][1]


def test_day3_needs_day2_selection():
    result = run(records(1.0, n=3, days=(1, 3)), final=True, sets=("C",), families=("logreg",), per_session=5, n_boot=0)
    assert [r["split"] for r in result["reports"]] == ["same_day"]
    assert any("dev" in n for n in result["notes"])


def test_screening_drops_non_phone_and_junk_sessions():
    from keystroke import TrialRecord
    from study import screen_sessions

    def session(pid, typed, user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)"):
        prompt = "The small green book is on the table."
        return [TrialRecord(pid, f"s-{pid}", 1, "own", "OWN", i, f"p{i}", "common", prompt, typed(i), True,
                            [], None, user_agent=user_agent) for i in range(24)]

    good = session("A", lambda i: "The samll green book is on the table")    # real typos stay
    junk = session("B", lambda i: "The small green book is on the table." if i < 5 else "d")
    laptop = session("C", lambda i: "The small green book is on the table.",
                     user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0")
    few_bad = session("D", lambda i: "d" if i < 2 else "The small green book is on the table.")
    kept, notes = screen_sessions([good, junk, laptop, few_bad])
    assert [s[0].participant for s in kept] == ["A", "D"]
    assert len(kept[0]) == 24 and len(kept[1]) == 22
    assert any("B" in n and "5/24" in n for n in notes)
    assert any("C" in n and "휴대폰" in n for n in notes)


def test_page_results_curves_and_synthetic_never_published(tmp_path):
    from page_results import build, write

    result = run(records(1.0, n=4), final=True, sets=("A", "C"), families=("logreg",), per_session=10, n_boot=50)
    page = build(result, synthetic=True)
    assert page["status"] == "synthetic" and page["split"] == "cross_day"
    full = page["curves"]["people"][-1]  # choosing among everyone = the main result
    assert full["people"] == 4 and full["top1"] == pytest.approx(page["sets"]["C"]["top1"], abs=1e-4)
    assert [p["sentences"] for p in page["curves"]["sentences"]["C"]] == [1, 3, 5, 10]
    assert len(page["confusion"]["matrix"]) == 4 and len(page["importance"]["features"]) == 12
    fm = page["feature_map"]
    assert fm["n_people"] == 4 and sorted({p[2] for p in fm["points"]}) == [1, 2, 3, 4]
    assert all(len(p) == 4 for p in fm["points"]) and len(fm["explained"]) == 2
    assert write(page, tmp_path).name == "results-synthetic.js"
    assert write({**page, "status": "final"}, tmp_path).name == "results.js"
