// Reads Sherwin-Williams invoice PDFs (monthly statements or single receipts).
// Input is the positioned text of each page (from pdf.js in the browser, see pdfText.ts),
// so the parser itself has no PDF dependency and can be tested on its own.

import { categorize } from './categories';

export interface TextItem { str: string; x: number; y: number }   // y grows downward
export type PageText = TextItem[];

export interface ReceiptLine {
  line_no: number;
  sku: string;
  description: string;
  category: string;
  qty: number;
  unit_price: number;
  amount: number;        // value after any discount
}
export interface Receipt {
  invoice_no: string;
  store: string;
  receipt_date: string;  // YYYY-MM-DD
  receipt_time: string | null; // HH:MM (24h)
  po_raw: string;
  is_correction: boolean;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  lines: ReceiptLine[];
}
export interface ParseResult {
  receipts: Receipt[];
  problems: string[];    // receipts whose lines don't add up to the printed subtotal, or pages skipped
}

interface Line { y: number; items: TextItem[]; text: string }

const money = (s: string) => Number(s.replace(/[$,]/g, ''));
const r2 = (n: number) => Math.round(n * 100) / 100;

function toLines(page: PageText): Line[] {
  const items = page.filter((i) => i.str.trim() !== '').sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: Line[] = [];
  for (const it of items) {
    const last = lines[lines.length - 1];
    if (last && it.y - last.y <= 3) last.items.push(it);
    else lines.push({ y: it.y, items: [it], text: '' });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    l.text = l.items.map((i) => i.str.trim()).join(' ').replace(/\s+/g, ' ').trim();
  }
  return lines;
}

const textFrom = (l: Line, fromX: number, toX = Infinity) =>
  l.items.filter((i) => i.x >= fromX && i.x < toX).map((i) => i.str.trim()).join(' ').replace(/\s+/g, ' ').trim();

function isoDate(mdY: string) {
  const [m, d, y] = mdY.split('/');
  return `${y}-${m}-${d}`;
}
function time24(t: string) {
  const m = /(\d{1,2}):(\d{2})\s*([AP]M)/.exec(t);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3] === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

const TAIL = /(-?\d+)\s+(-?[\d,]+\.\d\d)\*?\s+(-?[\d,]+\.\d\d)[A-Z]?$/;

export function parseSherwinPages(pages: PageText[]): ParseResult {
  const byNo = new Map<string, Receipt>();
  const problems: string[] = [];

  pages.forEach((page, pi) => {
    const lines = toLines(page);
    const all = lines.map((l) => l.text).join('\n');
    const noM = /No\.\s*(\d{8,})/.exec(all) ?? /(?:^|\s)_(\d{8,})(?:\s|$)/m.exec(all);
    if (!noM) return; // cover page, statement summary, blank page
    const no = noM[1];

    const dateM = /DATE:\s*(\d\d\/\d\d\/\d{4})/.exec(all);
    if (!dateM) { problems.push(`Page ${pi + 1}: invoice ${no} has no date, skipped`); return; }
    const timeM = /TIME:\s*(\d{1,2}:\d{2}\s*[AP]M)/.exec(all);
    const storeM = /Store (\d+)/.exec(all);
    const poLine = lines.find((l) => l.items.some((i) => i.str.startsWith('PO#')));
    let po = '';
    if (poLine) {
      const x = poLine.items.find((i) => i.str.startsWith('PO#'))!.x;
      po = textFrom(poLine, x - 0.5).replace(/^PO#\s*/, '').trim();
    }

    // Item table
    const hIdx = lines.findIndex((l) => /SALES NUMBER/.test(l.text) && /DESCRIPTION/.test(l.text));
    const items: ReceiptLine[] = [];
    if (hIdx >= 0) {
      const h = lines[hIdx];
      const xOf = (w: string) => h.items.find((i) => i.str.includes(w))?.x ?? NaN;
      const descX = xOf('DESCRIPTION');
      for (const l of lines.slice(hIdx + 1)) {
        if (l.text === '.' || /Thank You/.test(l.text)) break;   // correction slips have a FROM and a TO section, so keep going past SUBTOTAL
        if (/SUBTOTAL BEFORE TAX|CHANGED (FROM|TO)/.test(l.text)) continue;
        if (/DISCOUNT/.test(l.text)) {
          const d = /(-?[\d,]+\.\d\d)$/.exec(l.text);
          if (items.length && d) {
            const last = items[items.length - 1];
            last.amount = r2(last.amount + money(d[1]));
          }
          continue;
        }
        const t = TAIL.exec(l.text);
        if (!t || l.items[0].x >= descX - 2) continue;   // notes, LIST price lines, etc.
        const sku = l.items[0].str.trim().split(/\s+/)[0];
        const description = textFrom(l, descX - 2).replace(TAIL, '').trim();
        let qty = Number(t[1]);
        const amount = money(t[3]);
        items.push({
          line_no: 0, sku, description, category: categorize(description),
          qty, unit_price: money(t[2]), amount,
        });
      }
    }

    const subs = [...all.matchAll(/SUBTOTAL BEFORE TAX\s+(-?[\d,]+\.\d\d)/g)].map((m) => money(m[1]));
    const subtotal = subs.length ? r2(subs.reduce((a, b) => a + b, 0)) : null;   // correction slips: FROM + TO
    const tax = /SALES TAX:\S*\s+(-?[\d,]+\.\d\d)/.exec(all);
    const tot = /(?:^|\s)TOTAL\s+\$?(-?[\d,]+\.\d\d)/m.exec(all);

    const prev = byNo.get(no);
    if (prev) {                     // continuation page of a multi-page receipt
      prev.lines.push(...items);
      if (subtotal != null && prev.subtotal == null) prev.subtotal = subtotal;
      if (tax && !prev.tax) prev.tax = money(tax[1]);
      if (tot && prev.total == null) prev.total = money(tot[1]);
      return;
    }
    byNo.set(no, {
      invoice_no: no,
      store: storeM?.[1] ?? '',
      receipt_date: isoDate(dateM[1]),
      receipt_time: timeM ? time24(timeM[1]) : null,
      po_raw: po,
      is_correction: /CHANGED FROM/.test(all),
      subtotal,
      tax: tax ? money(tax[1]) : 0,
      total: tot ? money(tot[1]) : null,
      lines: items,
    });
  });

  const receipts = [...byNo.values()];
  for (const r of receipts) {
    r.lines.forEach((l, i) => {
      l.line_no = i + 1;
      if (l.amount < 0 && l.qty > 0) l.qty = -l.qty;   // returns
    });
    const sum = r2(r.lines.reduce((s, l) => s + l.amount, 0));
    if (!r.is_correction && (r.subtotal == null || Math.abs(sum - r.subtotal) > 0.011))
      problems.push(`Invoice ${r.invoice_no} (${r.receipt_date}): lines add to ${sum.toFixed(2)}, receipt says ${r.subtotal ?? 'no subtotal'}`);
  }
  return { receipts, problems };
}
