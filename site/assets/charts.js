/* Results charts for the project page. Reads window.RESULTS (data/results.js, written by
   analysis/study.py --page). A local preview falls back to data/results-synthetic.js, which is
   never published. Plain SVG, no libraries; every mark has a hover tooltip. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const tip = document.getElementById('tip');
  const $ = id => document.getElementById(id);
  const pct = (v, d = 0) => (v * 100).toFixed(d) + '%';
  const pts = (v, d = 1) => Math.abs(v) < 5e-4 ? '0 pts' : (v > 0 ? '+' : '−') + Math.abs(v * 100).toFixed(d) + ' pts';
  const ciText = ci => ci ? ` (95% CI ${pct(ci[0])}–${pct(ci[1])})` : '';
  const FAMILY = { logreg: 'Logistic Regression', svm: 'SVM (RBF)', rf: 'Random Forest', gbdt: 'Gradient Boosting' };
  const FAMILY_IN_TEXT = { logreg: 'logistic regression', svm: 'RBF SVM', rf: 'random forest', gbdt: 'gradient boosting' };
  const famText = f => FAMILY_IN_TEXT[f] || f;
  const GROUP_LABEL = { rhythm: 'Rhythm', errors: 'Errors and deleting', correction: 'Correction' };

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
  function svgFor(container, height, label) {
    container.innerHTML = '';
    const W = Math.max(280, container.clientWidth);
    const svg = el('svg', { viewBox: `0 0 ${W} ${height}`, width: W, height, class: 'chart-svg', role: 'img', 'aria-label': label || '' }, container);
    return { svg, W };
  }

  /* Rows of dot + interval, label on its own line above each track (fits any width). */
  function dotRows(container, rows, opt) {
    const ROW = 50, TOP = 6, AXIS = 34;
    const { svg, W } = svgFor(container, TOP + rows.length * ROW + AXIS, opt.label);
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
    const { svg, W } = svgFor(container, H, opt.label);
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
    const m = opt.series.length;
    opt.series.map((s, k) => [s, k]).reverse().forEach(([s, k]) => {
      const dx = m > 1 ? (k - (m - 1) / 2) * -7 : 0, Xs = i => X(i) + dx;
      const g = el('g', { class: s.cls }, svg);
      const present = s.points.map((p, i) => [p, i]).filter(([p]) => p);
      const path = el('path', { d: present.map(([p, i], j) => `${j ? 'L' : 'M'}${Xs(i)},${Y(p.v)}`).join(''), class: 'line' }, g);
      if (opt.dashedLines) path.setAttribute('stroke-dasharray', '4 5');
      for (const [p, i] of present) {
        if (p.ci) el('line', { x1: Xs(i), x2: Xs(i), y1: Y(p.ci[0]), y2: Y(p.ci[1]), class: 'ci' }, g);
        el('circle', { cx: Xs(i), cy: Y(p.v), r: 5, class: 'dot' }, g);
        const hit = el('circle', { cx: Xs(i), cy: Y(p.v), r: 14, class: 'hit' }, svg);
        hover(hit, p.tip);
      }
      const last = present[present.length - 1];
      if (last && !narrow) text(svg, Xs(last[1]) + 10, Y(last[0].v) + 4, s.name, 'direct ' + s.cls);
    });
  }

  function heatmap(container, matrix, opt) {
    const n = matrix.length;
    const W0 = Math.max(280, container.clientWidth);
    const side = Math.min(W0 - 70, 320), cell = side / n, L = 58, T = 26;
    const H = T + side + 40, Wd = L + side + 10;
    container.innerHTML = '';
    const svg = el('svg', { viewBox: `0 0 ${Wd} ${H}`, width: Wd, height: H, class: 'chart-svg', role: 'img', 'aria-label': (opt && opt.label) || '' }, container);
    const max = Math.max(1, ...matrix.flat());
    el('rect', { x: L, y: T, width: side, height: side, class: 'heat-bg' }, svg);
    matrix.forEach((row, i) => row.forEach((v, j) => {
      if (v) el('rect', { x: L + j * cell + 0.5, y: T + i * cell + 0.5, width: cell - 1, height: cell - 1,
        class: 'heat', 'fill-opacity': 0.2 + 0.5 * v / max }, svg);
      if (v) text(svg, L + (j + .5) * cell, T + (i + .5) * cell + 5, String(v), 'heat-n', 'middle');
      const hit = el('rect', { x: L + j * cell, y: T + i * cell, width: cell, height: cell, class: 'hit' }, svg);
      hover(hit, [`Person #${i + 1}, predicted as #${j + 1}`, `${v} sample${v === 1 ? '' : 's'}${i === j ? ' (correct)' : ''}`]);
    }));
    for (let k = 0; k < n; k++) {
      text(svg, L + (k + .5) * cell, T - 8, '#' + (k + 1), 'tick', 'middle');
      text(svg, L - 8, T + (k + .5) * cell + 4, '#' + (k + 1), 'tick', 'end');
    }
    text(svg, L + side / 2, T + side + 22, 'Predicted person', 'axis-title', 'middle');
    const yt = text(svg, 0, 0, 'True person', 'axis-title', 'middle');
    yt.setAttribute('transform', `translate(${L - 40},${T + side / 2}) rotate(-90)`);
  }

  function bars(container, items, opt) {
    const ROW = 40, TOP = 4, AXIS = 30;
    const { svg, W } = svgFor(container, TOP + items.length * ROW + AXIS, opt.label);
    const lo = Math.min(0, ...items.map(d => d.v)), hi = Math.max(0.01, ...items.map(d => d.v));
    const L = 8, R = W - 70, X = v => L + (R - L) * (v - lo) / (hi - lo);
    items.forEach((d, i) => {
      const y0 = TOP + i * ROW;
      // zero line only beside the bars, so it never crosses a row label
      if (lo < 0) el('line', { x1: X(0), x2: X(0), y1: y0 + 16, y2: y0 + ROW - 4, class: 'base' }, svg);
      const lab = text(svg, L, y0 + 13, '', 'row-lbl');
      const a = el('tspan', { class: 'strong' }, lab); a.textContent = d.id;
      const b = el('tspan', { dx: 6 }, lab); b.textContent = d.name;
      const x0 = X(Math.min(0, d.v)), x1 = X(Math.max(0, d.v));
      el('rect', { x: x0, y: y0 + 19, width: Math.max(1, x1 - x0), height: 12, rx: 3, class: 'bar ' + d.cls }, svg);
      text(svg, x1 + 8, y0 + 29, opt.valueFmt(d.v), 'val');
      hover(el('rect', { x: 0, y: y0, width: W, height: ROW, class: 'hit' }, svg), d.tip);
    });
  }

  /* Feature map: one dot per 5-sentence sample, PCA of the 12 standardized features.
     Hover or tap a dot to light up every sample of that person. */
  function scatter(container, fm) {
    container.innerHTML = '';
    const W = Math.max(280, container.clientWidth), H = Math.round(Math.min(480, Math.max(260, W * 0.62)));
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'chart-svg', role: 'img',
      'aria-label': `Feature map: ${fm.points.length} samples from ${fm.n_people} people in two dimensions. Details in the caption below.` }, container);
    const L = 8, R = W - 8, T = 8, B = H - 30;
    const xs = fm.points.map(p => p[0]), ys = fm.points.map(p => p[1]);
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)], [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const px = (x1 - x0) * 0.05 || 1, py = (y1 - y0) * 0.05 || 1;
    const X = v => L + (R - L) * (v - x0 + px) / (x1 - x0 + 2 * px), Y = v => B - (B - T) * (v - y0 + py) / (y1 - y0 + 2 * py);
    el('rect', { x: L, y: T, width: R - L, height: B - T, class: 'frame-box' }, svg);
    text(svg, (L + R) / 2, H - 8, `PC 1 (${pct(fm.explained[0])} of the variation)`, 'axis-title', 'middle');
    const yt = text(svg, 0, 0, `PC 2 (${pct(fm.explained[1])})`, 'axis-title', 'middle');
    yt.setAttribute('transform', `translate(${L + 14},${(T + B) / 2}) rotate(-90)`);
    const named = fm.named || {}, names = Object.values(named).sort();
    const cls = k => named[k] ? (named[k] === names[0] ? ' named-a' : ' named-b') : '';
    const order = fm.points.map((p, i) => i).sort((a, b) => (named[fm.points[a][2]] ? 1 : 0) - (named[fm.points[b][2]] ? 1 : 0));
    const dots = [];
    for (const i of order) {
      const [x, y, k, day] = fm.points[i];
      const c = el('circle', { cx: X(x), cy: Y(y), r: named[k] ? 5.5 : 4.5, class: 'pt' + cls(k) }, svg);
      c.dataset.k = k; dots.push(c);
      hover(c, `${named[k] || 'Person #' + k}, day ${day}`);
    }
    const focus = k => {
      svg.classList.toggle('focus', k != null);
      dots.forEach(d => d.classList.toggle('on', k != null && d.dataset.k === String(k)));
    };
    dots.forEach(d => {
      d.addEventListener('mouseenter', () => focus(d.dataset.k));
      d.addEventListener('click', e => { e.stopPropagation(); focus(svg.classList.contains('focus') && d.classList.contains('on') ? null : d.dataset.k); });
    });
    svg.addEventListener('mouseleave', () => focus(null));
    svg.addEventListener('click', () => focus(null));
  }

  /* Share of dots whose nearest other dot (in the full 2-D map) is the same person, and what chance would give. */
  function sameNeighbour(fm) {
    const P = fm.points; let same = 0, expect = 0;
    const count = {}; P.forEach(p => { count[p[2]] = (count[p[2]] || 0) + 1; });
    P.forEach((p, i) => {
      let best = Infinity, who = null;
      P.forEach((q, j) => { if (i !== j) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < best) { best = d; who = q[2]; } } });
      if (who === p[2]) same++;
      expect += (count[p[2]] - 1) / (P.length - 1);
    });
    return [same / P.length, expect / P.length];
  }

  function legend(id, entries) {
    $(id).innerHTML = entries.map(([cls, label, kind]) =>
      `<span><i class="key-${kind || 'dot'} ${cls}"></i>${label}</span>`).join('');
  }

  const PHRASE = { cross_day: 'two days after the training data, on sentences they had never typed',
    dev: 'one day after the training data (preliminary, Day 2)', same_day: 'on the same day as the training data (preliminary)' };
  const above = (ci, chance) => ci && ci[0] > chance;

  /* Everything on the page that states a number from the results is written here, from R only. */
  function writeText(R, main) {
    const sets = R.sets, d = sets[main], fam = f => FAMILY[f] || f;
    const ca = (R.comparisons || []).find(c => c.a === 'C' && c.b === 'A' && c.selected);
    const caSure = ca && ca.ci && (ca.ci[0] > 0 || ca.ci[1] < 0);
    const caText = ca ? `${pts(ca.diff)}${ca.ci ? ` (95% CI ${pts(ca.ci[0], 0)} to ${pts(ca.ci[1], 0)})` : ''}` : '';
    const pre = R.status === 'synthetic' ? 'Synthetic preview, not a result. ' : '';

    // main table
    const rows = Object.keys(sets).map(s => {
      const x = sets[s];
      return `<tr${s === main ? ' class="main"' : ''}><td>${s}: ${x.label}<span class="ci-t">${x.columns}, ${famText(x.family)}</span></td>` +
        `<td class="n">${pct(x.top1, 1)}${x.ci ? `<span class="ci-t">${pct(x.ci[0])} to ${pct(x.ci[1])}</span>` : ''}` +
        `${x.exact_ci ? `<span class="ci-t">exact ${pct(x.exact_ci[0])} to ${pct(x.exact_ci[1])}</span>` : ''}</td>` +
        `<td class="n">${pct(x.top3, 1)}</td><td class="n">${pct(x.eer, 1)}</td></tr>`;
    }).join('');
    $('tbl-main').innerHTML = '<table><caption class="sr-only">Accuracy by feature set</caption><thead><tr><th scope="col">Feature set and model</th>' +
      '<th scope="col" class="n">Top-1</th><th scope="col" class="n">Top-3</th><th scope="col" class="n">EER</th></tr></thead><tbody>' +
      rows + `<tr><td>Random guess</td><td class="n">${pct(R.chance, 1)}</td><td class="n">${pct(Math.min(1, 3 * R.chance), 1)}</td><td class="n">50.0%</td></tr></tbody></table>`;

    // abstract
    const abs = $('abs-result');
    abs.classList.remove('muted');
    abs.textContent = pre + `With ${R.n_users} participants, the model using all 12 features names the right typist ` +
      `${pct(d.top1)} of the time${d.ci ? ` (95% CI ${pct(d.ci[0])} to ${pct(d.ci[1])})` : ''} from five sentences typed ` +
      `${PHRASE[R.split] || R.split_label}, against ${pct(R.chance, 1)} by random guessing.` +
      (ca ? ` Adding typo and correction features to rhythm changes accuracy by ${caText}` +
        (ca.ci && !caSure ? ', an interval that includes zero.' : '.') : '');

    // data count
    const DS = window.DATASET, byDay = DS && DS.people_by_day;
    $('data-n').textContent = byDay
      ? `${DS.people_joined} people joined; ${byDay[1]} completed a valid Day 1, ${byDay[2]} came back for Day 2 and ${byDay[3]} for Day 3. The final test chooses among those ${R.n_users}.`
      : `The final evaluation chooses among the ${R.n_users} people with test data.`;
    if ($('lim-n')) $('lim-n').textContent = R.n_users;

    // analysis
    const items = [];
    if (sets.B) items.push(`<strong>RQ1.</strong> Typos and corrections alone (set B) name the right person ${pct(sets.B.top1)} of the time, ` +
      `against ${pct(R.chance, 1)} by chance; ` + (above(sets.B.ci, R.chance) ? 'the whole 95% interval is above chance.' : 'the 95% interval reaches down to chance.'));
    if (ca) items.push(`<strong>RQ2.</strong> All 12 features versus rhythm only: ${caText}. ` +
      (caSure ? (ca.diff > 0 ? 'Typos and corrections add information that rhythm alone does not carry.' : 'Adding these features made the model worse.')
        : (ca.diff > 0 ? 'The estimate is positive, but with this many people the interval includes zero, so we do not claim a gain.' : 'With this many people we cannot claim a difference either way.')));
    const ot = R.over_time && R.over_time.C && R.over_time.C.points;
    const d1 = R.status === 'final' && window.SECONDARY && window.SECONDARY.day1_only;
    const d1Text = d1 && d1.sets.C ? ` Trained on Day 1 only, a planned secondary check, Day 3 accuracy is ${pct(d1.sets.C.top1)} with all 12 features ` +
      `(95% interval ${pct(d1.sets.C.ci[0])}–${pct(d1.sets.C.ci[1])})` + (d1.sets.A ? ` and ${pct(d1.sets.A.top1)} with rhythm only` : '') + '.' : '';
    if (ot && ot.length > 1) items.push(`<strong>RQ3.</strong> With all 12 features, accuracy is ${ot.map(p => `${pct(p.top1)} ${p.label.toLowerCase()}`).join(', ')}. ` +
      (ot[0].top1 - ot[ot.length - 1].top1 > 0.05
        ? 'Typing changes from day to day, so same-day numbers overstate real use.'
        : `Accuracy does not fall on a later day. The groups differ, though: the Day 3 model learns from two days and picks among ${ot[ot.length - 1].n_users || R.n_users} people, so the bars are not a direct comparison.`) + d1Text);
    if (R.importance) {
      const top = R.importance.features.slice().sort((a, b) => b.mean - a.mean)[0];
      items.push(`<strong>Features.</strong> The single most useful feature is ${top.id}, ${top.name} (${(GROUP_LABEL[top.group] || top.group).toLowerCase()} group).`);
    }
    if (R.status === 'synthetic') items.unshift('<strong>Synthetic preview.</strong> The points below are generated from simulated data and are not findings.');
    $('analysis-list').innerHTML = items.map(t => `<li>${t}</li>`).join('');

    // conclusion
    const concl = $('concl-result');
    concl.classList.remove('muted');
    const rq1 = above(d.ci, R.chance)
      ? `How a person types on a phone carries enough of a personal pattern to pick them out of ${R.n_users} people${R.split === 'cross_day' ? ', even on a later day' : ''}.`
      : 'With this data we could not show identification clearly above chance.';
    const rq2 = !ca ? '' : caSure
      ? (ca.diff > 0 ? ' Typos and corrections add to typing rhythm.' : ' Typos and corrections did not add to typing rhythm here.')
      : ` Whether typos and corrections add to rhythm remains open at this sample size: the estimated change is ${caText}.`;
    concl.textContent = pre + rq1 + rq2 + ' More participants, other phones and free typing are the natural next steps.';
  }

  /* The result line under the one-line summary, and one answer per research question at the top of Results. */
  function heroAndAnswers(R, main) {
    const c = R.sets[main], right = Math.round(c.top1 * R.n_test_bundles);
    const hero = $('hero-result');
    if (R.status === 'final') {
      hero.innerHTML = `<b>${pct(c.top1)}</b> right person among ${R.n_users}, on a new day and sentences never typed before ` +
        `(${right} of ${R.n_test_bundles} test samples). Random guessing: ${pct(R.chance)}. <a href="#results">See the results</a>`;
      hero.hidden = false;
    }
    const B = R.sets.B, ca = (R.comparisons || []).find(x => x.a === 'C' && x.b === 'A' && x.selected);
    const d1 = R.status === 'final' && window.SECONDARY && window.SECONDARY.day1_only && window.SECONDARY.day1_only.sets.C;
    const ans = [];
    if (B) ans.push(['RQ1', 'Typos and corrections alone?', above(B.ci, R.chance)
      ? `Yes: ${pct(B.top1)}, against ${pct(R.chance)} by chance.` : `Not clearly: ${pct(B.top1)}, against ${pct(R.chance)} by chance.`]);
    if (ca) ans.push(['RQ2', 'Do they add to rhythm?', ca.ci && ca.ci[0] <= 0 && ca.ci[1] >= 0
      ? `Not shown yet: ${pts(ca.diff, 0).replace(' pts', ' points')}, but the 95% interval (${pts(ca.ci[0], 0).replace(' pts', '')} to ${pts(ca.ci[1], 0).replace(' pts', ' points')}) includes zero.`
      : `${pts(ca.diff, 0).replace(' pts', ' points')} (95% interval ${pts(ca.ci[0], 0)} to ${pts(ca.ci[1], 0)}).`]);
    if (R.split === 'cross_day') ans.push(['RQ3', 'Does it work on another day?', `Yes: ${pct(c.top1)} on Day 3` +
      (d1 ? `; ${pct(d1.top1)} when trained on Day 1 only.` : '.')]);
    const ol = $('rq-answers');
    ol.innerHTML = ans.map(([id, q, a]) => `<li><span class="id">${id}</span><span><span class="q">${q}</span>${a}</span></li>`).join('');
    ol.hidden = !ans.length;
  }

  function render(R) {
    const sets = R.sets, order = Object.keys(sets);
    const main = sets.C ? 'C' : order[order.length - 1];
    const fam = f => FAMILY[f] || f;

    // headline numbers
    $('stat-n').textContent = R.n_users;
    $('stat-chance').textContent = pct(R.chance, R.chance < 0.1 ? 1 : 0);
    $('stat-top1').textContent = pct(sets[main].top1);
    $('stat-top1-lab').textContent = `top-1 accuracy (right person ranked first), tested ${R.split_label.replace(/^Two/, 'two').replace(/^Next/, 'next').replace(/^Same/, 'same')}, on sentences never typed before` +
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
        ? 'Synthetic data. These numbers come from simulated participants and only preview the layout. They are not results.'
        : 'Preliminary results: models trained on Day 1 and tested on Day 2. The final Day 3 evaluation is pending.';
    }
    heroAndAnswers(R, main);
    $('results-intro').textContent = `${R.n_users} people, ${R.n_test_bundles} test samples of ${R.bundle} sentences each. ` +
      `Test: ${R.split_label}. Random guessing would be right ${pct(R.chance, 1)} of the time.`;
    writeText(R, main);

    // 1. accuracy by feature set
    const accRows = order.map(s => {
      const d = sets[s];
      return { label: `${s}: ${d.label}`, sub: `${d.n_features} feature${d.n_features === 1 ? "" : "s"}, ${fam(d.family)}`, v: d.top1, ci: d.ci,
        strong: s === main, cls: 's1',
        tip: [`${s}: ${d.label} (${d.columns})`, `${fam(d.family)}, chosen on Day 2`,
          `top-1 ${pct(d.top1, 1)}${ciText(d.ci)}`, `top-3 ${pct(d.top3, 1)}, EER ${pct(d.eer, 1)}`] };
    });
    const drawAcc = () => dotRows($('fig-acc'), accRows, { domain: [0, 1], ticks: [0, 0.25, 0.5, 0.75, 1], tickFmt: pct,
      valueFmt: v => pct(v), chance: R.chance,
      label: 'Top-1 accuracy by feature set: ' + order.map(s => `${s} ${pct(sets[s].top1)}`).join(', ') + `. Random guessing ${pct(R.chance, 1)}.`,
      axisTitle: 'Top-1 accuracy (share of samples where the right person is ranked first)', axisTitleShort: 'Top-1 accuracy' });
    const ratio = sets[main].top1 / R.chance;
    legend('leg-acc', [['s1', 'Accuracy with 95% interval'], ['chance', `Random guess (${pct(R.chance, R.chance < 0.1 ? 1 : 0)})`, 'dash']]);
    $('cap-acc').innerHTML = `<b>Dot: accuracy. Line: 95% interval over participants. Dashed: random guessing.</b> ` +
      `With all 12 features (set ${main}) the model names the right person ${pct(sets[main].top1)} of the time, ` +
      `${ratio.toFixed(ratio < 10 ? 1 : 0)}× better than guessing. Each set uses the model family that scored best on Day 2.`;
    $('tbl-acc').innerHTML = '<table class="num"><thead><tr><th>Feature set</th>' +
      Object.keys(FAMILY).map(f => `<th>${FAMILY[f]}</th>`).join('') + '</tr></thead><tbody>' +
      order.map(s => `<tr><td>${s}: ${sets[s].label}</td>` + Object.keys(FAMILY).map(f => {
        const c = sets[s].all[f]; if (!c) return '<td>–</td>';
        const chosen = f === sets[s].family ? ' class="chosen"' : '';
        return `<td${chosen}>${pct(c.top1)}${c.ci ? `<span class="ci-t"> ${pct(c.ci[0])}–${pct(c.ci[1])}</span>` : ''}</td>`;
      }).join('') + '</tr>').join('') + '</tbody></table>';

    // 2. C - A
    const ca = R.comparisons.filter(c => c.a === 'C' && c.b === 'A').sort((x, y) => y.selected - x.selected);
    const cd = R.comparisons.find(c => c.a === 'C' && c.b === 'D' && c.selected);
    let drawDiff = null;
    if (ca.length) {
      const ciT = c => `${pts(c.diff)}${c.ci ? ` (95% CI ${pts(c.ci[0], 0)} to ${pts(c.ci[1], 0)})` : ''}`;
      const rows = ca.map(c => ({
        label: c.selected ? 'Models chosen on Day 2' : FAMILY[c.family_a],
        sub: c.selected ? `C − A, ${fam(c.family_a)} vs ${fam(c.family_b)}` : '', strong: c.selected, v: c.diff, ci: c.ci,
        cls: c.selected ? 's1' : 'sbase',
        tip: [`C (all 12) − A (rhythm only)`, c.selected ? `${fam(c.family_a)} vs ${fam(c.family_b)}` : FAMILY[c.family_a], ciT(c)] }));
      if (cd) rows.splice(1, 0, { label: 'Correction episodes only', sub: `C − D, ${fam(cd.family_a)} vs ${fam(cd.family_b)}`,
        v: cd.diff, ci: cd.ci, cls: 's1',
        tip: ['C (all 12) − D (x1–x8, no correction episodes)', `${fam(cd.family_a)} vs ${fam(cd.family_b)}`, ciT(cd)] });
      const ext = Math.max(0.2, ...ca.concat(cd ? [cd] : []).flatMap(c => (c.ci || [c.diff]).map(Math.abs)));
      const lim = Math.ceil(ext * 10) / 10;
      drawDiff = () => dotRows($('fig-diff'), rows, { domain: [-lim, lim], zero: true,
        ticks: [-lim, -lim / 2, 0, lim / 2, lim], tickFmt: v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(0),
        valueFmt: v => pts(v), label: 'Accuracy of set C minus set A: ' + rows.map(r => `${r.label} ${pts(r.v)}`).join(', ') + '.',
        axisTitle: 'Accuracy gained by adding typo and correction features (percentage points)', axisTitleShort: 'Gain (percentage points)' });
      const sel = ca.find(c => c.selected) || ca[0];
      const sure = sel.ci && (sel.ci[0] > 0 || sel.ci[1] < 0);
      $('cap-diff').innerHTML = `<b>Same test samples, with and without the typo and correction features.</b> ` +
        `For the models chosen on Day 2 the difference is ${pts(sel.diff)}` +
        (sel.ci ? ` (95% CI ${pts(sel.ci[0], 0)} to ${pts(sel.ci[1], 0)}). ` : '. ') +
        (sel.ci ? (sure ? (sel.diff > 0 ? 'The interval is above zero: correction behavior adds information that rhythm alone does not carry.'
          : 'The interval is below zero: adding these features hurt.')
          : 'The interval includes zero, so with this many people we cannot claim a difference either way.') : '') +
        (sel.family_a !== sel.family_b ? ` C uses ${famText(sel.family_a)} and A ${famText(sel.family_b)}, so part of this gap may come from the model; the grey rows hold the model fixed.` : '') +
        (cd ? ` Adding only the correction episodes (x9–x12 to x1–x8) changes accuracy by ${cd.ci && !cd.ci[0] && !cd.ci[1] && !cd.diff ? '0 points, in every resample' : ciT(cd)}.` : '');
    }

    // 3. over time
    const ot = R.over_time;
    const splits = ['same_day', 'dev', 'cross_day'].filter(s => Object.values(ot).some(o => o.points.some(p => p.split === s)));
    const mk = (s, cls, name) => ot[s] && ({ cls, name, points: splits.map(sp => {
      const p = ot[s].points.find(q => q.split === sp);
      return p && { v: p.top1, ci: p.ci, tip: [`${name}, ${p.label.toLowerCase()}`, fam(ot[s].family), `top-1 ${pct(p.top1, 1)}${ciText(p.ci)}`,
        `${p.n_users} people`] };
    }) });
    const timeSeries = [mk('C', 's1', 'C: all 12'), mk('A', 'sbase', 'A: rhythm')].filter(Boolean);
    const labels = { same_day: 'Same day', dev: 'Next day', cross_day: 'Two days later' };
    const ref = ot.C || Object.values(ot)[0];
    const tp = splits.map(sp => ref.points.find(q => q.split === sp) || {});
    const drawTime = () => lineChart($('fig-time'), { xs: splits.map(s => labels[s]), series: timeSeries, dashedLines: true,
      chance: tp.map(p => p.chance || R.chance), xTitle: 'Time between the training and test sessions',
      label: 'Top-1 accuracy over time: ' + timeSeries.map(s => s.name + ' ' + s.points.map((p, i) => p ? `${labels[splits[i]].toLowerCase()} ${pct(p.v)}` : '').filter(Boolean).join(', ')).join('; ') + '.' });
    legend('leg-time', [['s1', 'C: all 12 features'], ['sbase', 'A: rhythm only'], ['chance', 'Random guess (1 in group size)', 'dash']]);
    const grp = splits.map((sp, i) => tp[i].n_users ? `${labels[sp].toLowerCase()} ${tp[i].n_users}` : '').filter(Boolean);
    if (grp.length) $('cap-time').insertAdjacentHTML('beforeend',
      ` Each point uses everyone who has both the training and the test sessions, so the groups differ in size (${grp.join(', ')} people) and random guessing differs too (dashed).`);

    // 4. sentences, 5. people
    const cur = R.curves || {};
    let drawSent = null, drawPeople = null;
    if (cur.sentences && cur.sentences.C) {
      const sizes = cur.sentences.C.map(p => p.sentences);
      const ser = (s, cls, name) => cur.sentences[s] && ({ cls, name, points: sizes.map(k => {
        const p = cur.sentences[s].find(q => q.sentences === k);
        return p && { v: p.top1, tip: [`${name}, ${k} sentence${k > 1 ? 's' : ''} per sample`, `top-1 ${pct(p.top1, 1)}`, `${p.n_test} test samples`] };
      }) });
      drawSent = () => lineChart($('fig-sent'), { xs: sizes.map(String), series: [ser('C', 's1', 'C: all 12'), ser('A', 'sbase', 'A: rhythm')].filter(Boolean),
        chance: sizes.map(() => R.chance), xTitle: 'Sentences in one sample',
        label: 'Top-1 accuracy of set C by sentences per sample: ' + cur.sentences.C.map(p => `${p.sentences}: ${pct(p.top1)}`).join(', ') + '.' });
      legend('leg-sent', [['s1', 'C: all 12 features'], ['sbase', 'A: rhythm only'], ['chance', 'Random guess', 'dash']]);
      const one = cur.sentences.C[0], five = cur.sentences.C.find(p => p.sentences === 5);
      $('cap-sent').innerHTML = `<b>More text, better identification.</b> From a single sentence the model is right ${pct(one.top1)} of the time` +
        (five ? `; with five sentences, ${pct(five.top1)}.` : '.') + ' Models and settings are fixed; only the sample size changes.';
    }
    if (cur.people) {
      const P = cur.people;
      drawPeople = () => lineChart($('fig-people'), { xs: P.map(p => String(p.people)),
        series: [{ cls: 's1', name: 'C: all 12', points: P.map(p => ({ v: p.top1, tip: [`Choosing among ${p.people} people`, `top-1 ${pct(p.top1, 1)}`, `random guess ${pct(p.chance, 1)}`, `average of ${p.groups} random group${p.groups > 1 ? 's' : ''}`] })) }],
        chance: P.map(p => p.chance), xTitle: 'Number of people the model chooses from',
        label: 'Top-1 accuracy by number of people: ' + P.map(p => `${p.people}: ${pct(p.top1)}`).join(', ') + '.' });
      legend('leg-people', [['s1', 'C: all 12 features'], ['chance', 'Random guess', 'dash']]);
      const first = P[0], last = P[P.length - 1];
      const harder = first.top1 - last.top1 > 0.05;
      $('cap-people').innerHTML = `<b>${harder ? 'Harder with more people, but far above guessing.' : 'Accuracy stays high as the group grows, while guessing falls.'}</b> Picking one person out of ${first.people}: ${pct(first.top1)}. ` +
        `Out of all ${last.people}: ${pct(last.top1)}, against ${pct(last.chance, 1)} by chance. Groups are drawn at random and averaged.` +
        (harder ? '' : ` With only ${last.people} people this curve cannot show how accuracy would fall in a much larger group.`);
    }

    // 6. confusion
    let drawConf = null;
    if (R.confusion) {
      const M = R.confusion.matrix;
      drawConf = () => heatmap($('fig-conf'), M, { label: `Confusion matrix for ${M.length} people. Details in the caption below.` });
      const perfect = M.filter((row, i) => row[i] === row.reduce((a, b) => a + b, 0) && row[i] > 0).length;
      const never = M.filter((row, i) => row[i] === 0).length;
      $('cap-conf').innerHTML = `<b>Each row is one participant with 2 test samples; the number in a cell counts them.</b> A perfect model fills only the diagonal. ` +
        `${perfect} of ${M.length} people were recognized in every test sample; ${never} ${never === 1 ? 'was' : 'were'} never recognized. ` +
        `Model: set C, ${fam(R.confusion.family)}. People are shown as anonymous numbers.`;
    }

    // 7. importance
    let drawImp = null;
    if (R.importance) {
      const items = R.importance.features.slice().sort((a, b) => b.mean - a.mean).map(f => ({
        id: f.id, name: f.name, v: f.mean, cls: 'g-' + f.group,
        tip: [`${f.id}: ${f.name}`, GROUP_LABEL[f.group] || f.group, `accuracy drops ${pts(f.mean)} when shuffled (± ${(f.std * 100).toFixed(1)})`] }));
      drawImp = () => bars($('fig-imp'), items, { valueFmt: v => pts(v),
        label: 'Permutation importance, largest first: ' + items.map(d => `${d.id} ${pts(d.v)}`).join(', ') + '.' });
      legend('leg-imp', [['g-rhythm', 'Rhythm', 'sq'], ['g-errors', 'Errors and deleting', 'sq'], ['g-correction', 'Correction', 'sq']]);
      const top = items[0];
      $('cap-imp').innerHTML = `<b>How much accuracy drops when one feature is randomly shuffled</b> (30 repeats on the test samples). ` +
        `The most useful single feature is ${top.id}, ${top.name}. Features that carry overlapping information can each look small here.` +
        (items.some(d => d.v < 0) ? ' Values below zero mean shuffling that feature did not hurt; they are within noise.' : '');
    }

    // 8. feature map
    let drawMap = null;
    const fm = R.feature_map;
    if (fm && fm.points && fm.points.length > 2) {
      drawMap = () => scatter($('fig-map'), fm);
      const names = Object.values(fm.named || {}).sort();
      legend('leg-map', [['g-other', 'One sample of five sentences'], ...(names[0] ? [['g-a', names[0]]] : []), ...(names[1] ? [['g-b', names[1]]] : [])]);
      const [same, chance] = sameNeighbour(fm);
      $('cap-map').innerHTML = `<b>Each dot is five sentences from one session, summarized by the 12 features and squeezed into two dimensions with PCA,</b> ` +
        `which never sees who typed what. For ${pct(same)} of the dots, the nearest other dot comes from the same person; by chance it would be about ${pct(chance)}. ` +
        `The two axes keep ${pct(fm.explained[0] + fm.explained[1])} of the variation, while the classifier uses all 12 dimensions, so dots that overlap here can still be told apart by the model. ` +
        `Participants are numbered in random order.`;
    }

    const draws = [drawAcc, drawDiff, drawTime, drawSent, drawPeople, drawMap, drawConf, drawImp];
    ['fig-diff-wrap', 'fig-sent-wrap', 'fig-people-wrap', 'fig-map-wrap', 'fig-conf-wrap', 'fig-imp-wrap'].forEach((id, k) => {
      $(id).hidden = ![drawDiff, drawSent, drawPeople, drawMap, drawConf, drawImp][k];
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

/* Exploratory model comparison (analysis/exploratory.py, Day 1 and Day 2 only). */
(function () {
  const E = window.EXPLORATORY, box = document.getElementById('explore');
  if (!E || !E.splits || !E.splits.length || !box) return;
  const pct = (v, d = 0) => (v * 100).toFixed(d) + '%';
  const models = E.splits[0].rows.map(r => [r.model, r.label]);
  const best = E.splits.map(sp => Math.max(...sp.rows.map(r => r.top1)));
  const head = E.splits.map(sp => `<th scope="col" class="n">${sp.label}<span class="ci-t">${sp.n_users} people, chance ${pct(sp.chance)}</span></th>`).join('');
  const body = models.map(([m, label]) => '<tr><td>' + label + '</td>' + E.splits.map((sp, i) => {
    const r = sp.rows.find(x => x.model === m);
    return r ? `<td class="n">${r.top1 === best[i] ? '<strong>' : ''}${pct(r.top1)}${r.top1 === best[i] ? '</strong>' : ''}` +
      `<span class="ci-t">${r.k} of ${r.n}; ${pct(r.ci[0])} to ${pct(r.ci[1])}</span></td>` : '<td></td>';
  }).join('') + '</tr>').join('');
  document.getElementById('tbl-explore').innerHTML = '<table><caption class="sr-only">Top-1 accuracy of other models, feature set C</caption>' +
    `<thead><tr><th scope="col">Model</th>${head}</tr></thead><tbody>${body}</tbody></table>`;
  document.getElementById('explore-note').textContent = 'Top-1 accuracy; under it, correct test samples and the exact binomial 95% interval. ' +
    'Bold: highest in the column. With this few test samples the intervals overlap, so no model is clearly better. ' +
    `Computed ${E.generated}; training samples are averaged over 10 random draws.`;
  box.hidden = false;
})();

/* Dataset counts (site/data/dataset.js, written by slides/deck_stats.py). Aggregates only. */
(function () {
  const D = window.DATASET;
  if (!D) return;
  const n = v => Number(v).toLocaleString('en-US');
  const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  document.querySelectorAll('[data-ds]').forEach(el => { const v = D[el.dataset.ds]; if (v != null) el.textContent = n(v); });
  document.querySelectorAll('[data-ds-day]').forEach(el => { const v = (D.people_by_day || {})[el.dataset.dsDay]; if (v != null) el.textContent = v; });
  const empty = D.sessions_logged - D.sessions_typed;
  set('ds-kept', n(D.sessions));
    set('ds-dropped', `Out of ${D.sessions_logged}: ${empty} empty, ${D.dropped_not_phone} not typed on a phone, ${D.dropped_unfinished} with fewer than 20 valid sentences. ${n(D.sentences)} sentences left.`);
  set('ds-typos', n(D.typos_fixed + D.typos_left));
  set('ds-typos-sub', `${n(D.typos_fixed)} fixed while typing, ${n(D.typos_left)} left in the submitted text.`);
  set('ds-missing', `${(100 * D.samples_without_fixed_typo).toFixed(1)}%`);
  set('ds-asof', `Counts as of ${D.generated}. `);
  if (document.getElementById('lim-n') && document.getElementById('lim-n').textContent === 'about ten') set('lim-n', String(D.people));
  if (D.iphone_share === 1) { set('lim-phone-h', 'Own iPhones.'); set('lim-phone', 'Every participant typed on their own iPhone'); }
})();
