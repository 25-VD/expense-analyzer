/* Any other bank's CSV: guess which column is what, then read it with the columns the person confirmed. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const FE = node ? require('./engine.js') : root.FinEngine;
  const pad = (v) => String(v).padStart(2, '0');
  const MON = { jan: 1, feb: 2, mar: 3, mär: 3, mrz: 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12 };

  // ---- dates
  FE.dateKinds = { ymd: 'Year-month-day (2026-03-31)', dmy: 'Day.month.year (31.03.2026)', mdy: 'Month/day/year (03/31/2026)', ymd8: 'Digits only (20260331)', words: 'Month in words (31 Mar 2026)' };
  FE.parseDate = (s, kind) => {
    s = String(s == null ? '' : s).trim();
    let m;
    const year = (y) => (y.length === 2 ? (Number(y) > 70 ? '19' : '20') + y : y);
    const ok = (y, mo, d) => FE.realDate(year(String(y)) + '-' + pad(Number(mo)) + '-' + pad(Number(d))); // '' for a day that doesn't exist
    if (kind === 'ymd') { m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s); return m ? ok(m[1], m[2], m[3]) : ''; }
    if (kind === 'dmy') { m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})(?!\d)/.exec(s); return m ? ok(m[3], m[2], m[1]) : ''; }
    if (kind === 'mdy') { m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})(?!\d)/.exec(s); return m ? ok(m[3], m[1], m[2]) : ''; }
    if (kind === 'ymd8') { m = /^(\d{4})(\d{2})(\d{2})$/.exec(s); return m ? ok(m[1], m[2], m[3]) : ''; }
    if (kind === 'words') {
      m = /^(\d{1,2})\.? ([A-Za-zäÄ]{3})[a-zä]*\.?,? (\d{4})/.exec(s);
      if (m && MON[m[2].toLowerCase()]) return ok(m[3], MON[m[2].toLowerCase()], m[1]);
      m = /^([A-Za-zäÄ]{3})[a-zä]*\.? (\d{1,2}),? (\d{4})/.exec(s);
      return m && MON[m[1].toLowerCase()] ? ok(m[3], MON[m[1].toLowerCase()], m[2]) : '';
    }
    return '';
  };
  FE.guessDateKind = (cells) => {
    const c = cells.map((x) => String(x).trim()).filter(Boolean);
    if (!c.length) return '';
    const share = (kind) => c.filter((x) => FE.parseDate(x, kind)).length / c.length;
    if (share('ymd') > 0.7) return 'ymd';
    if (share('ymd8') > 0.7) return 'ymd8';
    if (share('dmy') > 0.7 || share('mdy') > 0.7) {
      // 13/01 can only be day/month; 01/13 only month/day; if nothing decides, day first (the European way)
      const firstBig = c.some((x) => { const m = /^(\d{1,2})[./-](\d{1,2})[./-]/.exec(x); return m && Number(m[1]) > 12; });
      const secondBig = c.some((x) => { const m = /^(\d{1,2})[./-](\d{1,2})[./-]/.exec(x); return m && Number(m[2]) > 12; });
      return secondBig && !firstBig ? 'mdy' : 'dmy';
    }
    if (share('words') > 0.7) return 'words';
    return '';
  };

  // ---- amounts
  const dashes = (s) => String(s == null ? '' : s).replace(/[\u2212\u2012\u2013]/g, '-'); // the minus sign and dashes some banks print
  FE.parseAmount = (s, dec) => {
    s = dashes(s).trim();
    if (!s) return null;
    let neg = /^\(.*\)$/.test(s) || /-\s*$/.test(s) || /^-|^[^\d]*-/.test(s) || /\bDR\b|\bSOLL\b/i.test(s);
    let t = s.replace(/[^\d.,]/g, '');
    if (!/\d/.test(t)) return null;
    if (dec === ',') t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
    const v = parseFloat(t);
    return isFinite(v) ? (neg ? -v : v) : null;
  };
  FE.guessDecimal = (cells) => {
    let comma = 0, dot = 0;
    cells.forEach((x) => { const s = String(x).trim(); if (/,\d{1,2}\)?-?$/.test(s)) comma++; else if (/\.\d{1,2}\)?-?$/.test(s)) dot++; });
    return comma > dot ? ',' : '.';
  };

  // ---- which column is what
  const H = {
    date: /^(datum|date|buchungsdatum|buchungstag|buchung|booking date|transaction date|transaktionsdatum|abschlussdatum|trade date|fecha|data|completed date|started date|valutadatum|valuta|value date|wertstellung)/,
    text: /beschreibung|buchungstext|description|verwendungszweck|details|merchant|empfanger|empfaenger|auftraggeber|zahlungsempf|payee|libelle|mitteilung|memo|partner|begunstigter|beguenstigter|counterparty|zahlungsgrund|avisierungstext|name|text|referenz|reference|notiz|zweck/,
    amount: /betrag|amount|montant|importo|importe|umsatz|\bwert\b|\bvalue\b/,
    debit: /belastung|\bdebit|\bsoll\b|ausgabe|ausgang|abbuchung|withdrawal|paid out|money out|lastschrift/,
    credit: /gutschrift|\bcredit|\bhaben\b|einnahme|eingang|deposit|paid in|money in/,
    currency: /^(wahrung|waehrung|currency|whg|ccy|devise|moneda|valuta)$|wahrung|waehrung|currency/,
    balance: /saldo|balance|kontostand/,
  };
  FE.guessMapping = (table) => {
    const rows = table.filter((r) => r && r.some((c) => String(c).trim()));
    const width = Math.max.apply(null, rows.slice(0, 60).map((r) => r.length).concat([0]));
    // the header: the first of the top rows with two or more cells that read like column names
    let hi = 0, best = -1;
    table.slice(0, 40).forEach((r, i) => {
      if (!r || r.length < 3) return;
      const names = r.map((c) => FE.plain(c));
      const score = names.filter((n) => n && (H.date.test(n) || H.text.test(n) || H.amount.test(n) || H.debit.test(n) || H.credit.test(n) || H.currency.test(n))).length;
      if (score >= 2 && score > best) { best = score; hi = i; }
    });
    const header = (best >= 2 ? table[hi] : []).map((c) => String(c).trim());
    const body = table.slice(best >= 2 ? hi + 1 : 0).filter((r) => r && r.length >= 2 && r.some((c) => String(c).trim()));
    const sample = body.slice(0, 80);
    const col = (i) => sample.map((r) => (r[i] == null ? '' : r[i]));
    const names = header.map((c) => FE.plain(c));
    const cols = []; for (let i = 0; i < width; i++) cols.push(i);
    const filled = (i) => col(i).map((x) => dashes(x).trim()).filter(Boolean);
    const dateCols = cols.filter((i) => { const c = filled(i); return c.length > 0 && !!FE.guessDateKind(c); });
    const dateShare = (i) => dateCols.includes(i);
    const numShare = (i, dec) => { const c = filled(i); return c.length ? c.filter((x) => /^[-+(]?[\d'’ .,]*\d\)?-?(\s?[A-Z]{3})?$/.test(x) && FE.parseAmount(x, dec) != null).length / c.length : 0; };
    const find = (re, okFn, skip) => cols.find((i) => names[i] && re.test(names[i]) && !(skip || []).includes(i) && (!okFn || okFn(i)));
    let date = find(H.date, dateShare);
    if (date == null) date = dateCols[0];
    // a column of dates (a value date next to the booking date) is never an amount, whatever its name or its digits say
    const allCells = [].concat.apply([], cols.filter((i) => !dateShare(i)).map(col));
    const dec = FE.guessDecimal(allCells.filter((x) => /\d[.,]\d{1,2}\)?-?$/.test(String(x).trim())));
    const numeric = (i) => !dateShare(i) && numShare(i, dec) > 0.6;
    const decimals = (i) => { const c = filled(i); return c.length ? c.filter((x) => /[.,]\d{1,2}\)?-?(\s?[A-Z]{3})?$/.test(x)).length / c.length : 0; };
    const balance = find(H.balance, numeric);
    let debit = find(H.debit, numeric, [balance]);
    let credit = find(H.credit, numeric, [balance, debit]);
    let amount = debit != null && credit != null ? null : find(H.amount, numeric, [balance]);
    if (amount == null && (debit == null || credit == null)) {
      // no column name helps: the first number column whose values have decimals (not a reference number), else the first one
      debit = credit = null;
      const nums = cols.filter((i) => i !== balance && numeric(i));
      amount = nums.find((i) => decimals(i) > 0.5);
      if (amount == null) amount = nums[0];
    }
    const currency = find(H.currency, (i) => col(i).filter((x) => /^[A-Za-z]{3}$/.test(String(x).trim())).length > sample.length * 0.5);
    const taken = [date, balance, debit, credit, amount, currency].filter((x) => x != null);
    const wordy = (i) => { const c = col(i).filter((x) => String(x).trim()); return c.length ? c.filter((x) => /[A-Za-zÀ-ÿ]{3}/.test(String(x))).length / c.length : 0; };
    // the column that names the other side comes first, then free text
    const who = /auftraggeber|begunstigter|beguenstigter|empfanger|empfaenger|partner|merchant|payee|counterparty|^name/;
    const rank = (i) => (names[i] && who.test(names[i]) ? 2 : names[i] && H.text.test(names[i]) ? 1 : 0);
    const texts = cols.filter((i) => !taken.includes(i) && wordy(i) > 0.5).sort((a, b) => rank(b) - rank(a) || a - b);
    const amounts = amount != null ? col(amount).map((x) => FE.parseAmount(x, dec)).filter((v) => v != null) : [];
    const negs = amounts.filter((v) => v < 0).length;
    // What is a positive amount? Three clues, strongest first.
    // 1. What the rows are: a shop on a positive amount, or a salary on a negative one, says positive is money out.
    let votesIn = 0, votesOut = 0;
    if (amount != null && texts.length) sample.forEach((r) => {
      const v = FE.parseAmount(r[amount], dec);
      if (!v) return;
      const words = FE.cleanBankText(r[texts[0]]) + (texts.length > 1 ? ' ' + FE.tidy(r[texts[1]]) : '');
      const comesIn = FE.saysMoneyIn(words), shop = !comesIn && !!FE.matchRule(words);
      if (!comesIn && !shop) return;
      if ((shop && v > 0) || (comesIn && v < 0)) votesOut++; else votesIn++;
    });
    const byContent = votesOut >= 2 && votesOut > 2 * votesIn ? 'out' : votesIn >= 2 && votesIn > 2 * votesOut ? 'in' : '';
    // 2. A running balance: on a bank account it goes up when money comes in.
    let byBalance = '';
    if (amount != null && balance != null && date != null) {
      const kind = FE.guessDateKind(col(date));
      const seq = sample.map((r) => ({ d: FE.parseDate(r[date], kind), a: FE.parseAmount(r[amount], dec), b: FE.parseAmount(r[balance], dec) })).filter((x) => x.d && x.a != null && x.b != null);
      const near = (x, y) => Math.abs(x - y) < 0.006;
      const first = seq.length ? seq[0].d : '', last = seq.length ? seq[seq.length - 1].d : '';
      let inn = 0, out = 0;
      for (let i = 1; i < seq.length; i++) {
        const step = seq[i].b - seq[i - 1].b;
        if (first <= last) { if (near(step, seq[i].a)) inn++; if (near(step, -seq[i].a)) out++; }             // oldest row first
        if (first >= last) { if (near(-step, seq[i - 1].a)) inn++; if (near(step, seq[i - 1].a)) out++; }     // newest row first
      }
      if (inn > 2 * out) byBalance = 'in'; else if (out > 2 * inn) byBalance = 'out';
    }
    const curGuess = (header.join(' ') + ' ' + (table.slice(0, hi).map((r) => r.join(' ')).join(' '))).match(/\b(CHF|EUR|USD|GBP)\b/);
    return {
      headerRow: best >= 2 ? hi : -1, header, width, date: date == null ? -1 : date, dateKind: date == null ? '' : FE.guessDateKind(col(date)),
      text: texts.length ? texts[0] : -1, text2: texts.length > 1 ? texts[1] : -1, amount: amount == null ? -1 : amount,
      debit: debit == null ? -1 : debit, credit: credit == null ? -1 : credit, currencyCol: currency == null ? -1 : currency,
      currency: curGuess ? curGuess[1] : '', dec, // '' when the file doesn't say: the page then offers the currency it shows everything in
      // 3. The signs alone: a minus usually marks money out, and a card statement lists purchases without one
      // (no minus at all, or only on the few refunds and payments).
      positiveIs: byContent || byBalance || (amount != null && amounts.length && (negs === 0 || (balance == null && negs * 2 < amounts.length)) ? 'out' : 'in'),
      account: '', rows: body.length,
    };
  };
  // Bank texts often start with what kind of booking it was ("Einkauf", "Belastung eBill", "Card payment") and a card
  // number. What is left is the merchant: used as the name, and for matching rules that look at how a text starts.
  const LEAD = /^(?:einkauf|kauf|zahlung|bezahlung|kartenzahlung|kartenkauf|karteneinkauf|belastung|gutschrift|lastschrift|dauerauftrag|verg(?:u|ü|ue)tung|(?:u|ü|ue)berweisung|e-?bill|twint(?:[- ]zahlung)?|pos|purchase|card payment|debit card payment|payment(?: to| from)?|sepa(?:[- ]lastschrift|[- ](?:u|ü|ue)berweisung)?|online[- ]?(?:einkauf|zahlung)|auftraggeber|zahlungsempf(?:a|ä|ae)nger|empf(?:a|ä|ae)nger|beg(?:u|ü|ue)nstigter)\b[\s:.,\-–]*/i;
  FE.cleanBankText = (s) => {
    let t = FE.tidy(s);
    for (let i = 0; i < 4; i++) { const n = t.replace(LEAD, ''); if (n === t || !n.trim()) break; t = n; }
    const m = /(?:card|karte|kartennummer|nr\.?|no\.?)\s*[x*•\d ]{4,}[,;:]?\s+(.+)$/i.exec(t);
    if (m && /[A-Za-zÀ-ÿ]{3}/.test(m[1])) t = m[1];
    return t.trim() || FE.tidy(s);
  };
  // one bank's layout, recognised again by its column names
  FE.headerSig = (header) => (header || []).map((c) => FE.plain(c)).join('|').replace(/^\|+|\|+$/g, '').slice(0, 500);
  FE.parseGeneric = (table, map) => {
    const out = [], issues = [];
    const account = (map.account || 'Bank').trim() || 'Bank';
    let bad = 0;
    for (let i = map.headerRow + 1; i < table.length; i++) {
      const r = table[i];
      if (!r || !r.some((c) => String(c).trim())) continue;
      const date = FE.parseDate(r[map.date], map.dateKind);
      let amt = null;
      if (map.amount >= 0) { const v = FE.parseAmount(r[map.amount], map.dec); amt = v == null ? null : map.positiveIs === 'in' ? -v : v; }
      else { const d = FE.parseAmount(r[map.debit], map.dec), c = FE.parseAmount(r[map.credit], map.dec); amt = d == null && c == null ? null : Math.abs(d || 0) - Math.abs(c || 0); }
      if (!date || amt == null) { bad++; if (bad <= 3) issues.push('Line ' + (i + 1) + ' has no readable date or amount, so it was skipped.'); continue; }
      const main = FE.tidy(map.text >= 0 ? r[map.text] : ''), extra = FE.tidy(map.text2 >= 0 ? r[map.text2] : '');
      const description = (main && extra && extra !== main ? main + ' · ' + extra : main || extra || 'No text').slice(0, 160);
      const cur = map.currencyCol >= 0 && /^[A-Za-z]{3}$/.test(String(r[map.currencyCol]).trim()) ? String(r[map.currencyCol]).trim().toUpperCase() : (map.currency || FE.BASE).toUpperCase();
      const twint = /\btwint\b/i.test(description);
      const who = FE.cleanBankText(main || extra);
      out.push({ account, fmt: 'csv', date, description, match: main && extra && extra !== main ? who + ' ' + extra : who, name: who, amount: FE.r2(amt), currency: cur, chfGiven: null, t: amt >= 0 ? 'pay-out' : (twint ? 'twint-in' : 'pay-in'), cp: '', fee: 0, note: '' });
    }
    if (bad > 3) issues.push((bad - 3) + ' more lines were skipped for the same reason.');
    return { account, format: 'csv', label: 'CSV with your column choices', rows: out, issues };
  };
  if (node) module.exports = FE;
})(typeof self !== 'undefined' ? self : this);
