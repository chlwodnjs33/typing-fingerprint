"""Presentation figures for analysis/study.py (PNG, light background).

1. accuracy.png   top-1 accuracy per feature set with 95% CI and the chance level
2. pca.png        PCA of training bundles (set C): three participants highlighted, rest gray
3. confusion.png  confusion matrix of the set-C model on the main split
4. importance.png permutation importance of x1-x12, coloured by feature group

The main split is the most final one available: cross_day > dev > same_day.
"""
from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from sklearn.decomposition import PCA  # noqa: E402
from sklearn.impute import SimpleImputer  # noqa: E402
from sklearn.inspection import permutation_importance  # noqa: E402
from sklearn.preprocessing import StandardScaler  # noqa: E402

from milestone import CORRECTION, ERROR, MILESTONE, RHYTHM, SET_LABELS, set_columns  # noqa: E402

SURFACE, INK, INK_2, MUTED, GRID = "#fcfcfb", "#0b0b0b", "#52514e", "#b9b8b2", "#e6e5e0"
SERIES = ["#2a78d6", "#eb6834", "#1baf7a"]          # categorical slots 1-3 (validated all-pairs)
BLUES = ["#fcfcfb", "#cde2fb", "#86b6ef", "#3987e5", "#256abf", "#104281"]
GROUPS = [("입력 리듬", RHYTHM, SERIES[0]), ("오류·삭제", ERROR, SERIES[1]), ("수정 과정", CORRECTION, SERIES[2])]
SPLIT_TITLES = {"cross_day": "Day 1+2 학습 → Day 3", "dev": "Day 1 학습 → Day 2", "same_day": "같은 날 (파일럿)",
                "cross_day_d1": "Day 1 학습 → Day 3"}


def _korean_font() -> str:
    from matplotlib import font_manager
    installed = {f.name for f in font_manager.fontManager.ttflist}
    return next((n for n in ("Malgun Gothic", "AppleGothic", "NanumGothic", "Noto Sans CJK KR") if n in installed),
                "DejaVu Sans")


def _style():
    plt.rcParams.update({
        "font.family": _korean_font(),
        "axes.unicode_minus": False, "figure.facecolor": SURFACE, "axes.facecolor": SURFACE,
        "savefig.facecolor": SURFACE, "axes.edgecolor": MUTED, "axes.labelcolor": INK_2,
        "xtick.color": INK_2, "ytick.color": INK_2, "text.color": INK, "axes.titlesize": 13,
        "axes.titleweight": "bold", "axes.titlelocation": "left", "font.size": 10,
        "axes.spines.top": False, "axes.spines.right": False, "axes.grid": False,
    })


def _main(result):
    by_name = {r["split"]: r for r in result["reports"]}
    for name in ("cross_day", "dev", "same_day"):
        if name in by_name:
            return by_name[name], result["prepared"][name]
    return None, None


def _family(report, set_name):
    return (report["selected_family"] or {}).get(set_name, "logreg")


def _label(family):
    from study import FAMILY_LABELS
    return FAMILY_LABELS[family]


def accuracy_chart(report, path, note):
    sets = list(report["table"])
    rows = [(s, report["table"][s][_family(report, s)]) for s in sets][::-1]
    fig, ax = plt.subplots(figsize=(8, 0.55 * len(rows) + 1.6))
    for i, (s, r) in enumerate(rows):
        if "top1_ci" in r:
            ax.plot(r["top1_ci"], [i, i], color=SERIES[0], lw=2, solid_capstyle="round")
        ax.plot([r["top1"]], [i], "o", ms=9, color=SERIES[0], mec=SURFACE, mew=2)
        ax.text(min(r["top1_ci"][1] if "top1_ci" in r else r["top1"], 1) + 0.02, i, f"{r['top1'] * 100:.0f}%",
                va="center", color=INK, fontsize=10)
    ax.axvline(report["chance"], color=INK_2, lw=1, ls=(0, (4, 3)))
    ax.text(report["chance"] + 0.01, -0.45, f"찍기 {report['chance'] * 100:.0f}%", color=INK_2, fontsize=9, va="center")
    ax.set_ylim(-0.7, len(rows) - 0.5)
    ax.set_yticks(range(len(rows)), [f"{s}  {SET_LABELS[s]}" for s, _ in rows])
    ax.set_xlim(0, 1.12)
    ax.set_xticks(np.linspace(0, 1, 6), [f"{int(x * 100)}%" for x in np.linspace(0, 1, 6)])
    ax.xaxis.grid(True, color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    ax.spines["left"].set_visible(False)
    ax.tick_params(axis="y", length=0)
    ax.set_title(f"5문장으로 누구인지 맞힌 비율 · {SPLIT_TITLES.get(report['split'], report['split'])}")
    ax.set_xlabel("top-1 정확도 (점 = 추정값, 선 = 95% 신뢰구간)")
    families = sorted({_family(report, s) for s in sets})
    fig.text(0.01, 0.01, f"참가자 {report['n_users']}명 · 평가 묶음 {report['n_test_bundles']}개 · 모델: "
             + ", ".join(_label(f) for f in families) + note, color=INK_2, fontsize=8)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    fig.savefig(path, dpi=200)
    plt.close(fig)


def pca_chart(prep, path, note):
    columns = [prep.names.index(c) for c in MILESTONE]
    X = SimpleImputer(strategy="median", keep_empty_features=True).fit_transform(prep.X_train[:, columns])
    S = StandardScaler().fit_transform(X)
    Z = PCA(n_components=2, random_state=0).fit(S)
    pts = Z.transform(S)
    ratio = Z.explained_variance_ratio_
    fig, ax = plt.subplots(figsize=(7, 5.6))
    highlight = list(range(min(3, len(prep.users))))
    others = ~np.isin(prep.y_train, highlight)
    ax.scatter(pts[others, 0], pts[others, 1], s=10, color=MUTED, alpha=0.5, lw=0, label="다른 참가자")
    for slot, u in enumerate(highlight):
        m = prep.y_train == u
        ax.scatter(pts[m, 0], pts[m, 1], s=18, color=SERIES[slot], alpha=0.8, lw=0.6, edgecolor=SURFACE,
                   label=prep.users[u])
    ax.set_xlabel(f"PC1 ({ratio[0] * 100:.0f}% 분산)")
    ax.set_ylabel(f"PC2 ({ratio[1] * 100:.0f}% 분산)")
    ax.set_title("5문장 묶음의 12개 특징 (PCA 2차원)")
    ax.legend(frameon=False, loc="best", fontsize=9)
    fig.text(0.01, 0.01, f"점 하나 = 학습 묶음 하나{note}", color=INK_2, fontsize=8)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(path, dpi=200)
    plt.close(fig)


def confusion_chart(report, prep, path, note):
    from matplotlib.colors import LinearSegmentedColormap
    from study import fit_scores

    family = _family(report, "C")
    params = report["table"]["C"][family]["params"]
    scores, _, _ = fit_scores(prep, "C", family, params)
    pred = scores.argmax(1)
    n = len(prep.users)
    matrix = np.zeros((n, n), dtype=int)
    for t, p in zip(prep.y_test, pred):
        matrix[t, p] += 1
    size = min(9, 3 + 0.3 * n)
    fig, ax = plt.subplots(figsize=(size + 1, size))
    image = ax.imshow(matrix, cmap=LinearSegmentedColormap.from_list("blues", BLUES), vmin=0)
    labels = prep.users if n <= 15 else [""] * n
    ax.set_xticks(range(n), labels, rotation=90, fontsize=8)
    ax.set_yticks(range(n), labels, fontsize=8)
    if n <= 12:
        for i in range(n):
            for j in range(n):
                if matrix[i, j]:
                    ax.text(j, i, matrix[i, j], ha="center", va="center", fontsize=9,
                            color=SURFACE if matrix[i, j] > matrix.max() / 2 else INK)
    ax.set_xlabel("예측한 참가자")
    ax.set_ylabel("실제 참가자")
    ax.set_title(f"혼동 행렬 · 조합 C · {_label(family)} · {SPLIT_TITLES.get(report['split'], report['split'])}")
    for side in ("left", "bottom"):
        ax.spines[side].set_visible(False)
    bar = fig.colorbar(image, ax=ax, fraction=0.046, pad=0.04, label="묶음 수")
    bar.locator = matplotlib.ticker.MaxNLocator(integer=True)
    bar.update_ticks()
    fig.text(0.01, 0.01, f"대각선 = 정답{note}", color=INK_2, fontsize=8)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(path, dpi=200)
    plt.close(fig)


def importance_chart(report, prep, path, note):
    from study import fit_scores

    family = _family(report, "C")
    _, model, columns = fit_scores(prep, "C", family, report["table"]["C"][family]["params"])
    names = set_columns("C", prep.names)
    result = permutation_importance(model, prep.X_test[:, columns], prep.y_test, scoring="accuracy",
                                    n_repeats=30, random_state=0)
    order = np.argsort(result.importances_mean)
    color = {n: c for _, group, c in GROUPS for n in group}
    fig, ax = plt.subplots(figsize=(8, 5.2))
    for i, k in enumerate(order):
        value = result.importances_mean[k]
        ax.barh(i, value, height=0.6, color=color[names[k]], edgecolor=SURFACE, lw=2)
        ax.text(max(value, 0) + 0.003, i, f"{value * 100:+.1f}%p", va="center", fontsize=8, color=INK_2)
    ax.set_yticks(range(len(order)), [names[k].split("_", 1)[0] + "  " + names[k].split("_", 1)[1] for k in order],
                  fontsize=9)
    ax.axvline(0, color=MUTED, lw=1)
    ax.tick_params(axis="y", length=0)
    ax.spines["left"].set_visible(False)
    ax.xaxis.grid(True, color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    handles = [plt.Rectangle((0, 0), 1, 1, color=c) for _, _, c in GROUPS]
    ax.legend(handles, [g for g, _, _ in GROUPS], frameon=False, loc="lower right", fontsize=9)
    ax.xaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda x, _: f"{x * 100:.0f}%p"))
    ax.set_title(f"특징을 섞었을 때 떨어지는 정확도 · 조합 C · {_label(family)}")
    ax.set_xlabel(f"permutation importance (평가 묶음에서 30회 평균){note}")
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


def save_figures(result, directory: Path, synthetic=False) -> list[Path]:
    report, prep = _main(result)
    if report is None:
        return []
    _style()
    directory.mkdir(parents=True, exist_ok=True)
    note = " · 가상 데이터 (실제 결과 아님)" if synthetic else ""
    paths = [directory / name for name in ("accuracy.png", "pca.png", "confusion.png", "importance.png")]
    accuracy_chart(report, paths[0], note)
    pca_chart(prep, paths[1], note)
    if "C" in report["table"]:
        confusion_chart(report, prep, paths[2], note)
        importance_chart(report, prep, paths[3], note)
    else:
        paths = paths[:2]
    return paths
