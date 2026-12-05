/* Engine: reads bank exports, turns them into neutral rows, and works out what each row is.
   No DOM in here, so the same file runs in the page and in tests. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const R = node ? require('./rules.js') : root.FinRules;
  const C = R.CATS;
  const FE = { VERSION: 1, BASE: 'CHF' };

  // ---------- text ----------
  FE.tidy = (s) => String(s == null ? '' : s).trim().replace(/^"+|"+$/g, '').replace(/\s{2,}/g, ' ').trim();
  // upper case without accents: the form rules are written in
  FE.fold = (s) => String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase();
  // lower case, ASCII letters and digits only: for comparing names
  FE.plain = (s) => {
    const t = String(s == null ? '' : s);
    const p = t.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return p || t.toLowerCase().trim();
  };
  const title = (s) => s.toLowerCase().replace(/(^|[\s\-\/.(&+])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  FE.merchantName = (desc) => {
    let s = String(desc == null ? '' : desc).trim().replace(/^(PAYPAL \*|SUMUP\s*\*|SP |LS |BH\*|TM \*|3CPAYMENT\*|WWW\.)/i, '');
    s = s.split(/\s{2,}|\*|\s\d{3,}|,/)[0].replace(/^[ .-]+|[ .-]+$/g, '');
    return s === s.toUpperCase() && s !== s.toLowerCase() && !/\d/.test(s) ? title(s) : s;
  };
  const r2 = (v) => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
  FE.r2 = r2;
  const hash = (s) => { // two FNV-1a passes -> 12 base-36 characters
    let a = 0x811c9dc5, b = 0x01000193;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ (c + i), 0x85ebca6b) >>> 0; }
    return (a.toString(36) + b.toString(36)).padStart(12, '0').slice(0, 14);
  };

  // ---------- csv ----------
  FE.decode = (buf) => {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let text;
    const b0 = bytes[0], b1 = bytes[1];
    if ((b0 === 0xff && b1 === 0xfe) || (b0 === 0xfe && b1 === 0xff)) text = new TextDecoder(b0 === 0xff ? 'utf-16le' : 'utf-16be').decode(bytes); // Excel's "Unicode text"
    else { try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { text = new TextDecoder('windows-1252').decode(bytes); } }
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  };
  FE.parseCsv = (text, delim) => {
    const rows = []; let row = [], cell = '', q = false, started = false;
    const n = text.length;
    for (let i = 0; i < n; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
        continue;
      }
      if (ch === '"' && !started) { q = true; started = true; continue; }
      if (ch === delim) { row.push(cell); cell = ''; started = false; continue; }
      if (ch === '\r') continue;
      if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; started = false; continue; }
      cell += ch; started = true;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  };
  FE.sniffDelim = (text) => {
    const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 25);
    let best = ',', score = -1;
    [';', ',', '\t', '|'].forEach((d) => {
      const counts = lines.map((l) => { let c = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === d && !q) c++; } return c; });
      const withSep = counts.filter((c) => c > 0);
      if (!withSep.length) return;
      const sorted = withSep.slice().sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      const s = med * (withSep.filter((c) => c === med).length / lines.length);
      if (s > score) { score = s; best = d; }
    });
    return best;
  };
  const num = (s) => { const v = parseFloat(String(s == null ? '' : s).replace(/[\s']/g, '')); return isFinite(v) ? v : 0; };
  const pad = (v) => String(v).padStart(2, '0');
  // a day that exists, as 2026-03-31; '' for the 31st of February and the like
  FE.realDate = (s) => { const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(s + 'T00:00:00Z') : NaN; return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === s ? s : ''; };
  const CUR = /^[A-Z]{3}$/; // a currency code
  const dmy = (s) => { const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(String(s).trim()); return m ? FE.realDate(`${m[3]}-${pad(m[2])}-${pad(m[1])}`) : ''; };
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const mdyWords = (s) => { const m = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/.exec(String(s).trim()); const mo = m && MONTHS[m[1].toLowerCase()]; return mo ? FE.realDate(`${m[3]}-${pad(mo)}-${pad(m[2])}`) : ''; };

  // ---------- exchange rates to CHF ----------
  // EUR: monthly averages. 2024-2025 ECB reference rates, 2026 mid-market.
  FE.EUR = {
    '2024-01': .9368, '2024-02': .9462, '2024-03': .9656, '2024-04': .9761, '2024-05': .9830, '2024-06': .9616,
    '2024-07': .9676, '2024-08': .9450, '2024-09': .9414, '2024-10': .9386, '2024-11': .9355, '2024-12': .9339,
    '2025-01': .9414, '2025-02': .9413, '2025-03': .9548, '2025-04': .9370, '2025-05': .9356, '2025-06': .9380,
    '2025-07': .9325, '2025-08': .9387, '2025-09': .9350, '2025-10': .9289, '2025-11': .9290, '2025-12': .9332,
    '2026-01': .924, '2026-02': .913, '2026-03': .915, '2026-04': .919, '2026-05': .915, '2026-06': .917,
    '2026-07': .926, '2026-08': .934, '2026-09': .943, '2026-10': .928, '2026-11': .919,
  };
  FE.EUR_FIRST = '2024-01'; FE.EUR_LAST = '2026-11';
  // Other currencies: rough 2026 values, used until you enter your own.
  FE.APPROX = { RON: .176, HUF: .00254, INR: .0086, GBP: 1.09, USD: .79, CNY: .11 };
  // Everything is shown in one currency: CHF unless the settings say EUR.
  FE.base = (settings) => (settings && settings.base === 'EUR' ? 'EUR' : 'CHF');
  const eurAt = (month) => {
    if (FE.EUR[month]) return { v: FE.EUR[month], edge: '' };
    const edge = month < FE.EUR_FIRST ? FE.EUR_FIRST : FE.EUR_LAST;
    return { v: FE.EUR[edge], edge };
  };
  // Units of the base currency for one unit of cur, in that month. Your own rates are per unit, in the base currency.
  FE.rate = (cur, month, settings) => {
    const base = FE.base(settings);
    if (cur === base) return { rate: 1, basis: '' };
    const own = settings && settings.rates ? Number(settings.rates[cur]) : 0;
    const e = eurAt(month);
    const table = month < '2026-01' ? 'ECB reference rate, monthly average' : 'Mid-market, monthly average';
    const pair = (base === 'CHF' && cur === 'EUR') || (base === 'EUR' && cur === 'CHF'); // the pair the built-in table holds
    if (pair) {
      const v = base === 'CHF' ? e.v : 1 / e.v;
      if (!e.edge) return { rate: v, basis: table };
      if (own > 0) return { rate: own, basis: 'Your rate' };
      return { rate: v, basis: 'No rate for this month: the ' + e.edge + ' rate is used', assumed: true };
    }
    if (own > 0) return { rate: own, basis: 'Your rate' };
    if (FE.APPROX[cur]) return { rate: base === 'CHF' ? FE.APPROX[cur] : FE.APPROX[cur] / e.v, basis: 'Rough 2026 value', assumed: true };
    return null;
  };
  // chfGiven is the CHF value a statement prints next to a payment in another currency.
  FE.toBase = (p, settings) => {
    const base = FE.base(settings);
    if (p.currency === base) return r2(p.amount);
    const month = p.date.slice(0, 7);
    if (p.chfGiven != null) {
      if (base === 'CHF') return r2(p.chfGiven);
      const c = FE.rate('CHF', month, settings);
      return c ? r2(p.chfGiven * c.rate) : null;
    }
    const r = FE.rate(p.currency, month, settings);
    return r ? r2(p.amount * r.rate) : null;
  };

  // ---------- rules ----------
  const compiled = R.RULES.map(([p, m, c, s, f]) => ({ re: new RegExp(p), m, c, s, fixed: f.indexOf('f') >= 0, online: f.indexOf('o') >= 0 }));
  const W = {}; Object.keys(R.WORDS).forEach((k) => { W[k] = new RegExp(R.WORDS[k]); });
  const GROUPS = R.GROUPS.map(([p, name]) => [new RegExp(p, 'i'), name]);
  const ruleCache = new Map();
  FE.matchRule = (text) => {
    // the German word "über" loses its dots in the rules' text form and would read as the ride service: written out first
    const u = FE.fold(String(text == null ? '' : text).normalize('NFC').replace(/(^|[^\p{L}])ü(?=ber(?!\p{L}))/giu, '$1ue'));
    if (ruleCache.has(u)) return ruleCache.get(u);
    let hit = null;
    for (const r of compiled) if (r.re.test(u)) { hit = r; break; }
    ruleCache.set(u, hit);
    return hit;
  };
  // does a text say that money came in (salary, interest)? Used when guessing what a positive amount means in an unknown layout
  FE.saysMoneyIn = (text) => { const f = FE.fold(text); return W.salary.test(f) || W.interest.test(f); };
  // category|subcategory pairs that are fixed costs by nature (from the rules' flags)
  FE.fixedPairs = new Set(compiled.filter((r) => r.fixed).map((r) => r.c + '|' + r.s));
  FE.taxonomy = () => R.TAXONOMY.map(([c, subs]) => ({ category: c, subs: subs.slice() }));

  // ---------- neutral rows ----------
  // t says what the bank says the row is; amount > 0 is money out, in the row's own currency.
  const row = (o) => Object.assign({ account: '', fmt: '', date: '', description: '', match: '', name: '', amount: 0, currency: FE.BASE, chfGiven: null, t: '', cp: '', fee: 0, note: '' }, o);
  const bySign = (out) => (out >= 0 ? 'unknown-out' : 'unknown-in');

  FE.parseYuh = (table) => {
    const out = [], issues = [];
    for (let i = 1; i < table.length; i++) {
      let r = table[i];
      if (!r || !String(r[0] || '').trim()) continue;
      r = r.map(FE.tidy); while (r.length < 16) r.push('');
      const date = dmy(r[0]);
      if (!date) { issues.push('Line ' + (i + 1) + ': the date “' + r[0] + '” wasn’t understood, so the line was skipped.'); continue; }
      const typ = r[1], name = r[2], debit = num(r[3]), credit = num(r[5]), cur = (r[4] || r[6] || 'CHF').toUpperCase();
      if (!CUR.test(cur)) { issues.push('Line ' + (i + 1) + ': the currency “' + cur + '” wasn’t understood, so the line was skipped.'); continue; }
      const u = name.toUpperCase(), cp = r[9] || r[10];
      const b = { account: 'Yuh', fmt: 'yuh', date, currency: cur, description: name, match: name, name, cp };
      if (typ === 'PAYMENT_ORDER_REJECTED' || typ === 'REWARD_RECEIVED') {
        out.push(row(Object.assign(b, { amount: debit ? -debit : 0, t: 'ignored', note: typ.indexOf('REJECT') >= 0 ? 'Rejected order' : 'Card bonus (Swissqoins)' })));
      } else if (typ === 'GOAL_WITHDRAWAL') out.push(row(Object.assign(b, { amount: debit, t: 'goal', note: 'Savings goal paid out to the main account' })));
      else if (typ === 'GOAL_DEPOSIT') out.push(row(Object.assign(b, { amount: credit, t: 'goal', note: 'Paid into a Yuh savings goal' })));
      else if (typ === 'CASH_TRANSACTION_OTHER') out.push(row(Object.assign(b, { amount: -debit - credit, t: 'interest' }))); // debits are negative in the export
      else if (typ === 'CARD_TRANSACTION_OUT') out.push(row(Object.assign(b, { description: name + ' (' + r[8] + ')', amount: -debit, t: 'card' })));
      else if (typ === 'PAYMENT_TRANSACTION_OUT') out.push(row(Object.assign(b, { amount: -debit, t: u.indexOf('TWINT TO') === 0 ? 'twint-out' : 'pay-out', match: cp || name, name: cp || name })));
      else if (typ === 'PAYMENT_TRANSACTION_IN') out.push(row(Object.assign(b, { amount: -credit, t: u.indexOf('TWINT') === 0 ? 'twint-in' : 'pay-in', match: cp || name, name: cp || name })));
      else {
        const amount = debit ? -debit : -credit;
        const t = /INVEST|BUY|SELL|ORDER_EXECUTED|SAVINGS_PLAN|TRADE/.test(typ) ? 'invest' : /DIVIDEND|INTEREST/.test(typ) ? 'interest'
          : /FEE|COMMISSION/.test(typ) ? 'fee' : /EXCHANGE|CONVERSION/.test(typ) ? 'exchange' : bySign(amount);
        out.push(row(Object.assign(b, { amount, t, note: 'Yuh activity type ' + typ })));
      }
    }
    return { account: 'Yuh', format: 'yuh', label: 'Yuh activity export', rows: out, issues };
  };

  FE.parseRevolut = (table) => {
    const out = [], issues = [];
    const h = table[0].map((c) => c.trim());
    const ix = (n) => h.indexOf(n);
    const iT = ix('Type'), iP = ix('Product'), iD = ix('Started Date'), iDesc = ix('Description'), iA = ix('Amount'), iF = ix('Fee'), iC = ix('Currency'), iS = ix('State');
    for (let i = 1; i < table.length; i++) {
      const r = table[i];
      if (!r || r.length < 5 || !String(r[iD] || '').trim()) continue;
      const date = FE.realDate(String(r[iD]).trim().slice(0, 10));
      if (!date) { issues.push('Line ' + (i + 1) + ': the date “' + r[iD] + '” wasn’t understood, so the line was skipped.'); continue; }
      const cell = (j) => (j >= 0 && r[j] != null ? String(r[j]).trim() : '');
      const typ = cell(iT), desc = cell(iDesc), cur = cell(iC).toUpperCase(), state = cell(iS).toUpperCase(), product = cell(iP);
      if (!CUR.test(cur)) { issues.push('Line ' + (i + 1) + ': the currency “' + cur + '” wasn’t understood, so the line was skipped.'); continue; }
      const kind = typ.toUpperCase().replace(/[\s_]+/g, ' '); // Revolut writes 'Card Payment' and 'CARD_CREDIT' in one file
      const amt = num(r[iA]), fee = iF >= 0 ? num(r[iF]) : 0, outflow = -amt;
      const b = { account: 'Revolut', fmt: 'revolut', date, currency: cur, description: desc, match: desc, name: desc, amount: outflow };
      let dead = false;
      if (product.toUpperCase() === 'SAVINGS') out.push(row(Object.assign(b, { t: 'savings' })));
      else if (state === 'REVERTED' || state === 'DECLINED' || state === 'FAILED') {
        dead = true;
        out.push(row(Object.assign(b, { t: 'ignored', note: state === 'REVERTED' ? 'Reverted by merchant' : state === 'DECLINED' ? 'Declined' : 'Failed' })));
      } else if (kind === 'CARD PAYMENT' || kind === 'REV PAYMENT') out.push(row(Object.assign(b, { t: 'card', fee, note: state === 'PENDING' ? 'Pending' : '' })));
      else if (kind === 'CARD REFUND' || kind === 'CARD CREDIT' || kind === 'REFUND' || /CHARGEBACK/.test(kind)) out.push(row(Object.assign(b, { t: 'refund' })));
      else if (kind === 'EXCHANGE') out.push(row(Object.assign(b, { t: 'exchange' })));
      else if (kind === 'TOPUP' || kind === 'TOP UP') out.push(row(Object.assign(b, { t: 'topup' })));
      else if (kind === 'TRANSFER') out.push(row(Object.assign(b, { t: outflow >= 0 ? 'transfer-out' : 'transfer-in' })));
      else {
        // cashback before cash: a cashback is money back, not a withdrawal
        const t = /REWARD|CASHBACK/.test(kind) ? 'reward' : /ATM|CASH/.test(kind) ? 'atm' : /FEE|CHARGE/.test(kind) ? 'fee' : /INTEREST/.test(kind) ? 'interest'
          : /TRADE|INVEST|STOCK|CRYPTO/.test(kind) ? 'invest' : bySign(outflow);
        out.push(row(Object.assign(b, { t, note: 'Revolut type ' + typ })));
      }
      if (fee > 0 && !dead) out.push(row({ account: 'Revolut', fmt: 'revolut', date, currency: cur, description: 'Revolut fee: ' + desc, match: '', name: 'Revolut fees', amount: fee, t: 'fee' }));
    }
    return { account: 'Revolut', format: 'revolut', label: 'Revolut account statement', rows: out, issues };
  };

  const SYMBOLS = [['AU$', 'AUD'], ['CA$', 'CAD'], ['NZ$', 'NZD'], ['HK$', 'HKD'], ['S$', 'SGD'], ['€', 'EUR'], ['£', 'GBP'], ['$', 'USD'], ['¥', 'JPY'], ['zł', 'PLN'], ['₹', 'INR']];
  const money = (s) => { // '-1,234.56 CHF', '-€36.20', '£140.01', '1,088.92 PLN'
    s = String(s || '').trim();
    const v = s.replace(/[^0-9.]/g, '');
    const code = /\b([A-Z]{3})\b/.exec(s);
    const sym = SYMBOLS.find(([k]) => s.indexOf(k) >= 0);
    return { v: v ? (s[0] === '-' ? -1 : 1) * parseFloat(v) : 0, cur: code ? code[1] : sym ? sym[1] : '' };
  };
  FE.parseRevolutConsolidated = (table) => {
    const out = [], issues = [];
    let block = '', cur = null, header = null, bal = null, base = '';
    table.forEach((raw, li) => {
      const cells = raw.map((c) => String(c).trim());
      const c0 = cells[0] || '';
      if (/Summaries$|Statements$/.test(c0)) { block = c0; cur = null; header = null; return; }
      if (block !== 'Current Accounts Transaction Statements') return;
      const m = /^Personal Account \((\w+)\)$/.exec(c0);
      if (m) { cur = CUR.test(m[1].toUpperCase()) ? m[1].toUpperCase() : null; header = null; bal = null; return; }
      if (c0 === 'Date' && cur) { header = cells; return; }
      // another kind of account in this block: its rows are not read under the personal account's currency
      if (!header && /\([A-Za-z]{3}\)$/.test(c0)) { cur = null; issues.push('The section “' + c0 + '” wasn’t read: only the personal accounts are.'); return; }
      if (!header || !c0) return;
      if (c0 === 'Total') { header = null; cur = null; return; }
      const date = mdyWords(c0);
      if (!date) { issues.push('Line ' + (li + 1) + ': the date “' + c0 + '” wasn’t understood, so the line was skipped.'); return; }
      const mi = header.indexOf('Money in/out'), fi = header.indexOf('Fees'), bi = header.lastIndexOf('Balance');
      const two = header[mi + 1] === 'Money in/out'; // two columns: statement currency, then the account's own
      const first = money(cells[mi]);
      if (two && first.cur && !base) base = first.cur;
      if (!two && !base) base = cur;
      const orig = two ? money(cells[mi + 1]).v : first.v;
      const feeBase = money(cells[fi]).v;
      const feeOrig = two && header[fi + 1] === 'Fees' ? money(cells[fi + 1]).v : feeBase;
      const balance = money(cells[bi]).v;
      const desc = cells[1], cat = cells[2];
      if (bal != null && Math.abs(r2(bal + orig) - balance) > 0.011) issues.push(cur + ' ' + date + ' ' + desc + ': the running balance doesn’t add up (' + bal + ' + ' + orig + ' ≠ ' + balance + ').');
      bal = balance;
      const outflow = -orig;
      const main = feeOrig > 0 ? outflow - feeOrig : outflow; // the statement's amount includes the fee
      const given = (v) => (two && base === 'CHF' && cur !== 'EUR' ? v : null); // CHF value from the statement
      const u = desc.toUpperCase();
      const b = { account: 'Revolut', fmt: 'revolut-c', date, currency: cur, description: desc, match: desc, name: desc, amount: main, chfGiven: given(-first.v - feeBase) };
      if (cat === 'Exchange' || u.indexOf('EXCHANGED TO') === 0 || u === 'TO CHF') out.push(row(Object.assign(b, { t: 'exchange' })));
      else if (cat === 'Top up') out.push(row(Object.assign(b, { t: 'topup' })));
      else if (cat === 'Reward or interest') out.push(row(Object.assign(b, { t: 'reward', note: 'Reward' })));
      else if (cat === 'Refund') out.push(row(Object.assign(b, { t: 'refund' })));
      else if (cat === 'Merchant') out.push(row(Object.assign(b, { t: 'card', fee: feeOrig })));
      else if (cat === 'Others') out.push(row(Object.assign(b, { t: main >= 0 ? 'transfer-out' : 'transfer-in' })));
      else {
        const t = /ATM|Cash/i.test(cat) ? 'atm' : /Fee/i.test(cat) ? 'fee' : bySign(main);
        out.push(row(Object.assign(b, { t, note: 'Revolut category ' + cat })));
      }
      if (feeOrig > 0) out.push(row({ account: 'Revolut', fmt: 'revolut-c', date, currency: cur, description: 'Revolut fee: ' + desc, match: '', name: 'Revolut fees', amount: feeOrig, t: 'fee', chfGiven: given(feeBase) }));
    });
    return { account: 'Revolut', format: 'revolut-c', label: 'Revolut consolidated statement', rows: out, issues };
  };

  FE.parseAmex = (table, opts) => {
    const out = [], issues = [];
    const cur = (opts && opts.currency) || 'EUR';
    for (let i = 1; i < table.length; i++) {
      const r = table[i];
      if (!r || r.length < 3 || !String(r[0] || '').trim()) continue;
      const date = dmy(r[0]);
      if (!date) { issues.push('Line ' + (i + 1) + ': the date “' + r[0] + '” wasn’t understood, so the line was skipped.'); continue; }
      const raw = String(r[1]).trim(), desc = FE.tidy(raw);
      const amt = parseFloat(String(r[2]).replace(/\./g, '').replace(',', '.'));
      if (!isFinite(amt)) { issues.push('Line ' + (i + 1) + ': the amount “' + r[2] + '” wasn’t understood, so the line was skipped.'); continue; }
      out.push(row({ account: 'Amex', fmt: 'amex', date, currency: cur, description: desc, match: desc, name: raw, amount: amt, t: amt < 0 ? 'refund' : 'card' }));
    }
    return { account: 'Amex', format: 'amex', label: 'American Express activity', rows: out, issues };
  };

  // ---------- which format is this? ----------
  FE.detect = (text) => {
    const head = text.slice(0, 4000);
    const first = head.split(/\r?\n/)[0] || '';
    if (/^\s*\{/.test(head) && /"app"\s*:\s*"expense-analyzer"/.test(head)) return 'backup';
    if (/DATE;ACTIVITY TYPE;ACTIVITY NAME;DEBIT/i.test(first)) return 'yuh';
    if (/^Type,Product,Started Date,Completed Date,Description,Amount/i.test(first)) return 'revolut';
    if (/Current Accounts Summaries|Current Accounts Transaction Statements/.test(head)) return 'revolut-c';
    if (/^Datum,Beschreibung,Betrag\s*$/i.test(first.trim())) return 'amex';
    return 'csv';
  };
  FE.read = (text, opts) => {
    const format = FE.detect(text);
    if (format === 'backup') return { format, backup: JSON.parse(text) };
    if (format === 'yuh') return FE.parseYuh(FE.parseCsv(text, ';'));
    if (format === 'revolut') return FE.parseRevolut(FE.parseCsv(text, ','));
    if (format === 'revolut-c') return FE.parseRevolutConsolidated(FE.parseCsv(text, ','));
    if (format === 'amex') return FE.parseAmex(FE.parseCsv(text, ','), opts);
    return { format: 'csv', needsMapping: true, table: FE.parseCsv(text, FE.sniffDelim(text)) };
  };

  // ---------- ids and duplicates ----------
  FE.fp = (p) => [p.account, p.date, r2(p.amount).toFixed(2), p.currency, FE.plain(p.description)].join('|');
  FE.stamp = (rows) => { // same payment twice on one day in one file: numbered, so both stay
    const seen = new Map();
    rows.forEach((p) => { const f = FE.fp(p); const n = (seen.get(f) || 0) + 1; seen.set(f, n); p.fp = f; p.id = hash(f + '#' + n); });
    return rows;
  };
  const dayDiff = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
  // Adds a file's rows to what is there. Returns {added, same, covered}: rows already there are skipped.
  FE.merge = (existing, incoming) => {
    const added = []; let same = 0, covered = 0;
    const have = new Map();
    existing.forEach((p) => have.set(p.fp, (have.get(p.fp) || 0) + 1));
    const count = new Map();
    const acct = incoming.length ? incoming[0].account : '';
    const fmt = incoming.length ? incoming[0].fmt : '';
    // the same account from another kind of export: each such file covers the days from its first to its last row,
    // for the currencies it holds (an export of one currency account says nothing about the others)
    const other = existing.filter((p) => p.account === acct && p.fmt !== fmt);
    const spans = new Map();
    other.forEach((p) => {
      const k = p.file || '';
      let sp = spans.get(k);
      if (!sp) spans.set(k, sp = { lo: p.date, hi: p.date, cur: new Set() });
      if (p.date < sp.lo) sp.lo = p.date;
      if (p.date > sp.hi) sp.hi = p.date;
      sp.cur.add(p.currency);
    });
    const ranges = Array.from(spans.values());
    const used = new Set();
    incoming.forEach((p) => {
      const n = (count.get(p.fp) || 0) + 1; count.set(p.fp, n);
      if (n <= (have.get(p.fp) || 0)) { same++; return; }
      if (other.length) {
        if (ranges.some((sp) => sp.cur.has(p.currency) && p.date >= sp.lo && p.date <= sp.hi)) { covered++; return; }
        const twin = other.find((o) => !used.has(o.id) && o.currency === p.currency && Math.abs(o.amount - p.amount) < 0.005 && dayDiff(o.date, p.date) <= 3 && FE.plain(o.description) === FE.plain(p.description));
        if (twin) { used.add(twin.id); covered++; return; }
      }
      added.push(p);
    });
    return { added, same, covered };
  };

  // ---------- what is each row? ----------
  // Is one of these names in a text? Every word of the name has to be there as a whole word ("Anna" is not in "Hannah"),
  // in any order. ä ö ü ß also count written as ae oe ue ss, and the other way round.
  const nameTest = (names) => {
    const sets = (names || []).map((n) => FE.plain(n).split(' ').filter((w) => w.length > 1).map((w) => {
      const raw = String(n).toLowerCase().split(/[^\p{L}\p{N}]+/u).find((x) => FE.plain(x) === w) || w;
      const long = raw.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
      const short = w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
      return Array.from(new Set([w, long, short])).filter(Boolean).map((x) => ' ' + x + ' ');
    })).filter((s) => s.length);
    return (text) => { const t = ' ' + FE.plain(text) + ' '; return t.length > 2 && sets.some((words) => words.every((v) => v.some((x) => t.indexOf(x) >= 0))); };
  };
  FE.context = (state) => {
    const s = state.settings || {};
    return {
      settings: s, isOwn: nameTest(s.names), isEmployer: nameTest(s.employers), bigIn: 1000,
      hasAmex: (state.rows || []).some((p) => p.fmt === 'amex'),
    };
  };

  FE.classify = (p, ctx) => {
    const u = FE.fold(p.match || p.description), ud = FE.fold(p.description);
    const out = p.amount;
    const rawName = FE.merchantName(p.name || p.match || p.description);
    const res = (o) => Object.assign({ kind: 'spend', category: '', subcategory: '', merchant: rawName, fixed: false, online: false, flow: '', note: p.note || '', payback: false, src: 'rule' }, o);
    const internal = (flow, note) => res({ kind: 'internal', flow: flow || 'Own accounts & savings goals', note: note || p.note || '', src: 'bank' });
    const savings = (flow) => res({ kind: 'savings', flow, src: 'bank' });
    const income = (flow, note, src) => res({ kind: 'income', flow, note: note || p.note || '', src: src || 'bank' });
    const paid = (sub, merchant, note, src) => res({ category: C.PAID, subcategory: sub, merchant, payback: true, note: note || p.note || '', src: src || 'bank' });
    const unknown = (note) => res({ category: C.OTHER, subcategory: 'Unclassified', note: p.note || note, src: 'none' });
    const byRule = (text, note, fallback) => {
      const r = FE.matchRule(text);
      if (r) return res({ category: r.c, subcategory: r.s, merchant: r.m || rawName, fixed: r.fixed, online: r.online, note: note || p.note || '' });
      return fallback ? fallback() : unknown('Merchant not recognised');
    };
    const own = () => ctx.isOwn(p.match) || ctx.isOwn(p.description) || ctx.isOwn(p.cp);
    const base = FE.toBase(p, ctx.settings);
    const big = base != null && Math.abs(base) >= ctx.bigIn;
    const walletNote = 'Top-up of another account of yours (assumed)';

    const moneyIn = (text, twint) => {
      const f = FE.fold(text);
      if (own()) return internal();
      if (ctx.isEmployer(text) || ctx.isEmployer(p.description) || W.salary.test(f) || W.salary.test(ud)) return income('Salary');
      if (/YUH AG/.test(f)) return paid('Refunds & payouts', 'Yuh bonus', 'Bonus from Yuh');
      if (W.invest.test(f) || W.invest.test(ud)) return savings('Investments');
      if (W.pension.test(f) || W.pension.test(ud)) return savings('Pillar 3a');
      if (W.wallet.test(f)) return internal('Own accounts & savings goals', 'From another account of yours (assumed)');
      if (!twint && W.interest.test(ud)) return income('Interest');
      if (/PAYPAL/.test(f)) return paid('PayPal payouts', 'PayPal payouts', 'PayPal balance paid out');
      const r = FE.matchRule(text);
      if (r) return res({ category: r.c, subcategory: r.s, merchant: r.m || rawName, fixed: r.fixed, online: r.online, note: 'Refund' });
      if (twint) return paid('From friends', 'Twint from friends', '', 'heur');
      // a company, or a person sending a lot: money in. A person sending a smaller amount: paid back to you.
      const company = W.company.test(f);
      if (company ? big : base != null && Math.abs(base) >= 3 * ctx.bigIn) return income('Other money in', 'A larger payment in: counted as money in, not as money paid back', 'heur');
      return company ? paid('Refunds & payouts', rawName, 'Payment from a company: counted as a refund or payout', 'heur') : paid('From friends', 'Transfers from friends', '', 'heur');
    };
    const moneyOut = (text, twint, person) => {
      const f = FE.fold(text);
      if (own()) return internal();
      if (W.pension.test(f) || W.pension.test(ud)) return savings('Pillar 3a');
      if (W.invest.test(f) || W.invest.test(ud)) return savings('Investments');
      if (W.wallet.test(f)) return internal('Own accounts & savings goals', walletNote);
      if (W.cardbill.test(f) || W.cardbill.test(ud)) {
        if (ctx.hasAmex && /AMERICAN EXPRESS|\bAMEX\b/.test(f + ' ' + ud)) return internal('Credit card payments', 'Card bill: the card’s payments are counted from its own statement');
        return res({ category: C.OTHER, subcategory: 'Credit card bills', note: 'Card bill. If you also add the card’s own statement, change this to “Own accounts” so nothing counts twice', src: 'bank' });
      }
      const r = FE.matchRule(text);
      if (r) return res({ category: r.c, subcategory: r.s, merchant: r.m || rawName, fixed: r.fixed, online: r.online });
      if (twint && /\s/.test(String(text).trim()) && !W.company.test(f)) return res({ category: C.P2P, subcategory: 'Twint to friends', merchant: 'Twint to friends', src: 'heur' });
      if (person && !W.company.test(f)) return res({ category: C.P2P, subcategory: 'Transfers to friends', merchant: 'Transfers to friends', src: 'heur' });
      return unknown('Payee not recognised');
    };

    switch (p.t) {
      case 'ignored': return res({ kind: 'ignored', src: 'bank' });
      case 'goal': case 'savings': return internal();
      case 'exchange': return internal('Currency exchanges');
      case 'invest': return savings('Investments');
      case 'interest': return income('Interest');
      case 'reward': return paid('Refunds & payouts', p.fmt.indexOf('revolut') === 0 ? 'Revolut bonus' : 'Bonuses & rewards');
      case 'fee': return res({ category: C.FEES, subcategory: 'Bank & FX fees', merchant: p.fmt.indexOf('revolut') === 0 ? 'Revolut fees' : rawName || 'Bank fees', src: 'bank' });
      case 'atm': return res({ category: C.OTHER, subcategory: 'Cash withdrawals', merchant: 'Cash withdrawals', src: 'bank' });
      case 'card':
        if (W.wallet.test(u)) return internal('Own accounts & savings goals', walletNote);
        return byRule(p.match || p.description);
      case 'refund':
        if (p.fmt === 'amex' && W.cardpaid.test(u)) return internal('Credit card payments', 'Payment of the card bill');
        return byRule(p.match || p.description, 'Refund');
      case 'topup':
        if (own() || W.owntopup.test(ud)) return internal();
        return moneyIn(String(p.match).replace(/^payment from /i, ''), false);
      case 'twint-out': return moneyOut(p.cp || p.match, true, false);
      case 'twint-in': return moneyIn(p.cp || p.match, true);
      case 'transfer-out':
        if (/^REVOLUT BANK UAB/.test(u)) return internal('Revolut-to-Revolut transfers', 'The export doesn’t name the other side (your own account or a contact)');
        if (/^REVOLUT LTD/.test(u)) return res({ category: C.OTHER, subcategory: 'Unclassified', merchant: 'Revolut Ltd', online: true, note: 'Paid to Revolut Ltd; the statement doesn’t say what for', src: 'none' });
        if (/PAYPAL EUROPE/.test(u)) return res({ category: C.OTHER, subcategory: 'Unclassified', merchant: 'PayPal payment', online: true, note: 'Paid through PayPal; the merchant isn’t in the statement', src: 'none' });
        return moneyOut(String(p.match).replace(/^(transfer to|to) /i, ''), false, true);
      case 'transfer-in':
        if (/^REVOLUT BANK UAB/.test(u)) return internal('Revolut-to-Revolut transfers', 'The export doesn’t name the other side (your own account or a contact)');
        if (/^REVOLUT LTD/.test(u)) return paid('Refunds & payouts', 'Revolut bonus');
        return moneyIn(String(p.match).replace(/^(transfer from|payment from|from) /i, ''), false);
      case 'pay-out': return moneyOut(p.match || p.description, false, false);
      case 'pay-in': return moneyIn(p.match || p.description, false);
      default: return out >= 0 ? moneyOut(p.match || p.description, false, false) : moneyIn(p.match || p.description, false);
    }
  };

  FE.mkey = (p) => FE.plain(FE.merchantName(p.name || p.match || p.description));
  const rkey = (p) => FE.mkey(p) + '|' + (p.amount < 0 ? 'in' : 'out');
  FE.rkey = rkey;
  const sig = (c) => [c.kind, c.category, c.subcategory, c.flow].join('|');

  // Full rows for the dashboard, from the stored neutral rows + settings + rules you made.
  FE.build = (state) => {
    const ctx = FE.context(state);
    const stored = state.rows || [];
    const userRules = state.merchantRules || {};
    // memory: what the same merchant was in rows that came with a fixed category
    const mem = new Map();
    stored.forEach((p) => {
      if (!p.fix || p.fix.kind === 'ignored' || (p.fix.category === C.OTHER && p.fix.subcategory === 'Unclassified')) return;
      const k = rkey(p); if (k[0] === '|') return;
      if (!mem.has(k)) mem.set(k, new Map());
      const m = mem.get(k), s = sig(p.fix);
      m.set(s, { n: ((m.get(s) || {}).n || 0) + 1, fix: p.fix });
    });
    const memory = new Map();
    mem.forEach((m, k) => { let best = null; m.forEach((v) => { if (!best || v.n > best.n) best = v; }); memory.set(k, best.fix); });

    const rows = stored.map((p) => {
      let c;
      const k = rkey(p);
      const rule = userRules[k];
      if (p.fix) c = Object.assign({ online: false, src: 'archive' }, p.fix);
      else {
        c = FE.classify(p, ctx);
        const m = memory.get(k);
        if (m && (c.src === 'rule' || c.src === 'none' || c.src === 'heur')) {
          c = Object.assign({}, c, { kind: m.kind, category: m.category, subcategory: m.subcategory, flow: m.flow, fixed: !!m.fixed, payback: !!m.payback, merchant: m.merchant || c.merchant, group: m.group, src: 'memory' });
          if (c.note === 'Merchant not recognised' || c.note === 'Payee not recognised') c.note = '';
        }
      }
      if (rule && c.kind !== 'ignored') {
        c = Object.assign({}, c, FE.applyChoice(c, rule.category, rule.subcategory), { src: rule.by === 'ai' ? 'ai' : 'user', group: p.fix ? c.group : '' });
        if (c.kind === 'spend') c.fixed = FE.fixedPairs.has(rule.category + '|' + rule.subcategory);
        if (rule.name && !p.fix) c.merchant = rule.name;
        if (c.note === 'Merchant not recognised' || c.note === 'Payee not recognised') c.note = '';
      }
      let chf = FE.toBase(p, ctx.settings);
      if (chf == null && c.kind !== 'ignored') { c = Object.assign({}, c, { kind: 'ignored', note: 'No exchange rate for ' + p.currency + ' yet' }); }
      if (chf == null) chf = 0;
      const spend = c.kind === 'spend';
      const online = !!c.online || W.online.test(FE.fold(p.description));
      return {
        id: p.id, date: p.date, month: p.date.slice(0, 7), account: p.account, description: p.description, merchant: c.merchant || '',
        amount: r2(p.amount), currency: p.currency, chf, kind: c.kind,
        category: spend ? c.category : '', subcategory: spend ? c.subcategory : '', fixed: spend ? !!c.fixed : false,
        place: c.place || (online ? 'Online' : R.CUR_PLACE[p.currency] || 'Other abroad'),
        flow: spend ? '' : c.flow || '', note: c.note || '', payback: spend && !!c.payback,
        group: c.group || '', mkey: FE.mkey(p), rkey: k, src: c.src, t: p.t, file: p.file || '', cp: p.cp || '',
      };
    });

    // a sender who pays in 1,000 or more in three different months is taken as an employer
    const senders = new Map();
    rows.forEach((r) => { if (r.kind === 'income' && r.mkey && (r.flow === 'Other money in' || r.flow === 'Salary')) { if (!senders.has(r.mkey)) senders.set(r.mkey, { months: new Set(), salary: false }); const s = senders.get(r.mkey); s.months.add(r.month); if (r.flow === 'Salary') s.salary = true; } });
    rows.forEach((r) => {
      if (r.kind !== 'income' || r.flow !== 'Other money in' || r.src !== 'heur') return;
      const s = senders.get(r.mkey);
      if (s && (s.salary || s.months.size >= 3)) { r.flow = 'Salary'; r.note = 'Regular payment from the same sender: counted as salary'; }
    });

    // merchant groups: known chains by rule, the rest by name without case, accents or punctuation
    const names = new Map();
    const tally = new Map();
    rows.forEach((r) => { if (!r.group) tally.set(r.merchant, (tally.get(r.merchant) || 0) + 1); });
    Array.from(tally.entries()).sort((a, b) => b[1] - a[1]).forEach(([m]) => { const k = FE.plain(m); if (!names.has(k)) names.set(k, m); });
    rows.forEach((r) => {
      if (r.group) return;
      const g = GROUPS.find(([re]) => re.test(r.merchant));
      r.group = g ? g[1] : names.get(FE.plain(r.merchant)) || r.merchant;
    });
    rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
    return rows;
  };

  // What picking a category in a list means. '@...' choices move a row out of (or into) spending.
  FE.SPECIAL = [
    ['@income', 'Salary'], ['@income', 'Other money in'], ['@internal', 'Own accounts & savings goals'], ['@savings', 'Savings & investments'], ['Not spending', 'Left out by you'],
  ];
  FE.applyChoice = (c, category, subcategory) => {
    if (category === 'Not spending') return { kind: 'excluded', category: 'Not spending', subcategory: 'Left out by you', flow: 'Left out by you', fixed: false, payback: false };
    if (category && category[0] === '@') return { kind: category.slice(1), category: '', subcategory: '', flow: subcategory, fixed: false, payback: false };
    return { kind: 'spend', category, subcategory: subcategory || '', flow: '', payback: category === C.PAID };
  };

  // ---------- the rates in use, for the table on the page ----------
  FE.fxRows = (state) => {
    const s = state.settings || {};
    const base = FE.base(s);
    const other = base === 'CHF' ? 'EUR' : 'CHF'; // the currency with a rate per month
    const seen = new Map();
    (state.rows || []).forEach((p) => {
      if (p.currency === base) return;
      const month = p.date.slice(0, 7);
      const k = p.currency === other ? other + '|' + month : p.currency;
      if (!seen.has(k)) seen.set(k, { currency: p.currency, month, given: 0, n: 0 });
      const e = seen.get(k); e.n++; if (p.chfGiven != null) e.given++;
    });
    const stated = base === 'CHF' ? 'CHF value from the statement' : 'CHF value from the statement, turned into EUR at that month’s rate';
    return Array.from(seen.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, e]) => {
      const r = FE.rate(e.currency, e.month, s);
      const onlyGiven = e.given === e.n && e.currency !== other;
      return {
        id, currency: e.currency, period: e.currency === other ? e.month : 'All months', payments: e.n,
        rate: onlyGiven ? '' : r ? Number(r.rate.toPrecision(5)) : '', assumed: !!(r && r.assumed) && !onlyGiven, missing: !r && !onlyGiven,
        basis: onlyGiven ? stated : r ? r.basis + (e.given && e.currency !== other ? ' (' + e.given + ' of ' + e.n + ' use the statement’s CHF value)' : '') : 'No rate yet: these payments are left out',
      };
    });
  };

  // ---------- how much of each month the files cover ----------
  // 1 for a whole month; a fraction when the first month starts after the 7th or the last one ends before the 25th.
  FE.coverage = (rows) => {
    let first = '', last = '';
    rows.forEach((r) => { if (r.kind === 'ignored') return; if (!first || r.date < first) first = r.date; if (!last || r.date > last) last = r.date; });
    const days = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
    const fm = first.slice(0, 7), lm = last.slice(0, 7), fd = +first.slice(8, 10), ld = +last.slice(8, 10);
    const weight = (m) => {
      if (!first) return 1;
      const n = days(m);
      const from = m === fm && fd > 7 ? fd : 1;
      const to = m === lm && ld < 25 ? ld : n;
      return Math.max(1, to - from + 1) / n;
    };
    return { first, last, weight };
  };

  // ---------- the app's data: an empty one, and a checked copy of one read from a file or from storage ----------
  FE.blank = () => ({
    app: 'expense-analyzer', v: FE.VERSION, saved: '',
    settings: { base: 'CHF', names: [], employers: [], rates: {} },
    files: [], rows: [], overrides: {}, merchantRules: {}, mappings: {}, notes: [],
  });
  const safeKey = (k) => typeof k === 'string' && k && k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
  const str = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max || 300);
  const strList = (v, max) => (Array.isArray(v) ? v : []).map((x) => str(x, max || 80).trim()).filter(Boolean).slice(0, 40);
  const KINDS = ['spend', 'income', 'internal', 'savings', 'ignored'];
  FE.cleanState = (o) => {
    if (!o || typeof o !== 'object' || o.app !== 'expense-analyzer' || !Array.isArray(o.rows)) throw new Error('This file isn’t an Expense Analyzer backup.');
    if (Number(o.v) > FE.VERSION) throw new Error('This backup comes from a newer version of Expense Analyzer. Open it with that version.');
    if (o.rows.length > 300000) throw new Error('This backup holds more rows than the app can show.');
    const s = FE.blank();
    const st = o.settings && typeof o.settings === 'object' ? o.settings : {};
    s.saved = str(o.saved, 30);
    s.settings.base = st.base === 'EUR' ? 'EUR' : 'CHF';
    s.settings.names = strList(st.names);
    s.settings.employers = strList(st.employers);
    Object.keys(st.rates && typeof st.rates === 'object' ? st.rates : {}).forEach((k) => {
      const v = Number(st.rates[k]);
      if (/^[A-Z]{3}$/.test(k) && isFinite(v) && v > 0) s.settings.rates[k] = v;
    });
    s.files = (Array.isArray(o.files) ? o.files : []).filter((f) => f && typeof f === 'object' && safeKey(str(f.id, 60))).slice(0, 2000).map((f) => ({
      id: str(f.id, 60), name: str(f.name, 200), format: str(f.format, 20), label: str(f.label, 80), account: str(f.account, 60),
      rows: Number(f.rows) || 0, first: str(f.first, 10), last: str(f.last, 10), added: str(f.added, 30),
    }));
    const ids = new Set();
    const loose = [];
    o.rows.forEach((p) => {
      if (!p || typeof p !== 'object') return;
      const date = str(p.date, 10), amount = Number(p.amount), currency = str(p.currency, 8).trim().toUpperCase();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date)) || !isFinite(amount) || !CUR.test(currency)) return;
      const q = {
        account: str(p.account, 60) || 'Account', fmt: str(p.fmt, 20), date, description: str(p.description), match: str(p.match), name: str(p.name),
        amount: r2(amount), currency, chfGiven: p.chfGiven == null || !isFinite(Number(p.chfGiven)) ? null : Number(p.chfGiven),
        t: str(p.t, 20), cp: str(p.cp, 120), fee: Number(p.fee) || 0, note: str(p.note), file: str(p.file, 60),
      };
      if (p.fix && typeof p.fix === 'object') {
        const f = p.fix;
        q.fix = {
          kind: KINDS.indexOf(f.kind) >= 0 ? f.kind : 'spend', category: str(f.category, 80), subcategory: str(f.subcategory, 80), merchant: str(f.merchant, 160),
          fixed: !!f.fixed, flow: str(f.flow, 80), note: str(f.note), payback: !!f.payback, place: str(f.place, 60), group: str(f.group, 160),
        };
      }
      const id = str(p.id, 60);
      if (safeKey(id) && !ids.has(id)) { q.id = id; q.fp = str(p.fp, 500) || FE.fp(q); ids.add(id); s.rows.push(q); } else loose.push(q);
    });
    if (loose.length) { // rows without a usable id get one
      FE.stamp(loose);
      loose.forEach((q) => { let id = q.id, n = 1; while (ids.has(id)) id = q.id + '-' + (++n); q.id = id; ids.add(id); s.rows.push(q); });
    }
    const pick = (src, each) => { Object.keys(src && typeof src === 'object' ? src : {}).forEach((k) => { if (safeKey(k) && src[k] && typeof src[k] === 'object') each(k, src[k]); }); };
    pick(o.overrides, (k, v) => { if (ids.has(k) && str(v.category, 80)) s.overrides[k] = { category: str(v.category, 80), subcategory: str(v.subcategory, 80), changed: str(v.changed, 30) }; });
    pick(o.merchantRules, (k, v) => { if (/\|(in|out)$/.test(k) && str(v.category, 80)) s.merchantRules[k.slice(0, 200)] = { category: str(v.category, 80), subcategory: str(v.subcategory, 80), by: v.by === 'ai' ? 'ai' : 'user', name: str(v.name, 160), changed: str(v.changed, 30) }; });
    pick(o.mappings, (k, v) => {
      const n = (x) => (Number.isInteger(Number(x)) && Number(x) >= -1 && Number(x) < 200 ? Number(x) : -1);
      s.mappings[k.slice(0, 600)] = {
        headerRow: n(v.headerRow), date: n(v.date), dateKind: str(v.dateKind, 10), text: n(v.text), text2: n(v.text2), amount: n(v.amount), debit: n(v.debit), credit: n(v.credit),
        currencyCol: n(v.currencyCol), currency: /^[A-Z]{3}$/.test(str(v.currency, 3)) ? str(v.currency, 3) : 'CHF', dec: v.dec === ',' ? ',' : '.', positiveIs: v.positiveIs === 'out' ? 'out' : 'in', account: str(v.account, 60),
      };
    });
    s.notes = strList(o.notes, 600);
    return s;
  };

  // ---------- example data, clearly marked as such on the page ----------
  FE.demo = () => {
    let seed = 20260101;
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const rows = [];
    const add = (date, description, amount, t, extra) => rows.push(row(Object.assign({ account: 'Example bank', fmt: 'demo', date, description, match: description, name: description, amount: r2(amount), t }, extra || {})));
    const often = [['Migros', 18, 110], ['Coop', 15, 95], ['Denner', 10, 50], ['SBB CFF FFS', 6, 60], ['Starbucks', 5, 12], ['Restaurant Linde', 35, 120], ['Bar Lumen', 15, 60], ['Uber', 12, 40]];
    const rare = [['Zalando', 60, 180], ['Digitec Galaxus', 40, 400], ['Decathlon', 30, 120], ['Shell Tankstelle', 60, 95], ['Apotheke am Platz', 12, 45], ['Booking.com', 180, 520], ['Ticketcorner', 50, 140], ['Kino Riffraff', 19, 38], ['Coiffeur Aurora', 45, 70], ['Holzwerk Brunner', 40, 160], ['Atelier Nordlicht', 25, 90]];
    for (let m = 0; m < 21; m++) {
      const second = m >= 12;
      const ym = (second ? '2026-' : '2025-') + pad((m % 12) + 1);
      add(ym + '-25', 'Salary Example AG', second ? -6400 : -6200, 'pay-in');
      add(ym + '-01', 'Mietzins Wohnung', second ? 1720 : 1650, 'pay-out');
      add(ym + '-03', 'Krankenkasse Beispiel', second ? 389 : 365, 'pay-out');
      add(ym + '-05', 'Swisscom', 59, 'pay-out');
      add(ym + '-12', 'Netflix', 19.9, 'card');
      add(ym + '-15', 'Fitness Park', 79, 'card');
      for (let i = 0; i < 26; i++) { const [n, lo, hi] = pick(often); add(ym + '-' + pad(1 + Math.floor(rnd() * 27)), n, lo + rnd() * (hi - lo), 'card'); }
      for (let i = 0; i < 5; i++) { const [n, lo, hi] = pick(rare); add(ym + '-' + pad(1 + Math.floor(rnd() * 27)), n, lo + rnd() * (hi - lo), 'card'); }
      add(ym + '-' + pad(8 + Math.floor(rnd() * 15)), 'Twint from a friend', -(20 + Math.floor(rnd() * 60)), 'twint-in', { cp: 'A friend' });
      if (m % 3 === 1) add(ym + '-20', 'Transfer to savings account', 500, 'savings');
    }
    add('2025-08-11', 'Hotel Seeblick', 520, 'card');
    add('2026-07-06', 'Hotel Bellavista', 640, 'card');
    add('2026-07-02', 'easyJet', 280, 'card');
    add('2026-09-04', 'Trattoria Da Rosa', 86.5, 'card', { currency: 'EUR' });
    return FE.stamp(rows);
  };

  if (node) module.exports = FE; else root.FinEngine = FE;
})(typeof self !== 'undefined' ? self : this);
