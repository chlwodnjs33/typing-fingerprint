/* Interactive figures that do not depend on the results: the keystroke replay (teaser),
   the error-episode stepper and the "Try it yourself" demo. Plain DOM and SVG, no libraries.
   Nothing typed into the demo leaves the page: no network request, no storage. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const $ = id => document.getElementById(id);
  const tip = $('tip');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (parent) parent.append(n);
    return n;
  };
  function showTip(e, str) {
    tip.textContent = str;
    tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = (e.clientY - tip.offsetHeight - 10) + 'px';
    tip.style.opacity = 1;
  }
  const hideTip = () => { tip.style.opacity = 0; };
  function correctPrefix(text, target) { let i = 0; while (i < text.length && i < target.length && text[i] === target[i]) i++; return i; }
  function renderTyped(node, text, target, done) {
    const k = correctPrefix(text, target);
    node.textContent = '';
    node.append(document.createTextNode(text.slice(0, k)));
    if (k < text.length) { const s = document.createElement('span'); s.className = 'bad'; s.textContent = text.slice(k); node.append(s); }
    if (!done) { const c = document.createElement('span'); c.className = 'caret'; node.append(c); }
  }
  function pearson(a, b) {
    const pairs = a.map((v, i) => [v, b[i]]).filter(([x, y]) => x != null && y != null);
    if (pairs.length < 5) return null;
    const mx = pairs.reduce((s, p) => s + p[0], 0) / pairs.length, my = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
    let sxy = 0, sxx = 0, syy = 0;
    for (const [x, y] of pairs) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
  }

  /* ------------------------------------------------------------ 1. teaser replay */
  (function teaser() {
    const data = window.REPLAY;
    const rowsEl = $('replay-rows');
    if (!data || !data.rows.length) { $('replay').hidden = true; return; }
    const target = data.sentence;
    $('replay-prompt').textContent = target;
    const maxT = Math.max(...data.rows.map(r => r.frames[r.frames.length - 1].t));
    const H = 50, PAD = 8, Y = 20, CAP = 1000;
    let W = 1000, mode = 'time';

    // per-letter timing of the finished sentence: time each final letter was typed, and whether it was retyped
    function letters(row) {
      const at = new Array(target.length).fill(null), retyped = new Array(target.length).fill(false);
      let prev = '';
      for (const f of row.frames) {
        if (f.kind === 'insert' && f.text.length === prev.length + 1 && f.text.startsWith(prev) && f.text.length <= target.length) {
          const i = f.text.length - 1;
          if (at[i] !== null) retyped[i] = true;
          at[i] = f.t;
        }
        prev = f.text;
      }
      const gaps = at.map((t, i) => (i && t !== null && at[i - 1] !== null) ? t - at[i - 1] : null);
      return { at, retyped, gaps };
    }

    const views = data.rows.map(row => {
      const wrap = document.createElement('div'); wrap.className = 'tl-row';
      const deletes = row.frames.filter(f => f.kind === 'delete').length;
      const total = row.frames[row.frames.length - 1].t / 1000;
      const meta = document.createElement('div'); meta.className = 'tl-meta';
      const who = document.createElement('span'); who.innerHTML = `<span class="who">${row.typist}</span>, day ${row.day}`;
      const info = document.createElement('span'); info.className = 'num';
      const summary = `${total.toFixed(1)} s, ${deletes} backspace${deletes === 1 ? '' : 's'}`;
      info.textContent = summary;
      meta.append(who, info);
      const typed = document.createElement('div'); typed.className = 'typed'; typed.setAttribute('aria-hidden', 'true');
      const svg = el('svg', { class: 'timeline', role: 'img',
        'aria-label': `${row.typist}, day ${row.day}: ${row.frames.length} keystrokes over ${total.toFixed(1)} seconds, including ${deletes} backspaces.` });
      wrap.append(meta, typed, svg); rowsEl.append(wrap);
      return { row, typed, svg, info, summary, L: letters(row), marks: [], markT: [], head: null };
    });
    const ref = views[0];
    views.forEach(v => { v.r = v === ref ? null : pearson(v.L.gaps.map(g => g && Math.min(g, CAP)), ref.L.gaps.map(g => g && Math.min(g, CAP))); });

    function axisTicks(svg) {
      const step = W < 500 ? 10 : 5;
      for (let s = 0; s * 1000 <= maxT; s += step) {
        const x = PAD + (W - 2 * PAD) * s * 1000 / maxT;
        const t = el('text', { class: 'tick', x, y: H - 2, 'text-anchor': s ? 'middle' : 'start' }, svg); t.textContent = s + ' s';
      }
    }
    function buildTime(v) {
      const X = t => PAD + (W - 2 * PAD) * t / maxT;
      el('line', { class: 'axis', x1: PAD, x2: W - PAD, y1: Y, y2: Y }, v.svg);
      axisTicks(v.svg);
      v.row.frames.forEach((f, i) => {
        const del = f.kind === 'delete', h = del ? 14 : 9;
        v.marks.push(el('line', { class: del ? 'k-delete' : 'k-insert', x1: X(f.t), x2: X(f.t), y1: Y - h, y2: Y + h }, v.svg));
        v.markT.push(f.t);
        const hit = el('rect', { class: 'hit', x: X(f.t) - 5, y: 0, width: 10, height: 36 }, v.svg);
        hit.addEventListener('mousemove', e => {
          const gap = i ? f.t - v.row.frames[i - 1].t : null, ch = f.text.slice(-1);
          showTip(e, (del ? 'Backspace' : `Typed “${ch === ' ' ? 'space' : ch}”`) + `, ${(f.t / 1000).toFixed(2)} s` + (gap !== null ? `, ${gap} ms after the previous key` : ''));
        });
        hit.addEventListener('mouseleave', hideTip);
      });
      v.head = el('line', { class: 'playhead', x1: PAD, x2: PAD, y1: Y - 17, y2: Y + 17 }, v.svg);
      v.X = X;
    }
    function buildLetters(v) {
      const n = target.length, cell = (W - 2 * PAD) / n, base = 34, showChars = W >= 640;
      const X = i => PAD + cell * (i + 0.5);
      el('line', { class: 'axis', x1: PAD, x2: W - PAD, y1: base, y2: base }, v.svg);
      v.L.gaps.forEach((g, i) => {
        if (showChars) { const c = el('text', { class: 'chr', x: X(i), y: H - 2, 'text-anchor': 'middle' }, v.svg); c.textContent = target[i] === ' ' ? '␣' : target[i]; }
        if (g === null) return;
        const h = Math.max(2, 30 * Math.min(g, CAP) / CAP);
        v.marks.push(el('rect', { class: v.L.retyped[i] ? 'b-fix' : 'b-gap', x: X(i) - Math.max(1.5, cell * 0.32), width: Math.max(3, cell * 0.64), y: base - h, height: h, rx: 1 }, v.svg));
        v.markT.push(v.L.at[i]);
        const hit = el('rect', { class: 'hit', x: X(i) - cell / 2, y: 0, width: cell, height: H }, v.svg);
        const ch = target[i] === ' ' ? 'space' : `“${target[i]}”`;
        hit.addEventListener('mousemove', e => showTip(e, `${ch}: ${g} ms after the previous letter` + (v.L.retyped[i] ? ', retyped after a fix' : '')));
        hit.addEventListener('mouseleave', hideTip);
      });
      v.head = null;
    }
    function layout() {
      W = Math.max(280, Math.round(rowsEl.clientWidth));
      for (const v of views) {
        v.svg.textContent = ''; v.marks = []; v.markT = [];
        v.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        (mode === 'time' ? buildTime : buildLetters)(v);
        v.info.textContent = mode === 'time' ? v.summary
          : (v === ref ? 'reference profile' : v.r == null ? '' : `profile match with ${ref.row.typist}, day ${ref.row.day}: r = ${v.r.toFixed(2)}`);
      }
      draw(current);
    }

    const clock = $('replay-clock'), btn = $('replay-btn'), btnLabel = btn.querySelector('span');
    let current = maxT, start = null, raf = null;
    function draw(t) {
      current = t;
      for (const v of views) {
        let idx = -1;
        v.row.frames.forEach((f, i) => { if (f.t <= t) idx = i; });
        v.markT.forEach((mt, i) => v.marks[i].classList.toggle('future', mt > t));
        const last = v.row.frames[v.row.frames.length - 1].t;
        renderTyped(v.typed, idx >= 0 ? v.row.frames[idx].text : '', target, t >= last);
        if (v.head) { const x = v.X(Math.min(t, last)); v.head.setAttribute('x1', x); v.head.setAttribute('x2', x); v.head.style.opacity = t >= last ? 0 : 1; }
      }
      clock.textContent = (Math.min(t, maxT) / 1000).toFixed(1) + ' s';
    }
    function frame(now) {
      const t = now - start; draw(t);
      if (t < maxT) raf = requestAnimationFrame(frame); else { btnLabel.textContent = 'Replay'; btn.removeAttribute('aria-busy'); }
    }
    function play() { cancelAnimationFrame(raf); start = performance.now(); btnLabel.textContent = 'Playing'; btn.setAttribute('aria-busy', 'true'); raf = requestAnimationFrame(frame); }
    btn.addEventListener('click', play);

    // view switch: time axis or one bar per letter of the finished sentence
    const legendTime = $('leg-time-mode'), legendLetter = $('leg-letter-mode');
    document.querySelectorAll('#replay-view button').forEach(b => b.addEventListener('click', () => {
      mode = b.dataset.mode;
      document.querySelectorAll('#replay-view button').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
      legendTime.hidden = mode !== 'time'; legendLetter.hidden = mode === 'time';
      $('replay-note-time').hidden = mode !== 'time'; $('replay-note-letter').hidden = mode === 'time';
      layout();
    }));

    layout();
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(layout, 100); });
    if (!reduce && 'IntersectionObserver' in window) {
      let played = false;
      new IntersectionObserver(es => { if (!played && es[0].isIntersecting) { played = true; play(); } }, { threshold: 0.15 }).observe(rowsEl);
    } else draw(maxT);
  })();

  /* ------------------------------------------------------------ 2. error-episode stepper */
  (function episode() {
    const svg = $('episode-svg');
    if (!svg) return;
    const range = $('ep-range'), say = $('ep-say'), btn = $('ep-play'), btnLabel = btn.querySelector('span');
    const events = [...svg.querySelectorAll('.ep-ev')], braces = [...svg.querySelectorAll('.ep-b')];
    const TIMES = [0, 500, 906, 1319, 1600, 1853];
    const SAY = [
      'Press play or drag the slider to step through one typo.',
      '0 ms: types “a”, but the target says “u”. An error episode starts.',
      '500 ms: keeps typing without noticing: “l”. One extra letter.',
      '906 ms: another “l”. Two letters typed after the typo, so x10 = 2.',
      '1319 ms: first backspace. Time from typo to first delete: x9 = 1319 ms.',
      '1600 ms: second backspace.',
      '1853 ms: the wrong “a” is gone, so the text matches the target again: x11 = 1853 ms.',
    ];
    function set(step) {
      range.value = step;
      events.forEach((g, i) => g.classList.toggle('off', i >= step));
      braces.forEach(b => b.classList.toggle('off', step < +b.dataset.step));
      say.textContent = SAY[step];
    }
    // On narrow screens the diagram scrolls sideways: keep the newest event in view.
    const scroller = svg.parentElement;
    function follow(step) {
      if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
      const g = events[Math.max(0, Math.min(step, events.length) - 1)], box = g.getBBox();
      const k = svg.clientWidth / svg.viewBox.baseVal.width;
      scroller.scrollTo({ left: (box.x + box.width / 2) * k - scroller.clientWidth / 2, behavior: reduce ? 'auto' : 'smooth' });
    }
    const show = step => { set(step); follow(step); };
    range.addEventListener('input', () => { stop(); show(+range.value); });
    let timers = [];
    function stop() { timers.forEach(clearTimeout); timers = []; btnLabel.textContent = 'Play'; btn.removeAttribute('aria-busy'); }
    btn.addEventListener('click', () => {
      stop();
      if (reduce) { set(6); return; }
      show(0); btnLabel.textContent = 'Playing'; btn.setAttribute('aria-busy', 'true');
      TIMES.forEach((t, i) => timers.push(setTimeout(() => show(i + 1), 600 + t)));
      timers.push(setTimeout(stop, 600 + TIMES[5] + 50));
    });
    set(6);
  })();

  /* ------------------------------------------------------------ 3. try it yourself */
  (function tryIt() {
    const box = $('try-input');
    if (!box) return;
    const SENTENCES = [
      'We walked along the river after lunch.',
      'Please bring your notebook to the meeting.',
      'The bus was late again this morning.',
      'She painted the old fence a bright green.',
      'My brother finally fixed the kitchen light.',
    ];
    const FEATURES = [
      ['x1_iki_median_ms', 'x1', 'Median gap between keystrokes', 'rhythm', 'ms'],
      ['x2_iki_iqr_ms', 'x2', 'Spread of gaps', 'rhythm', 'ms'],
      ['x3_within_word_ms', 'x3', 'Gap inside words', 'rhythm', 'ms'],
      ['x4_word_start_ms', 'x4', 'Gap from a space to the next word', 'rhythm', 'ms'],
      ['x5_errors_per_100', 'x5', 'Typos per 100 letters', 'errors', 'per100'],
      ['x6_delete_ratio', 'x6', 'Share of keystrokes that are deletes', 'errors', 'share'],
      ['x7_pre_delete_ms', 'x7', 'Pause before a delete run', 'errors', 'ms'],
      ['x8_delete_gap_ms', 'x8', 'Gap between consecutive deletes', 'errors', 'ms'],
      ['x9_error_to_delete_ms', 'x9', 'Typo to first delete', 'correction', 'ms'],
      ['x10_extra_before_delete', 'x10', 'Letters typed after a typo', 'correction', 'count'],
      ['x11_error_to_recovery_ms', 'x11', 'Typo until wrong letters gone', 'correction', 'ms'],
      ['x12_immediate_delete', 'x12', 'Typos deleted immediately', 'correction', 'share'],
    ];
    const GROUPS = { rhythm: 'Rhythm', errors: 'Errors and deleting', correction: 'Correction' };
    const fmt = (v, unit) => v == null || Number.isNaN(v) ? '–' : unit === 'ms' ? `${Math.round(v)} ms` : unit === 'share' ? `${Math.round(v * 100)}%`
      : unit === 'per100' ? `${v.toFixed(1)}` : v.toFixed(1);
    const stats = window.TYPING_STATS;
    const prompt = $('try-prompt'), counter = $('try-count'), next = $('try-next'), reset = $('try-reset'),
      strip = $('try-strip'), live = $('try-live'), out = $('try-out'), note = $('try-note'), status = $('try-status');
    let idx = 0, done = [], edits = [], prev = '';

    // ---- the 12 features, ported from analysis/milestone.py (same definitions)
    const isLetter = c => c != null && /\p{L}/u.test(c);
    function diff(before, after) {
      const limit = Math.min(before.length, after.length);
      let p = 0; while (p < limit && before[p] === after[p]) p++;
      let s = 0; while (s < limit - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
      return [before.slice(p, before.length - s), after.slice(p, after.length - s)];
    }
    function strokesOf(sentence) {
      return sentence.edits.map(({ t, before, after }) => {
        const [del, ins] = diff(before, after);
        if (ins.length === 1 && !del) return { t, kind: 'char', ch: ins };
        if (del && !ins) return { t, kind: 'delete' };
        return { t, kind: del && ins ? 'replace' : 'other' };
      });
    }
    const finalText = s => s.edits.length ? s.edits[s.edits.length - 1].after : '';
    // mismatch runs between submitted text and prompt, case ignored (same tie-breaking as milestone.error_blocks)
    function errorBlocks(typed, target) {
      const a = typed.trim().toLowerCase(), b = target.trim().toLowerCase(), n = a.length, m = b.length;
      const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
      for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
        d[i][j] = Math.min(d[i - 1][j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0), d[i - 1][j] + 1, d[i][j - 1] + 1);
      let i = n, j = m, blocks = 0, inBlock = false;
      while (i || j) {
        let match = false;
        if (i && j && a[i - 1] === b[j - 1] && d[i][j] === d[i - 1][j - 1]) { i--; j--; match = true; }
        else if (i && j && d[i][j] === d[i - 1][j - 1] + 1) { i--; j--; }
        else if (i && d[i][j] === d[i - 1][j] + 1) i--;
        else j--;
        if (!match && !inBlock) blocks++;
        inBlock = !match;
      }
      return blocks;
    }
    // timed episodes are departures from the text finally submitted, so a typo left in never opens one
    function episodes(sentence) {
      const target = finalText(sentence), eps = []; let inserts = 0, cur = null;
      for (const { t, before, after } of sentence.edits) {
        const [del, ins] = diff(before, after);
        if (ins) inserts++;
        const ok = target.startsWith(after);
        if (!cur) {
          if (ins && !ok && target.startsWith(before)) { cur = { onset: t, extra: 0, first: null, rec: null }; eps.push(cur); }
          continue;
        }
        if (del && !ins) { if (cur.first === null) cur.first = t; }
        else if (ins && !del && cur.first === null && !ok) cur.extra += ins.length;
        if (ok) { cur.rec = t; cur = null; }
      }
      return [eps, inserts];
    }
    const median = vs => { const a = vs.filter(v => v != null).sort((x, y) => x - y); if (!a.length) return NaN; const m = a.length / 2; return a.length % 2 ? a[Math.floor(m)] : (a[m - 1] + a[m]) / 2; };
    const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y); const p = (s.length - 1) * q, lo = Math.floor(p); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (p - lo); };
    const mean = vs => vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : NaN;
    function features(sentences) {
      const pairs = [], strokes = []; let eps = [], inserts = 0, leftIn = 0;
      for (const s of sentences) {
        const st = strokesOf(s); strokes.push(...st);
        for (let i = 1; i < st.length; i++) pairs.push([st[i - 1], st[i], st[i].t - st[i - 1].t]);
        const [e, n] = episodes(s); eps = eps.concat(e); inserts += n;
        leftIn += errorBlocks(finalText(s), s.target);
      }
      const rh = pairs.filter(([, , m]) => m > 0 && m <= 3000), ms = rh.map(p => p[2]);
      const corrected = eps.filter(e => e.first !== null);
      return {
        x1_iki_median_ms: median(ms),
        x2_iki_iqr_ms: ms.length ? quantile(ms, 0.75) - quantile(ms, 0.25) : NaN,
        x3_within_word_ms: median(rh.filter(([a, b]) => a.kind === 'char' && isLetter(a.ch) && b.kind === 'char' && isLetter(b.ch)).map(p => p[2])),
        x4_word_start_ms: median(rh.filter(([a, b]) => a.kind === 'char' && a.ch === ' ' && b.kind === 'char' && isLetter(b.ch)).map(p => p[2])),
        x5_errors_per_100: inserts ? 100 * (eps.length + leftIn) / inserts : NaN,
        x6_delete_ratio: strokes.length ? strokes.filter(s => s.kind === 'delete').length / strokes.length : NaN,
        x7_pre_delete_ms: median(rh.filter(([a, b]) => b.kind === 'delete' && a.kind !== 'delete').map(p => p[2])),
        x8_delete_gap_ms: median(rh.filter(([a, b]) => a.kind === 'delete' && b.kind === 'delete').map(p => p[2])),
        x9_error_to_delete_ms: median(corrected.map(e => e.first - e.onset)),
        x10_extra_before_delete: corrected.length ? mean(corrected.map(e => e.extra)) : NaN,
        x11_error_to_recovery_ms: median(eps.map(e => e.rec === null ? null : e.rec - e.onset)),
        x12_immediate_delete: corrected.length ? mean(corrected.map(e => e.extra === 0 ? 1 : 0)) : NaN,
      };
    }

    // ---- live strip of the current sentence
    function drawStrip() {
      const W = Math.max(280, Math.round(strip.parentElement.clientWidth)), H = 40, Y = 18, PAD = 8;
      strip.setAttribute('viewBox', `0 0 ${W} ${H}`); strip.textContent = '';
      const st = edits.map(({ t, before, after }) => ({ t, del: after.length < before.length }));
      const t0 = st.length ? st[0].t : 0, span = Math.max(8000, st.length ? st[st.length - 1].t - t0 + 1000 : 0);
      const X = t => PAD + (W - 2 * PAD) * (t - t0) / span;
      el('line', { class: 'axis', x1: PAD, x2: W - PAD, y1: Y, y2: Y }, strip);
      for (const s of st) { const h = s.del ? 14 : 9; el('line', { class: s.del ? 'k-delete' : 'k-insert', x1: X(s.t), x2: X(s.t), y1: Y - h, y2: Y + h }, strip); }
      const lbl = el('text', { class: 'tick', x: W - PAD, y: H - 2, 'text-anchor': 'end' }, strip); lbl.textContent = (span / 1000).toFixed(0) + ' s';
      const ms = st.slice(1).map((s, i) => s.t - st[i].t).filter(m => m > 0 && m <= 3000);
      live.textContent = `${st.filter(s => !s.del).length} keys, ${st.filter(s => s.del).length} backspaces` + (ms.length ? `, median gap ${Math.round(median(ms))} ms` : '');
    }

    // ---- comparison with participants
    function rangeRow(name, you, unit) {
      const f = stats && stats.features && stats.features[name];
      const typ = stats && stats.typists ? Object.entries(stats.typists).map(([k, v]) => [k, v[name]]).filter(([, v]) => v != null) : [];
      const W = 300, H = 30, PAD = 10;
      const vals = [you, ...(f ? [f.q[0], f.q[4]] : []), ...typ.map(t => t[1])].filter(v => v != null && !Number.isNaN(v));
      if (!vals.length) return '';
      let lo = Math.min(...vals), hi = Math.max(...vals); const padv = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1; lo -= padv; hi += padv;
      const X = v => PAD + (W - 2 * PAD) * (v - lo) / (hi - lo);
      let s = `<svg class="range" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><line class="r-axis" x1="${PAD}" x2="${W - PAD}" y1="15" y2="15"/>`;
      if (f) s += `<rect class="r-outer" x="${X(f.q[0])}" y="9" width="${X(f.q[4]) - X(f.q[0])}" height="12" rx="3"/><rect class="r-inner" x="${X(f.q[1])}" y="9" width="${X(f.q[3]) - X(f.q[1])}" height="12" rx="3"/><line class="r-med" x1="${X(f.q[2])}" x2="${X(f.q[2])}" y1="6" y2="24"/>`;
      typ.forEach(([k, v]) => { s += `<circle class="r-typist" cx="${X(v)}" cy="15" r="4.5"><title>${k}: ${fmt(v, unit)}</title></circle>`; });
      if (you != null && !Number.isNaN(you)) s += `<circle class="r-you" cx="${X(you)}" cy="15" r="6.5"/>`;
      return s + '</svg>';
    }
    function describe(name, you, unit) {
      const f = stats && stats.features && stats.features[name];
      if (you == null || Number.isNaN(you)) return name === 'x8_delete_gap_ms' ? 'Press backspace twice in a row to see this one.'
        : /^x(7|9|10|11|12)_/.test(name) ? 'Make a typo and fix it to see this one.' : '';
      if (!f) return '';
      const [p10, p25, , p75, p90] = f.q;
      return you < p10 ? 'Lower than most participants' : you < p25 ? 'On the low side' : you <= p75 ? 'Typical' : you <= p90 ? 'On the high side' : 'Higher than most participants';
    }
    function renderFeatures() {
      if (!done.length) { out.hidden = true; return; }
      const F = features(done);
      let html = '', group = '';
      for (const [name, id, label, g, unit] of FEATURES) {
        if (g !== group) { html += `<tr class="grp-row"><th colspan="3" scope="colgroup"><i class="g-${g}"></i>${GROUPS[g]}</th></tr>`; group = g; }
        html += `<tr><th scope="row"><span class="fid">${id}</span> ${label}<span class="hint">${describe(name, F[name], unit)}</span></th>` +
          `<td class="n">${fmt(F[name], unit)}</td><td class="r">${rangeRow(name, F[name], unit)}</td></tr>`;
      }
      $('try-table').innerHTML = html;
      out.hidden = false;
      note.textContent = `Your numbers come from ${done.length} sentence${done.length === 1 ? '' : 's'}; the model uses five. ` +
        (stats ? `Bands show the middle 50% (dark) and 80% (light) of ${stats.n_people} participants, each summarized over all their sentences.` : '');
      status.textContent = `Sentence ${done.length} done. Your features are updated below.`;
      $('try-msg').classList.remove('warn');
      $('try-msg').textContent = done.length === 5 ? 'That is one full sample, the size the model uses. Your 12 numbers are below.'
        : done.length > 5 ? `${done.length} sentences so far; your numbers below use all of them.` : `Sentence ${done.length} done. Your 12 numbers are below.`;
    }

    function setPrompt() {
      const s = SENTENCES[idx % SENTENCES.length];
      prompt.textContent = s; counter.textContent = `Sentence ${Math.min(idx + 1, SENTENCES.length)} of ${SENTENCES.length}`;
      box.value = ''; prev = ''; edits = []; drawStrip(); renderTyped($('try-typed'), '', s, true);
      next.disabled = true;
    }
    box.addEventListener('input', () => {
      const t = performance.now(), after = box.value;
      if (after !== prev) edits.push({ t, before: prev, after });
      prev = after;
      const target = SENTENCES[idx % SENTENCES.length];
      renderTyped($('try-typed'), after, target, true);
      next.disabled = after.trim() !== target;
      const msg = $('try-msg');
      if (!next.disabled) { msg.textContent = 'Matches. Press Enter or Done to continue.'; msg.classList.remove('warn'); }
      else if (after.length >= target.length - 1) { msg.textContent = 'Fix the underlined letters to continue. Capitals and punctuation count.'; msg.classList.add('warn'); }
      else { msg.textContent = ''; msg.classList.remove('warn'); }
      drawStrip();
    });
    box.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!next.disabled) next.click(); } });
    box.addEventListener('paste', e => e.preventDefault());
    next.addEventListener('click', () => {
      done.push({ target: SENTENCES[idx % SENTENCES.length], edits: edits.slice() });
      idx++;
      renderFeatures();
      if (idx >= SENTENCES.length) { idx = 0; }
      setPrompt(); box.focus();
    });
    reset.addEventListener('click', () => { done = []; idx = 0; out.hidden = true; status.textContent = 'Cleared.'; $('try-msg').textContent = ''; setPrompt(); box.focus(); });
    addEventListener('resize', drawStrip);
    if (!stats) $('try-legend').hidden = true;
    setPrompt();
  })();
})();
