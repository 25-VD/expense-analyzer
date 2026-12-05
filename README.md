# Expense Analyzer

Turn the CSV exports from your bank and cards into a spending dashboard: totals per year and month, categories, merchants, money in, and every single payment. Everything runs in your browser. Your files are read on your device and are not uploaded.

**Open it: https://25-vd.github.io/expense-analyzer/**

The page starts with made-up example data. Add your own files to replace it.

## What it does

- **Reads CSV exports.** Yuh, Revolut (account statement and consolidated statement) and American Express (German export) are recognised as they are. For any other bank you pick the columns once: date, text, amount, currency. The choice is remembered for the next file with the same columns.
- **Skips what it already has.** Adding the same file again adds nothing, and a row that two exports of the same kind share is counted once.
- **Sorts payments into categories** with a built-in list of merchant names and words such as Apotheke, Restaurant or Tankstelle. The list is strongest for Switzerland and the rest of Europe.
- **Learns from you.** What it doesn't recognise waits under "Sort the rest". Pick a category for a merchant and it applies to all of that merchant's payments, also in files you add later. You can change single payments too.
- **Separates spending from everything else.** Transfers between your own accounts, savings, investments, salary and other money in are not spending. Refunds and money paid back to you reduce it.
- **Shows everything in CHF or EUR.** EUR and CHF use a built-in rate per month from January 2024 to November 2026. For other months and other currencies you can enter your own rates.
- **Saves a backup file** with your rows, rules, changes and settings. Load it like a bank file to get everything back, in this browser or on another device.

## Your data

- There is no server, no account and no tracking. The page loads nothing from other servers and sends nothing anywhere.
- Your data is kept in your browser's storage for this site's address. Other devices don't have it, and clearing the browser's data removes it, so save a backup file now and then.
- As with any web page, you rely on the copy you are served. To be independent of this site, download [`docs/index.html`](docs/index.html) and open it from your own disk, or put it on a web address of your own.

## One file

[`docs/index.html`](docs/index.html) is the whole app: page, styles, scripts and the chart library in a single file. It works from disk and on any static web host.

## Build

Only Node.js is needed.

```
node build.js
```

This writes `docs/index.html` from the files in `src/`, and `dist/artifact/` with the same scripts as separate files.

| File | What it holds |
| --- | --- |
| `src/index.html`, `src/style.css` | The page and its styles |
| `src/rules.js` | Built-in merchant names, keywords and the list of categories |
| `src/engine.js` | Reading CSV, the known bank formats, duplicates, exchange rates, sorting rows into categories |
| `src/generic.js` | Guessing and reading the columns of unknown CSV layouts |
| `src/runtime.js` | The data, saving it in the browser, and the small interface the charts are written against |
| `src/app.js`, `src/years.js`, `src/income.js`, `src/merchants.js` | The dashboard |
| `src/ui.js` | Adding files, column choices, "Sort the rest", settings and backup |
| `src/loader.js` | Start-up for the separate-files build only |
| `test/checks.js` | Checks for everything that works without a page, on made-up data |

The separate-files build is for running the app inside Claude as an artifact. Only there, a "Suggest categories" button can ask Claude to propose categories for unsorted merchants. The page in this repository has no such button and no AI.

## Limits

- CSV files only. PDF statements can't be read.
- Amounts are shown in CHF or EUR, not in other currencies.
- Two different CSV layouts of the same account that cover the same days can count payments twice. Revolut's two statement types are the exception: the second one only adds the days and currencies the first doesn't cover.
- Monthly averages count a first month that starts after the 7th, or a last month that ends before the 25th, as part of a month.
- Categories go by keywords. A name that is also a shop's name can land in that shop's category, for example a person called Zara. Change it once and it holds for all of that name's payments.

## Checks

```
node test/checks.js
```

Checks reading files, duplicates, categories, exchange rates and backups, on made-up data. The page itself (charts, tables, adding files) has no automated checks in this repository.

## Credits

Charts are drawn with [D3](https://d3js.org) 7.9.0 by Mike Bostock, used under the ISC licence. The licence text is in [`vendor/d3.LICENSE`](vendor/d3.LICENSE) and inside `docs/index.html`.
