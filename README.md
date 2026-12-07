# Typing Fingerprints

**Can your phone tell it's you from how you type?**

Course project for SME3006 Machine Learning. Team: Seojun Yang, Sihyun Seol, Jaewon Choi.

**Project page: https://chlwodnjs33.github.io/typing-fingerprint/**

Participants copied short English sentences on their own phones on three days, at least 24 hours apart. A web app logged every change to the text box with a millisecond timestamp, including every backspace. From each sample of five sentences we compute 12 features in three groups: rhythm, errors and deleting, and correction. Classic classifiers (logistic regression, RBF SVM, random forest, gradient boosting) then name the typist. Models and hyperparameters are chosen on Day 2 and tested once on Day 3, on sentences the person has never typed.

## Research questions

1. **RQ1.** Can typos and corrections *alone* identify a person better than chance?
2. **RQ2.** Does adding typo and correction features to rhythm features improve identification? This is the main comparison.
3. **RQ3.** Does it still work on a different day, on sentences the person has never typed?

The page reports the results with 95% intervals and random guessing (1 in the number of people) for comparison.

## Repository layout

```text
site/        Project page (published by GitHub Pages)
  data/      Aggregated numbers the page reads; no raw keystrokes
analysis/    Features, models and the evaluation protocol
  ANALYSIS_PLAN.md   Rules fixed before the final evaluation (Korean)
  study.py           Main analysis: feature sets, model grid, splits, bootstrap
  milestone.py       The 12 features (x1-x12) and typo episodes
slides/      Final talk: deck generator, script, Q&A notes
frontend/    Data collection web app (React)
backend/     Data collection server (FastAPI, SQLite)
scripts/     Start, build and final-run scripts (Windows PowerShell)
tests/       Tests for the analysis and the server
docs/        Protocol and collector documentation (Korean)
```

## Reproducing the analysis

The raw keystroke database is not public (see below), so the analysis can only be rerun by the team. With Python 3.11+:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r analysis\requirements.txt
.\.venv\Scripts\python.exe analysis\study.py --db data\typing.db          # Day 1 -> Day 2 (model selection)
powershell -ExecutionPolicy Bypass -File scripts\final-run.ps1              # one-time Day 3 evaluation
```

`final-run.ps1` freezes a copy of the database, runs the final evaluation once, and writes the page data (`site/data/results.js`, `site/data/dataset.js`) and the slides. It refuses to run a second time. The decision rules are in [analysis/ANALYSIS_PLAN.md](analysis/ANALYSIS_PLAN.md).

To preview the page layout without real data, `analysis/synthetic.py` generates simulated participants. These are never shown as results.

## Data and privacy

- Participation was anonymous: each person got a random code, and no names or contact details are stored with the typing data.
- The raw keystroke log (`data/typing.db`) is not released and is ignored by git. It will be deleted after the course.
- The page and slides show aggregates only. The replay at the top of the page shows team members who agreed to be shown.

## Running the collector

The data collection app runs on a Windows PC and is opened on phones through a personal link. Setup, operation and the data format are documented in Korean in [docs/collector.md](docs/collector.md).

## Citation

```bibtex
@misc{yang2026typingfingerprints,
  title  = {Typing Fingerprints: Can Your Phone Tell It's You
            From How You Type?},
  author = {Yang, Seojun and Seol, Sihyun and Choi, Jaewon},
  year   = {2026},
  note   = {SME3006 Machine Learning course project,
            Inha University},
  url    = {https://chlwodnjs33.github.io/typing-fingerprint/}
}
```
