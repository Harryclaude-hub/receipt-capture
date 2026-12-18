import { parseInvoice, formatCents, parseAmount } from './parse.js';

const KEY = 'receipt-capture.rows.v1';
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

let rows = load();
let worker = null;

function load() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { status('Storage is full. Export, then clear some rows.'); } }

/* ---------- text recognition (runs locally, nothing is uploaded) ---------- */
async function getWorker() {
  if (worker) return worker;
  const mod = await import('./lib/tesseract/tesseract.esm.min.js');
  const createWorker = mod.createWorker ?? mod.default?.createWorker;
  const base = new URL('./lib/tesseract/', import.meta.url);
  worker = await createWorker('eng+deu', 1, {
    workerPath: new URL('worker.min.js', base).href,
    corePath: new URL('core', base).href,
    langPath: new URL('lang', base).href,
    gzip: true,
    workerBlobURL: true,
    logger: (m) => { if (m && typeof m.progress === 'number') status(`${m.status}: ${Math.round(m.progress * 100)}%`); },
  });
  return worker;
}

function prepare(img) {
  const scale = Math.min(2.5, Math.max(1, 1600 / Math.max(img.width, 1)));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.filter = 'grayscale(1) contrast(1.25)';
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function thumb(img) {
  const c = document.createElement('canvas'); const s = 68;
  c.width = s; c.height = s;
  const g = c.getContext('2d'); const k = Math.max(s / img.width, s / img.height);
  g.drawImage(img, (s - img.width * k) / 2, 0, img.width * k, img.height * k);
  return c.toDataURL('image/jpeg', 0.6);
}

async function toImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode(); return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

async function addImage(blob, name = 'image') {
  status(`Reading ${name} …`);
  try {
    const img = await toImage(blob);
    const w = await getWorker();
    const { data } = await w.recognize(prepare(img));
    const f = parseInvoice(data.text);
    rows.unshift({ id: crypto.randomUUID(), thumb: thumb(img), date: f.date, vendor: f.vendor, number: f.number,
      net: f.net, vat: f.vat, total: f.total, currency: f.currency || 'EUR', confidence: Math.round(data.confidence) });
    save(); render();
    status(`Done. Check the highlighted fields before exporting (confidence ${Math.round(data.confidence)}%).`);
  } catch (e) {
    status(`Could not read ${name}: ${e.message || e}`);
  }
}

async function addFiles(files) {
  for (const f of files) { if (f.type.startsWith('image/')) await addImage(f, f.name); }
}

/* ---------- table ---------- */
const money = (c) => (c == null ? '' : formatCents(c));
const fields = [['date', 'date'], ['vendor', 'text'], ['number', 'text'], ['net', 'money'], ['vat', 'money'], ['total', 'money'], ['currency', 'text']];

function render() {
  const body = $('rows');
  body.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    if (r.confidence < 70 || r.total == null || !r.date) tr.className = 'warn';
    const t0 = document.createElement('td');
    if (r.thumb) { const im = new Image(); im.src = r.thumb; im.alt = ''; t0.append(im); }
    tr.append(t0);
    for (const [k, kind] of fields) {
      const td = document.createElement('td'); const inp = document.createElement('input');
      inp.value = kind === 'money' ? money(r[k]) : (r[k] ?? '');
      if (kind === 'money') { inp.className = 'r'; inp.inputMode = 'decimal'; }
      if (k === 'date') inp.placeholder = 'YYYY-MM-DD';
      inp.setAttribute('aria-label', k);
      inp.addEventListener('change', () => {
        r[k] = kind === 'money' ? parseAmount(inp.value) : inp.value.trim();
        if (kind === 'money') inp.value = money(r[k]);
        save(); totals();
      });
      td.append(inp); tr.append(td);
    }
    const tdx = document.createElement('td'); const x = document.createElement('button');
    x.className = 'x'; x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Delete row');
    x.onclick = () => { rows = rows.filter((q) => q.id !== r.id); save(); render(); };
    tdx.append(x); tr.append(tdx); return tr;
  }));
  $('empty').hidden = rows.length > 0;
  $('count').textContent = rows.length ? `(${rows.length})` : '';
  totals();
}

function totals() {
  const sum = (k) => rows.reduce((a, r) => a + (r[k] || 0), 0);
  $('foot').innerHTML = rows.length
    ? `<tr><td></td><td></td><td></td><td>Sum</td><td class="r">${formatCents(sum('net'))}</td><td class="r">${formatCents(sum('vat'))}</td><td class="r">${formatCents(sum('total'))}</td><td></td><td></td></tr>` : '';
}

/* ---------- export ---------- */
const HEAD = ['Date', 'Vendor', 'Number', 'Net', 'VAT', 'Total', 'Currency'];
const lineOf = (r) => [r.date, r.vendor, r.number, formatCents(r.net), formatCents(r.vat), formatCents(r.total), r.currency];

function download(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

$('csv').onclick = () => {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = [HEAD, ...rows.map(lineOf)].map((l) => l.map(esc).join(';')).join('\r\n');
  download('receipts.csv', new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }));
};

$('xlsx').onclick = async () => {
  if (!window.ExcelJS) return status('The Excel library did not load.');
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Receipts');
  ws.addRow(HEAD).font = { bold: true };
  for (const r of rows) ws.addRow([r.date, r.vendor, r.number, r.net == null ? null : r.net / 100, r.vat == null ? null : r.vat / 100, r.total == null ? null : r.total / 100, r.currency]);
  ws.columns = [{ width: 12 }, { width: 28 }, { width: 18 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 9 }];
  for (const c of [4, 5, 6]) ws.getColumn(c).numFmt = '#,##0.00';
  const buf = await wb.xlsx.writeBuffer();
  download('receipts.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
};

$('clear').onclick = () => { if (rows.length && confirm('Remove all rows from this browser?')) { rows = []; save(); render(); } };

/* ---------- input: files, drop, paste, screen capture, sample ---------- */
$('file').onchange = (e) => { addFiles([...e.target.files]); e.target.value = ''; };
const drop = $('drop');
['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files]));
document.addEventListener('paste', (e) => addFiles([...(e.clipboardData?.files || [])]));

$('grab').onclick = async () => {
  if (!navigator.mediaDevices?.getDisplayMedia) return status('Screen capture is not available in this browser. Paste a screenshot instead.');
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    const v = document.createElement('video'); v.srcObject = stream; v.muted = true; await v.play();
    await new Promise((r) => setTimeout(r, 300));
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0); stream.getTracks().forEach((t) => t.stop());
    c.toBlob((b) => b && addImage(b, 'screen capture'), 'image/png');
  } catch (e) { status(e && e.name === 'NotAllowedError' ? 'Capture cancelled.' : `Capture failed: ${e.message || e}`); }
};

function sampleCanvas() {
  const c = document.createElement('canvas'); c.width = 900; c.height = 1100;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#111';
  const L = (t, y, x = 60, s = 34, b = false) => { g.font = `${b ? 'bold ' : ''}${s}px Arial`; g.fillText(t, x, y); };
  L('Harbor Hardware Ltd', 100, 60, 46, true);
  L('12 Dock Street, Portsmouth', 150, 60, 28);
  L('Invoice No: INV-2026-114', 250); L('Date: 2026-03-14', 300);
  L('Cable ties (x50)', 420); L('12.50', 420, 700);
  L('Steel shelf bracket', 480); L('87.50', 480, 700);
  L('Subtotal', 640); L('100.00', 640, 700);
  L('VAT 20%', 700); L('20.00', 700, 700);
  L('Total due', 800, 60, 40, true); L('120.00 EUR', 800, 600, 40, true);
  return c;
}
$('sample').onclick = () => sampleCanvas().toBlob((b) => addImage(b, 'sample invoice'), 'image/png');

render();
