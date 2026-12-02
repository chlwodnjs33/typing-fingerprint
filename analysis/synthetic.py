"""SYNTHETIC typing sessions for testing the analysis pipeline only.

Numbers obtained from this data say nothing about real typing. They only show that the
pipeline runs end to end, has no label leakage (separability=0 -> chance level) and
responds to person-specific signal. Never mix this output with research data.

Each simulated person has a typing speed, per-digraph rhythm, word-boundary pause,
error rate, error-noticing delay and Shift timing. Each day adds a small drift; the
"other" phone adds a device effect. Events mimic the v2 export format (iOS style:
integer ms, Shift keydown before capitals, delete-then-retype corrections).
"""
from __future__ import annotations

import csv
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROWS = ("qwertyuiop", "asdfghjkl", "zxcvbnm")


def _prompt_set(set_id: str, block: str) -> list[dict]:
    with (ROOT / "data" / "prompts" / f"set_{set_id}.csv").open(encoding="utf-8-sig", newline="") as handle:
        rows = sorted(csv.DictReader(handle), key=lambda r: int(r["order_index"]))
    return [{"prompt_id": r["prompt_id"], "set_id": r["set_id"], "sentence": r["sentence"],
             "order_index": int(r["order_index"]), "block_id": block, "set_type": block} for r in rows]


def _neighbor(ch: str, rng: random.Random) -> str:
    for row in ROWS:
        i = row.find(ch.lower())
        if i >= 0:
            options = [row[j] for j in (i - 1, i + 1) if 0 <= j < len(row)]
            return rng.choice(options)
    return ch


class _Person:
    def __init__(self, seed: int, s: float):
        self.rng = random.Random(seed)
        g = lambda sd: math.exp(s * self.rng.gauss(0, sd))  # noqa: E731
        self.s = s
        self.base = 250 * g(0.25)
        self.sigma = 0.35
        self.space = g(0.3)
        self.error = 0.03 * g(0.6)
        self.react = 380 * g(0.3)
        self.carry = min(0.75, 0.3 * g(0.8))   # chance to keep typing before noticing an error
        self.delete_gap = 150 * g(0.3)         # interval between consecutive backspaces
        self.shift = 170 * g(0.3)
        self.digraphs: dict[str, float] = {}

    def digraph(self, pair: str) -> float:
        if pair not in self.digraphs:
            self.digraphs[pair] = math.exp(self.s * self.rng.gauss(0, 0.25))
        return self.digraphs[pair]


def _trial_events(person, sentence, trial_id, segment, drift, device, rng):
    events, text, t = [], "", rng.uniform(600, 1500)

    def add(kind, before, after, key=None, input_type=None):
        events.append({"event_index": len(events), "event_type": kind, "client_timestamp_ms": float(round(t)),
                       "text_before": before, "text_after": after, "key": key, "input_type": input_type,
                       "trial_id": trial_id, "clock_segment_id": segment, "document_id": segment})

    def interval(prev, ch):
        m = person.base * drift * device["speed"]
        if prev and prev.isalpha() and ch.isalpha():
            pair = prev.lower() + ch.lower()
            m *= person.digraph(pair) * device["digraphs"].setdefault(pair, math.exp(rng.gauss(0, device["sd"])))
        if ch == " " or prev == " ":
            m *= person.space
        return max(40.0, m * math.exp(rng.gauss(0, person.sigma)))

    add("trial_start", "", "")
    t += rng.uniform(300, 900)
    add("focus", "", "")
    prev = None
    for i, ch in enumerate(sentence):
        gap = interval(prev, ch) if prev else rng.uniform(500, 1200)
        if ch.isupper():
            lead = min(person.shift * math.exp(rng.gauss(0, 0.2)), gap * 0.8)
            t += gap - lead
            add("keydown", text, text, key="Shift")
            t += lead
        else:
            t += gap
        if ch.isalpha() and rng.random() < person.error:
            typed = text + _neighbor(ch, rng)
            add("input", text, typed, input_type="insertText")
            # Keep typing the following letters until the error is noticed, then backspace.
            while rng.random() < person.carry and i + len(typed) - len(text) < len(sentence) and len(typed) - len(text) < 5:
                nxt = sentence[i + len(typed) - len(text)]
                t += interval(typed[-1], nxt)
                add("input", typed, typed + nxt, input_type="insertText")
                typed += nxt
            t += person.react * math.exp(rng.gauss(0, 0.3))
            while len(typed) > len(text):
                add("input", typed, typed[:-1], input_type="deleteContentBackward")
                typed = typed[:-1]
                t += person.delete_gap * math.exp(rng.gauss(0, 0.25))
            t += person.base * math.exp(rng.gauss(0, person.sigma))
        add("input", text, text + ch, input_type="insertText")
        text += ch
        prev = ch
    t += rng.uniform(400, 1000)
    add("submit", text, text)
    return events, text


def generate(n_users: int = 10, separability: float = 1.0, seed: int = 0,
             days=(1, 2, 3), other_device: bool = True) -> list[dict]:
    """Return synthetic v2-style session exports (participants S001, S002, ...)."""
    rng = random.Random(seed)
    practice, common = _prompt_set("FP_PR", "practice"), _prompt_set("FP_COMMON", "common")
    exports = []
    for number in range(1, n_users + 1):
        person = _Person(rng.randrange(1 << 30), separability)
        own = {"speed": 1.0, "digraphs": {}, "sd": 0.0}
        other = {"speed": math.exp(rng.gauss(0, 0.12)), "digraphs": {}, "sd": 0.12}
        conditions = [(day, "own") for day in days] + ([(3, "other")] if other_device and 3 in days else [])
        for day, role in conditions:
            rotating = _prompt_set(f"FP_R{(number - 1 + day - 1) % 3 + 1}", "rotating")
            prompts = practice + common + rotating
            session_id = f"synthetic-S{number:03}-d{day}-{role}"
            drift = math.exp(rng.gauss(0, 0.06))
            trials, events = [], []
            for ordinal, prompt in enumerate(prompts):
                trial_id = f"{session_id}-t{ordinal:02}"
                trial_events, text = _trial_events(person, prompt["sentence"], trial_id, f"{session_id}-doc",
                                                   drift, own if role == "own" else other, rng)
                events += trial_events
                trials.append({"trial_id": trial_id, "ordinal": ordinal, "prompt_id": prompt["prompt_id"],
                               "submitted_text": text, "is_completed": True})
            exports.append({"schema_version": 2, "synthetic": True,
                            "session": {"session_id": session_id, "participant_id": f"S{number:03}",
                                        "label": f"Day {day}", "day_index": day, "device_role": role,
                                        "device_id": f"OWN-S{number:03}" if role == "own" else "LAB-01",
                                        "prompts": prompts},
                            "trials": trials, "events": events})
    return exports
