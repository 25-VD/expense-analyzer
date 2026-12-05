/* Runtime: holds the app's data, keeps it in this browser, and offers the small `dash` interface the charts are
   written against (named calculations, named drawings, page-wide filters). */
(function () {
  'use strict';
  const FE = window.FinEngine;
  const App = (window.App = {});
  const DB = 'expense-analyzer', STORE = 'kv', KEY = 'state', LS = 'expense-analyzer:state';

  let state = FE.blank();   // the person's own data; saved in this browser
  let demoState = null;     // example data, shown while there are no rows; never saved
  let status = 'loading';
  let built = null;         // dashboard rows for the data on show
  let params = {};
  const cache = new Map();
  const calcs = new Map();
  const draws = new Map();
  const listeners = [];
  const watchers = [];

  const makeDemo = () => { const d = FE.blank(); d.rows = FE.demo(); d.settings = state.settings; return d; };
  const cur = () => demoState || state;
  const emit = (what) => watchers.forEach((fn) => { try { fn(what); } catch (e) { console.error(e); } });

  App.FE = FE;
  App.on = (fn) => { watchers.push(fn); };
  App.state = () => state;
  App.shown = cur;
  App.isDemo = () => !!demoState;
  App.status = () => status;
  App.base = () => FE.base(state.settings);
  App.rows = () => built || (built = FE.build(cur()));
  App.store = { kind: '', saved: false, locked: false, error: '' };

  // ---------- keeping the data in this browser ----------
  const withTimeout = (p, ms) => Promise.race([p, new Promise((res, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  const idbOpen = () => new Promise((res, rej) => {
    let req;
    try { req = window.indexedDB.open(DB, 1); } catch (e) { rej(e); return; }
    req.onupgradeneeded = () => { try { req.result.createObjectStore(STORE); } catch (e) { rej(e); } };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error || new Error('indexedDB'));
    req.onblocked = () => rej(new Error('blocked'));
  });
  const idbDo = (mode, fn) => idbOpen().then((db) => new Promise((res, rej) => {
    let out;
    let tx;
    try { tx = db.transaction(STORE, mode); } catch (e) { db.close(); rej(e); return; }
    tx.oncomplete = () => { db.close(); res(out); };
    tx.onerror = tx.onabort = () => { db.close(); rej(tx.error || new Error('indexedDB')); };
    const r = fn(tx.objectStore(STORE));
    if (r) r.onsuccess = () => { out = r.result; };
  }));
  const store = {
    async load() {
      if (window.indexedDB) {
        try { const v = await withTimeout(idbDo('readonly', (s) => s.get(KEY)), 4000); App.store.kind = 'indexeddb'; return v || null; } catch (e) { /* try the next one */ }
      }
      try { const t = window.localStorage.getItem(LS); App.store.kind = 'localstorage'; return t ? JSON.parse(t) : null; } catch (e) { App.store.kind = 'memory'; return null; }
    },
    async save(v) {
      if (App.store.locked) throw new Error('locked');
      if (App.store.kind === 'indexeddb') { await withTimeout(idbDo('readwrite', (s) => { s.put(v, KEY); }), 8000); return; }
      if (App.store.kind === 'localstorage') { window.localStorage.setItem(LS, JSON.stringify(v)); return; }
      throw new Error('nowhere to save');
    },
    async clear() {
      try { if (App.store.kind === 'indexeddb') await withTimeout(idbDo('readwrite', (s) => { s.delete(KEY); }), 8000); } catch (e) { /* nothing to clear */ }
      try { window.localStorage.removeItem(LS); } catch (e) { /* nothing to clear */ }
    },
  };
  let saveTimer = null, saving = Promise.resolve();
  const saveNow = () => {
    clearTimeout(saveTimer); saveTimer = null;
    const snapshot = JSON.parse(JSON.stringify(state));
    saving = saving.then(() => store.save(snapshot)).then(() => { App.store.saved = true; App.store.error = ''; }, () => {
      App.store.saved = false;
      App.store.error = App.store.locked ? 'Nothing is saved: this browser holds data from a newer version of the app, or damaged data. “Delete everything” clears it.'
        : App.store.kind === 'memory' ? 'This browser keeps nothing between visits here.' : 'Saving in this browser didn’t work (the storage may be full or switched off).';
    }).then(() => emit('store'));
    return saving;
  };
  const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); };
  App.flushSave = () => (saveTimer ? saveNow() : saving);
  window.addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) saveNow(); });

  // ---------- drawing ----------
  const runDraw = (name) => {
    const d = draws.get(name);
    if (!d) return;
    document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
      try {
        if (typeof d.impl === 'function') { d.impl(el); return; }
        let m = d.mounted.get(el);
        if (!m) { m = d.impl.mount(el); d.mounted.set(el, m); }
        d.impl.update(el, m);
      } catch (e) { console.error('[draw ' + name + ']', e); }
    });
  };
  // a filter that points at something the data no longer holds is dropped
  const checkParams = () => {
    if (status !== 'ok' || !Object.keys(params).length) return;
    const t = dash.data('tx');
    if (t.status !== 'ok') return;
    const has = (fn) => t.data.some(fn);
    if (params.year && !has((r) => r.kind === 'spend' && r.month.startsWith(params.year))) delete params.year;
    if (params.account && !has((r) => r.account === params.account)) delete params.account;
    if (params.category && !has((r) => r.kind === 'spend' && r.category === params.category)) delete params.category;
    if (params.merchant && !has((r) => r.kind === 'spend' && r.group === params.merchant)) delete params.merchant;
  };
  const render = () => {
    cache.clear();
    checkParams();
    draws.forEach((d, name) => runDraw(name));
    listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  };
  App.render = render;
  const changed = (what) => { built = null; render(); scheduleSave(); emit(what); };

  const dash = (window.dash = {});
  dash.colors = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
  dash.calc = (name, def) => { calcs.set(name, def); };
  dash.data = (name) => {
    if (status !== 'ok') return { status, data: null };
    if (cache.has(name)) return cache.get(name);
    let out;
    try {
      let data;
      if (name === 'transactions') data = App.rows();
      else if (name === 'overrides') { const o = cur().overrides; data = Object.keys(o).map((id) => Object.assign({ id }, o[id])); }
      else if (name === 'fx') data = FE.fxRows(cur());
      else {
        const def = calcs.get(name);
        if (!def) throw new Error('Nothing is called ' + name);
        const ins = def.inputs.map((n) => { const s = dash.data(n); if (s.status !== 'ok') throw new Error(n + ' failed'); return s.data; });
        data = def.fn.apply(null, ins);
      }
      out = { status: 'ok', data };
    } catch (e) { console.error('[calc ' + name + ']', e); out = { status: 'error', data: null }; }
    cache.set(name, out);
    return out;
  };
  dash.params = () => Object.assign({}, params);
  dash.setParams = (patch) => {
    Object.keys(patch).forEach((k) => { if (patch[k] == null || patch[k] === '') delete params[k]; else params[k] = String(patch[k]); });
    render();
  };
  dash.resetParams = () => { params = {}; render(); };
  dash.onData = (fn) => { listeners.push(fn); };
  dash.draw = (name, impl) => {
    if (impl === undefined) { runDraw(name); return; }
    draws.set(name, { impl, mounted: new WeakMap() });
  };
  // charts measure their box, so they are drawn again when the window's width changes
  let lastW = window.innerWidth, resizeTimer = null;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => draws.forEach((d, name) => { if (typeof d.impl !== 'function') runDraw(name); }), 120);
  });

  // ---------- changing the data ----------
  const stamp = () => new Date().toISOString();
  const afterRows = () => { demoState = state.rows.length ? null : makeDemo(); };

  // Adds the rows of one read file. Rows that are already there are skipped; the result says how many.
  App.importParsed = (name, parsed, extra) => {
    const incoming = FE.stamp(parsed.rows);
    const m = FE.merge(state.rows, incoming);
    const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    if (m.added.length) {
      const ids = new Set(state.rows.map((p) => p.id));
      m.added.forEach((p) => { let k = p.id, n = 1; while (ids.has(k)) k = p.id + '-' + (++n); p.id = k; ids.add(k); p.file = id; });
      state.rows = state.rows.concat(m.added);
      const dates = m.added.map((p) => p.date).sort();
      state.files.push({ id, name: String(name).slice(0, 200), format: parsed.format, label: parsed.label, account: parsed.account, rows: m.added.length, first: dates[0], last: dates[dates.length - 1], added: stamp().slice(0, 10) });
      if (extra && extra.mapping) state.mappings[extra.mapping.sig] = extra.mapping.map;
      afterRows();
      changed('import');
    }
    return { id: m.added.length ? id : '', name, format: parsed.format, label: parsed.label, account: parsed.account, total: incoming.length, added: m.added.length, same: m.same, covered: m.covered, issues: parsed.issues || [] };
  };
  App.removeFile = (id) => {
    const gone = new Set(state.rows.filter((p) => p.file === id).map((p) => p.id));
    state.rows = state.rows.filter((p) => p.file !== id);
    state.files = state.files.filter((f) => f.id !== id);
    gone.forEach((k) => { delete state.overrides[k]; });
    afterRows();
    changed('remove');
  };
  App.setOverride = (id, category, subcategory) => { cur().overrides[id] = { category, subcategory: subcategory || '', changed: stamp() }; changed('override'); };
  App.clearOverride = (id) => { delete cur().overrides[id]; changed('override'); };
  // rules: [{ key, category, subcategory, name, by }] - one category for every payment of a merchant
  App.setRules = (rules, dropOverrides) => {
    const s = cur();
    rules.forEach((r) => { s.merchantRules[r.key] = { category: r.category, subcategory: r.subcategory || '', by: r.by === 'ai' ? 'ai' : 'user', name: r.name || '', changed: stamp() }; });
    (dropOverrides || []).forEach((id) => { delete s.overrides[id]; });
    changed('rule');
  };
  App.clearRule = (key) => { delete cur().merchantRules[key]; changed('rule'); };
  App.setSettings = (patch) => {
    if (patch.base && patch.base !== state.settings.base) state.settings.rates = {}; // your rates were per unit of the old currency
    Object.assign(state.settings, patch);
    changed('settings');
  };
  App.forgetMapping = (sig) => { delete state.mappings[sig]; scheduleSave(); };
  App.backupText = () => JSON.stringify(Object.assign({}, state, { saved: stamp() }));
  App.loadBackup = (obj) => {
    state = FE.cleanState(obj); // throws with a message for the person when the file isn't a backup
    params = {};
    afterRows();
    changed('backup');
  };
  App.reset = async () => {
    state = FE.blank(); params = {};
    afterRows();
    built = null; render(); emit('reset');
    clearTimeout(saveTimer); saveTimer = null;
    await saving.catch(() => {});
    await store.clear();
    App.store.saved = false; App.store.locked = false; App.store.error = '';
    emit('store');
  };

  // ---------- what the page may use when it runs inside Claude ----------
  const hosted = !!(window.claude && typeof window.claude.use === 'function');
  App.cap = { hosted, sample: null, downloads: null };
  const waits = {};
  ['sample', 'downloads'].forEach((n) => {
    waits[n] = !hosted ? Promise.resolve(null)
      : Promise.resolve().then(() => window.claude.use(n)).then((v) => { App.cap[n] = v || null; emit('cap'); return v || null; }, () => null);
  });
  App.capReady = (n) => waits[n] || Promise.resolve(null);

  // ---------- start ----------
  App.start = async () => {
    render(); // placeholders until the stored data is read
    let stored = null;
    try { stored = await store.load(); } catch (e) { App.store.kind = 'memory'; }
    if (stored) {
      try { state = FE.cleanState(stored); App.store.saved = true; } catch (e) {
        // unreadable (newer version, or damaged): leave it as it is and save nothing over it
        App.store.locked = true;
        App.store.error = 'The data saved in this browser couldn’t be read, so it was left alone and nothing is saved over it. “Delete everything” clears it.';
      }
    }
    afterRows();
    status = 'ok'; built = null;
    render();
    emit('start');
  };
})();
