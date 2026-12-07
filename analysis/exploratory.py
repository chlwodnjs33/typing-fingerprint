"""Exploratory model comparison for the project page, from Day 1 and Day 2 data only (Day 3 sessions are never used).

  .venv\\Scripts\\python.exe analysis/exploratory.py --db data/typing.db

Feature set C (x1-x12). Every model uses one fixed setting chosen before looking (study.DEFAULTS, plus
reg_covar=0.1 for the Gaussian models); nothing is selected, so these rows are comparable to each other
but not to the Day-2-selected numbers in the main table. Scores are averaged over study.DRAWS training draws.

  - the four course models (logistic regression, RBF SVM, random forest, gradient boosting)
  - soft vote: the average of the four models' class probabilities
  - per-person Gaussian (EM/GMM lecture): one full-covariance Gaussian per person on the standardized
    features; a sample goes to the person whose Gaussian gives it the highest likelihood

Accuracy comes with an exact (Clopper-Pearson) 95% interval over test samples.
Writes site/data/exploratory.js (aggregates only).
"""
from __future__ import annotations

import argparse
import json
import sys
import warnings
from datetime import date
from pathlib import Path

import numpy as np
from scipy.stats import beta
from sklearn.impute import SimpleImputer
from sklearn.mixture import GaussianMixture
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent))

from keystroke import load_db  # noqa: E402
from milestone import set_columns  # noqa: E402
from study import DEFAULTS, FAMILIES, Prepared, make_model, make_splits, prepare  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "site" / "data" / "exploratory.js"
LABELS = {"logreg": "Logistic regression", "svm": "RBF SVM", "rf": "Random forest", "gbdt": "Gradient boosting",
          "vote": "Soft vote of the four", "gauss": "Per-person Gaussian (EM/GMM)"}
SPLIT_LABELS = {"same_day": "Same day (Day 1)", "dev": "Next day (Day 1 → Day 2)"}
REG_COVAR = 0.1


def exact_ci(k: int, n: int, level=0.95) -> list[float]:
    a = (1 - level) / 2
    lo = beta.ppf(a, k, n - k + 1) if k > 0 else 0.0
    hi = beta.ppf(1 - a, k + 1, n - k) if k < n else 1.0
    return [round(float(lo), 4), round(float(hi), 4)]


def draws(prep: Prepared):
    return [(prep.X_train, prep.y_train), *prep.extra]


def probabilities(prep: Prepared, columns, family: str, seed=0) -> np.ndarray:
    total = np.zeros((len(prep.y_test), len(prep.users)))
    for k, (X, y) in enumerate(draws(prep)):
        model = make_model(family, DEFAULTS[family], seed + k)
        if family == "svm":
            model.set_params(svc__probability=True, svc__random_state=seed + k)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model.fit(X[:, columns], y)
            total[:, model.classes_] += model.predict_proba(prep.X_test[:, columns])
    return total / len(draws(prep))


def gaussian_scores(prep: Prepared, columns) -> np.ndarray:
    total = np.zeros((len(prep.y_test), len(prep.users)))
    for X, y in draws(prep):
        pre = make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True), StandardScaler()).fit(X[:, columns])
        Z, Zt = pre.transform(X[:, columns]), pre.transform(prep.X_test[:, columns])
        for u in range(len(prep.users)):
            g = GaussianMixture(1, covariance_type="full", reg_covar=REG_COVAR, random_state=0).fit(Z[y == u])
            total[:, u] += g.score_samples(Zt)
    return total / len(draws(prep))


def row(name: str, scores: np.ndarray, truth: np.ndarray) -> dict:
    k, n = int(np.sum(scores.argmax(1) == truth)), len(truth)
    return {"model": name, "label": LABELS[name], "top1": round(k / n, 4), "k": k, "n": n, "ci": exact_ci(k, n)}


def evaluate(prep: Prepared) -> list[dict]:
    columns = [prep.names.index(c) for c in set_columns("C", prep.names)]
    probs = {f: probabilities(prep, columns, f) for f in FAMILIES}
    rows = [row(f, probs[f], prep.y_test) for f in FAMILIES]
    rows.append(row("vote", sum(probs.values()) / len(probs), prep.y_test))
    rows.append(row("gauss", gaussian_scores(prep, columns), prep.y_test))
    return rows


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args(argv)
    splits, _ = make_splits(load_db(args.db), final=False)  # same_day and dev only; Day 3 sessions are not used
    out = {"generated": date.today().isoformat(), "feature_set": "C", "splits": []}
    for split in splits:
        if split.name not in SPLIT_LABELS:
            continue
        prep = prepare(split)
        out["splits"].append({"name": split.name, "label": SPLIT_LABELS[split.name], "n_users": len(prep.users),
                              "n_test": int(len(prep.y_test)), "chance": round(1 / len(prep.users), 4),
                              "rows": evaluate(prep)})
        print(split.name, [(r["model"], r["top1"]) for r in out["splits"][-1]["rows"]])
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("window.EXPLORATORY = " + json.dumps(out, ensure_ascii=False) + ";\n", encoding="utf-8", newline="\n")
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
