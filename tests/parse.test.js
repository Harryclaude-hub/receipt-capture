import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, parseDate, parseInvoice } from '../parse.js';

test('amounts in German and English notation', () => {
  assert.equal(parseAmount('1.234,56'), 123456);
  assert.equal(parseAmount('1,234.56'), 123456);
  assert.equal(parseAmount('12,5'), 1250);
  assert.equal(parseAmount('€ 99,00'), 9900);
  assert.equal(parseAmount('1.234'), 123400);
  assert.equal(parseAmount('abc'), null);
});

test('dates in common formats, invalid ones rejected', () => {
  assert.equal(parseDate('Date: 2026-03-14'), '2026-03-14');
  assert.equal(parseDate('Datum 14.03.2026'), '2026-03-14');
  assert.equal(parseDate('3/9/2026'), '2026-09-03');
  assert.equal(parseDate('14 Mar 2026'), '2026-03-14');
  assert.equal(parseDate('31.02.2026'), '');
  assert.equal(parseDate('no date here'), '');
});

test('English invoice', () => {
  const r = parseInvoice(`Harbor Hardware Ltd
Invoice No: INV-2026-114
Date: 2026-03-14
Cable ties        12.50
Subtotal          100.00
VAT 20%            20.00
Total due         120.00 EUR`);
  assert.equal(r.vendor, 'Harbor Hardware Ltd');
  assert.equal(r.number, 'INV-2026-114');
  assert.equal(r.date, '2026-03-14');
  assert.equal(r.net, 10000);
  assert.equal(r.vat, 2000);
  assert.equal(r.vatRate, 20);
  assert.equal(r.total, 12000);
  assert.equal(r.currency, 'EUR');
});

test('German receipt with comma decimals', () => {
  const r = parseInvoice(`Bäckerei Sonnenschein
Beleg Nr. 4711
14.03.2026
Brot 3,40
Netto 6,36
MwSt 7% 0,44
Gesamtbetrag 6,80 €`);
  assert.equal(r.vendor, 'Bäckerei Sonnenschein');
  assert.equal(r.number, '4711');
  assert.equal(r.total, 680);
  assert.equal(r.vat, 44);
  assert.equal(r.vatRate, 7);
  assert.equal(r.net, 636);
});

test('missing total falls back to the largest amount, missing net is derived', () => {
  const r = parseInvoice(`Corner Cafe\nCoffee 3.50\nCake 4.20\n7.70`);
  assert.equal(r.total, 770);
  const s = parseInvoice(`Shop\nTotal 119.00\nVAT 19.00`);
  assert.equal(s.net, 10000);
});
