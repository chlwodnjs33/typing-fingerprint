"""Reconstruct keystrokes from raw typing events and compute per-sample features.

Signals used (details: docs/analysis.md):
- inter-keystroke intervals from `input` events (fired on both iOS and Android)
- digraph latencies, word-boundary pauses, Shift -> capital latency
- correction behaviour (delete rate, bursts, latencies) and autocorrect/prediction use

Deliberately NOT used:
- hold time: iOS Safari fires keydown/keyup together on touch release (~15 ms apart,
  nearly constant), so it carries no personal signal.
- viewport / device fields: they identify the phone, not the person.

The raw database and exports are only read, never modified.
"""
from __future__ import annotations

import json
import re
import sqlite3
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np

MAX_INTERVAL_MS = 3000.0  # longer gaps are pauses/interruptions, not typing rhythm
PAUSE_MS = 1000.0
ANALYSIS_BLOCKS = ("common", "rotating", "legacy")  # practice is excluded by protocol


@dataclass
class Keystroke:
    t: float                 # client_timestamp_ms of the input event
    kind: str                # char | delete | replace | other
    char: str | None         # inserted character for kind == "char"
    segment: str             # clock segment; intervals never cross segments
    shift_ms: float | None = None


@dataclass
class TrialRecord:
    participant: str
    session_id: str
    day: int
    device_role: str         # own | other
    device_id: str
    ordinal: int
    prompt_id: str
    block: str               # practice | common | rotating | legacy
    prompt: str
    submitted: str | None
    completed: bool
    keystrokes: list[Keystroke]
    start_latency_ms: float | None
    # (time, segment) of the keystroke that produced each character of the final text;
    # None where the character did not come from an observed single-key input.
    final_times: list[tuple[float, str] | None] = None
    # Every text-changing `input` event as (time, segment, text_before, text_after);
    # used to locate error episodes against the prompt (analysis/milestone.py).
    edits: list[tuple[float, str, str, str]] = None
    # Browser user agent from the session metadata ("" when unknown); used to keep phone sessions only.
    user_agent: str = ""


# ---------------------------------------------------------------- reconstruction

def text_edits(events: list[dict]) -> list[tuple[float, str, str, str]]:
    out = []
    for e in sorted(events, key=lambda item: item["event_index"]):
        before, after = e.get("text_before"), e.get("text_after")
        if e["event_type"] == "input" and after is not None and before is not None and before != after:
            out.append((e["client_timestamp_ms"], e.get("clock_segment_id") or e.get("document_id") or "", before, after))
    return out


def _diff(before: str, after: str) -> tuple[int, str, str]:
    """Return (position, deleted, inserted) between two text snapshots."""
    limit = min(len(before), len(after))
    p = 0
    while p < limit and before[p] == after[p]:
        p += 1
    s = 0
    while s < limit - p and before[len(before) - 1 - s] == after[len(after) - 1 - s]:
        s += 1
    return p, before[p:len(before) - s], after[p:len(after) - s]


def keystrokes_from_events(events: list[dict]) -> tuple[list[Keystroke], float | None]:
    """Keystrokes from text changes of `input` events, plus the start latency."""
    strokes, start, _ = reconstruct(events)
    return strokes, start


def reconstruct(events: list[dict]):
    """Keystrokes, start latency and per-character typing times of the final text.

    Text diffs (not inputType/keydown) are used so that iOS keystrokes, Android
    composition updates and autocorrect replacements are all handled the same way.
    """
    strokes: list[Keystroke] = []
    shift_t = None
    ready_t = None
    buffer: list[tuple[float, str] | None] = []
    for e in sorted(events, key=lambda item: item["event_index"]):
        kind = e["event_type"]
        t = e["client_timestamp_ms"]
        if kind == "keydown" and e.get("key") == "Shift":
            shift_t = t
            continue
        if not strokes and kind in ("focus", "pointerdown", "touchstart"):
            ready_t = t
        if e.get("text_after") is None:
            continue
        position, deleted, inserted = _diff(e["text_before"], e["text_after"])
        segment = e.get("clock_segment_id") or e.get("document_id") or ""
        if deleted or inserted:
            # Only a single typed character gets a time; replacements/reconciles do not.
            stamp = (t, segment) if kind == "input" and len(inserted) == 1 and not deleted else None
            buffer[position:position + len(deleted)] = [stamp] * len(inserted)
            if len(buffer) != len(e["text_after"]):
                buffer = [None] * len(e["text_after"])
        if kind != "input" or not (deleted or inserted):
            continue
        if len(inserted) == 1 and not deleted:
            shift = t - shift_t if shift_t is not None and inserted.isupper() and 0 <= t - shift_t <= MAX_INTERVAL_MS else None
            strokes.append(Keystroke(t, "char", inserted, segment, shift))
        elif deleted and not inserted:
            strokes.append(Keystroke(t, "delete", None, segment))
        elif deleted and inserted:
            strokes.append(Keystroke(t, "replace", None, segment))
        else:
            strokes.append(Keystroke(t, "other", None, segment))
        shift_t = None
    start = strokes[0].t - ready_t if strokes and ready_t is not None and strokes[0].t >= ready_t else None
    return strokes, start, buffer


def intervals(strokes: list[Keystroke]) -> list[tuple[Keystroke, Keystroke, float]]:
    """Consecutive keystroke pairs within the same clock segment."""
    return [(a, b, b.t - a.t) for a, b in zip(strokes, strokes[1:]) if a.segment == b.segment]


# ---------------------------------------------------------------- loading

def _day_from_label(label: str) -> int:
    match = re.search(r"Day\s*(\d)", label or "")
    return int(match.group(1)) if match else 1


def _records(participant, session_id, day, role, device_id, prompts, trials, events_by_trial,
             include_incomplete, user_agent="") -> list[TrialRecord]:
    by_id = {p["prompt_id"]: p for p in prompts}
    out = []
    for trial in trials:
        completed = bool(trial["is_completed"])
        if not completed and not include_incomplete:
            continue
        prompt = by_id.get(trial["prompt_id"], {})
        events = events_by_trial.get(trial["trial_id"], [])
        strokes, start, final_times = reconstruct(events)
        out.append(TrialRecord(participant, session_id, day, role, device_id, trial["ordinal"],
                               trial["prompt_id"], prompt.get("set_type") or "legacy",
                               prompt.get("sentence", ""), trial.get("submitted_text"), completed,
                               strokes, start, final_times, text_edits(events), user_agent))
    return out


def records_from_export(data: dict, include_legacy: bool = False,
                        include_incomplete: bool = False) -> list[TrialRecord]:
    """Parse one session export (schema v1 or v2, browser or CLI)."""
    session = data["session"]
    if data.get("schema_version") != 2 and not include_legacy:
        return []
    grouped: dict[str, list[dict]] = {}
    for event in data["events"]:
        grouped.setdefault(event["trial_id"], []).append(event)
    return _records(session["participant_id"], session["session_id"],
                    session.get("day_index") or _day_from_label(session.get("label", "")),
                    session.get("device_role", "own"), session.get("device_id", "legacy"),
                    session["prompts"], data["trials"], grouped, include_incomplete,
                    (session.get("metadata") or {}).get("user_agent", ""))


def load_exports(directory: Path, **options) -> list[TrialRecord]:
    records = []
    for path in sorted(Path(directory).glob("*.json")):
        if path.name.endswith("_session.json"):
            continue
        records += records_from_export(json.loads(path.read_text(encoding="utf-8-sig")), **options)
    return records


def load_db(path: Path, include_legacy: bool = False, include_incomplete: bool = False) -> list[TrialRecord]:
    """Read the research SQLite database in read-only mode."""
    con = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)
    try:
        tables = {row[0] for row in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        enrolled = {}
        if "fingerprint_sessions" in tables:
            for sid, day, role, details in con.execute(
                    "SELECT session_id, day_index, device_role, details FROM fingerprint_sessions"):
                enrolled[sid] = (day, role, json.loads(details).get("device_id", ""))
        records = []
        for sid, participant, label, snapshot, metadata in con.execute(
                "SELECT session_id, participant_id, label, prompt_snapshot, metadata_json FROM sessions "
                "ORDER BY started_at"):
            if sid in enrolled:
                day, role, device_id = enrolled[sid]
            elif include_legacy:
                day, role, device_id = _day_from_label(label), "own", "legacy"
            else:
                continue
            trials = [dict(zip(("trial_id", "ordinal", "prompt_id", "submitted_text", "is_completed"), row))
                      for row in con.execute("SELECT trial_id, ordinal, prompt_id, submitted_text, is_completed "
                                             "FROM trials WHERE session_id=? ORDER BY ordinal", (sid,))]
            grouped: dict[str, list[dict]] = {}
            for trial_id, payload in con.execute(
                    "SELECT e.trial_id, e.payload FROM events e JOIN trials t USING(trial_id) "
                    "WHERE t.session_id=? ORDER BY t.ordinal, e.event_index", (sid,)):
                grouped.setdefault(trial_id, []).append(json.loads(payload))
            records += _records(participant, sid, day, role, device_id, json.loads(snapshot),
                                trials, grouped, include_incomplete,
                                (json.loads(metadata or "{}") or {}).get("user_agent", ""))
        return records
    finally:
        con.close()


# ---------------------------------------------------------------- features

def levenshtein(a: str, b: str) -> int:
    previous = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        current = [i]
        for j, cb in enumerate(b, 1):
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (ca != cb)))
        previous = current
    return previous[-1]


def top_digraphs(prompts: list[str], k: int = 30) -> list[str]:
    """Most frequent letter pairs in the presented sentences (no participant labels used)."""
    counts: Counter[str] = Counter()
    for sentence in prompts:
        text = sentence.lower()
        counts.update(a + b for a, b in zip(text, text[1:]) if a.isalpha() and b.isalpha())
    return [pair for pair, _ in counts.most_common(k)]


def _median(values) -> float:
    return float(np.median(values)) if len(values) else float("nan")


def _letter(stroke: Keystroke) -> bool:
    return stroke.char is not None and stroke.char.isalpha()


def sample_features(trials: list[TrialRecord], digraphs: list[str]) -> dict[str, float]:
    """Feature vector for one sample (one or more sentences pooled)."""
    raw = [pair for trial in trials for pair in intervals(trial.keystrokes)]
    rhythm = [(a, b, ms) for a, b, ms in raw if 0 < ms <= MAX_INTERVAL_MS]
    ms = np.array([m for _, _, m in rhythm], dtype=float)
    chars = [(a, b, m) for a, b, m in rhythm if a.kind == "char" and b.kind == "char"]
    within = [m for a, b, m in chars if _letter(a) and _letter(b)]
    before_space = [m for a, b, m in chars if _letter(a) and b.char == " "]
    after_space = [m for a, b, m in chars if a.char == " " and _letter(b)]
    per_digraph: dict[str, list[float]] = {}
    for a, b, m in chars:
        if _letter(a) and _letter(b):
            per_digraph.setdefault(a.char.lower() + b.char.lower(), []).append(m)

    strokes = [s for trial in trials for s in trial.keystrokes]
    n = len(strokes)
    bursts = []
    for trial in trials:
        run = 0
        for stroke in trial.keystrokes + [Keystroke(0, "end", None, "")]:
            if stroke.kind == "delete":
                run += 1
            elif run:
                bursts.append(run)
                run = 0
    log_ms = np.log(ms) if len(ms) else ms
    quantiles = np.quantile(ms, [0.1, 0.25, 0.75, 0.9]) if len(ms) else [float("nan")] * 4
    within_median = _median(within)
    space_median = _median(before_space + after_space)
    errors = [levenshtein(t.submitted, t.prompt) / max(len(t.prompt), 1)
              for t in trials if t.completed and t.submitted is not None and t.prompt]
    active_s = ms.sum() / 1000 if len(ms) else 0.0
    n_chars = sum(s.kind == "char" for s in strokes)

    features = {
        "iki_median_ms": _median(ms),
        "iki_log_mean": float(log_ms.mean()) if len(ms) else float("nan"),
        "iki_log_std": float(log_ms.std()) if len(ms) > 1 else float("nan"),
        "iki_q10_ms": float(quantiles[0]), "iki_q25_ms": float(quantiles[1]),
        "iki_q75_ms": float(quantiles[2]), "iki_q90_ms": float(quantiles[3]),
        "within_word_ms": within_median,
        "before_space_ms": _median(before_space),
        "after_space_ms": _median(after_space),
        "space_ratio": space_median / within_median if within_median and not np.isnan(space_median) else float("nan"),
        "pause_rate": sum(m > PAUSE_MS for _, _, m in raw) / len(raw) if raw else float("nan"),
        "chars_per_s": n_chars / active_s if active_s else float("nan"),
        "delete_rate": sum(s.kind == "delete" for s in strokes) / n if n else float("nan"),
        "delete_burst_mean": float(np.mean(bursts)) if bursts else 0.0,
        "pre_delete_ms": _median([m for a, b, m in rhythm if a.kind == "char" and b.kind == "delete"]),
        "post_delete_ms": _median([m for a, b, m in rhythm if a.kind == "delete" and b.kind == "char"]),
        "replace_rate": sum(s.kind in ("replace", "other") for s in strokes) / n if n else float("nan"),
        "uncorrected_error": float(np.mean(errors)) if errors else float("nan"),
        "shift_ms": _median([s.shift_ms for s in strokes if s.shift_ms is not None]),
        "start_latency_ms": _median([t.start_latency_ms for t in trials if t.start_latency_ms is not None]),
    }
    for pair in digraphs:
        features[f"dg_{pair}_ms"] = _median(per_digraph.get(pair, []))
    # Relative timing: divide by the sample's own median interval. Absolute speed drifts
    # with day (fatigue, familiarity with repeated common sentences) and phone; the
    # shape of the rhythm should drift less. Uses only the sample itself, no labels.
    base = features["iki_median_ms"]
    for name in list(features):
        if name.endswith("_ms") and name not in ("iki_median_ms", "start_latency_ms"):
            features["rel_" + name[:-3]] = features[name] / base if base and base == base else float("nan")
    return features


def aligned_intervals(trial: TrialRecord) -> np.ndarray:
    """Fixed-text rhythm: log interval before each character position of the prompt.

    Position i holds log(t[i] - t[i-1]) for prompt characters i-1 and i, using the
    keystrokes that produced the submitted text. Mistyped/unmatched positions, replaced
    characters, cross-segment gaps and pauses over MAX_INTERVAL_MS are NaN.
    """
    from difflib import SequenceMatcher

    out = np.full(max(len(trial.prompt) - 1, 0), np.nan)
    text, times = trial.submitted or "", trial.final_times or []
    if not trial.prompt or len(times) != len(text):
        return out
    mapping: dict[int, int] = {}
    if text == trial.prompt:
        mapping = {i: i for i in range(len(text))}
    else:
        for block in SequenceMatcher(None, trial.prompt, text, autojunk=False).get_matching_blocks():
            mapping.update({block.a + n: block.b + n for n in range(block.size)})
    for i in range(1, len(trial.prompt)):
        a, b = mapping.get(i - 1), mapping.get(i)
        if a is None or b != a + 1 or times[a] is None or times[b] is None or times[a][1] != times[b][1]:
            continue
        gap = times[b][0] - times[a][0]
        if 0 < gap <= MAX_INTERVAL_MS:
            out[i - 1] = np.log(gap)
    return out


def feature_matrix(samples: list[list[TrialRecord]], digraphs: list[str]) -> tuple[np.ndarray, list[str]]:
    rows = [sample_features(sample, digraphs) for sample in samples]
    names = list(rows[0]) if rows else []
    return np.array([[row[name] for name in names] for row in rows], dtype=float), names
