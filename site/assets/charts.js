/* Results charts for the project page. Reads window.RESULTS (data/results.js, written by
   analysis/study.py --page). A local preview falls back to data/results-synthetic.js, which is
   never published. Plain SVG, no libraries; every mark has a hover tooltip. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const tip = document.getElementById('tip');
  const $ = id => document.getElementById(id);
  const pct = (v, d = 0) => (v * 100).toFixed(d) + '%';
  const pts = (v, d = 1) => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(d) + ' pts';
  const ciText = ci => ci ? ` (95% CI ${pct(ci[0])}–${pct(ci[1])})` : '';
  const FAMILY = { logreg: 'Logistic Regression', svm: 'SVM (RBF)', rf: 'Random Forest', gbdt: 'Gradient Boosting' };
  const GROUP_LABEL = { rhythm: 'Rhythm', errors: 'Errors & deleting', correction: 'Correction' };

  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (parent) parent.append(n);
    return n;
  }
  function text(parent, x, y, str, cls, anchor) {
    const t = el('text', { x, y, class: cls || 'lbl', 'text-anchor': anchor || 'start' }, parent);
    t.textContent = str;
    return t;
  }
  function hover(node, lines) {
    node.addEventListener('mousemove', e => {
      tip.textContent = Array.isArray(lines) ? lines.join('\n') : lines;
      tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = (e.clientY - tip.offsetHeight - 10) + 'px';
      tip.style.opacity = 1;
    });
    node.addEventListener('mouseleave', () => { tip.style.opacity = 0; });
  }
  function svgFor(container, height) {
    container.innerHTML = '';
    const W = Math.max(280, container.clientWidth);
    const svg = el('svg', { viewBox: `0 0 ${W} ${height}`, width: W, height, class: 'chart-svg' }, container);
    return { svg, W };
  }

  /* Rows of dot + interval, label on its own line above each track (fits any width). */
  function dotRows(container, rows, opt) {
    const ROW = 50, TOP = 6, AXIS = 34;
    const { svg, W } = svgFor(container, TOP + rows.length * ROW + AXIS);
    const [lo, hi] = opt.domain, L = 8, R = W - 64, narrow = W < 560;
    const X = v => L + (R - L) * (v - lo) / (hi - lo);
    const yEnd = TOP + rows.length * ROW;
    for (const t of opt.ticks) text(svg, X(t), yEnd + 18, opt.tickFmt(t), 'tick', 'middle');
    const title = narrow ? opt.axisTitleShort : opt.axisTitle;
    if (title) text(svg, (L + R) / 2, yEnd + 33, title, 'axis-title', 'middle');
    rows.forEach((r, i) => {
      const y0 = TOP + i * ROW, yt = y0 + 15, yd = y0 + 33;
      for (const t of opt.ticks) {
        el('line', { x1: X(t), x2: X(t), y1: yd - 11, y2: yd + 11, class: t === 0 && opt.zero ? 'zero' : 'grid' }, svg);
      }
      if (opt.chance != null) el('line', { x1: X(opt.chance), x2: X(opt.chance), y1: yd - 11, y2: yd + 11, class: 'chance' }, svg);
      const lab = text(svg, L, yt, '', r.strong ? 'row-lbl strong' : 'row-lbl');
      const a = el('tspan', {}, lab); a.textContent = r.label;
      if (r.sub && !narrow) { const b = el('tspan', { class: 'row-sub', dx: 8 }, lab); b.textContent = r.sub; }
      const g = el('g', { class: r.cls || 's1' }, svg);
      if (r.ci) el('line', { x1: X(r.ci[0]), x2: X(r.ci[1]), y1: yd, y2: yd, class: 'ci' }, g);
      el('circle', { cx: X(r.v), cy: yd, r: 6, class: 'dot' }, g);
      const end = r.ci ? Math.max(r.ci[1], r.v) : r.v;
      text(svg, X(end) + 10, yd + 4, opt.valueFmt(r.v), 'val');
      const hit = el('rect', { x: 0, y: y0, width: W, height: ROW, class: 'hit' }, svg);
      hover(hit, r.tip);
    });
  }

  /* Ordinal-x line chart with optional interval whiskers and a chance reference. */
  function lineChart(container, opt) {
    const H = 300;
    const { svg, W } = svgFor(container, H);
    const narrow = W < 520;
    const L = 46, R = W - (narrow ? 16 : 118), T = 14, B = H - 48;
    const n = opt.xs.length;
    const X = i => n === 1 ? (L + R) / 2 : L + 18 + (R - L - 36) * i / (n - 1);
    const Y = v => B - (B - T) * v;
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      el('line', { x1: L, x2: R, y1: Y(t), y2: Y(t), class: t === 0 ? 'base' : 'grid' }, svg);
      text(svg, L - 8, Y(t) + 4, pct(t), 'tick', 'end');
    }
    opt.xs.forEach((x, i) => text(svg, X(i), B + 20, x, 'tick', 'middle'));
    if (opt.xTitle) text(svg, (L + R) / 2, B + 40, opt.xTitle, 'axis-title', 'middle');
    if (opt.chance) {
      const c = opt.chance;
      const d = c.map((v, i) => `${i ? 'L' : 'M'}${X(i)},${Y(v)}`).join('');
      el('path', { d: n === 1 ? `M${L},${Y(c[0])}H${R}` : d, class: 'chance' }, svg);
      if (!narrow) text(svg, X(n - 1) + 10, Y(c[n - 1]) + 4, 'Random guess', 'chance-lbl');
    }
    for (const s of opt.series) {
      const g = el('g', { class: s.cls }, svg);
      const present = s.points.map((p, i) => [p, i]).filter(([p]) => p);
      el('path', { d: present.map(([p, i], k) => `${k ? 'L' : 'M'}${X(i)},${Y(p.v)}`).join(''), class: 'line' }, g);
      for (const [p, i] of present) {
        if (p.ci) el('line', { x1: X(i), x2: X(i), y1: Y(p.ci[0]), y2: Y(p.ci[1]), class: 'ci' }, g);
        el('circle', { cx: X(i), cy: Y(p.v), r: 5, class: 'dot' }, g);
        const hit = el('circle', { cx: X(i), cy: Y(p.v), r: 14, class: 'hit' }, svg);
        hover(hit, p.tip);
      }
      const last = present[present.length - 1];
      if (last && !narrow) text(svg, X(last[1]) + 10, Y(last[0].v) + 4, s.name, 'direct ' + s.cls);
    }
  }

  function heatmap(container, matrix, opt) {
    const n = matrix.length;
    const W0 = Math.max(280, container.clientWidth);
    const side = Math.min(W0 - 40, 460), cell = side / n, L = 30, T = 8;
    const H = T + side + 40, Wd = L + side + 10;
    container.innerHTML = '';
    const svg = el('svg', { viewBox: `0 0 ${Wd} ${H}`, width: Wd, height: H, class: 'chart-svg' }, container);
    const max = Math.max(1, ...matrix.flat());
    el('rect', { x: L, y: T, width: side, height: side, class: 'heat-bg' }, svg);
    matrix.forEach((row, i) => row.forEach((v, j) => {
      if (v) el('rect', { x: L + j * cell + 0.5, y: T + i * cell + 0.5, width: cell - 1, height: cell - 1,
        class: 'heat', 'fill-opacity': 0.25 + 0.75 * v / max }, svg);
      const hit = el('rect', { x: L + j * cell, y: T + i * cell, width: cell, height: cell, class: 'hit' }, svg);
      hover(hit, [`Person #${i + 1} → predicted #${j + 1}`, `${v} sample${v === 1 ? '' : 's'}${i === j ? ' (correct)' : ''}`]);
    }));
    text(svg, L + side / 2, T + side + 22, 'Predicted person', 'axis-title', 'middle');
    const yt = text(svg, 0, 0, 'True person', 'axis-title', 'middle');
    yt.setAttribute('transform', `translate(${L - 12},${T + side / 2}) rotate(-90)`);
  }

  function bars(container, items, opt) {
    const ROW = 40, TOP = 4, AXIS = 30;
    const { svg, W } = svgFor(container, TOP + items.length * ROW + AXIS);
    const lo = Math.min(0, ...items.map(d => d.v)), hi = Math.max(0.01, ...items.map(d => d.v));
    const L = 8, R = W - 70, X = v => L + (R - L) * (v - lo) / (hi - lo);
    const yEnd = TOP + items.length * ROW;
    if (lo < 0) el('line', { x1: X(0), x2: X(0), y1: TOP, y2: yEnd, class: 'base' }, svg);
    items.forEach((d, i) => {
      const y0 = TOP + i * ROW;
      const lab = text(svg, L, y0 + 13, '', 'row-lbl');
      const a = el('tspan', { class: 'strong' }, lab); a.textContent = d.id;
      const b = el('tspan', { dx: 6 }, lab); b.textContent = d.name;
      const x0 = X(Math.min(0, d.v)), x1 = X(Math.max(0, d.v));
      el('rect', { x: x0, y: y0 + 19, width: Math.max(1, x1 - x0), height: 12, rx: 3, class: 'bar ' + d.cls }, svg);
      text(svg, x1 + 8, y0 + 29, opt.valueFmt(d.v), 'val');
      hover(el('rect', { x: 0, y: y0, width: W, height: ROW, class: 'hit' }, svg), d.tip);
    });
  }

  function legend(id, entries) {
    $(id).innerHTML = entries.map(([cls, label, kind]) =>
      `<span><i class="key-${kind || 'dot'} ${cls}"></i>${label}</span>`).join('');
  }

  function render(R) {
    const sets = R.sets, order = Object.keys(sets);
    const main = sets.C ? 'C' : order[order.length - 1];
    const fam = f => FAMILY[f] || f;

    // headline numbers
    $('stat-n').textContent = R.n_users;
    $('stat-chance').textContent = pct(R.chance, R.chance < 0.1 ? 1 : 0);
    $('stat-top1').textContent = pct(sets[main].top1);
    $('stat-top1-lab').textContent = `top-1 accuracy, tested ${R.split_label.replace(/^Two/, 'two').replace(/^Next/, 'next').replace(/^Same/, 'same')}, on sentences never typed before` +
      (sets[main].ci ? ` (95% CI ${pct(sets[main].ci[0])}–${pct(sets[main].ci[1])})` : '');
    document.querySelectorAll('.stat').forEach(s => s.classList.remove('pending'));
    $('stat-note').textContent = R.status === 'final' ? '' : R.status === 'synthetic'
      ? 'Synthetic data: layout preview only.' : 'Preliminary numbers (trained on Day 1, tested on Day 2).';

    const banner = $('results-banner');
    if (R.status === 'final') banner.hidden = true;
    else {
      banner.hidden = false;
      banner.classList.toggle('warn', R.status === 'synthetic');
      banner.textContent = R.status === 'synthetic'
        ? 'SYNTHETIC DATA. These charts show simulated participants to preview the layout. They are not results.'
        : 'Preliminary results: models trained on Day 1 and tested on Day 2. The final Day 3 evaluation is pending.';
    }
    $('results-intro').textContent = `${R.n_users} people · ${R.n_test_bundles} test samples of ${R.bundle} sentences each · ` +
      `test: ${R.split_label} · random guessing would be right ${pct(R.chance, 1)} of the time.`;

    // 1. accuracy by feature set
    const accRows = order.map(s => {
      const d = sets[s];
      return { label: `${s} · ${d.label}`, sub: `${d.n_features} feature${d.n_features === 1 ? "" : "s"} · ${fam(d.family)}`, v: d.top1, ci: d.ci,
        strong: s === main, cls: 's1',
        tip: [`${s} · ${d.label} (${d.columns})`, `${fam(d.family)}, chosen on Day 2`,
          `top-1 ${pct(d.top1, 1)}${ciText(d.ci)}`, `top-3 ${pct(d.top3, 1)} · EER ${pct(d.eer, 1)}`] };
    });
    const drawAcc = () => dotRows($('fig-acc'), accRows, { domain: [0, 1], ticks: [0, 0.25, 0.5, 0.75, 1], tickFmt: pct,
      valueFmt: v => pct(v), chance: R.chance,
      axisTitle: 'Top-1 accuracy (share of samples where the right person is ranked first)', axisTitleShort: 'Top-1 accuracy' });
    const ratio = sets[main].top1 / R.chance;
    legend('leg-acc', [['s1', 'Accuracy with 95% interval'], ['chance', `Random guess (${pct(R.chance, R.chance < 0.1 ? 1 : 0)})`, 'dash']]);
    $('cap-acc').innerHTML = `<b>Dot: accuracy. Line: 95% interval over participants. Dashed: random guessing.</b> ` +
      `With all 12 features (set ${main}) the model names the right person ${pct(sets[main].top1)} of the time, ` +
      `${ratio.toFixed(ratio < 10 ? 1 : 0)}× better than guessing. Each set uses the model family that scored best on Day 2.`;
    $('tbl-acc').innerHTML = '<table class="num"><thead><tr><th>Feature set</th>' +
      Object.keys(FAMILY).map(f => `<th>${FAMILY[f]}</th>`).join('') + '</tr></thead><tbody>' +
      order.map(s => `<tr><td>${s} · ${sets[s].label}</td>` + Object.keys(FAMILY).map(f => {
        const c = sets[s].all[f]; if (!c) return '<td>–</td>';
        const chosen = f === sets[s].family ? ' class="chosen"' : '';
        return `<td${chosen}>${pct(c.top1)}${c.ci ? `<span class="ci-t"> ${pct(c.ci[0])}–${pct(c.ci[1])}</span>` : ''}</td>`;
      }).join('') + '</tr>').join('') + '</tbody></table>';

    // 2. C - A
    const ca = R.comparisons.filter(c => c.a === 'C' && c.b === 'A').sort((x, y) => y.selected - x.selected);
    let drawDiff = null;
    if (ca.length) {
      const rows = ca.map(c => ({
        label: c.selected ? 'Models chosen on Day 2' : FAMILY[c.family_a],
        sub: c.selected ? `${fam(c.family_a)} vs ${fam(c.family_b)}` : '', strong: c.selected, v: c.diff, ci: c.ci,
        cls: c.selected ? 's1' : 'sbase',
        tip: [`C (all 12) − A (rhythm only)`, c.selected ? `${fam(c.family_a)} vs ${fam(c.family_b)}` : FAMILY[c.family_a],
          `${pts(c.diff)}${c.ci ? ` (95% CI ${pts(c.ci[0], 0)} to ${pts(c.ci[1], 0)})` : ''}`] }));
      const ext = Math.max(0.2, ...ca.flatMap(c => (c.ci || [c.diff]).map(Math.abs)));
      const lim = Math.ceil(ext * 10) / 10;
      drawDiff = () => dotRows($('fig-diff'), rows, { domain: [-lim, lim], zero: true,
        ticks: [-lim, -lim / 2, 0, lim / 2, lim], tickFmt: v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(0),
        valueFmt: v => pts(v), axisTitle: 'Accuracy gained by adding error & correction features (percentage points)', axisTitleShort: 'Gain (percentage points)' });
      const sel = ca.find(c => c.selected) || ca[0];
      const sure = sel.ci && (sel.ci[0] > 0 || sel.ci[1] < 0);
      $('cap-diff').innerHTML = `<b>Same test samples, with and without the error and correction features.</b> ` +
        `For the models chosen on Day 2 the difference is ${pts(sel.diff)}` +
        (sel.ci ? ` (95% CI ${pts(sel.ci[0], 0)} to ${pts(sel.ci[1], 0)}). ` : '. ') +
        (sel.ci ? (sure ? (sel.diff > 0 ? 'The interval is above zero: correction behavior adds information that rhythm alone does not carry.'
          : 'The interval is below zero: adding these features hurt.')
          : 'The interval includes zero, so with this many people we cannot claim a difference either way.') : '');
    }

    // 3. over time
    const ot = R.over_time;
    const splits = ['same_day', 'dev', 'cross_day'].filter(s => Object.values(ot).some(o => o.points.some(p => p.split === s)));
    const mk = (s, cls, name) => ot[s] && ({ cls, name, points: splits.map(sp => {
      const p = ot[s].points.find(q => q.split === sp);
      return p && { v: p.top1, ci: p.ci, tip: [`${name} · ${p.label}`, fam(ot[s].family), `top-1 ${pct(p.top1, 1)}${ciText(p.ci)}`,
        `${p.n_users} people`] };
    }) });
    const timeSeries = [mk('C', 's1', 'C · all 12'), mk('A', 'sbase', 'A · rhythm')].filter(Boolean);
    const labels = { same_day: 'Same day', dev: 'Next day', cross_day: 'Two days later' };
    const drawTime = () => lineChart($('fig-time'), { xs: splits.map(s => labels[s]), series: timeSeries,
      chance: splits.map(() => R.chance), xTitle: 'Time between the training and test sessions' });
    legend('leg-time', [['s1', 'C · all 12 features'], ['sbase', 'A · rhythm only'], ['chance', 'Random guess', 'dash']]);

    // 4. sentences, 5. people
    const cur = R.curves || {};
    let drawSent = null, drawPeople = null;
    if (cur.sentences && cur.sentences.C) {
      const sizes = cur.sentences.C.map(p => p.sentences);
      const ser = (s, cls, name) => cur.sentences[s] && ({ cls, name, points: sizes.map(k => {
        const p = cur.sentences[s].find(q => q.sentences === k);
        return p && { v: p.top1, tip: [`${name} · ${k} sentence${k > 1 ? 's' : ''} per sample`, `top-1 ${pct(p.top1, 1)}`, `${p.n_test} test samples`] };
      }) });
      drawSent = () => lineChart($('fig-sent'), { xs: sizes.map(String), series: [ser('C', 's1', 'C · all 12'), ser('A', 'sbase', 'A · rhythm')].filter(Boolean),
        chance: sizes.map(() => R.chance), xTitle: 'Sentences in one sample' });
      legend('leg-sent', [['s1', 'C · all 12 features'], ['sbase', 'A · rhythm only'], ['chance', 'Random guess', 'dash']]);
      const one = cur.sentences.C[0], five = cur.sentences.C.find(p => p.sentences === 5);
      $('cap-sent').innerHTML = `<b>More text, better identification.</b> From a single sentence the model is right ${pct(one.top1)} of the time` +
        (five ? `; with five sentences, ${pct(five.top1)}.` : '.') + ' Models and settings are fixed; only the sample size changes.';
    }
    if (cur.people) {
      const P = cur.people;
      drawPeople = () => lineChart($('fig-people'), { xs: P.map(p => String(p.people)),
        series: [{ cls: 's1', name: 'C · all 12', points: P.map(p => ({ v: p.top1, tip: [`Choosing among ${p.people} people`, `top-1 ${pct(p.top1, 1)}`, `random guess ${pct(p.chance, 1)}`, `average of ${p.groups} random group${p.groups > 1 ? 's' : ''}`] })) }],
        chance: P.map(p => p.chance), xTitle: 'Number of people the model chooses from' });
      legend('leg-people', [['s1', 'C · all 12 features'], ['chance', 'Random guess', 'dash']]);
      const first = P[0], last = P[P.length - 1];
      $('cap-people').innerHTML = `<b>Harder with more people, but far above guessing.</b> Picking one person out of ${first.people}: ${pct(first.top1)}. ` +
        `Out of all ${last.people}: ${pct(last.top1)}, against ${pct(last.chance, 1)} by chance. Groups are drawn at random and averaged.`;
    }

    // 6. confusion
    let drawConf = null;
    if (R.confusion) {
      const M = R.confusion.matrix;
      drawConf = () => heatmap($('fig-conf'), M);
      const perfect = M.filter((row, i) => row[i] === row.reduce((a, b) => a + b, 0) && row[i] > 0).length;
      const never = M.filter((row, i) => row[i] === 0).length;
      $('cap-conf').innerHTML = `<b>Each row is one participant; darker cells hold more test samples.</b> A perfect model fills only the diagonal. ` +
        `${perfect} of ${M.length} people were recognized in every test sample; ${never} ${never === 1 ? 'was' : 'were'} never recognized. ` +
        `Model: set C, ${fam(R.confusion.family)}. People are shown as anonymous numbers.`;
    }

    // 7. importance
    let drawImp = null;
    if (R.importance) {
      const items = R.importance.features.slice().sort((a, b) => b.mean - a.mean).map(f => ({
        id: f.id, name: f.name, v: f.mean, cls: 'g-' + f.group,
        tip: [`${f.id} · ${f.name}`, GROUP_LABEL[f.group] || f.group, `accuracy drops ${pts(f.mean)} when shuffled (± ${(f.std * 100).toFixed(1)})`] }));
      drawImp = () => bars($('fig-imp'), items, { valueFmt: v => pts(v) });
      legend('leg-imp', [['g-rhythm', 'Rhythm', 'sq'], ['g-errors', 'Errors & deleting', 'sq'], ['g-correction', 'Correction', 'sq']]);
      const top = items[0];
      $('cap-imp').innerHTML = `<b>How much accuracy drops when one feature is randomly shuffled</b> (30 repeats on the test samples). ` +
        `The most useful single feature is ${top.id}, ${top.name}. Features that carry overlapping information can each look small here.`;
    }

    const draws = [drawAcc, drawDiff, drawTime, drawSent, drawPeople, drawConf, drawImp];
    ['fig-diff-wrap', 'fig-sent-wrap', 'fig-people-wrap', 'fig-conf-wrap', 'fig-imp-wrap'].forEach((id, k) => {
      $(id).hidden = ![drawDiff, drawSent, drawPeople, drawConf, drawImp][k];
    });
    $('results-pending').hidden = true;
    $('results-live').hidden = false;
    const drawAll = () => draws.forEach(d => d && d());
    drawAll();
    let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(drawAll, 120); });
  }

  function start() {
    if (window.RESULTS) return render(window.RESULTS);
    const local = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]preview\b/.test(location.search);
    if (!local) return;
    const s = document.createElement('script');
    s.src = 'data/results-synthetic.js';
    s.onload = () => window.RESULTS_SYNTHETIC && render(window.RESULTS_SYNTHETIC);
    document.body.append(s);
  }
  start();
})();
