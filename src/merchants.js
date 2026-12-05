/* All merchants: every merchant with its total per year, name variants put together. */
(function () {
  'use strict';
  const XP = (window.XP = window.XP || {});
  XP.ml = { q: '', sort: '', dir: -1, limit: 50 }; // sort '' ranks by the selected year, or by the total
  const SHOW_YEARS = 3; // the newest years get a column each; older ones are in the total

  dash.calc('mlyears', {
    title: 'Years with a column',
    inputs: ['tx'],
    fn: (transactions) => Array.from(new Set(transactions.filter((r) => r.kind === 'spend').map((r) => r.month.slice(0, 4)))).sort().slice(-SHOW_YEARS),
  });

  dash.calc('merchantlist', {
    title: 'All merchants',
    inputs: ['tx', 'mlyears'],
    fn: (transactions, years) => {
      const p = dash.params() || {};
      const spend = transactions.filter((r) => r.kind === 'spend');
      const order = d3.rollups(spend, (v) => d3.sum(v, (r) => r.chf), (r) => r.category).sort((a, b) => b[1] - a[1]).map((d) => d[0]).filter((c) => c !== 'Paid back to you');
      const rows = spend.filter((r) => (p.category ? r.category === p.category : r.category !== 'Paid back to you') && (!p.account || r.account === p.account));
      return d3.rollups(rows, (v) => {
        const category = d3.rollups(v, (w) => d3.sum(w, (r) => r.chf), (r) => r.category).sort((a, b) => b[1] - a[1])[0][0];
        const names = d3.rollups(v, (w) => d3.sum(w, (r) => r.chf), (r) => r.merchant).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map((d) => d[0]);
        const out = { chf: Math.round(d3.sum(v, (r) => r.chf)), count: v.length, category, rank: order.indexOf(category), names: names.join(' · ') };
        years.forEach((y) => { out['y' + y] = Math.round(d3.sum(v.filter((r) => r.month.startsWith(y)), (r) => r.chf)); });
        return out;
      }, (r) => r.group)
        .map(([group, v]) => Object.assign({ group }, v))
        .sort((a, b) => Math.abs(b.chf) - Math.abs(a.chf) || b.chf - a.chf || a.group.localeCompare(b.group));
    },
  });

  // ---------- helpers ----------
  const minus = (s) => s.replace(/−/g, '-');
  const nf0 = d3.format(',.0f');
  const years = () => { const s = dash.data('mlyears'); return s.status === 'ok' ? s.data : []; };
  const sortKey = () => {
    const y = XP.params().year;
    if (XP.ml.sort && (!/^y\d{4}$/.test(XP.ml.sort) || years().includes(XP.ml.sort.slice(1)))) return XP.ml.sort;
    return y && years().includes(y) ? 'y' + y : 'chf';
  };
  const listed = () => {
    const s = dash.data('merchantlist');
    if (s.status !== 'ok') return null;
    const q = XP.ml.q.trim().toLowerCase();
    const hit = q ? s.data.filter((r) => (r.group + ' ' + r.names).toLowerCase().includes(q)) : s.data;
    const key = sortKey();
    const dir = XP.ml.dir;
    return hit.slice().sort((a, b) => {
      const c = key === 'group' ? a.group.localeCompare(b.group)
        : key === 'count' ? a.count - b.count
        : Math.abs(a[key] || 0) - Math.abs(b[key] || 0) || (a[key] || 0) - (b[key] || 0);
      return c * dir || a.group.localeCompare(b.group);
    });
  };
  const setMore = (show) => document.querySelectorAll('#ml-more').forEach((b) => { b.hidden = !show; });
  // picking a merchant shows only that merchant on the whole page; the filters at the top say so
  const pick = (group) => {
    const p = XP.params();
    dash.setParams({ merchant: p.merchant === group ? null : group });
    if (p.merchant === group) return;
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelectorAll('#filters').forEach((f) => { if (f.scrollIntoView) f.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }); });
  };

  // ---------- the table ----------
  dash.draw('ml-head', (tr) => {
    const key = sortKey();
    const p = XP.params();
    const th = (label, sort, cls) => {
      const cell = XP.el('th', cls || '');
      if (!sort) { cell.textContent = label; return cell; }
      const b = XP.el('button', 'xp-msort', label);
      b.type = 'button';
      b.dataset.msort = sort;
      cell.append(b);
      cell.setAttribute('aria-sort', sort === key ? (XP.ml.dir < 0 ? 'descending' : 'ascending') : 'none');
      return cell;
    };
    tr.replaceChildren(th('Merchant', 'group'), th('Category', ''),
      ...years().map((y) => th(y, 'y' + y, 'num' + (p.year === y ? ' is-year' : ''))),
      th('Total', 'chf', 'num'), th('Payments', 'count', 'num'));
  });

  dash.draw('ml-body', (tb) => {
    const rows = listed();
    tb.replaceChildren();
    const ys = years();
    const cols = ys.length + 4;
    const p = XP.params();
    if (!rows) { tb.append(XP.msgRow(cols, dash.data('merchantlist').status === 'error' ? 'The merchants couldn’t be worked out.' : 'Reading your data…')); setMore(false); return; }
    if (!rows.length) { tb.append(XP.msgRow(cols, XP.ml.q.trim() ? 'No merchant matches.' : 'Nothing in this filter.')); setMore(false); return; }
    rows.slice(0, XP.ml.limit).forEach((r) => {
      const tr = XP.el('tr');
      if (p.merchant === r.group) tr.classList.add('is-picked');
      const name = XP.el('td', 'xp-mlname');
      const b = XP.el('button', 'xp-pick', r.group || 'No name');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(p.merchant === r.group));
      b.addEventListener('click', () => pick(r.group));
      name.append(b);
      if (r.names !== r.group) name.append(XP.el('small', '', r.names));
      const cat = XP.el('td', 'xp-mlcat');
      const sw = XP.el('span', 'xp-swatch');
      sw.style.background = XP.color(r.rank);
      cat.append(sw, XP.el('span', '', r.category));
      const money = (y) => XP.el('td', 'num' + (p.year === y ? ' is-year' : ''), r['y' + y] ? minus(nf0(r['y' + y])) : '–');
      tr.append(name, cat, ...ys.map(money), XP.el('td', 'num xp-mltotal', minus(nf0(r.chf))), XP.el('td', 'num', String(r.count)));
      tb.append(tr);
    });
    setMore(rows.length > XP.ml.limit);
  });

  dash.draw('ml-count', (el) => {
    const rows = listed();
    if (!rows) { el.textContent = '—'; return; }
    const shown = Math.min(rows.length, XP.ml.limit);
    const p = XP.params();
    el.textContent = nf0(rows.length) + (rows.length === 1 ? ' merchant' : ' merchants') +
      (XP.ml.q.trim() ? (rows.length === 1 ? ' matches' : ' match') + ' your search' : p.category || p.account ? ' in this filter' : '') +
      (rows.length > shown ? ', showing the first ' + shown : '') + '. Amounts in ' + XP.cur() + '; refunds are taken off.';
  });

  dash.draw('f-merchant', (el) => { el.textContent = XP.params().merchant || '—'; });

  // ---------- controls (listen only) ----------
  const redraw = () => { dash.draw('ml-head'); dash.draw('ml-body'); dash.draw('ml-count'); };
  document.querySelectorAll('#ml-search').forEach((inp) => inp.addEventListener('input', () => {
    XP.ml.q = inp.value;
    XP.ml.limit = 50;
    redraw();
  }));
  document.querySelectorAll('#ml-more').forEach((b) => b.addEventListener('click', () => {
    XP.ml.limit += 50;
    redraw();
  }));
  // the header is drawn again with the data, so its sort buttons are caught on the table
  document.querySelectorAll('#ml-table').forEach((table) => table.addEventListener('click', (ev) => {
    const b = ev.target.closest ? ev.target.closest('[data-msort]') : null;
    if (!b) return;
    const key = b.dataset.msort;
    if (sortKey() === key) XP.ml.dir = -XP.ml.dir;
    else XP.ml.dir = key === 'group' ? 1 : -1;
    XP.ml.sort = key;
    redraw();
    const again = table.querySelector('[data-msort="' + key + '"]');
    if (again) again.focus();
  }));
  document.querySelectorAll('[data-clear-merchant]').forEach((b) => b.addEventListener('click', () => dash.setParams({ merchant: null })));
  dash.onData(() => {
    const p = XP.params();
    document.querySelectorAll('[data-merchant-chip]').forEach((c) => { c.hidden = !p.merchant; });
  });
})();
