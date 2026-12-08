// Final presentation deck (Dec 9, 8 minutes, 14 slides; speaker notes start with a time cue), built from the same data as the project page.
//
//   cd slides && npm install                         (once: pptxgenjs, qrcode)
//   python slides/deck_stats.py --db data/typing.db  (dataset numbers, aggregate only)
//   node slides/build_deck.js                        -> slides/typing_fingerprint_final.pptx
//
// Results come from site/data/results.js (written by analysis/study.py --final --page on Dec 8).
// While it is null, the result slides show a placeholder. A synthetic preview can be built with
//   node slides/build_deck.js --results site/data/results-synthetic.js --out <somewhere else>
// and is stamped "Synthetic preview" on every result slide; it is never written to the final file name.
// Design tokens follow site/DESIGN.md.
"use strict";
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const QRCode = require("qrcode");

const ROOT = path.resolve(__dirname, "..");
const SKILL_THEME = path.resolve(ROOT, "..", ".claude", "skills", "pptx", "scripts", "apply_theme.js");
const FINAL_OUT = path.join(__dirname, "typing_fingerprint_final.pptx");
const PAGE_URL = "https://chlwodnjs33.github.io/typing-fingerprint/";

const args = process.argv.slice(2);
const arg = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const resultsFile = path.resolve(arg("--results", path.join(ROOT, "site", "data", "results.js")));
const OUT = path.resolve(arg("--out", FINAL_OUT));

// ---------------------------------------------------------------- data
function loadJs(file) {
  const s = fs.readFileSync(file, "utf8");
  const body = s.slice(s.indexOf("=") + 1).trim().replace(/;\s*(\/\/[^\n]*)?\s*$/, "");
  return JSON.parse(body);
}
const REPLAY = loadJs(path.join(ROOT, "site", "data", "replay.js"));
const STATS = loadJs(path.join(ROOT, "site", "data", "typing-stats.js"));
const DS = JSON.parse(fs.readFileSync(path.join(__dirname, "deck_stats.json"), "utf8"));
const R = fs.existsSync(resultsFile) ? loadJs(resultsFile) : null;
// planned secondary results (analysis/secondary_page.py), only next to the real final results
const secondaryFile = path.join(ROOT, "site", "data", "secondary.js");
const SEC = R && R.status === "final" && resultsFile === path.join(ROOT, "site", "data", "results.js") && fs.existsSync(secondaryFile) ? loadJs(secondaryFile) : null;
const SYNTH = R && R.status === "synthetic";
if (SYNTH && OUT === FINAL_OUT) throw new Error("Synthetic results must not be written to the final deck. Pass --out to a preview path.");

// ---------------------------------------------------------------- design tokens (site/DESIGN.md)
const HEX = {
  ink: "15202E", paper: "FFFFFF", panel: "F4F6F9", navy: "1E3A5F", slate: "556274", rule: "D6DCE4",
  key: "257DE0", bksp: "F47230", fresh: "00B894", base: "8F8F8F", bkspText: "B3460C", grid: "E6EAF0",
};
const THEME = {
  name: "Typing Fingerprints",
  headFontFace: "Pretendard", bodyFontFace: "Pretendard",
  colors: {
    dk1: HEX.ink, lt1: HEX.paper, dk2: HEX.navy, lt2: HEX.panel,
    accent1: HEX.key, accent2: HEX.bksp, accent3: HEX.fresh, accent4: HEX.base, accent5: HEX.slate, accent6: HEX.bkspText,
    hlink: HEX.navy, folHlink: HEX.slate,
  },
};
const MONO = "Consolas"; // typed text only, like JetBrains Mono on the page (ships with Office)

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "Typing Fingerprints: Can your phone tell it's you from how you type?";
pres.author = "Seojun Yang, Sihyun Seol, Jaewon Choi";
const C = pres.SchemeColor;
const COL = { ink: C.text1, paper: C.background1, navy: C.text2, panel: C.background2, key: C.accent1, bksp: C.accent2,
  fresh: C.accent3, base: C.accent4, slate: C.accent5, bkspText: C.accent6 };

// ---------------------------------------------------------------- layouts
const W = 13.333, M = 0.6, CW = W - 2 * M;
pres.defineSlideMaster({
  title: "Title Dark", background: { color: HEX.ink },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 1.55, w: 11.7, h: 1.2, fontSize: 60, bold: true, color: COL.paper, valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "subtitle", type: "body", x: 0.8, y: 2.9, w: 11.7, h: 0.7, fontSize: 26, color: COL.panel, valign: "top", align: "left", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "Content", background: { color: HEX.paper },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.42, w: CW, h: 0.75, fontSize: 34, bold: true, color: COL.ink, valign: "top", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "lead", type: "body", x: M, y: 1.2, w: CW, h: 0.8, fontSize: 19, color: COL.slate, valign: "top", align: "left", margin: 0 }, text: "" } },
    { text: { text: "Typing Fingerprints", options: { x: M, y: 7.0, w: 4, h: 0.3, fontSize: 11, color: COL.slate, margin: 0 } } },
  ],
  slideNumber: { x: 12.13, y: 7.0, w: 0.6, h: 0.3, fontSize: 11, color: HEX.slate, align: "right", margin: 0 },
});
pres.defineSlideMaster({
  title: "Closing Dark", background: { color: HEX.ink },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 0.9, w: 8.4, h: 2.9, fontSize: 40, bold: true, color: COL.paper, valign: "top", align: "left", margin: 0 }, text: "" } },
  ],
});

// ---------------------------------------------------------------- helpers
const text = (slide, t, o) => slide.addText(t, { isTextBox: true, margin: 0, color: COL.ink, fontSize: 16, valign: "top", ...o });
const rect = (slide, o) => slide.addShape(pres.shapes.RECTANGLE, { line: { type: "none" }, ...o });
const rrect = (slide, o) => slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { rectRadius: 0.12, line: { type: "none" }, ...o });
const line = (slide, x1, y1, x2, y2, color, width = 1.25, extra = {}) =>
  slide.addShape(pres.shapes.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
    flipH: x2 < x1, line: { color, width, ...extra } });
const pct = v => v == null || Number.isNaN(v) ? "–" : (v < 0.095 ? (v * 100).toFixed(1) : String(Math.round(v * 100))) + "%";
const ciText = ci => ci ? `${Math.round(ci[0] * 100)}–${Math.round(ci[1] * 100)}%` : "";
const signed = d => Math.round(d * 100) === 0 ? "0" : `${d > 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))}`;
const points = d => `${signed(d)} points`;
const num = n => n.toLocaleString("en-US");
let lastSection = null;
const newSlide = (masterName, section) => {
  if (section !== lastSection) { pres.addSection({ title: section }); lastSection = section; }
  return pres.addSlide({ masterName, sectionTitle: section });
};
const content = (title, lead, section) => {
  const s = newSlide("Content", section);
  s.addText(title, { placeholder: "title" });
  s.addText(lead, { placeholder: "lead", bullet: false });
  return s;
};
const chartText = () => ({
  catAxisLabelColor: HEX.slate, valAxisLabelColor: HEX.slate, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
  dataLabelFontFace: "+mn-lt", legendFontFace: "+mn-lt", titleFontFace: "+mn-lt",
  catAxisLabelFontSize: 14, valAxisLabelFontSize: 12, dataLabelFontSize: 14, dataLabelColor: HEX.ink, legendFontSize: 14, legendColor: HEX.ink,
  valGridLine: { color: HEX.grid, size: 0.75 }, catGridLine: { style: "none" }, catAxisLineShow: true, catAxisLineColor: HEX.rule,
  valAxisLineShow: false, showLegend: false,
});
function pending(slide, x, y, w, h, what) {
  rrect(slide, { x, y, w, h, fill: { color: COL.panel } });
  text(slide, [{ text: what, options: { bold: true, color: COL.ink, breakLine: true } },
    { text: "Computed once on Dec 8 from the Day 3 test, then filled in here.", options: { color: COL.slate } }],
  { x: x + 0.4, y, w: w - 0.8, h, fontSize: 18, valign: "middle", align: "center" });
}
function stamp(slide, dark) {
  if (SYNTH) text(slide, "Synthetic preview, not results", { x: 8.6, y: 0.12, w: 4.1, h: 0.3, fontSize: 12, bold: true, color: dark ? COL.bksp : COL.bkspText, align: "right" });
  else if (R && R.status === "preliminary") text(slide, "Preliminary: tested on Day 2", { x: 8.6, y: 0.12, w: 4.1, h: 0.3, fontSize: 12, color: COL.slate, align: "right" });
}

// Keystroke ticks of one replay row across [x0, x1]: inserts blue, backspaces orange and taller.
function ticks(slide, row, x0, x1, yMid, hIns, hDel, span) {
  const T = span || row.frames[row.frames.length - 1].t;
  for (const f of row.frames) {
    const x = x0 + (x1 - x0) * f.t / T, del = f.kind === "delete", h = del ? hDel : hIns;
    line(slide, x, yMid - h / 2, x, yMid + h / 2, del ? HEX.bksp : HEX.key, del ? 2.25 : 1.75);
  }
}

// Letter-by-letter rhythm, same as the page's teaser (site/assets/interactive.js).
const TARGET = REPLAY.sentence, CAP = 1000;
function letters(row) {
  const at = new Array(TARGET.length).fill(null), retyped = new Array(TARGET.length).fill(false);
  let prev = "";
  for (const f of row.frames) {
    if (f.kind === "insert" && f.text.length === prev.length + 1 && f.text.startsWith(prev) && f.text.length <= TARGET.length) {
      const i = f.text.length - 1;
      if (at[i] !== null) retyped[i] = true;
      at[i] = f.t;
    }
    prev = f.text;
  }
  return { retyped, gaps: at.map((t, i) => (i && t !== null && at[i - 1] !== null) ? t - at[i - 1] : null) };
}
function pearson(a, b) {
  const p = a.map((v, i) => [v, b[i]]).filter(([x, y]) => x != null && y != null);
  if (p.length < 5) return null;
  const mx = p.reduce((s, q) => s + q[0], 0) / p.length, my = p.reduce((s, q) => s + q[1], 0) / p.length;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of p) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
const ROWS = REPLAY.rows.map(r => ({ ...r, L: letters(r) }));
const capped = r => r.L.gaps.map(g => g == null ? null : Math.min(g, CAP));
ROWS.forEach((r, i) => { r.r = i ? pearson(capped(r), capped(ROWS[0])) : null; });
const rOf = (typist, day) => { const r = ROWS.find(x => x.typist === typist && x.day === day); return r && r.r; };
const x1Of = who => STATS.typists && STATS.typists[who] && STATS.typists[who].x1_iki_median_ms;

// ---------------------------------------------------------------- result numbers (null while pending)
const SETS = ["S", "A", "B", "C"];
const SET_NAME = { S: "Speed only (S)", A: "Rhythm (A)", B: "Errors + correction (B)", C: "All 12 features (C)" };
const FAMILY_SHORT = { logreg: "LR", svm: "SVM", rf: "RF", gbdt: "GBDT" };
const FAMILY_FULL = { logreg: "logistic regression", svm: "RBF SVM", rf: "random forest", gbdt: "gradient boosting" };
// one name per feature, used on slide 6 and slide 11
const FEAT_LABEL = {
  x1: "median gap between keys", x2: "spread of the gaps", x3: "gap inside words", x4: "pause before a new word",
  x5: "typos per 100 letters", x6: "share of deletes", x7: "pause before deleting", x8: "gap between deletes",
  x9: "typo to first delete", x10: "letters after the typo", x11: "typo until removed", x12: "fixed before typing on" };
const res = R && R.sets ? R : null;
const cmp = res && (res.comparisons || []).filter(c => c.a === "C" && c.b === "A");
const main = cmp && (cmp.find(c => c.selected) || cmp.find(c => c.family_a === res.sets.C.family) || cmp[0]);
// C and A right or wrong on exactly the same samples: the paired test has nothing to compare.
const tied = main && main.ci && main.ci[0] === main.ci[1] && main.diff === 0;
const cmpCD = res && (res.comparisons || []).filter(c => c.a === "C" && c.b === "D");
const mainCD = cmpCD && cmpCD.length ? (cmpCD.find(c => c.selected) || cmpCD.find(c => c.family_a === res.sets.C.family) || cmpCD[0]) : null;
const intervalText = c => c.ci ? `95% interval ${signed(c.ci[0])} to ${signed(c.ci[1])} points` : "no interval with fewer than 3 people";

// ================================================================= 1. Title
{
  const s = newSlide("Title Dark", "Opening");
  s.addText("Typing Fingerprints", { placeholder: "title" });
  s.addText("Can your phone tell it's you from how you type?", { placeholder: "subtitle", bullet: false });
  text(s, [{ text: "Seojun Yang, Sihyun Seol, Jaewon Choi", options: { bold: true, breakLine: true } },
    { text: "Smart Mobility Engineering, Inha University", options: { breakLine: true } },
    { text: "SME3006 Machine Learning, final presentation, December 9, 2026" }],
  { x: 0.8, y: 4.05, w: 11, h: 1.1, fontSize: 18, color: COL.panel, paraSpaceAfter: 4 });
  const row = ROWS[0];
  text(s, TARGET, { x: 0.8, y: 5.75, w: 11.7, h: 0.35, fontFace: MONO, fontSize: 14, color: HEX.rule });
  ticks(s, row, 0.8, 12.5, 6.45, 0.26, 0.42);
  s.addNotes("(20 s) Hi, we are Seojun, Sihyun and Jaewon. Can your phone tell it's you just from how you type? We test this among people the model already knows; one day, it could help a phone notice someone else using it.");
}

// ================================================================= 2. Same speed, different rhythm
{
  const a = x1Of("Typist A"), b = x1Of("Typist B");
  const s = content("Same speed, different rhythm",
    `In this example, Typist A and B type at almost the same pace (median gap per key ${Math.round(a)} vs ${Math.round(b)} ms), so speed alone does not separate them. Their rhythm across the letters differs.`,
    "Problem");
  const X0 = 2.75, X1 = 10.95, n = TARGET.length, slot = (X1 - X0) / n, bw = slot * 0.66, Y0 = 2.45, RH = 0.93, BH = 0.68;
  text(s, "Match with the first row (1 = same)", { x: 11.1, y: 1.95, w: 1.65, h: 0.5, fontSize: 12, color: COL.slate });
  // Typist A on every day, Typist B once: four rows fit the slide and match the notes
  const firstB = ROWS.filter(r => r.typist === "Typist B").sort((p, q) => p.day - q.day)[0];
  const SHOWN = ROWS.filter(r => r.typist === "Typist A" || r === firstB);
  SHOWN.forEach((row, i) => {
    const y = Y0 + i * RH, base = y + RH - 0.12;
    if (i) line(s, M, y, 12.73, y, HEX.rule, 0.75);
    text(s, [{ text: row.typist, options: { bold: true, breakLine: true } }, { text: `day ${row.day}`, options: { color: COL.slate } }],
      { x: M, y: y + 0.14, w: 2.0, h: 0.7, fontSize: 17 });
    line(s, X0, base, X1, base, HEX.rule, 0.75);
    row.L.gaps.forEach((g, j) => {
      if (g == null) return;
      const h = Math.max(0.03, BH * Math.min(g, CAP) / CAP);
      rect(s, { x: X0 + j * slot + (slot - bw) / 2, y: base - h, w: bw, h, fill: { color: row.L.retyped[j] ? COL.bksp : COL.key } });
    });
    text(s, i ? `r = ${row.r.toFixed(2)}` : "reference", { x: 11.1, y: y + 0.22, w: 1.63, h: 0.5, fontSize: i ? 22 : 15,
      bold: !!i, color: i ? COL.navy : COL.slate });
  });
  const yl = Y0 + SHOWN.length * RH - 0.08;
  [...TARGET].forEach((ch, j) => { if (ch !== " ") text(s, ch, { x: X0 + j * slot - 0.05, y: yl, w: slot + 0.1, h: 0.3, fontFace: MONO, fontSize: 12, color: COL.slate, align: "center" }); });
  text(s, "Bar height: time before each letter of the same sentence, capped at 1 s. Orange: a letter typed again after a fix.",
    { x: X0, y: 6.62, w: 9.9, h: 0.3, fontSize: 12, color: COL.slate });
  s.addNotes(`(40 s) The same sentence, typed by Typist A on three days and by Typist B once. Both take about a quarter of a second per key, so speed cannot tell them apart. Each bar is the pause before one letter. Matched with the first row, where 1 means identical: Typist A on day 2, ${rOf("Typist A", 2).toFixed(2)}; Typist B, only ${rOf("Typist B", 1).toFixed(2)}. That repeating pattern is the fingerprint.`);
}

// ================================================================= 3. Phones hide half the signal
{
  const s = content("Phones hide half the signal",
    "Prior work uses how long keys are held, or where the finger lands. A phone browser gives only the gaps between keys, so we add a second signal: how people fix their typos.",
    "Problem");
  const bx = M, bw = 5.75;
  const panels = [
    ["Prior work", "hold time and gaps; touch position in phone apps"],
    ["A phone browser", "only the gaps between keys"],
    ["Our second signal", "typo and correction episodes"],
  ];
  panels.forEach(([h, sub], i) => {
    const y = 2.2 + i * 1.5;
    rrect(s, { x: bx, y, w: bw, h: 1.3, fill: { color: COL.panel } });
    text(s, [{ text: h, options: { bold: true, breakLine: true } }, { text: sub, options: { color: COL.slate, fontSize: 14 } }],
      { x: bx + 0.25, y: y + 0.2, w: 2.6, h: 0.95, fontSize: 17 });
    const gx = bx + 3.0, gy = y + 0.65;
    if (i === 0) [0, 0.62, 1.32, 1.9].forEach((o, k) => rect(s, { x: gx + o, y: gy - 0.13, w: [0.38, 0.45, 0.33, 0.5][k], h: 0.26, fill: { color: COL.key } }));
    else {
      const xs = i === 1 ? [0, 0.35, 0.62, 1.02, 1.3, 1.68, 1.95, 2.4] : [0, 0.33, 0.6, 0.95, 1.15, 1.4, 1.75, 2.05, 2.4];
      const del = i === 2 ? [false, false, false, false, true, true, false, false, false] : [];
      xs.forEach((o, k) => line(s, gx + o, gy - (del[k] ? 0.24 : 0.16), gx + o, gy + (del[k] ? 0.24 : 0.16), del[k] ? HEX.bksp : HEX.key, del[k] ? 2.5 : 2));
    }
  });
  text(s, "Prior work: Killourhy & Maxion 2009; Buschek et al. 2015 (touchscreen); Choi et al. 2021 (essays: pauses and backspacing add to key timing); TypeNet 2022, TypeFormer 2024.",
    { x: M, y: 6.6, w: CW, h: 0.3, fontSize: 11, color: COL.slate });
  const rx = 7.0, rw = 5.73;
  const RQ = [
    ["RQ1", "Can typos and corrections alone identify a person better than chance?"],
    ["RQ2", "Does adding typos and corrections to rhythm improve identification?"],
    ["RQ3", "Does it still work on another day, on sentences never typed before?"],
  ];
  RQ.forEach(([k, q], i) => {
    const y = 2.2 + i * 1.5;
    if (i) line(s, rx, y - 0.12, rx + rw, y - 0.12, HEX.rule, 0.75);
    text(s, k, { x: rx, y: y + 0.05, w: 0.8, h: 0.4, fontSize: 18, bold: true, color: COL.navy });
    text(s, q, { x: rx + 0.85, y: y + 0.05, w: rw - 0.85, h: 0.8, fontSize: 18, bold: i === 1 });
    if (i === 1) {
      rrect(s, { x: rx + 0.85, y: y + 0.88, w: 1.95, h: 0.34, rectRadius: 0.17, fill: { color: COL.navy } });
      text(s, "main comparison", { x: rx + 0.85, y: y + 0.88, w: 1.95, h: 0.34, fontSize: 12, bold: true, color: COL.paper, align: "center", valign: "middle" });
    }
  });
  s.addNotes("(35 s) Prior work uses how long keys are held, or where the finger lands. A phone browser gives only the gaps between keys. So we add a second signal: typos, and how people fix them. Our research questions: one, are typos and corrections alone personal? Two, our main comparison: do they add to rhythm? Three: does it hold on another day?");
}

// ================================================================= 4. Data collection
{
  const s = content("Every keystroke, on their own phone",
    "We built a web app that logs every change to the text box in milliseconds. Autocorrect and predictive text are off.",
    "Data");
  // phone mockup (schematic, English labels)
  const px = 0.95, py = 2.15, pw = 2.75, ph = 4.65;
  rrect(s, { x: px, y: py, w: pw, h: ph, rectRadius: 0.3, fill: { color: COL.paper }, line: { color: HEX.ink, width: 2 } });
  text(s, "Sentence 9 of 26", { x: px + 0.25, y: py + 0.35, w: pw - 0.5, h: 0.3, fontSize: 11, color: COL.slate });
  rrect(s, { x: px + 0.2, y: py + 0.7, w: pw - 0.4, h: 1.0, rectRadius: 0.08, fill: { color: COL.panel } });
  text(s, TARGET, { x: px + 0.32, y: py + 0.78, w: pw - 0.64, h: 0.85, fontFace: MONO, fontSize: 13, valign: "middle" });
  rrect(s, { x: px + 0.2, y: py + 1.9, w: pw - 0.4, h: 0.75, rectRadius: 0.08, fill: { color: COL.paper }, line: { color: HEX.navy, width: 1.5 } });
  text(s, [{ text: "Our friends are w" }, { text: "q", options: { color: COL.bkspText, bold: true } }],
    { x: px + 0.32, y: py + 1.9, w: pw - 0.64, h: 0.75, fontFace: MONO, fontSize: 13, valign: "middle" });
  text(s, "Logged so far", { x: px + 0.25, y: py + 2.9, w: pw - 0.5, h: 0.3, fontSize: 11, color: COL.slate });
  const part = { ...ROWS[0], frames: ROWS[0].frames.slice(0, 18) };
  ticks(s, part, px + 0.3, px + pw - 0.35, py + 3.45, 0.22, 0.34);
  rrect(s, { x: px + 0.2, y: py + 3.9, w: pw - 0.4, h: 0.48, rectRadius: 0.08, fill: { color: COL.navy } });
  text(s, "Done", { x: px + 0.2, y: py + 3.9, w: pw - 0.4, h: 0.48, fontSize: 14, bold: true, color: COL.paper, align: "center", valign: "middle" });
  // three days
  const rx = 4.55, dw = 2.25, dg = 0.67;
  const days = [["Day 1", "Train"], ["Day 2", "Choose, then train"], ["Day 3", "Test once"]];
  days.forEach(([d, role], k) => {
    const x = rx + k * (dw + dg), on = k === 2, n = DS.people_by_day[String(k + 1)];
    rrect(s, { x, y: 2.15, w: dw, h: 1.3, fill: { color: on ? COL.navy : COL.panel } });
    text(s, [{ text: d, options: { bold: true, breakLine: true } }, { text: role, options: { breakLine: true } },
      { text: `${n} people`, options: { bold: true, color: on ? COL.paper : COL.navy } }],
    { x: x + 0.22, y: 2.15, w: dw - 0.3, h: 1.3, fontSize: 16, color: on ? COL.paper : COL.ink, valign: "middle" });
    if (k < 2) {
      line(s, x + dw + 0.08, 2.8, x + dw + dg - 0.08, 2.8, HEX.slate, 1.5, { endArrowType: "triangle" });
      text(s, "≥ 24 h", { x: x + dw, y: 3.5, w: dg, h: 0.3, fontSize: 12, color: COL.slate, align: "center" });
    }
  });
  // one session = 26 sentences
  const sx = rx, sw = 3 * dw + 2 * dg, unit = sw / 26, sy = 4.0;
  text(s, "One session: 26 sentences", { x: sx, y: sy - 0.02, w: sw, h: 0.35, fontSize: 16, bold: true });
  const segs = [[2, COL.base, "2 practice"], [12, COL.navy, "12 common, same every day"], [12, COL.key, "12 new each day, used for testing"]];
  let cx = sx, lx = sx;
  segs.forEach(([n, color, label]) => {
    rect(s, { x: cx, y: sy + 0.42, w: n * unit - 0.03, h: 0.32, fill: { color } });
    const tx = Math.max(cx, lx), tw = Math.max(cx + n * unit - tx, label.length * 0.075 + 0.15);
    text(s, label, { x: tx, y: sy + 0.82, w: tw, h: 0.3, fontSize: 12, color: COL.slate });
    lx = tx + label.length * 0.075 + 0.2; // rough width of 12 pt text
    cx += n * unit;
  });
  // what was collected, before any cleaning (slide 5 shows the cleaning)
  const facts = [[DS.people_joined, "people joined"], [DS.sessions_logged, "sessions"], [DS.sentences_typed, "sentences typed"], [DS.events_logged, "raw events logged"]];
  const fw = sw / 4;
  facts.forEach(([v, label], k) => {
    const x = sx + k * fw;
    line(s, x, 5.5, x + fw - 0.25, 5.5, HEX.ink, 1.5);
    text(s, num(v), { x, y: 5.6, w: fw - 0.25, h: 0.6, fontSize: 30, bold: true, color: COL.navy });
    text(s, label, { x, y: 6.2, w: fw - 0.25, h: 0.3, fontSize: 14, color: COL.slate });
  });
  text(s, `Raw log as of ${new Date(DS.generated).toLocaleDateString("en-US", { month: "short", day: "numeric" })}. People per day: valid phone sessions after cleaning.`,
    { x: sx, y: 6.6, w: sw, h: 0.3, fontSize: 12, color: COL.slate });
  s.addNotes(`(40 s) Instead of a public dataset, we built our own web app. People copy sentences on their own phone, and every change to the text box is logged in milliseconds. They return on three days, at least 24 hours apart: common sentences every day, new ones for testing. ${DS.people_joined} people joined, about ${num(Math.round(DS.events_logged / 1000) * 1000)} raw events; ${DS.people_by_day["1"]} finished Day 1, ${DS.people_by_day["2"]} Day 2, and ${DS.people_by_day["3"]} all three days, with autocorrect off.`);
}

// ================================================================= 5. Preprocessing
{
  const s = content(`From ${num(DS.events_logged)} raw events to clean samples`,
    "Every cleaning rule was fixed before training and is applied the same way to every person.",
    "Data");
  const kept = DS.sessions;
  const steps = [
    [num(DS.events_logged), "raw events", "every change to the text box, timed"],
    [num(DS.keystrokes), "keystrokes", `rebuilt from the text changes; ${num(DS.backspaces)} backspaces`],
    [`${kept} of ${DS.sessions_logged}`, "sessions kept", `${DS.sessions_logged - DS.sessions_typed} empty, ${DS.dropped_not_phone} not on a phone, ${DS.dropped_unfinished} incomplete; ${num(DS.sentences)} sentences left`],
    [num(DS.typos_fixed + DS.typos_left), "typos found", `${num(DS.typos_fixed)} fixed
${num(DS.typos_left)} left in`],
    ["5 → 1", "sentences per sample", "random groups from one session"],
  ];
  const n = steps.length, g = 0.36, cw = (CW - (n - 1) * g) / n, y = 2.2;
  steps.forEach(([big, unit, sub], k) => {
    const x = M + k * (cw + g);
    rrect(s, { x, y, w: cw, h: 2.55, fill: { color: k === n - 1 ? COL.navy : COL.panel } });
    const ink = k === n - 1 ? COL.paper : COL.ink;
    text(s, big, { x: x + 0.2, y: y + 0.2, w: cw - 0.3, h: 0.6, fontSize: 28, bold: true, color: k === n - 1 ? COL.paper : COL.navy });
    text(s, unit, { x: x + 0.2, y: y + 0.82, w: cw - 0.3, h: 0.6, fontSize: 16, bold: true, color: ink });
    text(s, sub, { x: x + 0.2, y: y + 1.5, w: cw - 0.3, h: 0.95, fontSize: 14, color: k === n - 1 ? COL.paper : COL.slate });
    if (k < n - 1) text(s, "›", { x: x + cw, y: y + 0.95, w: g, h: 0.5, fontSize: 28, bold: true, color: COL.slate, align: "center", valign: "middle" });
  });
  // how a typo is found: line the typed text up with the target
  const py = 5.1, ph = 1.45;
  rrect(s, { x: M, y: py, w: CW, h: ph, fill: { color: COL.paper }, line: { color: HEX.rule, width: 1 } });
  text(s, [{ text: "Finding typos", options: { bold: true, breakLine: true } }, { text: "typed text vs the target, letter by letter (edit distance)", options: { color: COL.slate, fontSize: 14 } }],
    { x: M + 0.3, y: py + 0.2, w: 3.3, h: 1.05, fontSize: 17, valign: "middle" });
  const tx = M + 3.9, mono = { fontFace: MONO, fontSize: 18 };
  text(s, [{ text: "target  ", options: { color: COL.slate } }, { text: "I usually drink coffee" }], { x: tx, y: py + 0.28, w: 8, h: 0.4, ...mono });
  text(s, [{ text: "typed   ", options: { color: COL.slate } }, { text: "I us" }, { text: "a", options: { color: COL.bkspText, bold: true } }, { text: "ally drink co" },
    { text: "_", options: { color: COL.bkspText, bold: true } }, { text: "fee" }], { x: tx, y: py + 0.78, w: 8, h: 0.4, ...mono });
  text(s, [{ text: "a", options: { color: COL.bkspText, bold: true, fontFace: MONO } }, { text: " wrong letter    " },
    { text: "_", options: { color: COL.bkspText, bold: true, fontFace: MONO } }, { text: " missing letter", options: { breakLine: true } },
    { text: "fixed typos: caught live, when the text stops matching the final sentence" }], { x: tx + 5.0, y: py + 0.15, w: 3.05, h: 1.15, fontSize: 13, color: COL.slate, valign: "middle" });
  s.addNotes(`(35 s) Raw events cannot go straight into a model. Phone keyboards do not report keys reliably, so we rebuild each keystroke from the text changes. Empty, non-phone and incomplete sessions are dropped, leaving ${kept}. Typos left in are found by aligning the text with the target; fixed typos, at the moment the text stops matching what the person finally submitted. Five sentences make one sample.`);
}

// ================================================================= 6. Features
{
  const s = content("12 features, compared in five sets",
    "One sample is five sentences from one session, summarized by 12 numbers.",
    "Method");
  const groups = [
    ["Rhythm", "How fast and how steadily you type", COL.key,
      ["x1", "x2", "x3", "x4"].map(k => [k, FEAT_LABEL[k]])],
    ["Errors and deleting", "How often you slip and delete", COL.bksp,
      ["x5", "x6", "x7", "x8"].map(k => [k, FEAT_LABEL[k]])],
    ["Correction", "How you start and finish a fix", COL.fresh,
      ["x9", "x10", "x11", "x12"].map(k => [k, FEAT_LABEL[k]])],
  ];
  const cw = 3.85, gap = 0.275, y = 2.05, ch = 3.3;
  groups.forEach(([h, sub, color, feats], i) => {
    const x = M + i * (cw + gap);
    rrect(s, { x, y, w: cw, h: ch, fill: { color: COL.panel } });
    rect(s, { x: x + 0.35, y: y + 0.38, w: 0.22, h: 0.22, fill: { color } });
    text(s, h, { x: x + 0.7, y: y + 0.29, w: cw - 0.9, h: 0.42, fontSize: 20, bold: true });
    text(s, sub, { x: x + 0.35, y: y + 0.8, w: cw - 0.7, h: 0.35, fontSize: 14, color: COL.slate });
    feats.forEach(([id, label], k) => {
      const fy = y + 1.3 + k * 0.48;
      line(s, x + 0.35, fy - 0.08, x + cw - 0.35, fy - 0.08, HEX.rule, 0.75);
      text(s, [{ text: id + "  ", options: { bold: true, color: COL.navy } }, { text: label }], { x: x + 0.35, y: fy, w: cw - 0.7, h: 0.42, fontSize: 16 });
    });
  });
  // the five feature sets compared in the results
  const sy = y + ch + 0.25;
  text(s, "Feature sets we compare", { x: M, y: sy, w: 4, h: 0.4, fontSize: 18, bold: true });
  const sets = [["S", "Speed only", "x1"], ["A", "Rhythm", "x1–x4"], ["B", "Errors + correction", "x5–x12"], ["D", "Rhythm + errors", "x1–x8"], ["C", "All 12", "x1–x12"]];
  const sgap = 0.15, sw = (CW - 4 * sgap) / 5;
  sets.forEach(([k, name, cols], i) => {
    const x = M + i * (sw + sgap), yy = sy + 0.45;
    rrect(s, { x, y: yy, w: 0.46, h: 0.46, rectRadius: 0.08, fill: { color: k === "C" ? COL.navy : COL.paper }, line: { color: HEX.navy, width: 1.5 } });
    text(s, k, { x, y: yy, w: 0.46, h: 0.46, fontSize: 18, bold: true, color: k === "C" ? COL.paper : COL.navy, align: "center", valign: "middle" });
    text(s, [{ text: name, options: { bold: true, breakLine: true } }, { text: cols, options: { color: COL.slate, fontSize: 13 } }],
      { x: x + 0.56, y: yy - 0.04, w: sw - 0.56, h: 0.6, fontSize: 14, margin: [0, 0, 0, 4] });
  });
  s.addNotes("(25 s) Each sample is described by 12 numbers: four for rhythm, four for errors and deleting, and four, the new part, for correction. Comparing all twelve with rhythm alone answers RQ2; errors and correction alone, set B, answer RQ1.");
}

// ================================================================= 7. One error episode
{
  const s = content("One typo, three numbers",
    "The person types “a” instead of “u”, keeps going for two letters, starts deleting after 1.3 s, and the wrong letters are gone after 1.9 s.",
    "Method");
  text(s, [{ text: "Target:  ", options: { fontFace: THEME.bodyFontFace, color: COL.slate } }, { text: "I usually drink coffee before class." }],
    { x: 1.2, y: 2.2, w: 9, h: 0.4, fontFace: MONO, fontSize: 18 });
  const TIMES = [0, 500, 906, 1319, 1600, 1853];
  const STATES = [["I us", "a"], ["I us", "al"], ["I us", "all"], ["I us", "al"], ["I us", "a"], ["I us", ""]];
  const X = t => 1.75 + 9.6 * t / 1853, yL = 4.15;
  line(s, 1.2, yL, 12.1, yL, HEX.rule, 1.5);
  TIMES.forEach((t, k) => {
    const del = k >= 3, d = 0.26, x = X(t);
    s.addShape(pres.shapes.OVAL, { x: x - d / 2, y: yL - d / 2, w: d, h: d, fill: { color: del ? COL.bksp : COL.key }, line: { type: "none" } });
    const [ok, bad] = STATES[k];
    text(s, [{ text: ok }, ...(bad ? [{ text: bad, options: { color: COL.bkspText, bold: true } }] : [])],
      { x: x - 0.8, y: yL - 0.72, w: 1.6, h: 0.4, fontFace: MONO, fontSize: 18, align: "center" });
    text(s, k ? String(t) : "0 ms", { x: x - 0.6, y: yL + 0.22, w: 1.2, h: 0.32, fontSize: 14, color: COL.slate, align: "center" });
  });
  const bracket = (t1, t2, y, dir, label) => {
    const a = X(t1), b = X(t2), tk = 0.12 * dir;
    line(s, a, y, b, y, HEX.ink, 1.25);
    line(s, a, y, a, y - tk, HEX.ink, 1.25); line(s, b, y, b, y - tk, HEX.ink, 1.25);
    text(s, label, { x: (a + b) / 2 - 2.5, y: dir > 0 ? y + 0.06 : y - 0.44, w: 5, h: 0.38, fontSize: 16, bold: true, align: "center" });
  };
  bracket(0, 1853, 3.08, -1, "x11 = 1853 ms until the wrong letters are gone");
  bracket(500, 906, 4.85, 1, "x10 = 2 letters after the typo");
  bracket(0, 1319, 5.75, 1, "x9 = 1319 ms to the first delete");
  s.addShape(pres.shapes.OVAL, { x: 1.2, y: 6.66, w: 0.18, h: 0.18, fill: { color: COL.key }, line: { type: "none" } });
  text(s, "letter typed", { x: 1.45, y: 6.6, w: 1.6, h: 0.3, fontSize: 13, color: COL.slate, valign: "middle" });
  s.addShape(pres.shapes.OVAL, { x: 3.0, y: 6.66, w: 0.18, h: 0.18, fill: { color: COL.bksp }, line: { type: "none" } });
  text(s, "backspace", { x: 3.25, y: 6.6, w: 1.6, h: 0.3, fontSize: 13, color: COL.slate, valign: "middle" });
  s.addNotes("(25 s) One real typo. The target is 'usually'; the person types the letter A instead of U, then two more letters: that is x10. The first backspace comes 1.3 seconds later: x9. After 1.9 seconds the wrong letters are gone: x11.");
}

// ================================================================= 8. Pipeline and classifiers
{
  const s = content("Five sentences in, a ranked list of people out",
    "A classifier learns each person's pattern and names who typed a new sample. Our data is small and numeric, so we use classic course models, not deep learning.",
    "Method");
  const steps = [["Five sentences", "pooled from one session into one sample"],
    ["12 features", `per-typo times: median per sample; no fixed typo (${pct(DS.samples_without_fixed_typo)} of samples): filled and flagged; scaled on training data`],
    ["Classifier", "one of four course models (below); hyperparameters chosen on Day 2"],
    ["Who typed it?", "multi-class: the label is the participant; all participants ranked"]];
  const bw = 2.7, gap = 0.433;
  steps.forEach(([h, sub], k) => {
    const x = M + k * (bw + gap), y = 2.15;
    line(s, x, y, x + bw, y, HEX.ink, 1.5);
    text(s, String(k + 1), { x, y: y + 0.12, w: 0.6, h: 0.6, fontSize: 30, bold: true, color: COL.navy });
    text(s, h, { x, y: y + 0.8, w: bw, h: 0.42, fontSize: 19, bold: true });
    text(s, sub, { x, y: y + 1.25, w: bw, h: 1.1, fontSize: 14, color: COL.slate });
  });
  // the four classifiers and the settings each one searches (study.GRIDS)
  const ty = 4.65;
  text(s, "Four classifiers, 22 hyperparameter settings", { x: M, y: ty, w: 8, h: 0.4, fontSize: 18, bold: true });
  const models = [["Logistic regression", "straight boundaries", "3 values of C"],
    ["RBF SVM", "curved boundaries", "3 C × 4 gamma = 12"],
    ["Random forest", "200 trees, votes averaged", "3 tree depths"],
    ["Gradient boosting", "trees added one by one", "2 rates × 2 depths = 4"]];
  const mw = (CW - 3 * 0.275) / 4;
  models.forEach(([name, what, grid], i) => {
    const x = M + i * (mw + 0.275), y = ty + 0.5;
    rrect(s, { x, y, w: mw, h: 1.45, fill: { color: COL.panel } });
    text(s, [{ text: name, options: { bold: true, fontSize: 17, breakLine: true } },
      { text: what, options: { color: COL.slate, breakLine: true } }, { text: grid, options: { color: COL.navy, bold: true } }],
    { x: x + 0.3, y: y + 0.18, w: mw - 0.5, h: 1.1, fontSize: 14, paraSpaceAfter: 4 });
  });
  s.addNotes(`(30 s) A classifier learns each person's pattern from labelled samples, then names who typed a new one. Our data is small and numeric, so classic course models suit it better than deep learning: a linear model, a kernel SVM and two tree ensembles, 22 settings. About ${Math.round(DS.samples_without_fixed_typo * 100)}% of samples have no fixed typo; we fill in the training median and add a flag.`);
}

// ================================================================= 9. Model selection and scoring
{
  const s = content("Choose on Day 2, test once on Day 3",
    "Day 2 is the validation day and Day 3 the held-out test. All rules were written down before Day 3 was opened, and Day 3 was used once.",
    "Method");
  const lx = M, lw = 1.55, x0 = M + lw + 0.15, cg = 0.15, cw = (W - M - x0 - 2 * cg) / 3;
  const colX = k => x0 + k * (cw + cg);
  ["Day 1", "Day 2", "Day 3"].forEach((d, k) => text(s, d, { x: colX(k), y: 2.05, w: cw, h: 0.4, fontSize: 18, bold: true }));
  const rows = [["Validate", 2.55], ["Test", 3.6]];
  rows.forEach(([label, y]) => text(s, label, { x: lx, y, w: lw, h: 0.9, fontSize: 18, bold: true, color: COL.navy, valign: "middle" }));
  const cell = (x, y, w, head, sub, fill, ink, extra = {}) => {
    rrect(s, { x, y, w, h: 0.9, fill: { color: fill }, ...extra });
    text(s, [{ text: head, options: { bold: true, breakLine: true } }, { text: sub, options: { fontSize: 14 } }],
      { x: x + 0.25, y, w: w - 0.4, h: 0.9, fontSize: 16, color: ink, valign: "middle" });
  };
  // row 1: model selection
  cell(colX(0), 2.55, cw, "Train", "all 22 settings, per feature set", COL.panel, COL.ink);
  cell(colX(1), 2.55, cw, "Pick", "the model and setting with the best top-1", COL.key, COL.paper);
  rrect(s, { x: colX(2), y: 2.55, w: cw, h: 0.9, fill: { color: COL.paper }, line: { color: HEX.rule, width: 1.25, dashType: "dash" } });
  text(s, "not used", { x: colX(2) + 0.25, y: 2.55, w: cw - 0.4, h: 0.9, fontSize: 16, color: COL.slate, valign: "middle" });
  // row 2: final model
  cell(colX(0), 3.6, 2 * cw + cg, "Retrain", "only the chosen setting, on Days 1 and 2", COL.panel, COL.ink);
  cell(colX(2), 3.6, cw, "Test once", "new sentences, opened last", COL.navy, COL.paper);
  // how it is scored
  const ty = 4.85;
  text(s, "How we score it", { x: M, y: ty, w: 6, h: 0.4, fontSize: 18, bold: true });
  const scores = [["Top-1", "accuracy: the right person is ranked first"], ["95%", "interval from resampling people (bootstrap)"],
    ["1 in N", "chance level: random guessing among N people"], ["× 10", "average over random training groupings"]];
  const sw = (CW - 3 * 0.275) / 4;
  scores.forEach(([big, sub], i) => {
    const x = M + i * (sw + 0.275), y = ty + 0.5;
    rrect(s, { x, y, w: sw, h: 1.35, fill: { color: COL.panel } });
    text(s, big, { x: x + 0.3, y: y + 0.15, w: sw - 0.5, h: 0.55, fontSize: 28, bold: true, color: COL.navy });
    text(s, sub, { x: x + 0.3, y: y + 0.72, w: sw - 0.5, h: 0.55, fontSize: 14, color: COL.ink });
  });
  s.addNotes("(35 s) How do we choose without peeking? We train every setting on Day 1, and Day 2, our validation day, picks the best by top-1 accuracy: the right person ranked first. Only that choice is retrained on Days 1 and 2 and tested once on Day 3, the held-out test. Each prediction averages ten models trained on different random groupings of the sentences.");
}

// ================================================================= 10. Results: who typed it?
{
  const C12 = res && res.sets.C;
  const s = content("Who typed it?",
    res ? `Among ${res.n_users} people, all 12 features name the right person ${pct(C12.top1)} of the time on Day 3, on sentences that person never typed before. Random guessing: ${pct(res.chance)}.`
      : "How often the model names the right person on Day 3, for each feature set, against random guessing.",
    "Results");
  stamp(s);
  if (!res) {
    pending(s, M, 2.3, CW, 4.4, "Top-1 accuracy by feature set, against random guessing");
  } else {
    line(s, M, 2.3, M + 3.6, 2.3, HEX.ink, 1.5);
    text(s, pct(C12.top1), { x: M, y: 2.4, w: 3.6, h: 1.2, fontSize: 72, bold: true, color: COL.navy });
    text(s, [{ text: `top-1 accuracy, all 12 features: ${Math.round(C12.top1 * res.n_test_bundles)} of ${res.n_test_bundles} test samples`, options: { breakLine: true } },
      { text: `95% interval ${ciText(C12.ci)}` }], { x: M, y: 3.6, w: 3.6, h: 1.05, fontSize: 16, color: COL.slate });
    line(s, M, 4.75, M + 3.6, 4.75, HEX.ink, 1.5);
    text(s, pct(res.chance), { x: M, y: 4.85, w: 3.6, h: 0.8, fontSize: 44, bold: true, color: COL.slate });
    text(s, `random guessing among ${res.n_users} people`, { x: M, y: 5.65, w: 3.6, h: 0.4, fontSize: 16, color: COL.slate });
    const labels = [...SETS.map(k => `${SET_NAME[k]}\n${FAMILY_FULL[res.sets[k].family] || res.sets[k].family}; 95%: ${ciText(res.sets[k].ci)}`), "Random guess"];
    const vals = [...SETS.map(k => res.sets[k].top1), res.chance];
    s.addChart(pres.charts.BAR, [
      { name: "Feature set", labels, values: [...vals.slice(0, 4), 0] },
      { name: "Random guess", labels, values: [0, 0, 0, 0, vals[4]] },
    ], { ...chartText(), x: 4.7, y: 2.2, w: 8.03, h: 4.35, barDir: "bar", barGrouping: "clustered", barOverlapPct: 100, barGapWidthPct: 45,
      catAxisOrientation: "maxMin", valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 1.15, valGridLine: { style: "none" },
      chartColors: [HEX.navy, HEX.base], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0%;;;",
      catAxisLabelFontSize: 14 });
    text(s, `Day 3, ${res.n_test_bundles} test samples (${Math.round(res.n_test_bundles / res.n_users)} per person). Under each name: the model chosen on Day 2 and the 95% interval.`, { x: 4.7, y: 6.6, w: 8.03, h: 0.4, fontSize: 12, color: COL.slate });
  }
  const B = res && res.sets.B;
  const sReach = res && res.sets.S.ci && res.sets.S.ci[0] <= res.chance;
  s.addNotes(res ? `(45 s) The main result, on Day 3: a new day and new sentences. All 12 features pick the right person ${pct(C12.top1)} of the time, ${Math.round(C12.top1 * res.n_test_bundles)} of ${res.n_test_bundles} test samples, out of ${res.n_users} people; random guessing, ${pct(res.chance)}. Speed alone: ${pct(res.sets.S.top1)}${sReach ? ", and its range reaches down to chance, so we cannot rule out luck there" : ""}. For RQ1, typos and corrections alone reach ${pct(B.top1)}, ${B.ci && B.ci[0] > res.chance ? "clearly above chance" : "not clearly above chance"}.`
    : "Results slide: filled in on December 8 from the single Day 3 test.");
}

// ================================================================= 11. RQ2: does correction help? + importance
{
  const s = content("Does correction behavior help?",
    main ? (tied ? "Rhythm alone and all 12 features get exactly the same test samples right, so this test cannot tell them apart."
      : `All 12 features against rhythm only, each with its model chosen on Day 2: ${points(main.diff)} (${intervalText(main)}). ` +
      (main.ci && main.ci[0] > 0 ? "Correction adds signal beyond rhythm." : main.ci && main.ci[1] < 0 ? "Here it made identification worse." : main.diff > 0 ? "With this many people, the gain is not confirmed." : "On a new day, we see no gain."))
      : "All 12 features (C) against rhythm only (A), on the same Day 3 samples: our main comparison (RQ2).",
    "Results");
  stamp(s);
  if (!main) pending(s, M, 2.3, CW, 4.4, "C minus A, and which features matter");
  else {
    // left: paired differences with their intervals (main C - A, and C - D: correction episodes only)
    const fam = c => FAMILY_FULL[c.family_a] === FAMILY_FULL[c.family_b] ? FAMILY_FULL[c.family_a] : `${FAMILY_FULL[c.family_a]} vs ${FAMILY_FULL[c.family_b]}`;
    const rows = [[main, "C − A: all 12 minus rhythm only (main)", fam(main)],
      [mainCD, "C − D: adding only correction x9–x12 (secondary)", mainCD && fam(mainCD)]].filter(r => r[0]);
    // axis wide enough for every interval end, in steps of 20 points
    const far = Math.max(0.4, ...rows.flatMap(([c]) => (c.ci || [c.diff]).map(Math.abs)));
    const hi = Math.ceil(far * 5 - 1e-9) / 5, lo = -hi, gx0 = M + 0.2, gx1 = M + 4.3, X = v => gx0 + (gx1 - gx0) * (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo);
    const gys = rows.map((_, k) => 3.1 + k * 1.35), last = gys[gys.length - 1];
    rows.forEach(([c, label, models], k) => {
      const gy = gys[k], main1 = k === 0;
      text(s, [{ text: label, options: { bold: main1, breakLine: true } }, { text: models, options: { fontSize: 12, color: COL.slate, bold: false } }],
        { x: M, y: gy - 0.92, w: 5.6, h: 0.6, fontSize: main1 ? 17 : 15, color: main1 ? COL.ink : COL.slate });
      line(s, gx0, gy, gx1, gy, HEX.rule, 1.25);
      line(s, X(0), gy - 0.3, X(0), gy + 0.3, HEX.slate, 1, { dashType: "dash" });
      if (c.ci) line(s, X(c.ci[0]), gy, X(c.ci[1]), gy, main1 ? HEX.navy : HEX.slate, 5);
      s.addShape(pres.shapes.OVAL, { x: X(c.diff) - 0.14, y: gy - 0.14, w: 0.28, h: 0.28, fill: { color: main1 ? COL.navy : COL.slate }, line: { color: HEX.paper, width: 2 } });
      text(s, signed(c.diff), { x: gx1 + 0.15, y: gy - 0.25, w: 1.0, h: 0.5, fontSize: main1 ? 24 : 18, bold: true, color: main1 ? COL.navy : COL.slate, valign: "middle" });
    });
    for (let v = lo; v <= hi + 1e-9; v += 0.2) { const t = Math.round(v * 100); text(s, t === 0 ? "0" : `${t > 0 ? "+" : "−"}${Math.abs(t)}`, { x: X(v) - 0.4, y: last + 0.4, w: 0.8, h: 0.3, fontSize: 12, color: COL.slate, align: "center" }); }
    text(s, "difference in top-1 accuracy (percentage points); bar: 95% interval, same people and samples", { x: M, y: last + 0.75, w: 5.4, h: 0.45, fontSize: 12, color: COL.slate });
    // the same comparison with one model on both sides (secondary, reported for every model)
    const same = cmp.filter(c => !c.selected && c.family_a === c.family_b);
    if (same.length) text(s, "Same model on both sides (secondary): " + same.map(c => `${FAMILY_FULL[c.family_a]} ${signed(c.diff)}${c.ci && c.ci[0] > 0 ? "*" : ""}`).join(", ") +
      (same.some(c => c.ci && c.ci[0] > 0) ? ". * interval above zero." : "."), { x: M, y: last + 1.2, w: 5.6, h: 0.5, fontSize: 12, color: COL.slate });
    // right: permutation importance by group
    const imp = res.importance && res.importance.features ? [...res.importance.features].sort((a, b) => b.mean - a.mean) : [];
    if (imp.length) {
      text(s, "Which features matter (permutation importance)", { x: 6.4, y: 2.25, w: 6.33, h: 0.4, fontSize: 18, bold: true });
      const labels = imp.map(f => `${f.id} ${FEAT_LABEL[f.id] || f.name}`), G = ["rhythm", "errors", "correction"];
      const minImp = Math.min(0, ...imp.map(f => f.mean)), maxImp = Math.max(...imp.map(f => f.mean));
      s.addChart(pres.charts.BAR, G.map((g, k) => ({ name: ["Rhythm", "Errors and deleting", "Correction"][k], labels, values: imp.map(f => f.group === g ? f.mean : 0) })),
        { ...chartText(), x: 6.3, y: 2.65, w: 6.43, h: 4.25, barDir: "bar", barGrouping: "stacked", catAxisOrientation: "maxMin", barGapWidthPct: 40,
          chartColors: [HEX.key, HEX.bksp, HEX.fresh], showLegend: true, legendPos: "b", catAxisLabelFontSize: 12, catAxisLabelPos: "low", valAxisLabelFormatCode: "0%",
          valAxisMinVal: minImp < 0 ? -Math.ceil(-minImp * 20) / 20 : 0, valAxisMaxVal: Math.ceil(maxImp * 20) / 20, valAxisMajorUnit: 0.1,
          valAxisTitle: minImp < 0 ? "Day 3 accuracy lost when shuffled (below 0: no help)" : "Day 3 accuracy lost when shuffled", showValAxisTitle: true, valAxisTitleFontSize: 12, valAxisTitleColor: HEX.slate, valAxisTitleFontFace: "+mn-lt" });
    }
  }
  const impTop = res && res.importance ? [...res.importance.features].sort((a, b) => b.mean - a.mean)[0] : null;
  const corrNone = res && res.importance && res.importance.features.filter(f => f.group === "correction" && ["x9", "x10", "x11"].includes(f.id)).every(f => f.mean <= 0);
  s.addNotes(main ? `(45 s) RQ2: what do typos and corrections add to rhythm? ${tied ? "Both get exactly the same samples right, so this test cannot separate them." : `${points(main.diff).replace(/^\+/, "Plus ")}. ${main.ci && main.ci[0] <= 0 && main.ci[1] >= 0 ? `But the 95% interval runs from ${signed(main.ci[0])} to ${signed(main.ci[1])}, so it includes zero: ${main.diff > 0 ? "positive, not confirmed" : "no difference we can detect"}.` : main.ci && main.ci[0] > 0 ? "The whole interval is above zero, so correction adds information rhythm does not have." : "Here the extra features hurt."}`}${mainCD ? ` Adding only the correction episodes, x9 to x12, ${Math.abs(mainCD.diff) < 0.005 ? "adds nothing here" : `changes it by ${points(mainCD.diff)}`}.` : ""}${impTop ? ` On the right, we shuffle one feature at a time: ${impTop.id}, the ${FEAT_LABEL[impTop.id]}, matters most${corrNone ? "; the correction features x9 to x11 barely matter" : ""}.` : ""}`
    : "RQ2 slide: filled in on December 8.");
}

// ================================================================= 12. RQ3 over days
{
  const ot = res && res.over_time;
  const cPts = ot && ot.C && ot.C.points;
  const drop = cPts && cPts.length > 1 ? cPts[0].top1 - cPts[cPts.length - 1].top1 : 0;
  const short = p => p.label.replace(/ \(.*\)/, "");
  const s = content("Does it hold up on another day?",
    cPts ? `With all 12 features: ${cPts.map(p => `${short(p).toLowerCase()} ${pct(p.top1)}`).join(", ")}, each far above its own chance level. The groups differ, so compare each bar with its chance, not with the others.`
      : "Accuracy as the gap between training and test grows (RQ3).",
    "Results");
  stamp(s);
  if (!cPts) pending(s, M, 2.3, CW, 4.4, "Same day, next day, two days later");
  else {
    const labels = cPts.map(p => `${short(p)}\n${p.n_users} people`);
    const series = [["A", "Rhythm (A)", HEX.base], ["C", "All 12 (C)", HEX.navy]].filter(([k]) => ot[k]);
    s.addChart(pres.charts.BAR, [...series.map(([k, name]) => ({ name, labels, values: ot[k].points.map(p => p.top1) })),
      { name: "Random guess", labels, values: cPts.map(p => p.chance) }],
    { ...chartText(), x: M - 0.1, y: 2.2, w: 6.8, h: 4.7, barDir: "col", barGrouping: "clustered", barGapWidthPct: 55,
      chartColors: [...series.map(x => x[2]), HEX.rule], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0%", dataLabelFontSize: 13,
      valAxisMinVal: 0, valAxisMaxVal: 1.15, valAxisHidden: true, valGridLine: { style: "none" }, showLegend: true, legendPos: "b" });
    const defs = { same_day: ["Same day", "train: Day 1 common sentences; test: Day 1 new ones; default settings"],
      dev: ["Next day", "train: Day 1; test: Day 2, where settings were chosen (optimistic)"],
      cross_day: ["Two days later", "train: Days 1 and 2; test: Day 3, once"] };
    text(s, "What was trained and tested", { x: 7.75, y: 2.25, w: 4.98, h: 0.4, fontSize: 18, bold: true });
    cPts.forEach((p, i) => {
      const [h, d] = defs[p.split] || [short(p), ""], y = 2.85 + i * 1.3;
      if (i) line(s, 7.75, y - 0.15, 12.73, y - 0.15, HEX.rule, 0.75);
      text(s, [{ text: h, options: { bold: true, breakLine: true } }, { text: d, options: { color: COL.slate, fontSize: 14 } }],
        { x: 7.75, y, w: 4.98, h: 1.05, fontSize: 16 });
    });
    const d1 = SEC && SEC.day1_only && SEC.day1_only.sets.C;
    if (d1) text(s, [{ text: "All 12, Day 1 training only: ", options: { bold: true } }, { text: `${pct(d1.top1)} on Day 3 (95%: ${ciText(d1.ci)}), a planned secondary check` }],
      { x: 7.75, y: 6.5, w: 4.98, h: 0.45, fontSize: 13, color: COL.slate });
  }
  const d1n = SEC && SEC.day1_only && SEC.day1_only.sets.C;
  s.addNotes(cPts ? `(35 s) RQ3: does it last? ${cPts.map(p => `${short(p)} ${pct(p.top1)}`).join(", ")}, all far above chance, the light bars. This is not a fair race: each test has different people, and the Day 3 model learns from two days. ${d1n ? `Trained on Day 1 only, Day 3 gives ${pct(d1n.top1)}. ` : ""}${drop > 0.05 ? "So accuracy still drops on a later day." : `So it still works on a later day${d1n && d1n.top1 < cPts[cPts.length - 1].top1 ? "; two training days seem to help" : ""}.`}`
    : "RQ3 slide: filled in on December 8.");
}

// ================================================================= 13. Limitations
{
  const s = content("What this study does not show",
    "Four limits on how far these numbers carry.",
    "Analysis");
  const ip = DS.iphone_share;
  const items = [
    ["Few people", `Picking one person out of ${res ? res.n_users : DS.people} is far easier than out of thousands.`],
    [ip === 1 ? "Own iPhones" : "Own phones", `${ip === 1 ? "Everyone typed on their own iPhone" : "Everyone typed on their own phone"}, so device differences may partly help identification. Android may differ.`],
    ["Copy typing", "People copied given sentences while seated. Free typing or walking may look different."],
    ["Small test set", res ? `${res.n_test_bundles} test samples: one sample moves accuracy by ${Math.round(100 / res.n_test_bundles)} points, so even a ${Math.round(Math.abs(main ? main.diff : 0) * 100)}-point gain is not confirmed.` : "With this many people, a gain of a few points has a wide interval. We report the interval, not a claim."],
  ];
  const bw = 5.93, bh = 1.95, gap = 0.27;
  items.forEach(([h, body], i) => {
    const x = M + (i % 2) * (bw + gap), y = 2.2 + Math.floor(i / 2) * (bh + gap);
    rrect(s, { x, y, w: bw, h: bh, fill: { color: COL.panel } });
    text(s, h, { x: x + 0.35, y: y + 0.3, w: bw - 0.7, h: 0.45, fontSize: 20, bold: true });
    text(s, body, { x: x + 0.35, y: y + 0.85, w: bw - 0.7, h: 0.95, fontSize: 16 });
  });
  text(s, "Privacy: anonymous codes, no raw keystrokes released, all data deleted after the course.",
    { x: M, y: 6.6, w: CW, h: 0.3, fontSize: 13, color: COL.slate });
  s.addNotes(`(20 s) Four limits: only ${res ? res.n_users : DS.people} people; everyone on their own ${ip === 1 ? "iPhone" : "phone"}, so the device may help; copied sentences while seated; and a small test set, so we report intervals, not claims.`);
}

// ================================================================= 14. Conclusion and questions
(async () => {
  const C12 = res && res.sets.C;
  const s = newSlide("Closing Dark", "Closing");
  const strong = res && C12.ci && C12.ci[0] > res.chance;
  s.addText(!res ? "Five sentences typed on your own phone may be enough to tell who typed them."
    : strong ? "Five sentences on a phone point to their typist" : "How far five sentences on a phone get", { placeholder: "title" });
  if (res) {
    text(s, pct(C12.top1), { x: 0.8, y: 2.55, w: 3.4, h: 1.2, fontSize: 72, bold: true, color: COL.paper });
    text(s, [{ text: `right person among ${res.n_users}, on a new day`, options: { breakLine: true } },
      { text: `random guessing: ${pct(res.chance)}`, options: { color: HEX.rule } }],
    { x: 4.3, y: 2.75, w: 5.0, h: 0.9, fontSize: 18, color: COL.panel, valign: "middle" });
    const B = res.sets.B, ot = res.over_time && res.over_time.C ? res.over_time.C.points : [];
    const same = ot.find(p => p.split === "same_day"), later = ot[ot.length - 1];
    const d1n = SEC && SEC.day1_only && SEC.day1_only.sets.C;
    const found = [
      ["RQ1", `Typos and corrections alone: ${pct(B.top1)}, ${B.ci && B.ci[0] > res.chance ? "above chance" : "not clearly above chance"}.`],
      ["RQ2", main ? (tied ? "Adding them to rhythm: no difference this test can detect."
        : `Adding them to rhythm: ${points(main.diff)}${main.ci ? ` (95% interval ${signed(main.ci[0])} to ${signed(main.ci[1])})` : ""}, ${main.ci && main.ci[0] > 0 ? "a confirmed gain" : main.ci && main.ci[1] < 0 ? "a loss" : "not confirmed"}.`) : "Adding them to rhythm: not computed."],
      ["RQ3", ot.length > 1 ? `Far above chance on a new day: ${pct(later.top1)}${d1n ? ` (${pct(d1n.top1)} if trained on Day 1 only)` : ""}.` : "Tested on a new day only."],
    ];
    found.forEach(([k, line1], i) => {
      text(s, k, { x: 0.8, y: 3.95 + i * 0.42, w: 0.8, h: 0.38, fontSize: 16, bold: true, color: COL.paper });
      text(s, line1, { x: 1.6, y: 3.95 + i * 0.42, w: 8.2, h: 0.38, fontSize: 16, color: HEX.rule });
    });
  } else text(s, "Final numbers: Day 3 test, December 8.", { x: 0.8, y: 3.95, w: 8.4, h: 0.8, fontSize: 18, color: COL.panel });
  text(s, "Questions?", { x: 0.8, y: res ? 5.35 : 4.95, w: 6, h: 0.7, fontSize: 32, bold: true, color: COL.paper });
  const qr = await QRCode.toDataURL(PAGE_URL, { margin: 1, width: 600, color: { dark: "#15202E", light: "#FFFFFF" } });
  rrect(s, { x: 10.0, y: 1.0, w: 2.6, h: 2.6, fill: { color: COL.paper } });
  s.addImage({ data: qr, x: 10.15, y: 1.15, w: 2.3, h: 2.3, altText: "QR code for the project page" });
  text(s, [{ text: "Try it yourself", options: { bold: true, breakLine: true } }, { text: "chlwodnjs33.github.io/", options: { breakLine: true } }, { text: "typing-fingerprint" }],
    { x: 10.0, y: 3.8, w: 2.73, h: 1.0, fontSize: 14, color: COL.panel });
  ticks(s, ROWS[1] || ROWS[0], 0.8, 12.5, 6.45, 0.26, 0.42);
  s.addNotes("(30 s) To sum up: " + (res ? `${strong ? "typing can pick out a person, at least in a small group. " : ""}From five sentences on a phone, we found the right typist ${pct(C12.top1)} of the time among ${res.n_users} known people, on a new day; chance is ${pct(res.chance)}. Typos and corrections alone ${res.sets.B.ci && res.sets.B.ci[0] > res.chance ? "beat" : "do not clearly beat"} chance${main && !tied ? `; adding them to rhythm gave ${points(main.diff)}${main.ci && main.ci[0] <= 0 && main.ci[1] >= 0 ? ", not yet confirmed" : ""}` : ""}.` : "our question is whether five sentences are enough to tell who typed them.") +
    " Try it on our project page. Thank you!");
  stamp(s, true);

  await pres.writeFile({ fileName: OUT });
  if (fs.existsSync(SKILL_THEME)) {
    // apply_theme.js finds pptxgenjs through NODE_PATH: point it at this folder's node_modules.
    process.env.NODE_PATH = [path.join(__dirname, "node_modules"), process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
    require("module").Module._initPaths();
    await require(SKILL_THEME).applyTheme(OUT, THEME);
  }
  else console.warn("apply_theme.js not found: scheme colors fall back to Office defaults");
  console.log(`${SYNTH ? "SYNTHETIC preview" : res ? `results (${R.status})` : "results pending"} -> ${OUT}`);
})().catch(e => { console.error(e); process.exit(1); });
