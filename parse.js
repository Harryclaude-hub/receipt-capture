// Turns the text of an invoice or receipt into fields. Pure functions, no DOM, covered by tests/parse.test.js.

const MONTHS = { jan: 1, feb: 2, mar: 3, mär: 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12 };

const pad = (n) => String(n).padStart(2, '0');

/** "1.234,56", "1,234.56", "12,5", "1234" -> cents, or null. */
export function parseAmount(raw) {
  let s = String(raw).replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  const sep = Math.max(lastDot, lastComma);
  if (sep < 0) return Number(s) * 100;
  const decimals = s.length - sep - 1;
  if (decimals === 3 && (lastDot < 0 || lastComma < 0)) {
    // "1.234" or "1,234": a thousands separator, not decimals
    return Number(s.replace(/[.,]/g, '')) * 100;
  }
  const whole = s.slice(0, sep).replace(/[.,]/g, '');
  const frac = (s.slice(sep + 1) + '00').slice(0, 2);
  return Number(whole || '0') * 100 + Number(frac);
}

const AMOUNT = /(?:€|EUR|USD|\$|£)?\s*(\d{1,3}(?:[.,\s]\d{3})*[.,]\d{2}|\d+[.,]\d{2})\s*(?:€|EUR|USD|\$|£)?/g;

function amountsIn(line) {
  const out = [];
  for (const m of line.matchAll(AMOUNT)) {
    const cents = parseAmount(m[1].replace(/\s/g, ''));
    if (cents != null) out.push(cents);
  }
  return out;
}

export function parseDate(text) {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/.exec(text);
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = /\b(\d{1,2})\.?\s+([A-Za-zä]{3})[a-z]*\.?,?\s+(\d{4})\b/.exec(text);
  if (m && MONTHS[m[2].toLowerCase()]) return valid(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  return '';
}

function valid(y, mo, d) {
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return '';
  return `${y}-${pad(mo)}-${pad(d)}`;
}

const TOTAL_WORDS = /\b(grand\s+total|total\s+due|amount\s+due|balance\s+due|total|gesamtbetrag|gesamtsumme|gesamt|summe|zu\s+zahlen|endbetrag|brutto)\b/i;
const NET_WORDS = /\b(subtotal|sub-total|net|netto|zwischensumme)\b/i;
const VAT_WORDS = /\b(vat|mwst|ust|tax|steuer)\b/i;

export function parseInvoice(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const result = { vendor: '', number: '', date: '', net: null, vat: null, vatRate: null, total: null, currency: '' };

  result.vendor = lines.find((l) => /[A-Za-zÄÖÜäöü]{3,}/.test(l) && !/invoice|rechnung|receipt|beleg|date|datum/i.test(l) && l.length <= 60) || '';

  const num = /(?:invoice|rechnung|receipt|beleg)\s*(?:no\.?|nr\.?|number|#)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/]{2,})/i.exec(text);
  if (num) result.number = num[1];

  result.date = parseDate(text);

  if (/€|\bEUR\b/.test(text)) result.currency = 'EUR';
  else if (/\$|\bUSD\b/.test(text)) result.currency = 'USD';
  else if (/£|\bGBP\b/.test(text)) result.currency = 'GBP';

  for (const line of lines) {
    const found = amountsIn(line);
    if (!found.length) continue;
    const last = found[found.length - 1];
    if (VAT_WORDS.test(line) && !TOTAL_WORDS.test(line)) {
      result.vat = last;
      const rate = /(\d{1,2}(?:[.,]\d)?)\s*%/.exec(line);
      if (rate) result.vatRate = Number(rate[1].replace(',', '.'));
    } else if (NET_WORDS.test(line)) {
      result.net = last;
    } else if (TOTAL_WORDS.test(line)) {
      result.total = last;
    }
  }

  if (result.total == null) {
    const all = lines.flatMap(amountsIn);
    if (all.length) result.total = Math.max(...all);
  }
  if (result.net == null && result.total != null && result.vat != null) result.net = result.total - result.vat;
  if (result.vat == null && result.total != null && result.net != null) result.vat = result.total - result.net;
  return result;
}

export const formatCents = (c) => (c == null ? '' : (c / 100).toFixed(2));
