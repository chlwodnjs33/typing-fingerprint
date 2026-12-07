"""Main experiment of the milestone plan: who typed these 5 sentences?

  python analysis/study.py --db data/typing.db                 # same_day pilot + dev (Day 2 selection)
  python analysis/study.py --db data/typing.db --final         # + Day 3 final, run once after dev is settled
  python analysis/study.py --synthetic 20 --final              # pipeline check only, NOT a result

Research questions (milestone slide 3):
  RQ1 can correction behaviour alone (set B) identify users?          -> B vs chance
  RQ2 does adding correction features to rhythm help?                 -> C - A  (main comparison)
  RQ3 does it hold on another day and on unseen sentences?            -> Day 1 -> Day 2 -> Day 3

Design:
- A sample is a bundle of 5 sentences; features are computed over the pooled bundle
  (analysis/milestone.py). Missing values get a training-median fill plus an indicator column.
- Test bundles: consecutive, non-overlapping 5-sentence chunks of the test session's
  rotating (day-specific, unseen for that person) block. 12 rotating sentences -> 2 bundles.
- Training bundles: random 5-sentence subsets of each training session (augmentation),
  because one session only gives 4-5 disjoint bundles per person. Training and test
  never share a session, so this does not leak.
- Models (course: logistic regression, SVM, decision trees / ensembles): LR, RBF-SVM and
  random forest with the milestone grids, plus gradient boosting (Choi et al. 2021 used GBDT).
- Hyperparameters and the model family per feature set are chosen on Day 2 (`dev`) only.
  Day 3 runs with --final using those choices; nothing is selected on Day 3.
- Preprocessing (imputation, standardisation) is fit on the training split only.
- Uncertainty: 95% bootstrap over participants; C - A uses paired resamples.
- Data screening, fixed before any model is run and blind to results (screen_sessions):
  a sentence counts only if the submitted text is within 30% edit distance of the prompt;
  a session is dropped if it was not typed on a phone or has fewer than 20 of its
  24 analysis sentences valid. Every drop is printed with its reason.
"""
from __future__ import annotations

import argparse
import json
import sys
import warnings
from dataclasses import dataclass, field, replace
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

sys.path.insert(0, str(Path(__file__).resolve().parent))
from evaluate import equal_error_rate  # noqa: E402
from keystroke import ANALYSIS_BLOCKS, TrialRecord, levenshtein, load_db, load_exports, top_digraphs  # noqa: E402
from milestone import FEATURE_SETS, SET_LABELS, bundle_features, set_columns  # noqa: E402

BUNDLE = 5
TRAIN_BUNDLES = 40
DRAWS = 10        # independent random draws of training bundles; class scores are averaged over them
BOOTSTRAP = 1000
FAMILIES = ("logreg", "svm", "rf", "gbdt")
FAMILY_LABELS = {"logreg": "Logistic Regression", "svm": "SVM (RBF)", "rf": "Random Forest", "gbdt": "Gradient Boosting"}
GRIDS = {  # milestone slide 14; additions: gamma="scale" (1 / n_features, needed for set E) and gbdt
    "logreg": [{"C": c} for c in (0.1, 1, 10)],
    "svm": [{"C": c, "gamma": g} for c in (0.1, 1, 10) for g in (0.01, 0.1, 1, "scale")],
    "rf": [{"max_depth": d} for d in (4, 6, 8)],
    "gbdt": [{"learning_rate": lr, "max_depth": d} for lr in (0.05, 0.1) for d in (2, 3)],
}
DEFAULTS = {"logreg": {"C": 1}, "svm": {"C": 1, "gamma": "scale"}, "rf": {"max_depth": 6},
            "gbdt": {"learning_rate": 0.1, "max_depth": 3}}
COMPARISONS = [("C", "A", "RQ2: 수정 특징 추가 효과 (주 비교)"), ("C", "D", "RQ2 보조: 수정 과정(x9–x12)만의 추가 효과"),
               ("A", "S", "속도 외 리듬 정보"), ("E", "C", "확장 특징 추가 효과")]


def make_model(family: str, params: dict, seed: int = 0):
    if family == "logreg":
        estimator = LogisticRegression(C=params["C"], max_iter=5000)
    elif family == "svm":
        estimator = SVC(kernel="rbf", C=params["C"], gamma=params["gamma"])
    elif family == "rf":
        estimator = RandomForestClassifier(n_estimators=200, max_depth=params["max_depth"], min_samples_leaf=2,
                                           random_state=seed, n_jobs=-1)
    elif family == "gbdt":
        estimator = HistGradientBoostingClassifier(learning_rate=params["learning_rate"], max_depth=params["max_depth"],
                                                   max_iter=150, early_stopping=False, random_state=seed)
    else:
        raise ValueError(family)
    return make_pipeline(SimpleImputer(strategy="median", add_indicator=True), StandardScaler(), estimator)


def class_scores(model, X) -> np.ndarray:
    """(n, classes) scores, higher = more likely; columns follow model.classes_."""
    if isinstance(model[-1], SVC):
        scores = model.decision_function(X)
        return np.c_[-scores, scores] if scores.ndim == 1 else scores
    return model.predict_proba(X)


# ---------------------------------------------------------------- bundles and splits

@dataclass
class Bundle:
    participant: str
    session_id: str
    day: int
    device_role: str
    trials: list[TrialRecord]


@dataclass
class StudySplit:
    name: str
    description: str
    train: list[list[TrialRecord]]   # sessions
    test: list[list[TrialRecord]]
    train_blocks: tuple[str, ...] = ("common", "rotating", "legacy")
    final: bool = False
    notes: list[str] = field(default_factory=list)


MAX_TEXT_ERROR = 0.3    # sentence: edit distance(submitted, prompt) / len(prompt)
MIN_VALID = 20          # session: valid analysis sentences out of 24
MOBILE_MARKERS = ("iPhone", "iPad", "Android", "Mobile")


def valid_sentence(r: TrialRecord) -> bool:
    typed = (r.submitted or "").strip()
    return levenshtein(typed, r.prompt) <= MAX_TEXT_ERROR * max(len(r.prompt), 1)


def is_phone(user_agent: str) -> bool:
    return not user_agent or any(m in user_agent for m in MOBILE_MARKERS)  # "" = unknown, kept


def screen_sessions(sessions) -> tuple[list[list[TrialRecord]], list[str]]:
    kept, notes = [], []
    for session in sessions:
        first = session[0]
        tag = f"{first.participant} Day {first.day} {first.device_role}"
        valid = [r for r in session if valid_sentence(r)]
        if not is_phone(first.user_agent):
            notes.append(f"제외: {tag} - 휴대폰이 아닌 기기로 입력")
        elif len(valid) < MIN_VALID:
            notes.append(f"제외: {tag} - 유효 문장 {len(valid)}/{len(session)} (기준 {MIN_VALID}개 이상)")
        else:
            kept.append(valid)
            if len(valid) < len(session):
                notes.append(f"{tag}: 예시와 너무 다른 문장 {len(session) - len(valid)}개 제외")
    return kept, notes


def sessions_of(records) -> list[list[TrialRecord]]:
    grouped: dict[str, list[TrialRecord]] = {}
    for r in records:
        if r.block in ANALYSIS_BLOCKS and r.completed and r.keystrokes:
            grouped.setdefault(r.session_id, []).append(r)
    return [sorted(items, key=lambda r: r.ordinal) for items in grouped.values()]


def make_splits(records, final=False) -> tuple[list[StudySplit], list[str]]:
    sessions, notes = screen_sessions(sessions_of(records))
    pick = lambda day, role="own": [s for s in sessions if s[0].day == day and s[0].device_role == role]  # noqa: E731
    candidates = [
        StudySplit("same_day", "Day 1 공통 문장 학습 → 같은 날 날짜별 문장 평가 (파일럿, 낙관적)",
                   pick(1), pick(1), train_blocks=("common",)),
        StudySplit("dev", "Day 1 학습 → Day 2 날짜별 문장 평가 (설정 선택용)", pick(1), pick(2)),
    ]
    if final:
        candidates += [
            StudySplit("cross_day", "Day 1+2 학습 → Day 3 본인 폰 날짜별 문장 (최종)", pick(1) + pick(2), pick(3), final=True),
            StudySplit("cross_day_d1", "Day 1 학습 → Day 3 본인 폰 (마일스톤 원안)", pick(1), pick(3), final=True),
        ]
    else:
        notes.append("Day 3 최종 평가는 --final 로만 실행합니다 (dev로 설정을 확정한 뒤 한 번).")
    splits = []
    for split in candidates:
        users = {s[0].participant for s in split.train} & {s[0].participant for s in split.test}
        split.train = [s for s in split.train if s[0].participant in users]
        split.test = [s for s in split.test if s[0].participant in users]
        if len(users) < 2:
            notes.append(f"{split.name}: 학습·평가 양쪽에 데이터가 있는 참가자가 {len(users)}명이라 건너뜁니다.")
            continue
        splits.append(split)
    return splits, notes


def train_bundles(sessions, blocks, size, per_session, rng) -> list[Bundle]:
    out = []
    for session in sessions:
        pool = [r for r in session if r.block in blocks]
        if len(pool) < size:
            continue
        for _ in range(per_session):
            chosen = sorted(rng.choice(len(pool), size, replace=False))
            first = pool[0]
            out.append(Bundle(first.participant, first.session_id, first.day, first.device_role, [pool[i] for i in chosen]))
    return out


def test_bundles(sessions, size, blocks=("rotating",)) -> list[Bundle]:
    out = []
    for session in sessions:
        pool = [r for r in session if r.block in blocks]
        for start in range(0, len(pool) - size + 1, size):
            first = pool[0]
            out.append(Bundle(first.participant, first.session_id, first.day, first.device_role, pool[start:start + size]))
    return out


# ---------------------------------------------------------------- evaluation

@dataclass
class Prepared:
    split: StudySplit
    train: list[Bundle]
    test: list[Bundle]
    names: list[str]
    X_train: np.ndarray
    X_test: np.ndarray
    y_train: np.ndarray
    y_test: np.ndarray
    users: list[str]
    extra: list = field(default_factory=list)  # [(X, y)] for draws 2..K; X_train/y_train is draw 1


def prepare(split: StudySplit, size=BUNDLE, per_session=TRAIN_BUNDLES, test_blocks=("rotating",), seed=0,
            draws=DRAWS) -> Prepared:
    rng = np.random.default_rng(seed)
    sets = [train_bundles(split.train, split.train_blocks, size, per_session, rng) for _ in range(max(1, draws))]
    train = sets[0]
    # a sentence used for training is never a test sentence (matters for same_day with --test-blocks all)
    seen = {(r.session_id, r.ordinal) for s in split.train for r in s if r.block in split.train_blocks}
    test = test_bundles([[r for r in s if (r.session_id, r.ordinal) not in seen] for s in split.test], size, test_blocks)
    digraphs = top_digraphs(sorted({r.prompt for s in split.train for r in s if r.block in split.train_blocks}))
    rows_sets = [[bundle_features(b.trials, digraphs) for b in bundles] for bundles in sets]
    rows_test = [bundle_features(b.trials, digraphs) for b in test]
    names = list(rows_sets[0][0]) if rows_sets[0] else []
    matrix = lambda rows: np.array([[row[n] for n in names] for row in rows], dtype=float)  # noqa: E731
    users = sorted({b.participant for b in train})
    index = {u: i for i, u in enumerate(users)}
    keep = [i for i, b in enumerate(test) if b.participant in index]  # no training bundle -> cannot be enrolled
    test, rows_test = [test[i] for i in keep], [rows_test[i] for i in keep]
    labels = lambda bundles: np.array([index[b.participant] for b in bundles])  # noqa: E731
    extra = [(matrix(rows), labels(bundles)) for rows, bundles in zip(rows_sets[1:], sets[1:])]
    return Prepared(split, train, test, names, matrix(rows_sets[0]), matrix(rows_test), labels(train),
                    np.array([index.get(b.participant, -1) for b in test]), users, extra)


def fit_scores(prep: Prepared, set_name: str, family: str, params: dict, seed=0):
    """Class scores on the test bundles, averaged over the training draws (one model per draw).
    Returns the scores, the model of the first draw (for importance plots) and the column indices."""
    columns = [prep.names.index(c) for c in set_columns(set_name, prep.names)]
    scores = np.zeros((len(prep.y_test), len(prep.users)))
    first = None
    for k, (X, y) in enumerate([(prep.X_train, prep.y_train), *prep.extra]):
        model = make_model(family, params, seed + k)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model.fit(X[:, columns], y)
            raw = class_scores(model, prep.X_test[:, columns])
        part = np.full_like(scores, -np.inf)
        part[:, model.classes_] = raw
        scores += part
        if first is None:
            first = model
    return scores / (1 + len(prep.extra)), first, columns


def metrics(scores, truth) -> dict:
    true_score = scores[np.arange(len(truth)), truth]
    rank = (scores >= true_score[:, None]).sum(1) - 1  # ties count against the model
    genuine = np.zeros_like(scores, dtype=bool)
    genuine[np.arange(len(truth)), truth] = True
    finite = np.isfinite(scores)
    return {"top1": float(np.mean(rank == 0)), "top3": float(np.mean(rank < 3)),
            "mean_rank": float(np.mean(rank)) + 1,
            "eer": equal_error_rate(scores[genuine & finite], scores[~genuine & finite]),
            "correct": (rank == 0).astype(int).tolist()}


def bootstrap(truth, correct: dict[str, np.ndarray], n=BOOTSTRAP, seed=0) -> dict[str, np.ndarray]:
    """Resample participants; returns resampled top-1 accuracy per key (paired across keys)."""
    users = np.unique(truth)
    rows = {u: np.flatnonzero(truth == u) for u in users}
    rng = np.random.default_rng(seed)
    out = {key: np.empty(n) for key in correct}
    for i in range(n):
        pick = np.concatenate([rows[u] for u in rng.choice(users, len(users))])
        for key, values in correct.items():
            out[key][i] = values[pick].mean()
    return out


def ci(values) -> list[float]:
    return [float(x) for x in np.percentile(values, [2.5, 97.5])]


def _better(a: dict, b: dict | None) -> bool:
    """Selection order: top-1, then top-3, then mean rank; earlier grid entries win ties."""
    if b is None:
        return True
    return (a["top1"], a["top3"], -a["mean_rank"]) > (b["top1"], b["top3"], -b["mean_rank"])


def evaluate(prep: Prepared, sets, families, choices: dict | None, selected: dict | None = None,
             n_boot=BOOTSTRAP, seed=0) -> dict:
    """choices: {(set, family): params} to evaluate, or None to search the grids on this split
    (only for dev). selected: model family per set fixed elsewhere (Day 2); when choices is
    None the family is chosen here, otherwise no family is chosen on this split."""
    table: dict[str, dict[str, dict]] = {}
    for set_name in sets:
        table[set_name] = {}
        for family in families:
            grid = GRIDS[family] if choices is None else [choices[(set_name, family)]]
            best = None
            for params in grid:
                scores, _, _ = fit_scores(prep, set_name, family, params, seed)
                result = {**metrics(scores, prep.y_test), "params": params}
                if _better(result, best):
                    best = result
            table[set_name][family] = best
    if choices is None:
        selected = {}
        for set_name in sets:
            best_family = None
            for family in families:
                if _better(table[set_name][family], table[set_name][best_family] if best_family else None):
                    best_family = family
            selected[set_name] = best_family
    report = {"split": prep.split.name, "description": prep.split.description, "final": prep.split.final,
              "n_users": len(prep.users), "users": prep.users, "chance": 1 / len(prep.users),
              "n_train_bundles": len(prep.train), "n_test_bundles": len(prep.test),
              "n_features": {s: len(set_columns(s, prep.names)) for s in sets},
              "table": table, "selected_family": selected, "comparisons": []}
    if n_boot and len(prep.users) >= 3:
        correct = {f"{s}/{f}": np.array(table[s][f]["correct"]) for s in sets for f in families}
        boot = bootstrap(prep.y_test, correct, n_boot, seed)
        for s in sets:
            for f in families:
                table[s][f]["top1_ci"] = ci(boot[f"{s}/{f}"])
    for a, b, label in COMPARISONS:
        if a not in sets or b not in sets:
            continue
        pairs = [(f, f, False) for f in families] + ([(selected[a], selected[b], True)] if selected else [])
        for fa, fb, chosen in pairs:
            entry = {"a": a, "b": b, "label": label, "family_a": fa, "family_b": fb, "selected": chosen,
                     "diff": table[a][fa]["top1"] - table[b][fb]["top1"]}
            if "top1_ci" in table[a][fa]:
                entry["ci"] = ci(boot[f"{a}/{fa}"] - boot[f"{b}/{fb}"])
            report["comparisons"].append(entry)
    return report


# ---------------------------------------------------------------- descriptive curves
# These re-use the model chosen on Day 2 and only vary the amount of data, so nothing is
# selected here and they are safe to compute on the final split.

def chosen(report: dict, set_name: str) -> tuple[str, dict]:
    """(family, params) used for a feature set on a report: the Day 2 choice when it exists."""
    family = (report.get("selected_family") or {}).get(set_name, "logreg")
    return family, report["table"][set_name][family]["params"]


def sentence_curve(split: StudySplit, report: dict, sets=("A", "C"), sizes=(1, 3, 5, 10),
                   per_session=TRAIN_BUNDLES, test_blocks=("rotating",), seed=0, draws=DRAWS) -> dict[str, list[dict]]:
    """Top-1 accuracy when one sample holds 1, 3, 5 or 10 sentences."""
    out = {s: [] for s in sets if s in report["table"]}
    for size in sizes:
        prep = prepare(split, size, per_session, test_blocks, seed, draws)
        if not len(prep.test):
            continue
        for s in out:
            family, params = chosen(report, s)
            scores, _, _ = fit_scores(prep, s, family, params, seed)
            out[s].append({"sentences": size, "top1": metrics(scores, prep.y_test)["top1"],
                           "n_test": int(len(prep.y_test))})
    return out


def subset(prep: Prepared, keep) -> Prepared:
    """The same prepared split restricted to participants `keep` (indices into prep.users)."""
    keep = sorted(int(k) for k in keep)
    remap = {old: new for new, old in enumerate(keep)}
    tr = np.isin(prep.y_train, keep)
    te = np.isin(prep.y_test, keep)
    return replace(prep, X_train=prep.X_train[tr], y_train=np.array([remap[y] for y in prep.y_train[tr]]),
                   X_test=prep.X_test[te], y_test=np.array([remap[y] for y in prep.y_test[te]]),
                   train=[b for b, k in zip(prep.train, tr) if k], test=[b for b, k in zip(prep.test, te) if k],
                   users=[prep.users[i] for i in keep],
                   extra=[(X[np.isin(y, keep)], np.array([remap[v] for v in y[np.isin(y, keep)]])) for X, y in prep.extra])


def user_curve(prep: Prepared, report: dict, set_name="C", sizes=None, repeats=10, seed=0) -> list[dict]:
    """Top-1 accuracy when the model must pick among k people (random groups of k, averaged)."""
    n = len(prep.users)
    sizes = sizes or sorted({k for k in (2, 3, 5, 10, 15, 20, 30, 50) if k < n} | {n})
    family, params = chosen(report, set_name)
    rng = np.random.default_rng(seed)
    out = []
    for k in sizes:
        values = []
        for _ in range(1 if k == n else repeats):
            part = subset(prep, rng.choice(n, k, replace=False))
            scores, _, _ = fit_scores(part, set_name, family, params, seed)
            values.append(metrics(scores, part.y_test)["top1"])
        out.append({"people": k, "top1": float(np.mean(values)), "chance": 1 / k, "groups": len(values)})
    return out


# ---------------------------------------------------------------- reporting

def _pct(v, interval=None) -> str:
    text = f"{v * 100:.1f}%"
    return f"{text} [{interval[0] * 100:.0f}–{interval[1] * 100:.0f}]" if interval else text


def _params(p: dict) -> str:
    return ", ".join(f"{k}={v}" for k, v in p.items())


def print_report(report: dict):
    print(f"\n## {report['split']}: {report['description']}")
    print(f"참가자 {report['n_users']}명 · 학습 묶음 {report['n_train_bundles']}개 · 평가 묶음 {report['n_test_bundles']}개 "
          f"(5문장 묶음) · 찍기 수준 top-1 {_pct(report['chance'])}")
    if report["n_users"] < 3:
        print("참가자가 3명 미만이라 신뢰구간을 계산하지 않습니다.")
    families = list(next(iter(report["table"].values())))
    print("\n| 특징 조합 | 열 | " + " | ".join(FAMILY_LABELS[f] for f in families) + " |")
    print("|---|---:|" + "---:|" * len(families))
    selected = report["selected_family"]
    for set_name, row in report["table"].items():
        cells = []
        for f in families:
            r = row[f]
            mark = " ★" if selected and selected[set_name] == f else ""
            cells.append(f"{_pct(r['top1'], r.get('top1_ci'))}{mark}")
        print(f"| {set_name} {SET_LABELS[set_name]} | {report['n_features'][set_name]} | " + " | ".join(cells) + " |")
    print("\n값은 top-1 정확도 [95% 신뢰구간]." + (" ★ = Day 2에서 이 조합에 선택된 모델." if selected else
                                         " 기본 하이퍼파라미터, 모델 선택 없음."))
    if selected:
        print("\n| 특징 조합 | 선택 모델 | 하이퍼파라미터 (Day 2 선택) | top-1 | top-3 | EER |")
        print("|---|---|---|---:|---:|---:|")
        for set_name, row in report["table"].items():
            f = selected[set_name]
            r = row[f]
            print(f"| {set_name} | {FAMILY_LABELS[f]} | {_params(r['params'])} | {_pct(r['top1'])} | {_pct(r['top3'])} | {_pct(r['eer'])} |")
    for label in dict.fromkeys(c["label"] for c in report["comparisons"]):
        items = [c for c in report["comparisons"] if c["label"] == label]
        print(f"\n{label} ({items[0]['a']} − {items[0]['b']}, %p):")
        for c in items:
            name = f"선택 모델 ({FAMILY_LABELS[c['family_a']]} vs {FAMILY_LABELS[c['family_b']]})" if c["selected"] \
                else FAMILY_LABELS[c["family_a"]]
            interval = f" [95% CI {c['ci'][0] * 100:+.1f} ~ {c['ci'][1] * 100:+.1f}]" if "ci" in c else ""
            print(f"- {name}: {c['diff'] * 100:+.1f}{interval}")


def load_records(args):
    if args.synthetic:
        from keystroke import records_from_export
        from synthetic import generate
        print("※ 가상(synthetic) 데이터입니다. 파이프라인 동작 점검용이며 실제 성능 추정치가 아닙니다.")
        return [r for data in generate(args.synthetic, args.separability, args.seed) for r in records_from_export(data)]
    if args.db:
        return load_db(args.db)
    return load_exports(args.exports)


def run(records, final=False, sets=tuple(FEATURE_SETS), families=FAMILIES, size=BUNDLE, per_session=TRAIN_BUNDLES,
        test_blocks=("rotating",), n_boot=BOOTSTRAP, seed=0, draws=DRAWS) -> dict:
    splits, notes = make_splits(records, final)
    prepared = {s.name: prepare(s, size, per_session, test_blocks, seed, draws) for s in splits}
    reports, selection = [], None
    for name, prep in prepared.items():
        if not len(prep.test):
            notes.append(f"{name}: 평가 묶음이 없습니다.")
            continue
        if name == "same_day":  # pilot: fixed default hyperparameters, nothing is selected
            choices = {(s, f): DEFAULTS[f] for s in sets for f in families}
            reports.append(evaluate(prep, sets, families, choices, None, n_boot, seed))
        elif name == "dev":
            report = evaluate(prep, sets, families, None, None, n_boot, seed)
            selection = {"params": {f"{s}/{f}": report["table"][s][f]["params"] for s in sets for f in families},
                         "family": dict(report["selected_family"])}
            report["selection"] = selection
            reports.append(report)
        elif selection is None:
            notes.append(f"{name}: Day 2(dev) 결과가 없어 설정을 고를 수 없으므로 건너뜁니다.")
        else:  # hyperparameters and the family per set both come from Day 2
            choices = {(s, f): selection["params"][f"{s}/{f}"] for s in sets for f in families}
            reports.append(evaluate(prep, sets, families, choices, selection["family"], n_boot, seed))
    return {"reports": reports, "notes": notes, "final": final, "bundle": size, "train_bundles": per_session, "draws": draws,
            "test_blocks": list(test_blocks), "prepared": prepared}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--db", type=Path, help="연구 DB (읽기 전용으로 엽니다)")
    source.add_argument("--exports", type=Path, help="세션 JSON export 폴더")
    source.add_argument("--synthetic", type=int, metavar="N", help="가상 참가자 N명 (파이프라인 점검용, 결과 아님)")
    parser.add_argument("--separability", type=float, default=1.0)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--final", action="store_true", help="Day 3 최종 평가 실행 (dev로 설정을 확정한 뒤 한 번만)")
    parser.add_argument("--sets", type=lambda s: s.split(","), default=list(FEATURE_SETS))
    parser.add_argument("--models", type=lambda s: s.split(","), default=list(FAMILIES))
    parser.add_argument("--bundle", type=int, default=BUNDLE, help="묶음당 문장 수")
    parser.add_argument("--train-bundles", type=int, default=TRAIN_BUNDLES, help="학습 세션당 무작위 묶음 수")
    parser.add_argument("--test-blocks", default="rotating", choices=["rotating", "all"],
                        help="평가 문장: 날짜별 문장만(기본, 처음 보는 문장) 또는 공통 포함")
    parser.add_argument("--bootstrap", type=int, default=BOOTSTRAP)
    parser.add_argument("--draws", type=int, default=DRAWS, help="학습 묶음 무작위 추출 횟수 (점수 평균)")
    parser.add_argument("--out", type=Path, help="결과 JSON 저장 경로")
    parser.add_argument("--figures", type=Path, help="발표용 그림 저장 폴더")
    parser.add_argument("--page", action="store_true",
                        help="프로젝트 페이지(site/) 결과 파일 생성. 가상 데이터는 공개되지 않는 별도 파일로 저장")
    args = parser.parse_args(argv)
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")

    records = load_records(args)
    if args.final:
        print("※ 최종 평가(Day 3)입니다. 이 결과를 보고 feature나 모델을 바꾸면 보고 수치가 낙관적이 됩니다.")
    test_blocks = ("rotating",) if args.test_blocks == "rotating" else ("common", "rotating", "legacy")
    result = run(records, args.final, args.sets, args.models, args.bundle, args.train_bundles, test_blocks,
                 args.bootstrap, args.seed, args.draws)
    for report in result["reports"]:
        print_report(report)
    for note in result["notes"]:
        print(f"\n참고: {note}")
    if args.figures:
        from figures import save_figures
        for path in save_figures(result, args.figures, synthetic=bool(args.synthetic)):
            print(f"그림 저장: {path}")
    if args.page:
        from page_results import build, write
        print(f"페이지 결과 저장: {write(build(result, synthetic=bool(args.synthetic), seed=args.seed))}")
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        payload = {k: v for k, v in result.items() if k != "prepared"}
        payload["synthetic"] = bool(args.synthetic)
        args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n결과 저장: {args.out}")


if __name__ == "__main__":
    main()
