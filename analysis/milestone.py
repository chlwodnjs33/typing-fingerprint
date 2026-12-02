"""Milestone feature set: 12 features in three groups (rhythm, error/deletion, correction).

Definitions follow the milestone presentation (slides 6-9):

  rhythm        x1 median inter-key interval      x2 IQR of inter-key intervals
                x3 median within-word interval    x4 median interval before a word's first letter
  error/delete  x5 error onsets per 100 insertions x6 share of deletions among all keystrokes
                x7 median interval before the first delete of a run
                x8 median interval between consecutive deletes
  correction    x9 median time error onset -> first delete
                x10 mean extra characters typed after the error, before the first delete
                x11 median time error onset -> recovery (text is a correct prefix again)
                x12 share of corrected errors deleted with no extra characters

An error episode starts when an insertion turns a correct prefix of the prompt into a
non-prefix ("I us" -> "I usa") and ends when the text is a correct prefix again. Errors
never fixed count in x5 but have no timing (missing, as in the milestone rules). Deleting
correct text counts in x6-x8 but is not an error episode. A reload inside an episode
drops that episode's timings because the clocks are not comparable.

Features are computed over all sentences of a sample pooled together; values that cannot
be computed (e.g. no corrected error in a bundle) are NaN and get a missing indicator in
the model pipeline.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from keystroke import MAX_INTERVAL_MS, TrialRecord, _diff, intervals, sample_features

RHYTHM = ["x1_iki_median_ms", "x2_iki_iqr_ms", "x3_within_word_ms", "x4_word_start_ms"]
ERROR = ["x5_errors_per_100", "x6_delete_ratio", "x7_pre_delete_ms", "x8_delete_gap_ms"]
CORRECTION = ["x9_error_to_delete_ms", "x10_extra_before_delete", "x11_error_to_recovery_ms", "x12_immediate_delete"]
MILESTONE = RHYTHM + ERROR + CORRECTION

# Milestone conditions A-D plus a speed-only baseline (S) and an extended set (E) that adds
# the digraph / relative-timing / Shift features from keystroke.sample_features.
FEATURE_SETS = {
    "S": ["x1_iki_median_ms"],
    "A": RHYTHM,
    "B": ERROR + CORRECTION,
    "C": MILESTONE,
    "D": RHYTHM + ERROR,
    "E": None,  # MILESTONE + every ext_* column
}
SET_LABELS = {
    "S": "속도만 (x1)",
    "A": "입력 리듬 (x1–x4)",
    "B": "오류·수정 (x5–x12)",
    "C": "전체 (x1–x12)",
    "D": "리듬 + 오류·삭제 (x1–x8)",
    "E": "확장 (x1–x12 + 글자 쌍·상대 리듬·Shift)",
}


@dataclass
class Episode:
    onset: float
    segment: str
    extra: int = 0
    first_delete: float | None = None
    recovery: float | None = None
    broken: bool = False  # clock segment changed inside the episode

    def delay(self, end: float | None) -> float | None:
        return None if end is None or self.broken or end < self.onset else end - self.onset


def error_episodes(trial: TrialRecord) -> tuple[list[Episode], int]:
    """Error episodes of one sentence against its prompt, and its number of insertions."""
    target = trial.prompt or ""
    episodes: list[Episode] = []
    inserts = 0
    current: Episode | None = None
    for t, segment, before, after in trial.edits or []:
        _, deleted, inserted = _diff(before, after)
        inserts += bool(inserted)
        ok = target.startswith(after)
        if current is None:
            if inserted and not ok and target.startswith(before):
                current = Episode(t, segment)
                episodes.append(current)
            continue
        if segment != current.segment:
            current.broken = True
        if deleted and not inserted:
            if current.first_delete is None:
                current.first_delete = t
        elif inserted and not deleted and current.first_delete is None and not ok:
            current.extra += len(inserted)
        if ok:  # the backspace that removes the wrong letter is both first delete and recovery
            current.recovery = t
            current = None
    return episodes, inserts


def _median(values) -> float:
    values = [v for v in values if v is not None]
    return float(np.median(values)) if values else float("nan")


def milestone_features(trials: list[TrialRecord]) -> dict[str, float]:
    raw = [pair for trial in trials for pair in intervals(trial.keystrokes)]
    rhythm = [(a, b, m) for a, b, m in raw if 0 < m <= MAX_INTERVAL_MS]
    ms = np.array([m for _, _, m in rhythm], dtype=float)
    letters = lambda s: s.kind == "char" and s.char is not None and s.char.isalpha()  # noqa: E731
    strokes = [s for trial in trials for s in trial.keystrokes]

    episodes, inserts = [], 0
    for trial in trials:
        found, n = error_episodes(trial)
        episodes += found
        inserts += n
    corrected = [e for e in episodes if e.first_delete is not None]

    q25, q75 = np.quantile(ms, [0.25, 0.75]) if len(ms) else (np.nan, np.nan)
    return {
        "x1_iki_median_ms": _median(ms),
        "x2_iki_iqr_ms": float(q75 - q25),
        "x3_within_word_ms": _median([m for a, b, m in rhythm if letters(a) and letters(b)]),
        "x4_word_start_ms": _median([m for a, b, m in rhythm if a.kind == "char" and a.char == " " and letters(b)]),
        "x5_errors_per_100": 100 * len(episodes) / inserts if inserts else float("nan"),
        "x6_delete_ratio": sum(s.kind == "delete" for s in strokes) / len(strokes) if strokes else float("nan"),
        "x7_pre_delete_ms": _median([m for a, b, m in rhythm if b.kind == "delete" and a.kind != "delete"]),
        "x8_delete_gap_ms": _median([m for a, b, m in rhythm if a.kind == "delete" and b.kind == "delete"]),
        "x9_error_to_delete_ms": _median([e.delay(e.first_delete) for e in corrected]),
        "x10_extra_before_delete": float(np.mean([e.extra for e in corrected])) if corrected else float("nan"),
        "x11_error_to_recovery_ms": _median([e.delay(e.recovery) for e in episodes]),
        "x12_immediate_delete": float(np.mean([e.extra == 0 for e in corrected])) if corrected else float("nan"),
    }


def bundle_features(trials: list[TrialRecord], digraphs: list[str]) -> dict[str, float]:
    """Milestone x1-x12 plus extended features (prefixed ext_) for one bundle."""
    features = milestone_features(trials)
    features.update({f"ext_{name}": value for name, value in sample_features(trials, digraphs).items()})
    return features


def set_columns(set_name: str, names: list[str]) -> list[str]:
    columns = FEATURE_SETS[set_name]
    return MILESTONE + [n for n in names if n.startswith("ext_")] if columns is None else columns
