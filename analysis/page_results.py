"""Write the numbers behind the project page's Results section (site/).

Called from study.py with --page. Real data goes to site/data/results.js (committed and
published). Synthetic data goes to site/data/results-synthetic.js, which is git-ignored and
only loaded by a local preview of the page, so synthetic numbers never reach the public site.

Participants are shown as anonymous numbers (#1, #2, ...) in an order unrelated to their
participant IDs. The feature map is the one per-sample view: each point is a 5-sentence sample
projected to two dimensions (PCA, no labels used), never raw keystrokes; only PUBLIC_OK
team members are named.
"""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import numpy as np
from sklearn.decomposition import PCA
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.preprocessing import StandardScaler

from milestone import CORRECTION, ERROR, MILESTONE, RHYTHM, milestone_features, set_columns
from site_data import PUBLIC_OK
from study import FAMILY_LABELS, chosen, fit_scores, sentence_curve, test_bundles, user_curve
from exploratory import exact_ci

SITE_DATA = Path(__file__).resolve().parents[1] / "site" / "data"
SET_EN = {
    "S": ("Speed only", "x1"),
    "A": ("Rhythm", "x1–x4"),
    "B": ("Errors + correction", "x5–x12"),
    "C": ("Rhythm + errors + correction", "x1–x12"),
    "D": ("Rhythm + errors", "x1–x8"),
    "E": ("Extended", "x1–x12 + letter-pair timings"),
}
FEATURE_EN = {
    "x1_iki_median_ms": "median gap between keystrokes",
    "x2_iki_iqr_ms": "spread of gaps",
    "x3_within_word_ms": "gap inside words",
    "x4_word_start_ms": "gap from space to next word",
    "x5_errors_per_100": "typos per 100 letters",
    "x6_delete_ratio": "share of deletes",
    "x7_pre_delete_ms": "pause before deleting",
    "x8_delete_gap_ms": "gap between deletes",
    "x9_error_to_delete_ms": "typo → first delete",
    "x10_extra_before_delete": "letters typed after a typo",
    "x11_error_to_recovery_ms": "typo → wrong letters gone",
    "x12_immediate_delete": "typos deleted immediately",
}
GROUP = {**{n: "rhythm" for n in RHYTHM}, **{n: "errors" for n in ERROR}, **{n: "correction" for n in CORRECTION}}
# Day 2 is where settings were chosen, so its accuracy is the best of a search on that same day (optimistic).
SPLIT_EN = {"same_day": "Same day", "dev": "Next day (Day 2, settings chosen here)", "cross_day": "Two days later (Day 3)"}
MAIN_ORDER = ("cross_day", "dev", "same_day")


def _round(v, nd=4):
    return None if v is None else round(float(v), nd)


def _cell(entry: dict) -> dict:
    out = {"top1": _round(entry["top1"]), "top3": _round(entry["top3"]), "eer": _round(entry["eer"])}
    if "top1_ci" in entry:
        out["ci"] = [_round(x) for x in entry["top1_ci"]]
    return out


def build(result: dict, synthetic: bool, curves=True, seed=0) -> dict:
    reports = {r["split"]: r for r in result["reports"]}
    name = next((n for n in MAIN_ORDER if n in reports), None)
    if name is None:
        raise ValueError("no evaluated split to publish")
    main, prep = reports[name], result["prepared"][name]
    status = "synthetic" if synthetic else ("final" if main["final"] else "preliminary")

    sets = {}
    for s, row in main["table"].items():
        family, _ = chosen(main, s)
        label, cols = SET_EN.get(s, (s, ""))
        sets[s] = {"label": label, "columns": cols, "n_features": main["n_features"][s], "family": family,
                   "family_label": FAMILY_LABELS[family], **_cell(row[family]),
                   "all": {f: _cell(v) for f, v in row.items()}}
        n_test = main["n_test_bundles"]  # exact (Clopper-Pearson) interval over test samples, next to the bootstrap one
        sets[s]["exact_ci"] = exact_ci(int(round(row[family]["top1"] * n_test)), n_test)

    comparisons = [{"a": c["a"], "b": c["b"], "family_a": c["family_a"], "family_b": c["family_b"],
                    "selected": c["selected"], "diff": _round(c["diff"]),
                    **({"ci": [_round(x) for x in c["ci"]]} if "ci" in c else {})}
                   for c in main["comparisons"]]

    over_time = {}
    for s in ("A", "C"):
        if s not in main["table"]:
            continue
        family, _ = chosen(main, s)
        points = []
        for split in ("same_day", "dev", "cross_day"):
            if split in reports and s in reports[split]["table"]:
                points.append({"split": split, "label": SPLIT_EN[split], "n_users": reports[split]["n_users"],
                               "chance": _round(reports[split]["chance"]), **_cell(reports[split]["table"][s][family])})
        over_time[s] = {"family": family, "points": points}

    page = {"status": status, "generated": date.today().isoformat(), "split": name,
            "split_label": SPLIT_EN[name], "n_users": main["n_users"], "chance": _round(main["chance"]),
            "n_test_bundles": main["n_test_bundles"], "bundle": result["bundle"], "sets": sets,
            "comparisons": comparisons, "over_time": over_time}

    if "C" in main["table"]:
        family, params = chosen(main, "C")
        scores, model, columns = fit_scores(prep, "C", family, params, seed)
        n = len(prep.users)
        matrix = np.zeros((n, n), dtype=int)
        for t, p in zip(prep.y_test, scores.argmax(1)):
            matrix[t, p] += 1
        page["confusion"] = {"family": family, "matrix": matrix.tolist()}  # rows = true person, anonymous order
        names = set_columns("C", prep.names)
        imp = permutation_importance(model, prep.X_test[:, columns], prep.y_test, scoring="accuracy",
                                     n_repeats=30, random_state=seed)
        page["importance"] = {"family": family, "features": [
            {"id": n.split("_", 1)[0], "name": FEATURE_EN.get(n, n), "group": GROUP.get(n, "other"),
             "mean": _round(m), "std": _round(sd)}
            for n, m, sd in zip(names, imp.importances_mean, imp.importances_std)]}
        if curves:
            page["curves"] = {
                "sentences": sentence_curve(main_split(result, name), main, ("A", "C"),
                                            per_session=result["train_bundles"],
                                            test_blocks=tuple(result["test_blocks"]), seed=seed,
                                            draws=result.get("draws", 1)),
                "people": user_curve(prep, main, "C", seed=seed),
            }
            page["feature_map"] = feature_map(prep.split, result["bundle"], seed)
    return page


def feature_map(split, bundle: int, seed=0) -> dict:
    """Every non-overlapping 5-sentence sample of every session in the split, in 2-D.

    PCA on the standardized 12 features, fitted without person labels, so any grouping by
    person is there in the features themselves, not learned by a classifier.
    """
    sessions = split.train + [s for s in split.test if s not in split.train]
    bundles = test_bundles(sessions, bundle, blocks=("common", "rotating", "legacy"))
    if len(bundles) < 3:
        return None
    X = np.array([[milestone_features(b.trials)[n] for n in MILESTONE] for b in bundles], dtype=float)
    X = StandardScaler().fit_transform(SimpleImputer(strategy="median").fit_transform(X))
    pca = PCA(n_components=2, random_state=seed).fit(X)
    xy = pca.transform(X)
    people = sorted({b.participant for b in bundles})
    order = np.random.default_rng(seed + 7).permutation(len(people))  # anonymous numbers unrelated to IDs
    number = {p: int(order[i]) + 1 for i, p in enumerate(people)}
    return {"explained": [_round(v, 3) for v in pca.explained_variance_ratio_],
            "n_people": len(people),
            "named": {str(number[p]): PUBLIC_OK[p] for p in people if p in PUBLIC_OK},
            "points": [[_round(x, 3), _round(y, 3), number[b.participant], b.day] for b, (x, y) in zip(bundles, xy)]}


def main_split(result: dict, name: str):
    return result["prepared"][name].split


def write(page: dict, directory: Path = SITE_DATA) -> Path:
    path = directory / ("results-synthetic.js" if page["status"] == "synthetic" else "results.js")
    path.parent.mkdir(parents=True, exist_ok=True)
    variable = "RESULTS_SYNTHETIC" if page["status"] == "synthetic" else "RESULTS"
    path.write_text(f"window.{variable} = " + json.dumps(page, ensure_ascii=False) + ";\n", encoding="utf-8",
                    newline="\n")
    return path
