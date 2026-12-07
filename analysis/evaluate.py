"""Identification / verification evaluation for typing fingerprints.

  python analysis/evaluate.py --db data/typing.db --describe
  python analysis/evaluate.py --db data/typing.db                       # within_session + dev (D1 -> D2)
  python analysis/evaluate.py --db data/typing.db --final --out data/analysis/final.json   # Day 3, run once
  python analysis/evaluate.py --exports data/exports
  python analysis/evaluate.py --synthetic 20 --final                    # pipeline check only, NOT a result

Protocol discipline: choose features/models with `dev` (train Day 1, test Day 2). The
final Day 3 protocols (`cross_day`, `cross_device`) run only with --final; changing the
method after looking at them makes the reported numbers optimistic.

Models are trained on single sentences. A test decision fuses (averages) the scores of
k consecutive sentences from one test session, so k=12 means "judge from 12 sentences".
Sessions are ordered practice / common 12 / rotating 12, so windows never mix blocks.
Verification EER is closed-set: impostor attempts come from other enrolled participants.
Confidence intervals: 95% percentile bootstrap over participants.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
import warnings
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_curve
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent))
from keystroke import (ANALYSIS_BLOCKS, TrialRecord, aligned_intervals, feature_matrix,  # noqa: E402
                       load_db, load_exports, sample_features, top_digraphs)

DEFAULT_KS = (1, 3, 6, 12)
BOOTSTRAP = 1000


# ---------------------------------------------------------------- models
# Interface: fit(X, y, names, records) / scores(X, records) -> (n, classes), higher = more
# likely. A NaN row means the model cannot score that sentence (e.g. fixed_text on a
# rotating sentence); it is ignored when fusing a window.

def _prep():
    return [SimpleImputer(strategy="median", keep_empty_features=True), StandardScaler()]


class SpeedOnly:
    """Baseline: one global feature (median inter-key interval). Beats chance only via speed."""
    name = "speed_only"

    def fit(self, X, y, names, records=None):
        self.col = names.index("iki_median_ms")
        x = np.log(X[:, self.col])
        self.fill = np.nanmedian(x)
        x = np.where(np.isnan(x), self.fill, x)
        self.classes_ = np.unique(y)
        self.center = np.array([np.median(x[y == c]) for c in self.classes_])
        self.scale = float(np.std(x)) or 1.0
        return self

    def scores(self, X, records=None):
        x = np.log(X[:, self.col])
        x = np.where(np.isnan(x), self.fill, x)
        return -np.abs(x[:, None] - self.center[None, :]) / self.scale


class ScaledManhattan:
    """Per-person template with scaled Manhattan distance (Killourhy & Maxion style)."""
    name = "manhattan"

    def fit(self, X, y, names, records=None):
        self.prep = make_pipeline(*_prep())
        Z = self.prep.fit_transform(X)
        self.classes_ = np.unique(y)
        pooled = np.abs(Z - Z.mean(0)).mean(0) + 1e-6
        self.mu, self.mad = [], []
        for c in self.classes_:
            Zc = Z[y == c]
            n = len(Zc)
            self.mu.append(Zc.mean(0))
            # Shrink each person's spread towards the pooled spread when samples are few.
            self.mad.append((n * np.abs(Zc - Zc.mean(0)).mean(0) + 3 * pooled) / (n + 3) + 1e-6)
        self.mu, self.mad = np.array(self.mu), np.array(self.mad)
        return self

    def scores(self, X, records=None):
        Z = self.prep.transform(X)
        return -np.mean(np.abs(Z[:, None, :] - self.mu[None]) / self.mad[None], axis=2)


class Classifier:
    def __init__(self, name, estimator):
        self.name, self.estimator = name, estimator

    def fit(self, X, y, names, records=None):
        self.pipe = make_pipeline(*_prep(), self.estimator).fit(X, y)
        self.classes_ = self.pipe.classes_
        return self

    def scores(self, X, records=None):
        return np.log(self.pipe.predict_proba(X) + 1e-3)


class FixedText:
    """Same-sentence comparison for prompts seen in training (the common block).

    Each sentence becomes a vector of log intervals per character position, centred on
    its own mean so that the template keeps the rhythm *shape* and is less sensitive to
    overall speed drift between days/phones. Per person and prompt: mean and spread;
    score = -scaled Manhattan distance averaged over positions present in both.
    """
    name = "fixed_text"

    @staticmethod
    def vector(record):
        v = aligned_intervals(record)
        return v - np.nanmean(v) if np.isfinite(v).sum() >= 3 else np.full_like(v, np.nan)

    def fit(self, X, y, names, records):
        self.classes_ = np.unique(y)
        grouped: dict[tuple[str, str], list[np.ndarray]] = {}
        for record, label in zip(records, y):
            if record.block == "common":
                grouped.setdefault((record.prompt_id, label), []).append(self.vector(record))
        self.templates = {}
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)  # all-NaN positions stay NaN
            for prompt in {p for p, _ in grouped}:
                stacks = {c: np.array(grouped[(prompt, c)]) for c in self.classes_ if (prompt, c) in grouped}
                if len(stacks) != len(self.classes_):
                    continue  # compare only prompts every enrolled person has typed
                pooled = np.nanmean(np.abs(np.vstack([s - np.nanmean(s, 0) for s in stacks.values()])), 0) + 0.05
                self.templates[prompt] = []
                for c in self.classes_:
                    s = stacks[c]
                    n = np.isfinite(s).sum(0)
                    mu = np.nanmean(s, 0)
                    spread = np.nan_to_num(np.nanmean(np.abs(s - mu), 0))
                    self.templates[prompt].append((mu, (n * spread + 3 * pooled) / (n + 3)))
        return self

    def scores(self, X, records):
        out = np.full((len(records), len(self.classes_)), np.nan)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            for i, record in enumerate(records):
                if record.prompt_id not in self.templates:
                    continue
                v = self.vector(record)
                distances = [np.nanmean(np.abs(v - mu) / mad) for mu, mad in self.templates[record.prompt_id]]
                if np.all(np.isfinite(distances)):
                    out[i] = -np.array(distances)
        return out


def _zscore(S):
    return (S - S.mean(1, keepdims=True)) / (S.std(1, keepdims=True) + 1e-9)


class Combined:
    """Score fusion: z-normalised logreg (all sentences) + fixed_text (common sentences)."""
    name = "combined"

    def fit(self, X, y, names, records):
        self.parts = [make_model("logreg").fit(X, y, names, records), FixedText().fit(X, y, names, records)]
        self.classes_ = self.parts[0].classes_
        return self

    def scores(self, X, records):
        free, fixed = (_zscore(part.scores(X, records)) for part in self.parts)
        return np.where(np.isnan(fixed), free, (free + fixed) / 2)


def make_model(name: str):
    if name == "speed_only":
        return SpeedOnly()
    if name == "manhattan":
        return ScaledManhattan()
    if name == "logreg":
        return Classifier("logreg", LogisticRegression(C=0.5, max_iter=5000))
    if name == "rf":
        return Classifier("rf", RandomForestClassifier(n_estimators=300, min_samples_leaf=2, random_state=0))
    if name == "fixed_text":
        return FixedText()
    if name == "combined":
        return Combined()
    raise ValueError(f"unknown model {name}")


MODELS = ("speed_only", "manhattan", "logreg", "rf", "fixed_text", "combined")


# ---------------------------------------------------------------- metrics

def equal_error_rate(genuine, impostor) -> float:
    labels = np.r_[np.ones(len(genuine)), np.zeros(len(impostor))]
    # keep every threshold: the default drops ROC points and can skip the one nearest the EER
    fpr, tpr, _ = roc_curve(labels, np.r_[genuine, impostor], drop_intermediate=False)
    fnr = 1 - tpr
    i = int(np.argmin(np.abs(fnr - fpr)))
    return float((fpr[i] + fnr[i]) / 2)


def decision_metrics(fused, truth):
    true_score = fused[np.arange(len(truth)), truth]
    rank = (fused >= true_score[:, None]).sum(1) - 1  # ties count against the model
    genuine = np.zeros_like(fused, dtype=bool)
    genuine[np.arange(len(truth)), truth] = True
    return float(np.mean(rank == 0)), float(np.mean(rank < 3)), equal_error_rate(fused[genuine], fused[~genuine])


def bootstrap_ci(fused, truth, seed=0, n=BOOTSTRAP):
    """95% CI for top-1 and EER, resampling participants (not decisions) with replacement."""
    users = np.unique(truth)
    rows = {u: np.flatnonzero(truth == u) for u in users}
    rng = np.random.default_rng(seed)
    top1, eer = [], []
    for _ in range(n):
        pick = np.concatenate([rows[u] for u in rng.choice(users, len(users))])
        t1, _, e = decision_metrics(fused[pick], truth[pick])
        top1.append(t1)
        eer.append(e)
    return [float(x) for x in np.percentile(top1, [2.5, 97.5])], [float(x) for x in np.percentile(eer, [2.5, 97.5])]


# ---------------------------------------------------------------- protocols

@dataclass
class Split:
    name: str
    description: str
    train: list[TrialRecord]
    test: list[TrialRecord]


def analysis_trials(records):
    return [r for r in records if r.block in ANALYSIS_BLOCKS and r.completed and r.keystrokes]


def _by_session(records):
    sessions: dict[str, list[TrialRecord]] = {}
    for r in records:
        sessions.setdefault(r.session_id, []).append(r)
    return {sid: sorted(items, key=lambda r: r.ordinal) for sid, items in sessions.items()}


def make_splits(records, protocol="all", final=False, train_days=None, test_day=None) -> tuple[list[Split], list[str]]:
    """Build train/test splits. Final (Day 3) protocols require final=True."""
    pool = analysis_trials(records)
    own = [r for r in pool if r.device_role == "own"]
    other = [r for r in pool if r.device_role == "other"]
    days = sorted({r.day for r in own})
    splits, notes = [], []
    wanted = lambda name: protocol in (name, "all")  # noqa: E731

    if wanted("within_session"):
        train, test = [], []
        for items in _by_session(pool).values():
            train += items[0::2]
            test += items[1::2]
        splits.append(Split("within_session", "같은 세션의 짝수 번째 문장으로 학습, 홀수 번째로 평가. 같은 날·같은 자리라 낙관적인 상한이고, 같은 문장이 학습에 없어 fixed_text는 적용 불가", train, test))

    if wanted("dev"):
        trd, td = train_days or [1], test_day or 2
        if td in days and any(d in days for d in trd):
            splits.append(Split("dev", f"[개발용·모델 선택] 학습 Day {trd} 본인 폰 → 평가 Day {td} 본인 폰",
                                [r for r in own if r.day in trd], [r for r in own if r.day == td]))
        else:
            notes.append(f"dev: 본인 폰 Day {trd}와 Day {td} 데이터가 필요 (현재 날짜: {days or '없음'})")

    if wanted("cross_day") or wanted("cross_device"):
        trd = train_days or [1, 2]
        if not final:
            notes.append("cross_day / cross_device: 최종 평가는 --final을 붙였을 때만 실행합니다 (Day 3 결과를 보고 방법을 고치지 않기 위해)")
        else:
            train = [r for r in own if r.day in trd]
            if wanted("cross_day"):
                td = test_day or 3
                test = [r for r in own if r.day == td]
                if train and test:
                    splits.append(Split("cross_day", f"[최종] 학습 Day {trd} 본인 폰 → 평가 Day {td} 본인 폰", train, test))
                else:
                    notes.append(f"cross_day: 본인 폰 Day {trd}와 Day {td} 데이터가 필요 (현재 날짜: {days or '없음'})")
            if wanted("cross_device"):
                if train and other:
                    splits.append(Split("cross_device", f"[최종] 학습 Day {trd} 본인 폰 → 평가 다른 폰. cross_day와 학습이 같으므로 두 결과의 차이 = 기기 효과", train, other))
                else:
                    notes.append("cross_device: 다른 폰(Day 3 other) 세션과 본인 폰 학습 데이터가 필요")
    return splits, notes


def windows(test, k):
    """Non-overlapping runs of k consecutive sentences inside each test session."""
    out = []
    for items in _by_session(test).values():
        for start in range(0, len(items) - k + 1, k):
            out.append(items[start:start + k])
    return out


def evaluate_split(split: Split, ks=DEFAULT_KS, models=MODELS, digraph_k=30, bootstrap=BOOTSTRAP) -> dict:
    users = sorted({r.participant for r in split.train} & {r.participant for r in split.test})
    summary = {"protocol": split.name, "description": split.description, "n_users": len(users)}
    if len(users) < 2:
        return {**summary, "skipped": f"학습·평가 데이터가 모두 있는 참가자 {len(users)}명 (2명 이상 필요)"}
    train = [r for r in split.train if r.participant in users]
    test = [r for r in split.test if r.participant in users]
    digraphs = top_digraphs(sorted({r.prompt for r in train}), digraph_k)
    X, names = feature_matrix([[r] for r in train], digraphs)
    Xt, _ = feature_matrix([[r] for r in test], digraphs)
    y = np.array([r.participant for r in train])
    row = {id(r): i for i, r in enumerate(test)}
    results, unavailable = [], []
    for model_name in models:
        model = make_model(model_name).fit(X, y, names, train)
        S = model.scores(Xt, test)
        classes = list(model.classes_)
        produced = False
        for k in ks:
            groups, fused = [], []
            for group in windows(test, k):
                block = S[[row[id(r)] for r in group]]
                block = block[~np.isnan(block).any(1)]
                if len(block):
                    groups.append(group)
                    fused.append(block.mean(0))
            if not groups:
                continue
            produced = True
            fused = np.array(fused)
            truth = np.array([classes.index(g[0].participant) for g in groups])
            top1, top3, eer = decision_metrics(fused, truth)
            item = {"model": model_name, "k": k, "decisions": len(groups), "top1": top1, "top3": top3, "eer": eer}
            if bootstrap and len(users) >= 3:
                item["top1_ci"], item["eer_ci"] = bootstrap_ci(fused, truth, n=bootstrap)
            results.append(item)
        if not produced:
            unavailable.append(model_name)
    return {**summary, "n_train_sentences": len(train), "n_test_sentences": len(test),
            "chance_top1": 1 / len(users), "n_features": len(names), "results": results,
            "unavailable_models": unavailable}


# ---------------------------------------------------------------- reporting

def _pct(value, ci=None):
    return f"{value:.0%}" + (f" [{ci[0]:.0%}–{ci[1]:.0%}]" if ci else "")


def print_report(report: dict):
    print(f"\n## {report['protocol']}: {report['description']}")
    if "skipped" in report:
        print(f"건너뜀: {report['skipped']}")
        return
    print(f"참가자 {report['n_users']}명 · 학습 {report['n_train_sentences']}문장 · 평가 {report['n_test_sentences']}문장 · "
          f"feature {report['n_features']}개 · 찍기 top-1 = {report['chance_top1']:.1%}")
    if report["n_users"] < 3:
        print("(참가자 3명 미만: 신뢰구간 생략)")
    print("\n| 모델 | 판정당 문장 수 | 판정 횟수 | top-1 [95% CI] | top-3 | EER [95% CI] |")
    print("|---|---:|---:|---:|---:|---:|")
    for r in report["results"]:
        print(f"| {r['model']} | {r['k']} | {r['decisions']} | {_pct(r['top1'], r.get('top1_ci'))} | "
              f"{r['top3']:.0%} | {_pct(r['eer'], r.get('eer_ci'))} |")
    if report["unavailable_models"]:
        print(f"\n적용할 수 없는 모델: {', '.join(report['unavailable_models'])}")


def describe(records):
    print("| 참가자 | Day | 기기 | 기기 코드 | 분석 문장 | 연습 | 키 입력 | 키 간격 중앙값 | 삭제 비율 | 오타 잔존 |")
    print("|---|---:|---|---|---:|---:|---:|---:|---:|---:|")
    sessions = _by_session([r for r in records if r.completed])
    for items in sorted(sessions.values(), key=lambda s: (s[0].participant, s[0].day, s[0].device_role)):
        first = items[0]
        used = [r for r in items if r.block in ANALYSIS_BLOCKS]
        f = sample_features(used, []) if used else {}
        fmt = lambda v, p="{:.0f}": "-" if v is None or v != v else p.format(v)  # noqa: E731
        print(f"| {first.participant} | {first.day} | {first.device_role} | {first.device_id} | {len(used)} | "
              f"{sum(r.block == 'practice' for r in items)} | {sum(len(r.keystrokes) for r in used)} | "
              f"{fmt(f.get('iki_median_ms'), '{:.0f}ms')} | {fmt(f.get('delete_rate'), '{:.1%}')} | {fmt(f.get('uncorrected_error'), '{:.1%}')} |")


def dump_features(records, path: Path):
    pool = analysis_trials(records)
    digraphs = top_digraphs(sorted({r.prompt for r in pool}))
    X, names = feature_matrix([[r] for r in pool], digraphs)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["participant", "session_id", "day", "device_role", "ordinal", "block", "prompt_id", *names])
        for r, values in zip(pool, X):
            writer.writerow([r.participant, r.session_id, r.day, r.device_role, r.ordinal, r.block, r.prompt_id,
                             *["" if np.isnan(v) else round(float(v), 4) for v in values]])
    print(f"문장 {len(pool)}개의 feature를 저장했습니다: {path}")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--db", type=Path, help="연구 DB (읽기 전용으로 엽니다)")
    source.add_argument("--exports", type=Path, help="세션 JSON export 폴더")
    source.add_argument("--synthetic", type=int, metavar="N", help="가상 참가자 N명 (파이프라인 점검용, 결과 아님)")
    parser.add_argument("--separability", type=float, default=1.0, help="--synthetic 개인차 크기 (0이면 모두 동일)")
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--protocol", default="all", choices=["all", "within_session", "dev", "cross_day", "cross_device"])
    parser.add_argument("--final", action="store_true", help="Day 3 최종 평가 실행 (방법을 확정한 뒤 한 번만)")
    parser.add_argument("--train-days", type=lambda s: [int(x) for x in s.split(",")])
    parser.add_argument("--test-day", type=int)
    parser.add_argument("--ks", type=lambda s: [int(x) for x in s.split(",")], default=list(DEFAULT_KS))
    parser.add_argument("--models", type=lambda s: s.split(","), default=list(MODELS))
    parser.add_argument("--bootstrap", type=int, default=BOOTSTRAP, help="신뢰구간 반복 횟수 (0이면 생략)")
    parser.add_argument("--include-legacy", action="store_true", help="v1 세션도 포함 (Day 라벨로 날짜 추정)")
    parser.add_argument("--describe", action="store_true", help="세션별 수집 현황만 출력")
    parser.add_argument("--dump-features", type=Path, help="문장별 feature CSV 저장")
    parser.add_argument("--out", type=Path, help="결과 JSON 저장 경로")
    args = parser.parse_args(argv)
    if not sys.stdout.isatty():  # pipes/files on Windows default to the ANSI code page
        sys.stdout.reconfigure(encoding="utf-8")

    if args.synthetic:
        from synthetic import generate
        from keystroke import records_from_export
        print("※ 가상(synthetic) 데이터입니다. 파이프라인 동작 점검용이며 실제 성능 추정치가 아닙니다.")
        records = [r for data in generate(args.synthetic, args.separability, args.seed) for r in records_from_export(data)]
    elif args.db:
        records = load_db(args.db, include_legacy=args.include_legacy)
    else:
        records = load_exports(args.exports, include_legacy=args.include_legacy)

    if args.describe:
        describe(records)
        return
    if args.dump_features:
        dump_features(records, args.dump_features)
        return
    if args.final:
        print("※ 최종 평가(Day 3)입니다. 이 결과를 보고 feature나 모델을 바꾸면 보고 수치가 낙관적이 됩니다.")
    splits, notes = make_splits(records, args.protocol, args.final, args.train_days, args.test_day)
    reports = [evaluate_split(split, args.ks, args.models, bootstrap=args.bootstrap) for split in splits]
    for report in reports:
        print_report(report)
    for note in notes:
        print(f"\n참고: {note}")
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps({"reports": reports, "notes": notes, "final": args.final,
                                        "synthetic": bool(args.synthetic)}, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n결과 저장: {args.out}")


if __name__ == "__main__":
    main()
