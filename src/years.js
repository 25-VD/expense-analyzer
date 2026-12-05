/* Year by year: one tile per year, and a dot per year for every category. */
(function () {
  'use strict';
  const XP = (window.XP = window.XP || {});

  // ---------- figures per year ----------
  dash.calc('yeartotals', {
    title: 'Spending per year',
    inputs: ['tx', 'cov'],
    fn: (transactions, cov) => {
      const p = dash.params() || {};
      const spend = transactions.filter((r) => r.kind === 'spend');
      const months = d3.rollup(spend, (v) => XP.monthsOf(v, cov).n, (r) => r.month.slice(0, 4));
      const rows = spend.filter((r) => (!p.category || r.category === p.category) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
      const sums = d3.rollup(rows, (v) => d3.sum(v, (r) => r.chf), (r) => r.month.slice(0, 4));
      let prev = null;
      return Array.from(months.keys()).sort().map((year) => {
        const total = sums.get(year) || 0;
        const perMonth = Math.round(total / months.get(year));
        const row = {
          year,
          total: Math.round(total),
          months: months.get(year),
          per_month: perMonth,
          prev_year: prev ? prev.year : '',
          change_chf: prev ? perMonth - prev.per_month : null,
          change_pct: prev && prev.per_month > 0 && perMonth >= 0 ? (perMonth - prev.per_month) / prev.per_month : null,
        };
        prev = row;
        return row;
      });
    },
  });

  dash.calc('yearcats', {
    title: 'Spending per year and category',
    inputs: ['tx', 'cov'],
    fn: (transactions, cov) => {
      const p = dash.params() || {};
      const spend = transactions.filter((r) => r.kind === 'spend');
      const months = d3.rollup(spend, (v) => XP.monthsOf(v, cov).n, (r) => r.month.slice(0, 4));
      const years = Array.from(months.keys()).sort();
      const rows = spend.filter((r) => (!p.category || r.category === p.category) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
      const key = (r) => (p.category ? r.subcategory : r.category);
      const sums = d3.rollup(rows, (v) => d3.sum(v, (r) => r.chf), key, (r) => r.month.slice(0, 4));
      return Array.from(sums, ([group, byYear]) => ({
        group,
        all: d3.sum(byYear.values()),
        per: years.map((year) => Math.round((byYear.get(year) || 0) / months.get(year))),
      }))
        .filter((g) => g.per.some((v) => v !== 0))
        .sort((a, b) => (a.all < 0) - (b.all < 0) || Math.abs(b.all) - Math.abs(a.all))
        .flatMap((g, order) => years.map((year, i) => ({ id: g.group + '|' + year, group: g.group, year, per_month: g.per[i], order })));
    },
  });

  // ---------- helpers ----------
  const minus = (s) => s.replace(/−/g, '-');
  const nf0 = d3.format(',.0f');
  const pctf = d3.format('+.0%');
  // years in one hue, light to dark: older years sit closer to the background
  XP.yearColor = (i, n) => {
    const pct = n <= 1 ? 100 : Math.round(40 + (60 * i) / (n - 1));
    return pct >= 100 ? 'var(--ink)' : `color-mix(in oklab, var(--ink) ${pct}%, var(--card))`;
  };
  const dot = (color) => {
    const sw = XP.el('span', 'xp-swatch xp-swatch--dot');
    sw.style.background = color;
    return sw;
  };

  // ---------- one tile per year ----------
  dash.draw('ytiles', (el) => {
    const s = dash.data('yeartotals');
    if (s.status !== 'ok') return XP.placeholder(el, s, 'The yearly figures couldn’t be worked out.');
    const p = XP.params();
    const n = s.data.length;
    if (!n) { el.replaceChildren(XP.el('p', 'xp-empty', 'Nothing in this filter.')); return; }
    el.replaceChildren(...s.data.map((r, i) => {
      const mark = (node) => node;
      const b = XP.el('button', 'xp-ytile');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(p.year === r.year));
      if (p.year && p.year !== r.year) b.classList.add('is-dim');
      b.addEventListener('click', () => dash.setParams({ year: p.year === r.year ? null : r.year }));

      const head = XP.el('span', 'xp-ytile-year');
      head.append(dot(XP.yearColor(i, n)), XP.el('span', '', r.year));
      const main = XP.el('span', 'xp-ytile-main');
      main.append(mark(XP.el('span', 'xp-ytile-value', XP.chf(r.per_month)), 'per_month'), XP.el('span', 'xp-ytile-unit', ' a month'));
      const note = XP.el('span', 'xp-ytile-note');
      note.append(mark(XP.el('span', '', XP.chf(r.total)), 'total'), document.createTextNode(' over '),
        mark(XP.el('span', '', XP.count(r.months)), 'months'), document.createTextNode(XP.count(r.months) === '1' ? ' month' : ' months'));
      b.append(head, main, note);

      if (r.change_chf != null) {
        // a change that rounds to nothing shows as 0%, uncoloured; more spending is bad, less is good
        const flat = r.change_pct != null ? Math.round(r.change_pct * 100) === 0 : r.change_chf === 0;
        const ch = XP.el('span', 'xp-ytile-change');
        const num = r.change_pct != null
          ? mark(XP.el('span', '', flat ? '0%' : minus(pctf(r.change_pct))), 'change_pct')
          : mark(XP.el('span', '', XP.cur() + ' ' + (r.change_chf > 0 ? '+' : '') + minus(nf0(r.change_chf))), 'change_chf');
        ch.append(num, document.createTextNode((r.change_pct != null ? '' : ' a month') + ' vs ' + r.prev_year));
        if (!flat && r.change_chf > 0) ch.classList.add('is-bad');
        if (!flat && r.change_chf < 0) ch.classList.add('is-good');
        b.append(ch);
      }
      return b;
    }));
  });

  dash.draw('ysub', (el) => {
    const p = XP.params();
    el.textContent = p.category ? 'subcategory of ' + p.category : 'category';
  });

  // ---------- per category: one dot per year ----------
  dash.draw('ychart', {
    mount(el) {
      el.replaceChildren();
      const legend = XP.el('ul', 'xp-legend');
      const box = XP.el('div', 'xp-plot');
      const svg = d3.select(box).append('svg').attr('role', 'img');
      const tip = XP.el('div', 'xp-tip');
      tip.hidden = true;
      box.append(tip);
      el.append(legend, box);
      return { legend, box, svg, tip, armed: null, pointer: '' };
    },
    update(el, m) {
      const s = dash.data('yearcats');
      m.svg.selectAll('*').remove();
      m.svg.attr('height', 0);
      m.tip.hidden = true;
      m.armed = null;
      if (s.status !== 'ok') {
        m.legend.replaceChildren(XP.el('li', '', s.status === 'error' ? 'The comparison couldn’t be drawn.' : 'Reading your data…'));
        return;
      }
      const p = XP.params();
      const years = Array.from(new Set(s.data.map((r) => r.year))).sort();
      const n = years.length;
      const colorOf = new Map(years.map((y, i) => [y, XP.yearColor(i, n)]));
      const groups = d3.groups(s.data, (r) => r.group)
        .map(([group, v]) => ({ group, order: v[0].order, val: new Map(v.map((r) => [r.year, r.per_month])) }))
        .sort((a, b) => a.order - b.order);
      m.legend.replaceChildren(...years.map((y) => {
        const li = XP.el('li');
        li.append(dot(colorOf.get(y)), XP.el('span', '', y));
        return li;
      }));
      if (!groups.length) { m.legend.replaceChildren(XP.el('li', '', 'Nothing in this filter.')); return; }

      const focus = years.includes(p.year) ? p.year : years[n - 1];
      const pick = !p.category; // rows are categories: selecting one filters the page
      const v = (d, y) => d.val.get(y) || 0;
      const W = Math.max(280, m.box.clientWidth || 600);
      // narrow: each name sits on its own line above its dots, so the dots get the full width
      const narrow = W < 560;
      const rowH = narrow ? 44 : 30;
      const labelY = narrow ? -10 : 0;
      const dotY = narrow ? 9 : 0;
      const top = 24;
      const plotBottom = top + groups.length * rowH;
      const H = plotBottom + 26;
      const svg = m.svg.attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`)
        .attr('aria-label', 'Average spending per month in ' + XP.cur() + ' by ' + (p.category ? 'subcategory of ' + p.category : 'category') +
          ' for ' + years.join(', ') + (p.account ? ', ' + p.account : ''));

      // measure text to size the label and value columns
      const probe = svg.append('text').style('visibility', 'hidden');
      const width = (cls, t) => { probe.attr('class', cls).text(t); return probe.node().getComputedTextLength(); };
      const cap = narrow ? W - 8 : Math.floor(W * 0.38);
      const fit = (t) => {
        if (width('xp-ylabel', t) <= cap) return t;
        let cut = t;
        while (cut.length > 1 && width('xp-ylabel', cut + '…') > cap) cut = cut.slice(0, -1);
        return cut.trimEnd() + '…';
      };
      groups.forEach((d) => { d.label = fit(d.group); });
      const labelW = d3.max(groups, (d) => width('xp-ylabel', d.label));
      const valW = Math.max(width('xp-yhead', focus), d3.max(groups, (d) => width('xp-yval', minus(nf0(v(d, focus))))));
      probe.remove();

      const x0 = narrow ? 0 : Math.ceil(labelW) + 16;
      const x1 = W - Math.ceil(valW) - 16;
      const count = Math.max(2, Math.min(5, Math.floor((x1 - x0) / 64)));
      const all = s.data.map((r) => r.per_month);
      // the domain is the data's own range (with zero), not rounded out, so narrow plots keep their resolution
      const x = d3.scaleLinear().domain([Math.min(0, d3.min(all)), Math.max(0, d3.max(all)) || 1]).range([x0 + 10, x1 - 10]);
      const ticks = x.ticks(count);
      const tickText = (t) => (t === 0 ? '0' : minus(d3.format('~s')(t)));

      const g = svg.append('g');
      g.append('g').attr('class', 'xp-gridlines').selectAll('line').data(ticks.filter((t) => t !== 0)).join('line')
        .attr('x1', (t) => x(t)).attr('x2', (t) => x(t)).attr('y1', top).attr('y2', plotBottom);
      g.append('line').attr('class', 'xp-zero').attr('x1', x(0)).attr('x2', x(0)).attr('y1', top).attr('y2', plotBottom);
      g.append('g').attr('class', 'xp-axis-text').selectAll('text').data(ticks).join('text')
        .attr('x', (t) => x(t)).attr('y', plotBottom + 18).attr('text-anchor', 'middle').text(tickText);
      g.append('text').attr('class', 'xp-yhead').attr('x', W).attr('y', top - 8).attr('text-anchor', 'end').text(focus);

      const order = years.filter((y) => y !== focus).concat(focus); // the year in focus is drawn on top
      const rows = g.append('g').selectAll('g').data(groups).join('g').attr('class', 'xp-yrow')
        .attr('transform', (d, i) => `translate(0,${top + i * rowH + rowH / 2})`);
      rows.append('text').attr('class', 'xp-ylabel').attr('x', 0).attr('y', labelY).attr('dy', '0.32em').text((d) => d.label);
      rows.append('line').attr('class', 'xp-yspan').attr('y1', dotY).attr('y2', dotY)
        .attr('x1', (d) => x(d3.min(years, (y) => v(d, y)))).attr('x2', (d) => x(d3.max(years, (y) => v(d, y))));
      rows.selectAll('circle').data((d) => order.map((y) => ({ y, val: v(d, y) }))).join('circle')
        .attr('class', 'xp-ydot').attr('r', 5).attr('cx', (c) => x(c.val)).attr('cy', dotY)
        .style('fill', (c) => colorOf.get(c.y))
        .style('opacity', (c) => (p.year && c.y !== p.year ? 0.35 : null));
      rows.append('text').attr('class', 'xp-yval').attr('x', W).attr('y', dotY).attr('dy', '0.32em').attr('text-anchor', 'end')
        .text((d) => minus(nf0(v(d, focus))));

      const hide = () => { m.tip.hidden = true; m.armed = null; rows.classed('is-dim', false); };
      const show = (d) => {
        const i = groups.indexOf(d);
        rows.classed('is-dim', (o) => o !== d);
        m.tip.replaceChildren(
          XP.el('div', 'xp-tip-title', d.group),
          XP.el('div', 'xp-tip-total', 'Average per month' + (p.account ? ', ' + p.account : '')),
          ...years.map((y) => {
            const line = XP.el('div', 'xp-tip-row');
            line.append(dot(colorOf.get(y)), XP.el('span', '', y), XP.el('span', 'v', XP.chf(v(d, y))));
            return line;
          }),
        );
        m.tip.hidden = false;
        const bw = m.box.clientWidth || W;
        const tw = m.tip.offsetWidth;
        const th = m.tip.offsetHeight;
        let left = x(d3.max(years, (y) => v(d, y))) + 14;
        if (left + tw > bw) left = x(d3.min(years, (y) => v(d, y))) - 14 - tw;
        m.tip.style.left = Math.max(0, Math.min(left, bw - tw)) + 'px';
        const rowTop = top + i * rowH;
        m.tip.style.top = (rowTop + rowH + th > H ? Math.max(0, rowTop - th) : rowTop + rowH) + 'px';
      };
      const choose = (d) => { if (pick) dash.setParams({ category: d.group }); };
      g.append('g').attr('class', 'xp-yhit').selectAll('rect').data(groups).join('rect')
        .attr('class', pick ? 'is-pick' : null)
        .attr('x', 0).attr('width', W).attr('y', (d, i) => top + i * rowH).attr('height', rowH)
        .attr('tabindex', 0)
        .attr('aria-label', (d) => d.group + ', per month: ' + years.map((y) => y + ' ' + XP.chf(v(d, y))).join(', ') +
          (pick ? '. Press Enter to see only ' + d.group : ''))
        .on('pointerdown', (ev) => { m.pointer = ev.pointerType || ''; })
        .on('pointerenter pointermove', (ev, d) => { if (ev.pointerType !== 'touch') show(d); })
        .on('focus', (ev, d) => show(d))
        .on('pointerleave', (ev) => { if (ev.pointerType !== 'touch') hide(); })
        .on('blur', hide)
        .on('click', (ev, d) => {
          // on a touch screen the first tap shows the values, a second tap on the same row selects it
          if (m.pointer === 'touch' && m.armed !== d) { show(d); m.armed = d; return; }
          choose(d);
        })
        .on('keydown', (ev, d) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); choose(d); }
          if (ev.key === 'Escape') hide();
        });
    },
  });

  // the hint under the per-category chart follows the category filter
  dash.onData(() => {
    const p = XP.params();
    document.querySelectorAll('[data-yhint]').forEach((e) => { e.hidden = (e.dataset.yhint === 'cat') !== !!p.category; });
  });
})();
