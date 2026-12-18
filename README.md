# Receipt Capture

Screenshot an invoice, get a bookkeeping row. Drop, paste or capture an image of a receipt or invoice and the page reads the vendor, date, invoice number, net, VAT and total. Fix what it got wrong, then export CSV or Excel for your accounting software.

Text recognition runs in the browser (Tesseract, English and German). Nothing is uploaded and there is no server.

## Try it

Open the page and press "Try a sample". Or paste a screenshot with Ctrl+V. Rows that look doubtful (low confidence, missing date or total) are highlighted. Rows are kept in this browser's local storage.

## Run it locally

```
python -m http.server 8000
```

Open http://localhost:8000/. Tests need Node 18 or newer:

```
npm test
```

## How it works

| File | What |
|---|---|
| `app.js` | Input (files, drop, paste, screen capture), recognition, editable table, export |
| `parse.js` | Turns recognised text into fields: amounts in `1.234,56` and `1,234.56`, several date formats, VAT lines, fallbacks |
| `tests/parse.test.js` | Parser tests for English and German receipts |
| `lib/` | Tesseract.js with English and German models, ExcelJS (see `THIRD-PARTY.md`) |

Recognition quality depends on the image. Screenshots and clean scans work best. Always check the highlighted rows before exporting.

Built by Karam. MIT licensed.
