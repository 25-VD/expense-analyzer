/* The dashboard: figures worked out from the rows, and the drawings that show them. */
(function () {
  'use strict';
  const XP = (window.XP = window.XP || {});
  const FE = window.FinEngine;
  const KEEP = 8; // categories with their own colour; smaller ones share a neutral
  const PAID = 'Paid back to you';
  const P = () => dash.params() || {};
  const inYear = (p) => (r) => !p.year || r.month.startsWith(p.year);
  // months the rows cover, with a part month counted as a part (see FE.coverage)
  // less than one month of data is not stretched to a full month
  const monthsOf = (rows, cov) => { const list = Array.from(new Set(rows.map((r) => r.month))).sort(); return { list, n: list.length ? Math.max(1, d3.sum(list, (m) => cov.weight(m))) : 0 }; };
  XP.monthsOf = monthsOf;

  // ---------- figures worked out from the transactions ----------
  dash.calc('tx', {
    title: 'Transactions with your changes',
    inputs: ['transactions', 'overrides'],
    fn: (transactions, overrides) => {
      const fix = new Map((Array.isArray(overrides) ? overrides : []).filter((o) => o && o.category).map((o) => [o.id, o]));
      if (!fix.size) return transactions;
      const fixedPair = new Set(FE.fixedPairs);
      transactions.forEach((r) => { if (r.kind === 'spend' && r.fixed) fixedPair.add(r.category + '|' + r.subcategory); });
      return transactions.map((r) => {
        const o = fix.get(r.id);
        if (!o || r.kind === 'ignored') return r;
        const out = Object.assign({}, r, { auto_kind: r.kind, auto_category: r.category, auto_subcategory: r.subcategory, auto_flow: r.flow, corrected: true },
          FE.applyChoice(r, o.category, o.subcategory));
        out.fixed = out.kind === 'spend' && fixedPair.has(out.category + '|' + out.subcategory);
        return out;
      });
    },
  });

  dash.calc('cov', { title: 'What the files cover', inputs: ['tx'], fn: (transactions) => FE.coverage(transactions) });

  dash.calc('catlist', {
    title: 'Categories to choose from',
    inputs: ['tx'],
    fn: (transactions) => {
      const seen = new Map(FE.taxonomy().map((t) => [t.category, new Set(t.subs)]));
      const spend = transactions.filter((r) => r.kind === 'spend' && r.category);
      spend.forEach((r) => { if (!seen.has(r.category)) seen.set(r.category, new Set()); if (r.subcategory) seen.get(r.category).add(r.subcategory); });
      const total = d3.rollup(spend, (v) => d3.sum(v, (r) => r.chf), (r) => r.category);
      const last = (c) => (c === PAID ? 2 : c === 'Other' ? 1 : 0);
      return Array.from(seen.keys())
        .sort((a, b) => last(a) - last(b) || (total.get(b) || 0) - (total.get(a) || 0) || a.localeCompare(b))
        .flatMap((category) => Array.from(seen.get(category)).map((subcategory) => ({ id: category + ' / ' + subcategory, category, subcategory })));
    },
  });

  dash.calc('catorder', {
    title: 'Category order',
    inputs: ['tx'],
    fn: (transactions) => {
      const spend = transactions.filter((r) => r.kind === 'spend');
      return d3.rollups(spend, (v) => d3.sum(v, (r) => r.chf), (r) => r.category)
        .sort((a, b) => b[1] - a[1])
        .map(([category, chf], rank) => ({ category, chf: Math.round(chf), rank }));
    },
  });

  dash.calc('lede', {
    title: 'Headline figures',
    inputs: ['tx', 'cov'],
    fn: (transactions, cov) => {
      const p = P();
      const spend = transactions.filter((r) => r.kind === 'spend' && inYear(p)(r));
      const m = monthsOf(spend, cov);
      const total = d3.sum(spend, (r) => r.chf);
      const cats = d3.rollups(spend, (v) => d3.sum(v, (r) => r.chf), (r) => r.category).sort((a, b) => b[1] - a[1]);
      const reimbursed = -d3.sum(spend.filter((r) => r.payback), (r) => r.chf);
      const share = (c) => (c && total > 0 && c[1] > 0 ? c[1] / total : 0);
      return [{
        count: spend.length,
        total: Math.round(total),
        per_month: Math.round(total / (m.n || 1)),
        months: m.n,
        accounts: new Set(spend.map((r) => r.account)).size,
        top1: share(cats[0]) ? cats[0][0] : '',
        top1_share: share(cats[0]),
        top2: share(cats[1]) ? cats[1][0] : '',
        top2_share: share(cats[1]),
        reimbursed: Math.round(reimbursed),
        gross: Math.round(total + reimbursed),
      }];
    },
  });

  dash.calc('kpis', {
    title: 'Figures for the current filter',
    inputs: ['tx', 'cov'],
    fn: (transactions, cov) => {
      const p = P();
      const all = transactions.filter((r) => r.kind === 'spend' && inYear(p)(r));
      const m = monthsOf(all, cov);
      const months = m.n || 1;
      const rows = all.filter((r) => (!p.category || r.category === p.category) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
      const total = d3.sum(rows, (r) => r.chf);
      const fixed = d3.sum(rows.filter((r) => r.fixed), (r) => r.chf);
      const dir = total < 0 ? -1 : 1; // money paid back: the month furthest below zero
      const byMonth = d3.rollups(rows, (v) => d3.sum(v, (r) => r.chf), (r) => r.month).sort((a, b) => (b[1] - a[1]) * dir);
      const first = m.list[0] || '', last = m.list[m.list.length - 1] || '';
      const endOf = (mo) => mo + '-' + String(new Date(Date.UTC(+mo.slice(0, 4), +mo.slice(5, 7), 0)).getUTCDate()).padStart(2, '0');
      return [{
        total: Math.round(total),
        per_month: Math.round(total / months),
        fixed_per_month: Math.round(fixed / months),
        fixed_share: total > 0 ? fixed / total : 0,
        peak_month: byMonth.length ? byMonth[0][0] : '',
        peak_chf: byMonth.length ? Math.round(byMonth[0][1] * 100) / 100 : 0,
        count: rows.length,
        months: m.n,
        first_month: first,
        last_month: last,
        // the days the figures run from and to: whole months, except a part month at either end of the files
        from: first ? (first === cov.first.slice(0, 7) && cov.weight(first) < 1 ? cov.first : first + '-01') : '',
        to: last ? (last === cov.last.slice(0, 7) && cov.weight(last) < 1 ? cov.last : endOf(last)) : '',
      }];
    },
  });

  dash.calc('monthtotals', {
    title: 'Spending per month',
    inputs: ['tx'],
    fn: (transactions) => {
      const p = P();
      const all = transactions.filter((r) => r.kind === 'spend' && inYear(p)(r));
      const months = Array.from(new Set(all.map((r) => r.month))).sort();
      const rows = all.filter((r) => (!p.category || r.category === p.category) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
      const sums = d3.rollup(rows, (v) => d3.sum(v, (r) => r.chf), (r) => r.month);
      return months.map((month) => ({ month, chf: Math.round((sums.get(month) || 0) * 100) / 100 }));
    },
  });

  const catRank = (all) => d3.rollups(all, (v) => d3.sum(v, (r) => r.chf), (r) => r.category).sort((a, b) => b[1] - a[1]).map((d) => d[0]).filter((c) => c !== PAID);

  dash.calc('monthly', {
    title: 'Spending per month and category',
    inputs: ['tx'],
    fn: (transactions) => {
      const p = P();
      const all = transactions.filter((r) => r.kind === 'spend');
      const order = catRank(all);
      const rows = all.filter((r) => inYear(p)(r) && (!p.category || r.category === p.category) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
      const series = (c) => (p.category || c === PAID || order.indexOf(c) < KEEP ? c : 'Other categories');
      const out = [];
      d3.rollups(rows, (v) => d3.sum(v, (r) => r.chf), (r) => r.month, (r) => series(r.category)).forEach(([month, list]) => {
        list.forEach(([name, chf]) => out.push({ month, series: name, chf: Math.round(chf * 100) / 100, rank: name === 'Other categories' ? KEEP : order.indexOf(name) }));
      });
      return out.sort((a, b) => a.month.localeCompare(b.month) || a.rank - b.rank);
    },
  });

  dash.calc('categories', {
    title: 'Spending per category',
    inputs: ['tx'],
    fn: (transactions) => {
      const p = P();
      const all = transactions.filter((r) => r.kind === 'spend');
      const order = catRank(all);
      const rows = all.filter((r) => inYear(p)(r) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
      const total = d3.sum(rows, (r) => r.chf);
      return d3.rollups(rows, (v) => ({ chf: d3.sum(v, (r) => r.chf), n: v.length }), (r) => r.category)
        .map(([category, v]) => ({ category, chf: Math.round(v.chf), share: total ? v.chf / total : 0, count: v.n, rank: order.indexOf(category) }))
        .sort((a, b) => b.chf - a.chf);
    },
  });

  dash.calc('subcats', {
    title: 'Spending per subcategory',
    inputs: ['tx'],
    fn: (transactions) => {
      const p = P();
      const all = transactions.filter((r) => r.kind === 'spend');
      const order = catRank(all);
      const rows = all.filter((r) => inYear(p)(r) && (!p.category || r.category === p.category) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
      const total = d3.sum(rows, (r) => r.chf);
      const list = d3.rollups(rows, (v) => d3.sum(v, (r) => r.chf), (r) => r.category, (r) => r.subcategory)
        .flatMap(([category, subs]) => subs.map(([subcategory, chf]) => ({
          id: category + ' / ' + subcategory, category, subcategory, chf: Math.round(chf), share: total ? chf / total : 0, rank: order.indexOf(category),
        })))
        .sort((a, b) => Math.abs(b.chf) - Math.abs(a.chf) || b.chf - a.chf);
      return p.category ? list : list.filter((r) => r.category !== PAID).slice(0, 12);
    },
  });

  dash.calc('merchants', {
    title: 'Top merchants',
    inputs: ['tx'],
    fn: (transactions) => {
      const p = P();
      const all = transactions.filter((r) => r.kind === 'spend');
      const order = catRank(all);
      const rows = all.filter((r) => inYear(p)(r) && (p.category ? r.category === p.category : r.category !== PAID) && (!p.account || r.account === p.account));
      const mainCategory = (v) => d3.rollups(v, (w) => d3.sum(w, (r) => r.chf), (r) => r.category).sort((a, b) => b[1] - a[1])[0][0];
      return d3.rollups(rows, (v) => ({ chf: d3.sum(v, (r) => r.chf), n: v.length, category: mainCategory(v) }), (r) => r.group)
        .map(([merchant, v]) => ({ merchant, category: v.category, chf: Math.round(v.chf), count: v.n, rank: order.indexOf(v.category) }))
        .sort((a, b) => Math.abs(b.chf) - Math.abs(a.chf) || b.chf - a.chf)
        .slice(0, 12);
    },
  });

  dash.calc('places', {
    title: 'Spending by place',
    inputs: ['tx'],
    fn: (transactions) => {
      const p = P();
      const rows = transactions.filter((r) => r.kind === 'spend' && !r.payback && inYear(p)(r) && (!p.category || r.category === p.category) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
      const total = d3.sum(rows, (r) => r.chf);
      return d3.rollups(rows, (v) => d3.sum(v, (r) => r.chf), (r) => r.place || 'Unknown')
        .map(([place, chf]) => ({ place, chf: Math.round(chf), share: total ? chf / total : 0 }))
        .filter((r) => r.chf !== 0)
        .sort((a, b) => b.chf - a.chf);
    },
  });

  dash.calc('notcounted', {
    title: 'Money that is not spending',
    inputs: ['tx'],
    fn: (transactions) => {
      const p = P();
      const label = (r) => (r.kind === 'ignored' ? 'Left out (declined, reverted, bonus points or without a rate)' : r.flow || 'Other');
      const rank = { income: 0, excluded: 1, savings: 2, internal: 3, ignored: 4 };
      return d3.rollups(transactions.filter((r) => r.kind !== 'spend' && inYear(p)(r)), (v) => ({
        out: d3.sum(v, (r) => Math.max(0, r.chf)), inn: -d3.sum(v, (r) => Math.min(0, r.chf)), n: v.length, kind: v[0].kind,
      }), label)
        .map(([flow, v]) => ({ flow, kind: v.kind, money_out: Math.round(v.out), money_in: Math.round(v.inn), count: v.n }))
        .sort((a, b) => (rank[a.kind] || 0) - (rank[b.kind] || 0) || (b.money_out + b.money_in) - (a.money_out + a.money_in) || a.flow.localeCompare(b.flow));
    },
  });

  // ---------- helpers ----------
  const nf0 = d3.format(',.0f');
  const nf2 = d3.format(',.2f');
  const pf = d3.format('.0%');
  const minus = (s) => s.replace('−', '-');
  XP.cur = () => App.base();
  XP.chf = (v) => XP.cur() + ' ' + minus(nf0(v));
  XP.pct = (v) => pf(v);
  XP.num2 = (v) => minus(nf2(v));
  XP.count = (n) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1)); // a number of months
  XP.monthName = (m, long) => d3.utcFormat(long ? '%B' : '%b')(new Date(m + '-01T00:00:00Z'));
  XP.day = (s) => d3.utcFormat('%-d %b')(new Date(s + 'T00:00:00Z'));
  XP.dayYear = (s) => d3.utcFormat('%-d %b %Y')(new Date(s + 'T00:00:00Z'));
  XP.fullMonth = (m) => d3.utcFormat('%B %Y')(new Date(m + '-01T00:00:00Z'));
  XP.color = (rank) => {
    if (rank === -1) return 'var(--ink-2)'; // money paid back to you
    return rank >= 0 && rank < KEEP ? dash.colors[rank] : 'var(--mute)';
  };
  XP.params = () => { const p = P(); return { category: p.category || '', account: p.account || '', year: p.year ? String(p.year) : '', merchant: p.merchant || '' }; };
  XP.el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  XP.placeholder = (el, s, msg) => { el.replaceChildren(XP.el('p', 'xp-empty', s.status === 'error' ? msg : 'Reading your data…')); };
  XP.msgRow = (cols, text) => { const tr = XP.el('tr'); const td = XP.el('td', 'xp-empty', text); td.colSpan = cols; tr.append(td); return tr; };
  const waitText = (s, msg) => (s.status === 'error' ? msg : 'Reading your data…');
  // path for a bar with rounded corners only at its data end
  XP.rrect = (x, y, w, h, rt, rb) => {
    rt = Math.min(rt, h / 2, w / 2); rb = Math.min(rb, h / 2, w / 2);
    return `M${x},${y + rt}a${rt},${rt} 0 0 1 ${rt},${-rt}h${w - 2 * rt}a${rt},${rt} 0 0 1 ${rt},${rt}` +
      `v${h - rt - rb}a${rb},${rb} 0 0 1 ${-rb},${rb}h${-(w - 2 * rb)}a${rb},${rb} 0 0 1 ${-rb},${-rb}Z`;
  };

  // ranked bar list in HTML (wraps and narrows cleanly)
  XP.bars = (el, rows, o) => {
    el.replaceChildren();
    if (!rows.length) { el.append(XP.el('p', 'xp-empty', 'Nothing in this filter.')); return; }
    const max = d3.max(rows, (r) => Math.abs(r.chf)) || 1;
    rows.forEach((r) => {
      const row = XP.el(o.onPick ? 'button' : 'div', 'xp-bar');
      if (o.onPick) {
        row.type = 'button';
        row.setAttribute('aria-pressed', String(!!o.picked(r)));
        row.addEventListener('click', () => o.onPick(r));
      }
      if (o.dim && o.dim(r)) row.classList.add('is-dim');
      const name = XP.el('span', 'xp-bar-name', o.label(r));
      if (o.sub) name.append(XP.el('small', '', o.sub(r)));
      const track = XP.el('span', 'xp-bar-track');
      const fill = XP.el('span', 'xp-bar-fill');
      fill.style.width = ((Math.abs(r.chf) / max) * 100).toFixed(2) + '%';
      fill.style.background = o.color(r);
      track.append(fill);
      const val = XP.el('span', 'xp-bar-val');
      val.append(XP.el('span', '', XP.chf(r.chf)));
      if (o.share) val.append(XP.el('span', 'xp-bar-share', XP.pct(r.share)));
      row.append(name, track, val);
      el.append(row);
    });
  };

  // ---------- words and numbers ----------
  const text = (name, src, field, fmt) => dash.draw(name, (el) => {
    const s = dash.data(src);
    el.textContent = s.status === 'ok' && s.data && s.data[0] ? fmt(s.data[0][field], s.data[0]) : '—';
  });
  text('k-total', 'kpis', 'total', XP.chf);
  text('k-month', 'kpis', 'per_month', XP.chf);
  text('k-fixed', 'kpis', 'fixed_per_month', XP.chf);
  text('k-fixedshare', 'kpis', 'fixed_share', XP.pct);
  text('k-peak', 'kpis', 'peak_chf', XP.chf);
  text('k-peakname', 'kpis', 'peak_month', (m) => (m ? XP.fullMonth(m) : 'No spending in this filter'));
  text('k-months', 'kpis', 'months', (n) => XP.count(n) + (XP.count(n) === '1' ? ' month' : ' months'));
  text('k-window', 'kpis', 'from', (from, r) => {
    if (!from) return 'No spending';
    const a = new Date(from + 'T00:00:00Z'), b = new Date(r.to + 'T00:00:00Z');
    return d3.utcFormat(from.slice(0, 4) === r.to.slice(0, 4) ? '%-d %B' : '%-d %B %Y')(a) + ' to ' + d3.utcFormat('%-d %B %Y')(b);
  });

  // the year comparison needs two years; it is shown or hidden before its charts are drawn, so they can measure their box
  dash.draw('years-wrap', (el) => {
    const t = dash.data('tx');
    el.hidden = (t.status === 'ok' ? new Set(t.data.filter((r) => r.kind === 'spend').map((r) => r.month.slice(0, 4))).size : 0) < 2;
  });

  dash.draw('title', (el) => {
    const s = dash.data('cov');
    if (s.status !== 'ok' || !s.data.first) { el.textContent = 'Expenses'; return; }
    const a = s.data.first.slice(0, 7), b = s.data.last.slice(0, 7);
    el.textContent = 'Expenses, ' + (a === b ? XP.fullMonth(a) : (a.slice(0, 4) === b.slice(0, 4) ? XP.monthName(a, true) : XP.fullMonth(a)) + ' to ' + XP.fullMonth(b));
  });

  dash.draw('lede', (el) => {
    const s = dash.data('lede');
    const k = dash.data('kpis');
    if (s.status !== 'ok' || k.status !== 'ok') { el.textContent = waitText(s, 'The figures couldn’t be worked out.'); return; }
    const r = s.data[0], w = k.data[0], p = XP.params();
    if (!r.count) { el.textContent = 'No spending' + (p.year ? ' in ' + p.year : ' in these files') + ' yet.'; return; }
    const fig = (t, cls) => XP.el('b', 'fig' + (cls ? ' ' + cls : ''), t);
    const fullYear = w.first_month.endsWith('-01') && w.last_month === w.first_month.slice(0, 4) + '-12' && Math.abs(r.months - 12) < 0.01;
    const sameYear = w.first_month.slice(0, 4) === w.last_month.slice(0, 4);
    const lead = fullYear ? 'In ' + w.first_month.slice(0, 4)
      : w.first_month === w.last_month ? 'In ' + XP.fullMonth(w.first_month)
      : sameYear ? 'From ' + XP.monthName(w.first_month, true) + ' to ' + XP.fullMonth(w.last_month)
      : XP.count(r.months) === '1' ? 'In about a month' : 'Over the ' + XP.count(r.months) + ' months';
    const out = [lead + ' you spent ', fig(XP.chf(r.total), 'is-total'), (r.accounts > 1 ? ' across your accounts and cards' : '') + ', about ', fig(XP.chf(r.per_month)), ' a month.'];
    if (r.top1) {
      out.push(' ' + r.top1 + ' is the largest block at ', fig(XP.pct(r.top1_share)));
      if (r.top2) out.push(', then ' + r.top2 + ' at ', fig(XP.pct(r.top2_share)));
      out.push('.');
    }
    el.replaceChildren(...out.map((x) => (typeof x === 'string' ? document.createTextNode(x) : x)));
  });

  dash.draw('sub', (el) => {
    const s = dash.data('lede');
    if (s.status !== 'ok' || !s.data[0].count) { el.textContent = ''; return; }
    const r = s.data[0];
    const fig = (t) => XP.el('b', 'fig', t);
    const rest = 'Moves between your own accounts, savings, investments, salary and other money in are not counted as spending.';
    if (r.reimbursed > 0) el.replaceChildren('That is after ', fig(XP.chf(r.reimbursed)), ' paid back to you: money from friends, payouts and bonuses. Before that, you paid out ', fig(XP.chf(r.gross)), '. ' + rest);
    else el.textContent = rest;
  });

  dash.draw('f-scope', (el) => {
    const p = XP.params();
    el.textContent = 'Showing ' + (p.year || 'all years') + ' · ' + (p.category || 'all categories') + ' · ' + (p.account || 'all accounts') + (p.merchant ? ' · ' + p.merchant : '');
  });

  const fillSelect = (sel, first, values, value) => {
    sel.replaceChildren(new Option(first, ''), ...values.map((v) => new Option(v, v)));
    sel.value = value;
    const wrap = sel.closest('.xp-filter');
    if (wrap) wrap.hidden = values.length < 2 && !value; // nothing to choose between
  };
  dash.draw('f-year', (sel) => {
    const t = dash.data('tx');
    const years = t.status === 'ok' ? Array.from(new Set(t.data.filter((r) => r.kind === 'spend').map((r) => r.month.slice(0, 4)))).sort().reverse() : [];
    fillSelect(sel, 'All years', years, XP.params().year);
  });
  dash.draw('f-account', (sel) => {
    const t = dash.data('tx');
    const accounts = t.status === 'ok' ? Array.from(new Set(t.data.filter((r) => r.kind !== 'ignored').map((r) => r.account))).sort() : [];
    fillSelect(sel, 'All accounts', accounts, XP.params().account);
  });
  dash.draw('f-cat', (sel) => {
    const s = dash.data('catorder');
    const p = XP.params();
    const opts = [new Option('All categories', '')];
    if (s.status === 'ok') s.data.forEach((r) => opts.push(new Option(r.category, r.category)));
    sel.replaceChildren(...opts);
    sel.value = p.category;
    sel.onchange = () => dash.setParams({ category: sel.value || null });
  });

  dash.draw('subs-hint', (el) => {
    const p = XP.params();
    el.textContent = p.category
      ? 'Subcategories inside ' + p.category + ', with their share of it.'
      : 'The 12 largest subcategories across all spending.';
  });

  // ---------- ranked bars ----------
  dash.draw('cats', (el) => {
    const s = dash.data('categories');
    if (s.status !== 'ok') return XP.placeholder(el, s, 'The category totals couldn’t be worked out.');
    const p = XP.params();
    XP.bars(el, s.data, {
      label: (r) => r.category,
      share: true,
      color: (r) => XP.color(r.rank),
      onPick: (r) => dash.setParams({ category: p.category === r.category ? null : r.category }),
      picked: (r) => p.category === r.category,
      dim: (r) => !!p.category && p.category !== r.category,
    });
  });

  dash.draw('subs', (el) => {
    const s = dash.data('subcats');
    if (s.status !== 'ok') return XP.placeholder(el, s, 'The breakdown couldn’t be worked out.');
    const p = XP.params();
    XP.bars(el, s.data, {
      label: (r) => r.subcategory || 'No subcategory',
      sub: p.category ? null : (r) => r.category,
      share: true,
      color: (r) => XP.color(r.rank),
    });
  });

  dash.draw('merch', (el) => {
    const s = dash.data('merchants');
    if (s.status !== 'ok') return XP.placeholder(el, s, 'The merchants couldn’t be worked out.');
    const p = XP.params();
    XP.bars(el, s.data, {
      label: (r) => r.merchant || 'No name',
      sub: (r) => r.category + ' · ' + r.count + (r.count === 1 ? ' payment' : ' payments'),
      color: (r) => XP.color(r.rank),
      onPick: (r) => dash.setParams({ merchant: p.merchant === r.merchant ? null : r.merchant }),
      picked: (r) => p.merchant === r.merchant,
      dim: (r) => !!p.merchant && p.merchant !== r.merchant,
    });
  });

  dash.draw('places', (el) => {
    const s = dash.data('places');
    if (s.status !== 'ok') return XP.placeholder(el, s, 'The places couldn’t be worked out.');
    XP.bars(el, s.data, {
      label: (r) => r.place,
      share: true,
      color: () => 'var(--ink-2)',
    });
  });

  // ---------- monthly stacked bars ----------
  dash.draw('monthly', {
    mount(el) {
      el.replaceChildren();
      const legend = XP.el('ul', 'xp-legend');
      const box = XP.el('div', 'xp-plot');
      const svg = d3.select(box).append('svg').attr('role', 'img');
      const tip = XP.el('div', 'xp-tip');
      tip.hidden = true;
      box.append(tip);
      el.append(legend, box);
      return { legend, box, svg, tip };
    },
    update(el, m) {
      const s = dash.data('monthly');
      const t = dash.data('monthtotals');
      const k = dash.data('kpis');
      const bad = [s, t, k].find((x) => x.status !== 'ok');
      m.svg.selectAll('*').remove();
      m.svg.attr('height', 0);
      m.tip.hidden = true;
      if (bad) { m.legend.replaceChildren(XP.el('li', '', waitText(bad, 'The monthly chart couldn’t be drawn.'))); return; }
      const p = XP.params();
      const months = t.data.map((d) => d.month);
      const totals = new Map(t.data.map((d) => [d.month, d.chf]));
      const series = Array.from(d3.rollup(s.data, (v) => v[0].rank, (r) => r.series), ([name, rank]) => ({ name, rank }))
        .sort((a, b) => (a.rank < 0 ? 99 : a.rank) - (b.rank < 0 ? 99 : b.rank));
      const keys = series.map((x) => x.name);
      const rankOf = new Map(series.map((x) => [x.name, x.rank]));

      const avg = k.data[0].per_month;
      const avgItem = XP.el('li');
      avgItem.append(XP.el('span', 'xp-swatch xp-swatch--line'), XP.el('span', '', 'Average: ' + XP.chf(avg) + ' a month'));
      m.legend.replaceChildren(...series.map((x) => {
        const li = XP.el('li');
        const sw = XP.el('span', 'xp-swatch');
        sw.style.background = XP.color(x.rank);
        li.append(sw, XP.el('span', '', x.name));
        return li;
      }), avgItem);
      if (!s.data.length) { m.legend.replaceChildren(XP.el('li', '', 'Nothing in this filter.')); return; }

      const table = months.map((month) => Object.assign({ month }, Object.fromEntries(keys.map((key) => [key, 0]))));
      const at = new Map(months.map((mo, i) => [mo, i]));
      s.data.forEach((r) => { const row = table[at.get(r.month)]; if (row) row[r.series] += r.chf; });
      const stacked = d3.stack().keys(keys).offset(d3.stackOffsetDiverging)(table);

      const W = Math.max(280, m.box.clientWidth || 600);
      const H = 290;
      const hi = Math.max(d3.max(stacked, (x) => d3.max(x, (d) => d[1])) || 0, avg);
      const lo = Math.min(0, d3.min(stacked, (x) => d3.min(x, (d) => d[0])) || 0);
      const scale0 = d3.scaleLinear().domain([lo, hi || 1]).nice(5);
      const ticks = scale0.ticks(5);
      const tickText = (v) => (v === 0 ? '0' : minus(d3.format('~s')(v)));
      const svg = m.svg.attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`)
        .attr('aria-label', 'Spending per month in ' + XP.cur() + ', ' + (months.length ? XP.fullMonth(months[0]) + ' to ' + XP.fullMonth(months[months.length - 1]) : '') + (p.category ? ', ' + p.category : ', stacked by category'));
      const probe = svg.append('text').attr('class', 'xp-axis-text').style('visibility', 'hidden');
      let widest = 0;
      ticks.forEach((v) => { probe.text(tickText(v)); widest = Math.max(widest, probe.node().getComputedTextLength()); });
      probe.remove();
      const mg = { top: 20, right: 6, bottom: 26, left: Math.ceil(widest) + 10 };
      const iw = W - mg.left - mg.right;
      const ih = H - mg.top - mg.bottom;
      const x = d3.scaleBand().domain(months).range([0, iw]).paddingInner(0.3).paddingOuter(0.15);
      const y = scale0.copy().range([ih, 0]);
      const g = svg.append('g').attr('transform', `translate(${mg.left},${mg.top})`);

      g.append('g').attr('class', 'xp-gridlines').selectAll('line').data(ticks.filter((v) => v !== 0)).join('line')
        .attr('x1', 0).attr('x2', iw).attr('y1', (v) => y(v)).attr('y2', (v) => y(v));
      g.append('g').attr('class', 'xp-axis-text').selectAll('text').data(ticks).join('text')
        .attr('x', -8).attr('y', (v) => y(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text(tickText);
      // month labels: with several years, every n-th month from January, with the year on January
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
        let top = y(d[1]);
        let bottom = y(d[0]);
        if (v > 0 && d[0] > 0) bottom -= 2; // 2px gap between stacked segments
        if (v < 0 && d[1] < 0) top += 2;
        if (bottom - top < 0.75) return;
        segs.push({
          month: d.data.month, key: ser.key, rank: rankOf.get(ser.key),
          x: x(d.data.month), w: x.bandwidth(), top, h: bottom - top,
          rt: v > 0 && d[1] === e.top ? 4 : 0, rb: v < 0 && d[0] === e.bottom ? 4 : 0,
        });
      }));
      const bars = g.append('g').attr('class', 'xp-segs');
      bars.selectAll('path').data(segs).join('path')
        .attr('d', (d) => XP.rrect(d.x, d.top, d.w, d.h, d.rt, d.rb))
        .style('fill', (d) => XP.color(d.rank));
      g.append('line').attr('class', 'xp-zero').attr('x1', 0).attr('x2', iw).attr('y1', y(0)).attr('y2', y(0));
      g.append('line').attr('class', 'xp-ref').attr('x1', 0).attr('x2', iw).attr('y1', y(avg)).attr('y2', y(avg));

      const hide = () => { m.tip.hidden = true; bars.selectAll('path').style('opacity', null); };
      const show = (mo) => {
        bars.selectAll('path').style('opacity', (d) => (d.month === mo ? 1 : 0.35));
        const row = table[at.get(mo)];
        const parts = keys.map((key) => ({ key, v: row[key] })).filter((d) => Math.abs(d.v) >= 0.005).sort((a, b) => b.v - a.v);
        m.tip.replaceChildren(
          XP.el('div', 'xp-tip-title', XP.fullMonth(mo)),
          XP.el('div', 'xp-tip-total', 'Total ' + XP.chf(totals.get(mo) || 0)),
          ...parts.map((d) => {
            const line = XP.el('div', 'xp-tip-row');
            const sw = XP.el('span', 'xp-swatch');
            sw.style.background = XP.color(rankOf.get(d.key));
            line.append(sw, XP.el('span', '', d.key), XP.el('span', 'v', XP.chf(d.v)));
            return line;
          }),
        );
        m.tip.hidden = false;
        const bw = m.box.clientWidth;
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
        .attr('aria-label', (mo) => XP.fullMonth(mo) + ': ' + XP.chf(totals.get(mo) || 0))
        .on('pointerenter pointermove', (ev, mo) => show(mo))
        .on('focus', (ev, mo) => show(mo))
        .on('pointerleave blur', hide);
    },
  });

  // ---------- tables ----------
  XP.tx = { q: '', sort: 'date', dir: -1, limit: 40, view: 'spend' };
  // the rows a transaction table shows: spending in the current filter, or the money that isn't spending
  const scoped = (view) => {
    const t = dash.data('tx');
    if (t.status !== 'ok') return null;
    const p = XP.params();
    if (view === 'other') return t.data.filter((r) => r.kind !== 'spend' && r.kind !== 'ignored' && inYear(p)(r) && (!p.account || r.account === p.account));
    return t.data.filter((r) => r.kind === 'spend' && inYear(p)(r) && (!p.category || r.category === p.category) && (!p.account || r.account === p.account) && (!p.merchant || r.group === p.merchant));
  };
  const txRow = (r, table) => {
    const tr = XP.el('tr');
    const merchant = XP.el('td', '', r.merchant || r.description);
    if (r.description && r.description !== r.merchant) merchant.append(XP.el('small', '', r.description));
    tr.append(
      XP.el('td', 'nowrap', XP.dayYear(r.date)),
      merchant,
      XP.catCell(r, table),
      XP.el('td', '', r.account),
      XP.el('td', 'num', XP.num2(r.amount)),
      XP.el('td', '', r.currency),
      XP.el('td', 'num', XP.num2(r.chf)),
    );
    return tr;
  };

  dash.draw('big-body', (tb) => {
    const rows = scoped('spend');
    tb.replaceChildren();
    if (!rows) { tb.append(XP.msgRow(7, waitText(dash.data('tx'), 'The transactions couldn’t be read.'))); return; }
    const p = XP.params();
    // largest first by size: a refund or payback counts by how far it is from zero
    const top = rows.filter((r) => p.category || r.category !== PAID)
      .sort((a, b) => Math.abs(b.chf) - Math.abs(a.chf) || b.chf - a.chf)
      .slice(0, 10);
    if (!top.length) { tb.append(XP.msgRow(7, 'Nothing in this filter.')); return; }
    top.forEach((r) => tb.append(txRow(r, 'big-body')));
  });

  const txList = () => {
    const rows = scoped(XP.tx.view);
    if (!rows) return null;
    const q = XP.tx.q.trim().toLowerCase();
    const hit = q ? rows.filter((r) => [r.group, r.merchant, r.description, r.category, r.subcategory, r.flow, r.place, r.account].join(' ').toLowerCase().includes(q)) : rows;
    const { sort, dir } = XP.tx;
    const val = (r) => (sort === 'category' ? r.category || r.flow : sort === 'merchant' ? r.merchant || r.description : r[sort]);
    return hit.slice().sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      const c = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb));
      return c * dir || b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
    });
  };
  const setMore = (show) => document.querySelectorAll('#tx-more').forEach((b) => { b.hidden = !show; });

  dash.draw('tx-body', (tb) => {
    const rows = txList();
    tb.replaceChildren();
    if (!rows) { tb.append(XP.msgRow(7, waitText(dash.data('tx'), 'The transactions couldn’t be read.'))); setMore(false); return; }
    if (!rows.length) { tb.append(XP.msgRow(7, XP.tx.q.trim() ? 'No transactions match.' : 'Nothing here.')); setMore(false); return; }
    rows.slice(0, XP.tx.limit).forEach((r) => tb.append(txRow(r, 'tx-body')));
    setMore(rows.length > XP.tx.limit);
  });

  dash.draw('tx-count', (el) => {
    const rows = txList();
    if (!rows) { el.textContent = '—'; return; }
    const shown = Math.min(rows.length, XP.tx.limit);
    const p = XP.params();
    const one = rows.length === 1;
    const what = XP.tx.view === 'other' ? (one ? ' row that isn’t spending' : ' rows that aren’t spending') : (one ? ' payment' : ' payments');
    // the other view follows the year and account only; with no filter set there is nothing to add
    const scope = XP.tx.view === 'other' ? (p.year && p.account ? ' in this year and account' : p.year ? ' in this year' : p.account ? ' in this account' : '')
      : (p.year || p.category || p.account || p.merchant ? ' in this filter' : '');
    el.textContent = nf0(rows.length) + what + (XP.tx.q.trim() ? (one ? ' matches' : ' match') + ' your search' : scope) +
      (rows.length > shown ? ', showing the first ' + shown : '') + '. Money in is negative.';
  });

  dash.draw('nc-body', (tb) => {
    const s = dash.data('notcounted');
    tb.replaceChildren();
    if (s.status !== 'ok') { tb.append(XP.msgRow(4, waitText(s, 'This table couldn’t be worked out.'))); return; }
    if (!s.data.length) { const y = XP.params().year; tb.append(XP.msgRow(4, 'Every row' + (y ? ' in ' + y : '') + ' counts as spending.')); return; }
    s.data.forEach((r) => {
      const tr = XP.el('tr');
      tr.append(XP.el('td', '', r.flow), XP.el('td', 'num', minus(nf0(r.money_out))), XP.el('td', 'num', minus(nf0(r.money_in))), XP.el('td', 'num', String(r.count)));
      tb.append(tr);
    });
  });

  dash.draw('fx-body', (tb) => {
    const s = dash.data('fx');
    tb.replaceChildren();
    if (s.status !== 'ok') { tb.append(XP.msgRow(4, waitText(s, 'The rates couldn’t be listed.'))); return; }
    if (!s.data.length) { tb.append(XP.msgRow(4, 'Every payment is in ' + XP.cur() + ', so no rates are needed.')); return; }
    s.data.forEach((r) => {
      const tr = XP.el('tr');
      const basis = XP.el('td', '', r.basis);
      if (r.missing) basis.prepend(XP.el('span', 'pill pill--bad', 'No rate'), ' ');
      else if (r.assumed) basis.prepend(XP.el('span', 'pill pill--warn', 'Rough'), ' ');
      tr.append(XP.el('td', '', r.currency), XP.el('td', 'nowrap', r.period), XP.el('td', 'num', r.rate === '' ? '–' : String(r.rate)), basis);
      tb.append(tr);
    });
  });
  dash.draw('cur', (el) => { el.textContent = XP.cur(); });

  // ---------- changing a category ----------
  XP.edit = null; // the row whose category picker is open: { id, table }
  XP.offer = null; // after one change: the same for the merchant's other payments?
  XP.choices = () => { const s = dash.data('catlist'); return s.status === 'ok' ? s.data : []; };
  const NOT_SPENDING = [
    ['@income|Salary', 'Salary'], ['@income|Other money in', 'Other money in'], ['@internal|Own accounts & savings goals', 'A move between your own accounts'],
    ['@savings|Savings & investments', 'Savings & investments'], ['Not spending|', 'Leave it out of everything'],
  ];
  // what a row is now, as a picker value: 'Category|Subcategory', or '@kind|Flow' for money that isn't spending
  XP.valueOf = (r) => (r.kind === 'spend' ? r.category + '|' + r.subcategory : r.kind === 'excluded' ? 'Not spending|' : '@' + r.kind + '|' + r.flow);
  XP.valueText = (v) => {
    const cut = v.indexOf('|');
    const a = v.slice(0, cut), b = v.slice(cut + 1);
    const known = NOT_SPENDING.find((x) => x[0] === v);
    return known ? 'Not spending · ' + known[1] : a[0] === '@' ? 'Not spending · ' + b : a + (b ? ' · ' + b : '');
  };
  // a <select> of every category and the ways a row can be no spending at all
  XP.catSelect = (current, o) => {
    const sel = XP.el('select', 'xp-select xp-catsel');
    if (o.label) sel.setAttribute('aria-label', o.label);
    if (o.placeholder) sel.append(new Option(o.placeholder, '', !current, !current));
    let found = !current;
    d3.groups(XP.choices(), (c) => c.category).forEach(([category, subs]) => {
      const group = document.createElement('optgroup');
      group.label = category;
      subs.forEach((c) => {
        const v = c.category + '|' + c.subcategory;
        if (v === current) found = true;
        group.append(new Option(c.subcategory, v, v === current, v === current));
      });
      sel.append(group);
    });
    const other = document.createElement('optgroup');
    other.label = 'Not spending';
    NOT_SPENDING.forEach(([v, label]) => {
      if (v === current) found = true;
      other.append(new Option(label, v, v === current, v === current));
    });
    if (!found) other.append(new Option(XP.valueText(current).replace(/^Not spending · /, ''), current, true, true));
    if (o.auto) other.append(new Option('Back to automatic: ' + o.auto, '__auto__'));
    sel.append(other);
    return sel;
  };
  XP.split = (value) => { const cut = value.indexOf('|'); return { category: value.slice(0, cut), subcategory: value.slice(cut + 1) }; };
  XP.saveCat = (id, value, table) => {
    XP.edit = null;
    XP.offer = null;
    if (value === '__auto__') { App.clearOverride(id); return; }
    const c = XP.split(value);
    App.setOverride(id, c.category, c.subcategory);
    const t = dash.data('tx');
    const row = t.status === 'ok' ? t.data.find((r) => r.id === id) : null;
    if (row && row.rkey && row.rkey[0] !== '|') {
      const others = t.data.filter((r) => r.rkey === row.rkey && r.id !== id && r.kind !== 'ignored' && XP.valueOf(r) !== value);
      if (others.length) XP.offer = { key: row.rkey, name: row.group || row.merchant, value, category: c.category, subcategory: c.subcategory, n: others.length + 1, id, table: table || 'tx-body' };
    }
    dash.draw('offer');
  };
  XP.catPicker = (r, table) => {
    const current = XP.valueOf(r);
    const sel = XP.catSelect(current, {
      label: 'Category for ' + (r.merchant || r.description) + ', ' + XP.dayYear(r.date),
      auto: r.corrected ? XP.valueText(XP.valueOf({ kind: r.auto_kind, category: r.auto_category, subcategory: r.auto_subcategory, flow: r.auto_flow })) : '',
    });
    sel.addEventListener('change', () => { if (sel.value !== current) XP.saveCat(r.id, sel.value, table); });
    sel.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { XP.edit = null; dash.draw(table); } });
    const cancel = XP.el('button', 'xp-linkbtn', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => { XP.edit = null; dash.draw(table); });
    const box = XP.el('div', 'xp-catedit');
    box.append(sel, cancel);
    requestAnimationFrame(() => sel.focus());
    return box;
  };
  XP.catCell = (r, table) => {
    const td = XP.el('td', 'xp-catcell');
    if (XP.edit && XP.edit.id === r.id && XP.edit.table === table) {
      td.append(XP.catPicker(r, table));
      return td;
    }
    const spend = r.kind === 'spend';
    const btn = XP.el('button', 'xp-catbtn', spend ? r.category : 'Not spending');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Change category for ' + (r.merchant || r.description) + ', ' + XP.dayYear(r.date) + ', now ' + XP.valueText(XP.valueOf(r)));
    btn.addEventListener('click', () => { XP.edit = { id: r.id, table }; dash.draw(table); });
    const why = r.corrected ? 'changed by you' : r.src === 'user' ? 'your rule for this merchant' : r.src === 'ai' ? 'suggested by Claude' : r.note;
    td.append(btn, XP.el('small', '', [spend ? r.subcategory : r.flow, why].filter(Boolean).join(' · ')));
    return td;
  };

  // after one change: offer it for all of the merchant's payments
  dash.draw('offer', (el) => {
    const o = XP.offer && XP.offer.table === el.dataset.for ? XP.offer : null; // shown by the table the change was made in
    el.hidden = !o;
    el.replaceChildren();
    if (!o) return;
    const yes = XP.el('button', 'btn btn--small btn--primary', 'Apply to all ' + o.n);
    yes.type = 'button';
    yes.addEventListener('click', () => { XP.offer = null; App.setRules([{ key: o.key, category: o.category, subcategory: o.subcategory, name: o.name, by: 'user' }], [o.id]); });
    const no = XP.el('button', 'btn btn--small', 'Only this one');
    no.type = 'button';
    no.addEventListener('click', () => { XP.offer = null; dash.draw('offer'); });
    el.append(XP.el('p', '', 'Changed 1 payment. Put all ' + o.n + ' from ' + o.name + ' in ' + XP.valueText(o.value) + ', and new ones too?'), yes, no);
  });

  dash.draw('edits-body', (tb) => {
    const t = dash.data('tx');
    tb.replaceChildren();
    if (t.status !== 'ok') { tb.append(XP.msgRow(6, waitText(t, 'Your changes couldn’t be listed.'))); return; }
    const rows = t.data.filter((r) => r.corrected).sort((a, b) => b.date.localeCompare(a.date));
    if (!rows.length) { tb.append(XP.msgRow(6, 'No changes yet. Select a category in a transaction list to change it.')); return; }
    const pair = (v) => { const c = XP.valueText(v).split(' · '); const td = XP.el('td', '', c[0]); td.append(XP.el('small', '', c.slice(1).join(' · '))); return td; };
    rows.forEach((r) => {
      const tr = XP.el('tr');
      const undo = XP.el('button', 'xp-linkbtn', 'Undo');
      undo.type = 'button';
      undo.setAttribute('aria-label', 'Undo the change for ' + (r.merchant || r.description) + ', ' + XP.dayYear(r.date));
      undo.addEventListener('click', () => XP.saveCat(r.id, '__auto__'));
      const undoCell = XP.el('td', 'num');
      undoCell.append(undo);
      tr.append(XP.el('td', 'nowrap', XP.dayYear(r.date)), XP.el('td', '', r.merchant || r.description),
        pair(XP.valueOf({ kind: r.auto_kind, category: r.auto_category, subcategory: r.auto_subcategory, flow: r.auto_flow })), pair(XP.valueOf(r)),
        XP.el('td', 'num', XP.num2(r.chf)), undoCell);
      tb.append(tr);
    });
  });

  // ---------- controls (listen only) ----------
  const redrawTx = () => { dash.draw('tx-body'); dash.draw('tx-count'); };
  document.querySelectorAll('#tx-search').forEach((inp) => inp.addEventListener('input', () => {
    XP.tx.q = inp.value;
    XP.tx.limit = 40;
    redrawTx();
  }));
  document.querySelectorAll('#tx-more').forEach((b) => b.addEventListener('click', () => {
    XP.tx.limit += 50;
    redrawTx();
  }));
  document.querySelectorAll('.xp-sort').forEach((b) => b.addEventListener('click', () => {
    const key = b.dataset.sort;
    if (XP.tx.sort === key) XP.tx.dir = -XP.tx.dir;
    else { XP.tx.sort = key; XP.tx.dir = key === 'date' || key === 'chf' ? -1 : 1; }
    document.querySelectorAll('.xp-sort').forEach((o) => {
      const th = o.closest('th');
      if (th) th.setAttribute('aria-sort', o.dataset.sort === XP.tx.sort ? (XP.tx.dir < 0 ? 'descending' : 'ascending') : 'none');
    });
    redrawTx();
  }));
  document.querySelectorAll('[data-txview]').forEach((b) => b.addEventListener('click', () => {
    XP.tx.view = b.dataset.txview;
    XP.tx.limit = 40;
    XP.edit = null;
    document.querySelectorAll('[data-txview]').forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.txview === XP.tx.view)));
    redrawTx();
  }));
  document.querySelectorAll('select[data-filter="account"]').forEach((sel) => sel.addEventListener('change', () => dash.setParams({ account: sel.value || null })));
  document.querySelectorAll('select[data-filter="year"]').forEach((sel) => sel.addEventListener('change', () => dash.setParams({ year: sel.value || null })));
  document.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', () => dash.resetParams()));
  dash.onData(() => {
    const p = XP.params();
    document.querySelectorAll('[data-reset]').forEach((b) => { b.hidden = !(p.category || p.account || p.year || p.merchant); });
  });
})();
