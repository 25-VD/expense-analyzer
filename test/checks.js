// Checks for the parts without a page: reading files, duplicates, categories, exchange rates, backups.
// Made-up data only. Run with: node test/checks.js
const FE = require('../src/engine.js');
require('../src/generic.js');

let failed = 0, count = 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const check = (name, got, want) => { count++; if (!same(got, want)) { failed++; console.log('FAIL ' + name + '\n     got  ' + JSON.stringify(got) + '\n     want ' + JSON.stringify(want)); } };
const cat = (text) => { const r = FE.matchRule(text); return r ? r.c + ' / ' + r.s : ''; };
const table = (text) => FE.parseCsv(text, FE.sniffDelim(text));
const build = (rows, settings) => { const s = FE.blank(); Object.assign(s.settings, settings || {}); s.rows = FE.stamp(rows); return FE.build(s); };
const brief = (r) => [r.kind, r.category || r.flow, r.chf];

// ---------- CSV ----------
check('quotes, separators inside quotes, doubled quotes', FE.parseCsv('a;"b;c";"d ""e"""\r\n1;2;3\n', ';'), [['a', 'b;c', 'd "e"'], ['1', '2', '3']]);
check('separator: semicolon', FE.sniffDelim('Datum;Text;Betrag\n01.01.2026;Coop, Bern;-1,50\n'), ';');
check('separator: tab', FE.sniffDelim('Date\tText\tAmount\n2026-01-01\tCoop\t-1.50\n'), '\t');
check('UTF-16 file with a byte-order mark', FE.decode(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Zürich', 'utf16le')])), 'Zürich');
check('Windows-1252 file', FE.decode(Buffer.from([0x5a, 0xfc, 0x72, 0x69, 0x63, 0x68])), 'Zürich');

// ---------- Revolut: account statement ----------
const REV_HEAD = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n';
const rev = FE.read(REV_HEAD +
  'Card Payment,Current,2026-11-03 10:00:00,2026-11-04 10:00:00,Migros,-12.00,0.00,CHF,COMPLETED,88.00\n' +
  'Card Payment,Current,2026-11-05 10:00:00,2026-11-05 10:00:00,Hotel Alpina,-100.00,1.50,EUR,COMPLETED,0.00\n' +
  'Card Payment,Current,2026-11-06 10:00:00,,Kiosk,-5.00,0.00,CHF,REVERTED,83.00\n' +
  'Cashback,Current,2026-11-07 10:00:00,2026-11-07 10:00:00,Cashback,2.00,0.00,CHF,COMPLETED,90.00\n' +
  'CARD_CREDIT,Current,2026-11-08 10:00:00,2026-11-08 10:00:00,Zalando,30.00,0.00,CHF,COMPLETED,120.00\n' +
  'Card Chargeback,Current,2026-11-09 10:00:00,2026-11-09 10:00:00,Zalando,20.00,0.00,CHF,COMPLETED,140.00\n' +
  'ATM,Current,2026-11-10 10:00:00,2026-11-10 10:00:00,Cash at Zurich HB,-50.00,0.00,CHF,COMPLETED,90.00\n' +
  'card payment,Current,2026-02-31 10:00:00,,No such day,-1.00,0.00,CHF,COMPLETED,0\n');
check('Revolut statement recognised', [rev.format, rev.rows.length, rev.issues.length], ['revolut', 8, 1]);
const revRows = build(rev.rows);
const of = (rows, text) => rows.filter((r) => r.description === text).map(brief);
check('card payment', of(revRows, 'Migros'), [['spend', 'Groceries', 12]]);
check('the fee is a row of its own', of(revRows, 'Revolut fee: Hotel Alpina').map((x) => x.slice(0, 2)), [['spend', 'Fees & taxes']]);
check('a reverted payment counts nowhere', of(revRows, 'Kiosk'), [['ignored', '', 5]]);
check('cashback is money back, not a cash withdrawal', of(revRows, 'Cashback'), [['spend', 'Paid back to you', -2]]);
check('card credit and chargeback come off the shop\'s category', of(revRows, 'Zalando'), [['spend', 'Shopping', -30], ['spend', 'Shopping', -20]]);
check('cash from a machine', of(revRows, 'Cash at Zurich HB'), [['spend', 'Other', 50]]);

// ---------- Revolut: consolidated statement, and the two kinds together ----------
const CONS = ['Current Accounts Transaction Statements', 'Personal Account (CHF)', 'Date,Description,Category,Money in/out,Fees,Balance',
  '"Nov 3, 2026",Migros,Merchant,-12.00 CHF,0.00 CHF,88.00 CHF', '"Nov 5, 2026",Transfer to Kim Example,Others,-50.00 CHF,0.00 CHF,38.00 CHF',
  '"Nov 10, 2026",Coop,Merchant,-8.00 CHF,0.00 CHF,30.00 CHF', 'Total,,,-70.00 CHF,0.00 CHF,',
  'Personal Account (EUR)', 'Date,Description,Category,Money in/out,Fees,Balance', '"Nov 4, 2026",Trattoria Roma,Merchant,-€20.00,€0.00,€80.00', 'Total,,,-€20.00,€0.00,',
  'Joint Account (EUR)', 'Date,Description,Category,Money in/out,Fees,Balance', '"Nov 5, 2026",Not mine alone,Merchant,-€9.00,€0.00,€1.00', 'Total,,,,,'].join('\n');
const cons = FE.read(CONS);
check('consolidated statement: personal accounts only', [cons.format, cons.rows.map((r) => r.description + ' ' + r.amount + ' ' + r.currency), cons.issues.length],
  ['revolut-c', ['Migros 12 CHF', 'Transfer to Kim Example 50 CHF', 'Coop 8 CHF', 'Trattoria Roma 20 EUR'], 1]);
// the account statement of the CHF account alone: the same three payments, one worded differently, one dated a day earlier
const CHF_ONLY = REV_HEAD +
  'Card Payment,Current,2026-11-03 10:00:00,2026-11-04 10:00:00,Migros,-12.00,0.00,CHF,COMPLETED,88.00\n' +
  'Transfer,Current,2026-11-05 10:00:00,2026-11-05 10:00:00,To Kim Example,-50.00,0.00,CHF,COMPLETED,38.00\n' +
  'Card Payment,Current,2026-11-09 10:00:00,2026-11-10 10:00:00,Coop,-8.00,0.00,CHF,COMPLETED,30.00\n';
const add = (have, parsed, file) => { const m = FE.merge(have, FE.stamp(parsed.rows)); m.added.forEach((p) => { p.file = file; }); return { rows: have.concat(m.added), m }; };
let a = add([], FE.read(CHF_ONLY), 'f1');
let b = add(a.rows, FE.read(CONS), 'f2');
check('CHF export first, then the statement: only the EUR row is new', [b.m.added.map((r) => r.description), b.m.same, b.m.covered], [['Trattoria Roma'], 1, 2]);
a = add([], FE.read(CONS), 'f1');
b = add(a.rows, FE.read(CHF_ONLY), 'f2');
check('the other way round: nothing new', [b.m.added.length, b.m.same, b.m.covered], [0, 1, 2]);
b = add(a.rows, FE.read(CONS), 'f3');
check('the same file twice adds nothing', [b.m.added.length, b.m.same], [0, 4]);

// ---------- Yuh and American Express ----------
const yuh = FE.read('DATE;ACTIVITY TYPE;ACTIVITY NAME;DEBIT;DEBIT CURRENCY;CREDIT;CREDIT CURRENCY;CARD NUMBER;LOCALITY;RECIPIENT;SENDER;FEES/COMMISSION;BUY/SELL;QUANTITY;ASSET;PRICE PER UNIT\n' +
  '03/11/2026;CARD_TRANSACTION_OUT;Coop;-25.90;CHF;;;1234;Bern;;;;;;;\n' +
  '04/11/2026;PAYMENT_TRANSACTION_IN;Payment from Example AG;;;6000.00;CHF;;;;Salary Example AG;;;;;\n' +
  '05/11/2026;CASH_TRANSACTION_OTHER;Interest;;;1.20;CHF;;;;;;;;;\n' +
  '06/11/2026;CASH_TRANSACTION_OTHER;Correction;-0.40;CHF;;;;;;;;;;;\n' +
  '07/11/2026;PAYMENT_TRANSACTION_OUT;Transfer;-500.00;CHF;;;;;Sam Sample;;;;;;\n');
check('Yuh export recognised', [yuh.format, yuh.rows.map((r) => r.amount)], ['yuh', [25.9, -6000, -1.2, 0.4, 500]]);
check('Yuh rows', build(yuh.rows, { names: ['Sam Sample'] }).map(brief),
  [['spend', 'Groceries', 25.9], ['income', 'Salary', -6000], ['income', 'Interest', -1.2], ['income', 'Interest', 0.4], ['internal', 'Own accounts & savings goals', 500]]);
const amex = FE.read('Datum,Beschreibung,Betrag\n03/11/2026,"HOTEL ALPINA           DAVOS","1.234,50"\n04/11/2026,ZAHLUNG ERHALTEN. BESTEN DANK,"-500,00"\n');
check('American Express export', [amex.format, amex.rows.map((r) => [r.amount, r.currency, r.t])], ['amex', [[1234.5, 'EUR', 'card'], [-500, 'EUR', 'refund']]]);

// ---------- your own name ----------
const own = (names) => FE.context({ settings: { names, employers: [] }, rows: [] }).isOwn;
check('a name is matched as whole words, in any order', ['Anna Muster', 'MUSTER ANNA', 'Hannah Musterfrau', 'Savannah Bar'].map(own(['Anna Muster'])), [true, true, false, false]);
check('umlauts written out or left out', ['JUERG MUELLER', 'Jurg Muller', 'Müller, Jürg', 'Drogerie Mueller Juergensen'].map(own(['Jürg Müller'])), [true, true, true, false]);
check('ß and ss', ['HANS WEISS', 'Hans Weiß', 'Hans Weissmann'].map(own(['Hans Weiß'])), [true, true, false]);

// ---------- another bank's layout ----------
const guess = (text) => { const m = FE.guessMapping(table(text)); return [m.headerRow, m.date, m.dateKind, m.amount, m.debit, m.credit, m.dec, m.positiveIs, m.currency]; };
check('a value date is not the amount', guess('Booking date;Value date;Description;Amount;Balance\n03.11.2026;04.11.2026;Migros Zurich;-45.20;1200.00\n05.11.2026;05.11.2026;Salary ACME AG;6000.00;7200.00\n06.11.2026;07.11.2026;SBB Ticket;-12.00;7188.00\n'),
  [0, 0, 'dmy', 3, -1, -1, '.', 'in', '']);
check('"Wert" as the value date', guess('Datum;Wert;Buchungstext;Betrag;Saldo\n03.11.2026;04.11.2026;Migros Zurich;-45.20;1200.00\n05.11.2026;05.11.2026;Lohn ACME AG;6000.00;7200.00\n').slice(0, 4), [0, 0, 'dmy', 3]);
check('dots in dates don\'t make the decimal mark a dot', guess('Buchungstag;Valuta;Verwendungszweck;Betrag\n03.11.26;04.11.26;REWE Markt;-45,20\n05.11.26;05.11.26;Gehalt;2.000,00\n'), [0, 0, 'dmy', 3, -1, -1, ',', 'in', '']);
check('no column names: a reference number is not the amount', guess('03/11/2026;000123456789;Mercadona Madrid;-45,20\n05/11/2026;000123456790;Nomina ACME;2.000,00\n06/11/2026;000123456791;Renfe;-12,00\n').slice(3, 4), [3]);
check('two columns for money out and in', guess('Datum;Buchungstext;Belastung CHF;Gutschrift CHF;Saldo CHF\n03.11.2026;Migros;45.30;;100.00\n04.11.2026;Lohn;;6200.00;6300.00\n').slice(3, 6), [-1, 2, 3]);
check('card statement with a refund: positive is money out', guess('Date,Merchant,Amount\n01/11/2026,Coop,25.90\n02/11/2026,Hotel Alpina,180.00\n03/11/2026,Zalando,-49.90\n04/11/2026,SBB,12.00\n')[7], 'out');
check('account with only money in: positive is money in', guess('Date,Text,Amount,Balance\n2026-10-25,Salary ACME AG,6000.00,6000\n2026-11-25,Salary ACME AG,6000.00,12000\n')[7], 'in');
check('unknown names, positive is money out by the balance', guess('Date,Text,Amount,Balance\n2026-11-03,Abc,5.00,995.00\n2026-11-04,Def,20.00,975.00\n2026-11-05,Ghi,-10.00,985.00\n')[7], 'out');
check('currency named above the header', guess('Konto CH00 EUR\n\nDatum;Text;Betrag\n03.11.2026;Coop;-1,00\n')[8], 'EUR');
check('amounts', ['-45.20', '45.20-', '(45.20)', '−45.20', "1'234.50", 'CHF 12.00', ''].map((x) => FE.parseAmount(x, '.')).concat([FE.parseAmount('1.234,50', ',')]), [-45.2, -45.2, -45.2, -45.2, 1234.5, 12, null, 1234.5]);
check('dates', [FE.parseDate('31.03.2026', 'dmy'), FE.parseDate('3/31/26', 'mdy'), FE.parseDate('2026-03-31T10:00', 'ymd'), FE.parseDate('20260331', 'ymd8'), FE.parseDate('31. März 2026', 'words'), FE.parseDate('31.02.2026', 'dmy')],
  ['2026-03-31', '2026-03-31', '2026-03-31', '2026-03-31', '2026-03-31', '']);
const zkb = table('Kontoauszug\nBuchungsdatum;Buchungstext;Zahlungszweck;Belastung;Gutschrift;Saldo\n26.11.2026;Einkauf Migros Zürich Karte 1234;;45.20;;7154.80\n25.11.2026;Gutschrift Lohn ACME AG;Lohn November;;6500.00;7200.00\n');
const zm = Object.assign(FE.guessMapping(zkb), { account: 'Bank' });
check('rows of an unknown layout', build(FE.parseGeneric(zkb, zm).rows).map((r) => [r.date, r.kind, r.category || r.flow, r.merchant, r.chf]),
  [['2026-11-25', 'income', 'Salary', 'Lohn ACME AG', -6500], ['2026-11-26', 'spend', 'Groceries', 'Migros', 45.2]]);

// ---------- categories ----------
const want = {
  'COOP-1234 ZURICH': 'Groceries / Supermarkets', 'REWE MARKT': 'Groceries / Supermarkets', 'BIO MARKT': 'Groceries / Supermarkets',
  'HOTEL AM MARKT': 'Travel / Accommodation', 'RESTAURANT ZUM MARKT': 'Eating & drinking out / Restaurants', 'MARKT APOTHEKE': 'Health & insurance / Pharmacy',
  'PARKHOTEL': 'Travel / Accommodation', 'HOTEL SPORT': 'Travel / Accommodation', 'BAR SPORT': 'Eating & drinking out / Bars & nightlife', 'ALPIN SPORTS': 'Sports & fitness / Sports gear',
  'NOVOTEL MUENCHEN MESSE': 'Travel / Accommodation', 'MESSE BASEL': 'Leisure & events / Concerts & events', 'PARKHAUS MESSE': 'Car / Parking',
  'GLOBUS TS': 'Car / Fuel', 'GULF AIR': 'Travel / Flights', 'UBER *TRIP': 'Public transport & rides / Taxi & ride-hailing', 'Rechnung über 120 EUR': '',
  'MIGROS ZURICH': 'Groceries / Supermarkets', 'MIGROS BANK AG': '', 'MIGROS FITNESSPARK': 'Sports & fitness / Gym, pool & courts', 'COOP MOBILE': 'Phone & subscriptions / Mobile & internet',
  'SPAR EXPRESS': 'Groceries / Supermarkets', 'SPAR- UND LEIHKASSE': '', 'NETTO MARKEN-DISCOUNT': 'Groceries / Supermarkets', 'Rechnung 30 Tage netto': '',
  'HOFER DANKT 0312': 'Groceries / Supermarkets', 'Peter Hofer': '', 'GLS PAKETSHOP': 'Fees & taxes / Customs & postage', 'GLS BANK': '',
  'Helvetia Versicherungen': 'Health & insurance / Other insurance', 'Hotel Helvetia': 'Travel / Accommodation', 'Restaurant Concordia': 'Eating & drinking out / Restaurants',
  'BOOTS 1234 LONDON': 'Health & insurance / Pharmacy', 'COWBOY BOOTS STORE': '', 'DR. MED. WEBER': 'Health & insurance / Doctors & dental', 'DR MARTENS': '',
  'IRISH FERRIES': 'Leisure & events / Sights & excursions', 'NETFLIX.COM': 'Phone & subscriptions / Streaming', 'SBB CFF FFS': 'Public transport & rides / Public transport',
};
Object.keys(want).forEach((name) => check('category of ' + name, cat(name), want[name]));
const taxonomy = new Set(FE.taxonomy().flatMap((t) => t.subs.map((s) => t.category + ' / ' + s)));
check('every rule names a category from the list', require('../src/rules.js').RULES.filter((r) => !taxonomy.has(r[2] + ' / ' + r[3])).map((r) => r[2] + ' / ' + r[3]), []);
check('no rule needs a look-behind (older Safari)', require('../src/rules.js').RULES.filter((r) => /\(\?<[=!]/.test(r[0])).length, 0);

// ---------- exchange rates ----------
const rate = (cur, month, settings) => { const r = FE.rate(cur, month, settings); return r ? [Number(r.rate.toFixed(4)), !!r.assumed] : null; };
check('EUR in CHF, from the table', rate('EUR', '2025-06', {}), [0.938, false]);
check('CHF in EUR', rate('CHF', '2025-06', { base: 'EUR' }), [1.0661, false]);
check('a month outside the table: nearest month, marked', rate('EUR', '2019-01', {}), [0.9368, true]);
check('your own rate for another currency', rate('GEL', '2026-01', { rates: { GEL: 0.3 } }), [0.3, false]);
check('no rate at all', rate('GEL', '2026-01', {}), null);

// ---------- months ----------
const cov = FE.coverage([{ kind: 'spend', date: '2026-01-20' }, { kind: 'spend', date: '2026-03-10' }]);
check('part months at both ends', ['2026-01', '2026-02', '2026-03'].map((m) => Number(cov.weight(m).toFixed(3))), [0.387, 1, 0.323]);

// ---------- backup ----------
const state = FE.blank(); state.rows = FE.stamp(FE.demo()); state.settings.names = ['Sam Sample'];
state.rows[0].currency = 'USDT'; // not a currency code: dropped, not cut to USD
const back = FE.cleanState(JSON.parse(JSON.stringify(state)));
check('a backup comes back whole', [back.rows.length, back.settings.names, back.rows[5].id === state.rows[6].id], [state.rows.length - 1, ['Sam Sample'], true]);
let msg = ''; try { FE.cleanState({ hello: 1 }); } catch (e) { msg = e.message; }
check('other JSON is refused', msg, 'This file isn’t an Expense Analyzer backup.');
const demo = FE.build({ rows: FE.demo(), settings: {} });
check('the example data sorts itself', [demo.length > 500, demo.filter((r) => r.kind === 'spend' && r.subcategory === 'Unclassified').length < demo.length * 0.1], [true, true]);

console.log(failed ? failed + ' of ' + count + ' checks FAILED' : count + ' checks passed');
process.exit(failed ? 1 : 0);
