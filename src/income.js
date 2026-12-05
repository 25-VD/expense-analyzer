/* Money in: salary, other money in, money paid back and refunds; and the rows no figure counts. */
(function () {
  'use strict';
  const XP = (window.XP = window.XP || {});
  const TYPES = ['Salary', 'Other money in', 'Paid back to you', 'Refunds'];

  // ---------- money in ----------
  dash.calc('moneyin', {
    title: 'Money in per month',
    inputs: ['tx'],
    fn: (transactions) => {
      const p = dash.params() || {};
      const type = (r) => (r.kind === 'income' ? (r.flow === 'Salary' ? 'Salary' : 'Other money in')
        : r.kind === 'spend' && r.payback ? 'Paid back to you'
        : r.kind === 'spend' && r.chf < 0 ? 'Refunds' : '');
      const months = Array.from(new Set(transactions.filter((r) => r.kind === 'spend' && (!p.year || r.month.startsWith(p.year))).map((r) => r.month))).sort();
      const inPeriod = new Set(months);
      const sums = d3.rollup(transactions.filter((r) => inPeriod.has(r.month) && (!p.account || r.account === p.account) && type(r)),
        (v) => -d3.sum(v, (r) => r.chf), (r) => r.month, type);
      const types = ['Salary', 'Other money in', 'Paid back to you', 'Refunds'];
      return months.flatMap((month) => types.map((t) => ({
        id: month + '|' + t, month, type: t, chf: Math.round(((sums.get(month) && sums.get(month).get(t)) || 0) * 100) / 100,
      })));
    },
  });

  dash.calc('incometotals', {
    title: 'Money in by type',
    inputs: ['tx', 'cov'],
    fn: (transactions, cov) => {
      const p = dash.params() || {};
      const type = (r) => (r.kind === 'income' ? (r.flow === 'Salary' ? 'Salary' : 'Other money in')
        : r.kind === 'spend' && r.payback ? 'Paid back to you'
        : r.kind === 'spend' && r.chf < 0 ? 'Refunds' : '');
      const cover = XP.monthsOf(transactions.filter((r) => r.kind === 'spend' && (!p.year || r.month.startsWith(p.year))), cov);
      const months = new Set(cover.list);
      const rows = transactions.filter((r) => months.has(r.month) && (!p.account || r.account === p.account) && type(r));
      const by = d3.rollup(rows, (v) => ({ chf: -d3.sum(v, (r) => r.chf), n: v.length }), type);
      const n = cover.n || 1;
      const line = (t, v) => ({ type: t, chf: Math.round(v.chf), per_month: Math.round(v.chf / n), count: v.n });
      const types = ['Salary', 'Other money in', 'Paid back to you', 'Refunds'];
      return types.map((t) => line(t, by.get(t) || { chf: 0, n: 0 }))
        .concat(line('Total', { chf: -d3.sum(rows, (r) => r.chf), n: rows.length }));
    },
  });

  // ---------- helpers ----------
  const minus = (s) => s.replace(/−/g, '-');
  const nf0 = d3.format(',.0f');
  // salary takes the first series colour; the others are neutral, and money paid back keeps the colour it has in the spending chart
  XP.inColor = (t) => (t === 'Salary' ? dash.colors[0]
    : t === 'Other money in' ? 'var(--ink)'
    : t === 'Paid back to you' ? XP.color(-1)
    : 'var(--mute)');
  const swatch = (t) => {
    const sw = XP.el('span', 'xp-swatch');
    sw.style.background = XP.inColor(t);
    return sw;
  };

  // ---------- the sum and the tiles ----------
  const total = (field, fmt) => (el) => {
    const s = dash.data('incometotals');
    const r = s.status === 'ok' && s.data.find((x) => x.type === 'Total');
    el.textContent = r ? fmt(r[field]) : '—';
  };
  dash.draw('in-total', total('chf', XP.chf));
  dash.draw('in-month', total('per_month', XP.chf));

  dash.draw('intiles', (el) => {
    const s = dash.data('incometotals');
    if (s.status !== 'ok') return XP.placeholder(el, s, 'The totals couldn’t be worked out.');
    el.replaceChildren(...s.data.filter((r) => r.type !== 'Total').map((r) => {
      const mark = (node) => node;
      const tile = XP.el('div', 'xp-tile');
      const label = XP.el('div', 'xp-tile-label xp-inlabel');
      label.append(swatch(r.type), XP.el('span', '', r.type));
      const value = mark(XP.el('div', 'xp-tile-value', XP.chf(r.chf)), 'chf');
      const note = XP.el('div', 'xp-tile-note');
      if (r.type === 'Salary') note.append('About ', mark(XP.el('span', '', XP.chf(r.per_month)), 'per_month'), ' a month');
      else note.append(mark(XP.el('span', '', String(r.count)), 'count'), r.count === 1 ? ' payment' : ' payments');
      tile.append(label, value, note);
      return tile;
    }));
  });

  // ---------- money in per month: stacked bars ----------
  dash.draw('inchart', {
    mount(el) {
      el.replaceChildren();
      const legend = XP.el('ul', 'xp-legend');
      const box = XP.el('div', 'xp-plot');
      const svg = d3.select(box).append('svg').attr('role', 'img');
      const tip = XP.el('div', 'xp-tip');
      tip.hidden = true;
      box.append(tip);
      const clip = XP.el('p', 'xp-foot');
      clip.hidden = true;
      el.append(legend, box, clip);
      return { legend, box, svg, tip, clip };
    },
    update(el, m) {
      const s = dash.data('moneyin');
      m.svg.selectAll('*').remove();
      m.svg.attr('height', 0);
      m.tip.hidden = true;
      m.clip.hidden = true;
      if (s.status !== 'ok') {
        m.legend.replaceChildren(XP.el('li', '', s.status === 'error' ? 'The money-in chart couldn’t be drawn.' : 'Reading your data…'));
        return;
      }
      const p = XP.params();
      m.legend.replaceChildren(...TYPES.map((t) => {
        const li = XP.el('li');
        li.append(swatch(t), XP.el('span', '', t));
        return li;
      }));
      const months = Array.from(new Set(s.data.map((r) => r.month))).sort();
      if (!months.length || !s.data.some((r) => r.chf)) { m.legend.replaceChildren(XP.el('li', '', 'No money in for this filter.')); return; }

      const table = months.map((month) => Object.assign({ month }, Object.fromEntries(TYPES.map((t) => [t, 0]))));
      const at = new Map(months.map((mo, i) => [mo, i]));
      s.data.forEach((r) => { const row = table[at.get(r.month)]; if (row) row[r.type] += r.chf; });
      const totals = new Map(table.map((row) => [row.month, d3.sum(TYPES, (t) => row[t])]));
      const stacked = d3.stack().keys(TYPES).offset(d3.stackOffsetDiverging)(table);

      // one month far above the rest is cut off at the top, so the other months stay readable; its total is printed above it
      const sorted = Array.from(totals.values()).sort((a, b) => b - a);
      const cut = sorted.length > 2 && sorted[1] > 0 && sorted[0] > 1.8 * sorted[1] ? sorted[1] * 1.3 : null;
      const hi = cut || Math.max(sorted[0] || 0, 1);
      const lo = Math.min(0, d3.min(stacked, (x) => d3.min(x, (d) => d[0])) || 0);
      const W = Math.max(280, m.box.clientWidth || 600);
      const H = 280;
      const scale0 = d3.scaleLinear().domain([lo, hi]).nice(5);
      const top = scale0.domain()[1];
      const ticks = scale0.ticks(5);
      const tickText = (v) => (v === 0 ? '0' : minus(d3.format('~s')(v)));
      const svg = m.svg.attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`)
        .attr('aria-label', 'Money in per month in ' + XP.cur() + ', ' + XP.fullMonth(months[0]) + ' to ' + XP.fullMonth(months[months.length - 1]) +
          ', stacked by type' + (p.account ? ', ' + p.account : ''));
      const probe = svg.append('text').attr('class', 'xp-axis-text').style('visibility', 'hidden');
      let widest = 0;
      ticks.forEach((v) => { probe.text(tickText(v)); widest = Math.max(widest, probe.node().getComputedTextLength()); });
      probe.remove();
      const mg = { top: 24, right: 6, bottom: 26, left: Math.ceil(widest) + 10 };
      const iw = W - mg.left - mg.right;
      const ih = H - mg.top - mg.bottom;
      const x = d3.scaleBand().domain(months).range([0, iw]).paddingInner(0.3).paddingOuter(0.15);
      const y = scale0.copy().range([ih, 0]).clamp(true);
      const g = svg.append('g').attr('transform', `translate(${mg.left},${mg.top})`);

      g.append('g').attr('class', 'xp-gridlines').selectAll('line').data(ticks.filter((v) => v !== 0)).join('line')
        .attr('x1', 0).attr('x2', iw).attr('y1', (v) => y(v)).attr('y2', (v) => y(v));
      g.append('g').attr('class', 'xp-axis-text').selectAll('text').data(ticks).join('text')
        .attr('x', -8).attr('y', (v) => y(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text(tickText);
      const multi = new Set(months.map((mo) => mo.slice(0, 4))).size > 1;
      const need = (multi ? 46 : 30) / x.step();
      const every = [1, 2, 3, 4, 6, 12].find((n) => n >= need) || 12;
      const labelled = months.filter((mo, i) => (multi ? (+mo.slice(5, 7) - 1) % every === 0 : i % every === 0));
      const monthLabel = (mo) => (multi && (mo.endsWith('-01') || mo === labelled[0]) ? d3.utcFormat('%b %y')(new Date(mo + '-01T00:00:00Z')) : XP.monthName(mo));
      g.append('g').attr('class', 'xp-axis-text').selectAll('text').data(labelled).join('text')
        .attr('x', (mo) => x(mo) + x.bandwidth() / 2).attr('y', ih + 18).attr('text-anchor', 'middle').text(monthLabel);

      const ends = new Map(months.map((mo) => [mo, { top: 0, bottom: 0 }]));
      stacked.forEach((ser) => ser.forEach((d) => {
        const e = ends.get(d.data.month);
        e.top = Math.max(e.top, d[1]);
        e.bottom = Math.min(e.bottom, d[0]);
      }));
      const segs = [];
      stacked.forEach((ser) => ser.forEach((d) => {
        const v = d.data[ser.key];
        if (!v) return;
        const e = ends.get(d.data.month);
        let t = y(d[1]);
        let b = y(d[0]);
        if (v > 0 && d[0] > 0) b -= 2; // 2px gap between stacked segments
        if (v < 0 && d[1] < 0) t += 2;
        if (b - t < 0.75) return;
        segs.push({
          month: d.data.month, key: ser.key, x: x(d.data.month), w: x.bandwidth(), top: t, h: b - t,
          rt: v > 0 && d[1] === e.top && d[1] <= top ? 4 : 0, rb: v < 0 && d[0] === e.bottom ? 4 : 0,
        });
      }));
      const bars = g.append('g').attr('class', 'xp-segs');
      bars.selectAll('path').data(segs).join('path')
        .attr('d', (d) => XP.rrect(d.x, d.top, d.w, d.h, d.rt, d.rb))
        .style('fill', (d) => XP.inColor(d.key));
      g.append('line').attr('class', 'xp-zero').attr('x1', 0).attr('x2', iw).attr('y1', y(0)).attr('y2', y(0));

      // bars cut off at the top: a break mark across the bar and the real total above it
      const over = months.filter((mo) => totals.get(mo) > top);
      const brk = g.append('g').attr('class', 'xp-break');
      over.forEach((mo) => {
        const x0 = x(mo) - 2;
        const x1 = x(mo) + x.bandwidth() + 2;
        [10, 16].forEach((dy) => brk.append('line').attr('x1', x0).attr('x2', x1).attr('y1', dy + 3).attr('y2', dy - 3));
        g.append('text').attr('class', 'xp-ref-label').attr('x', x(mo) + x.bandwidth() / 2).attr('y', -8).attr('text-anchor', 'middle')
          .text(XP.cur() + ' ' + minus(d3.format('.3~s')(totals.get(mo))));
      });
      if (over.length) {
        m.clip.textContent = over.map((mo) => XP.fullMonth(mo) + ' (' + XP.chf(totals.get(mo)) + ')').join(' and ') +
          (over.length === 1 ? ' runs past the top of the chart, so the other months stay readable.' : ' run past the top of the chart, so the other months stay readable.');
        m.clip.hidden = false;
      }

      const hide = () => { m.tip.hidden = true; bars.selectAll('path').style('opacity', null); };
      const show = (mo) => {
        bars.selectAll('path').style('opacity', (d) => (d.month === mo ? 1 : 0.35));
        const row = table[at.get(mo)];
        m.tip.replaceChildren(
          XP.el('div', 'xp-tip-title', XP.fullMonth(mo)),
          XP.el('div', 'xp-tip-total', 'Total ' + XP.chf(totals.get(mo) || 0)),
          ...TYPES.filter((t) => Math.abs(row[t]) >= 0.005).map((t) => {
            const line = XP.el('div', 'xp-tip-row');
            line.append(swatch(t), XP.el('span', '', t), XP.el('span', 'v', XP.chf(row[t])));
            return line;
          }),
        );
        m.tip.hidden = false;
        const bw = m.box.clientWidth || W;
        const tw = m.tip.offsetWidth;
        const cx = mg.left + x(mo) + x.bandwidth() / 2;
        let left = cx + x.bandwidth() / 2 + 8;
        if (left + tw > bw) left = cx - x.bandwidth() / 2 - 8 - tw;
        m.tip.style.left = Math.max(0, Math.min(left, bw - tw)) + 'px';
        m.tip.style.top = mg.top + 'px';
      };
      g.append('g').attr('class', 'xp-hit').selectAll('rect').data(months).join('rect')
        .attr('x', (mo) => x(mo) - (x.step() - x.bandwidth()) / 2).attr('width', x.step())
        .attr('y', 0).attr('height', ih).attr('tabindex', 0)
        .attr('aria-label', (mo) => XP.fullMonth(mo) + ': ' + XP.chf(totals.get(mo) || 0) + ' in')
        .on('pointerenter pointermove', (ev, mo) => show(mo))
        .on('focus', (ev, mo) => show(mo))
        .on('pointerleave blur', hide);
    },
  });

  // ---------- rows left out of every figure ----------
  dash.draw('lo-body', (tb) => {
    const t = dash.data('tx');
    tb.replaceChildren();
    if (t.status !== 'ok') { tb.append(XP.msgRow(7, t.status === 'error' ? 'This list couldn’t be worked out.' : 'Reading your data…')); return; }
    const rows = t.data.filter((r) => r.kind === 'ignored').sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    document.querySelectorAll('#left-out').forEach((s) => { s.hidden = !rows.length; });
    if (!rows.length) { tb.append(XP.msgRow(7, 'Nothing was left out.')); return; }
    const LIST = 300;
    rows.slice(0, LIST).forEach((r) => {
      const tr = XP.el('tr');
      const what = XP.el('td', '', r.merchant || r.description);
      if (r.description && r.description !== r.merchant) what.append(XP.el('small', '', r.description));
      const why = XP.el('td', '', r.note || 'Left out by the bank’s export');
      tr.append(XP.el('td', 'nowrap', XP.dayYear(r.date)), what, XP.el('td', '', r.account),
        XP.el('td', 'num', XP.num2(r.amount)), XP.el('td', '', r.currency), XP.el('td', 'num', XP.num2(r.chf)), why);
      tb.append(tr);
    });
    if (rows.length > LIST) tb.append(XP.msgRow(7, 'The newest ' + LIST + ' of ' + d3.format(',')(rows.length) + ' rows are listed.'));
  });
})();
