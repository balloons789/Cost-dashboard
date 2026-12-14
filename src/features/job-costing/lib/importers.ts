// Saves parsed ExakTime and Sherwin-Williams data to Supabase.
import { supabase } from './db';
import { parseExakTime, type TimeRow } from './exaktime';
import { parseSherwinPages, type Receipt } from './sherwin';
import { pdfToPages } from './pdfText';

async function sha256(file: File): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function importRow(source: 'exaktime' | 'sherwin', file: File, rowCount: number): Promise<string> {
  const file_hash = await sha256(file);
  const existing = await supabase.from('jc_imports').select('id').eq('file_hash', file_hash).maybeSingle();
  if (existing.data) return existing.data.id as string;   // same file again: rows upsert, nothing doubles
  const { data, error } = await supabase.from('jc_imports')
    .insert({ source, filename: file.name, file_hash, row_count: rowCount }).select('id').single();
  if (error) throw error;
  return data.id as string;
}

function chunks<T>(a: T[], n = 500): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}

// ---------------------------------------------------------------- ExakTime
export interface TimePreview { file: File; rows: TimeRow[]; hours: number; otHours: number; dates: [string, string] }

export async function previewExakTime(file: File): Promise<TimePreview> {
  const rows = parseExakTime(await file.text());
  const dates = rows.map((r) => r.work_date).sort();
  const hours = rows.reduce((s, r) => s + r.hours, 0);
  const otHours = rows.filter((r) => r.hours_type !== 'Regular').reduce((s, r) => s + r.hours, 0);
  return { file, rows, hours, otHours, dates: [dates[0], dates[dates.length - 1]] };
}

export async function saveExakTime(p: TimePreview): Promise<void> {
  const import_id = await importRow('exaktime', p.file, p.rows.length);
  for (const part of chunks(p.rows)) {
    const { error } = await supabase.from('jc_time_entries')
      .upsert(part.map((r) => ({ ...r, import_id })), { onConflict: 'work_date,employee_raw,location_raw,hours_type' });
    if (error) throw error;
  }
  const { error } = await supabase.rpc('jc_resolve');
  if (error) throw error;
}

// ---------------------------------------------------------------- Sherwin-Williams
export interface ReceiptPreview { files: File[]; receipts: Receipt[]; problems: string[]; amount: number }

export async function previewSherwin(files: File[]): Promise<ReceiptPreview> {
  const receipts: Receipt[] = []; const problems: string[] = [];
  for (const f of files) {
    const r = parseSherwinPages(await pdfToPages(f));
    if (!r.receipts.length) problems.push(`${f.name}: no Sherwin-Williams receipts found`);
    receipts.push(...r.receipts);
    problems.push(...r.problems.map((p) => `${f.name}: ${p}`));
  }
  const amount = receipts.reduce((s, r) => s + r.lines.reduce((t, l) => t + l.amount, 0), 0);
  return { files, receipts, problems, amount };
}

export async function saveSherwin(p: ReceiptPreview): Promise<void> {
  const import_id = await importRow('sherwin', p.files[0], p.receipts.length);
  const heads = p.receipts.map(({ lines: _l, ...h }) => ({ ...h, import_id }));
  for (const part of chunks(heads)) {
    // job_id is left out on purpose so a job you assigned by hand is kept on re-import
    const { error } = await supabase.from('jc_receipts').upsert(part, { onConflict: 'invoice_no' });
    if (error) throw error;
  }
  const nos = p.receipts.map((r) => r.invoice_no);
  for (const part of chunks(nos, 200)) {
    const { error } = await supabase.from('jc_receipt_lines').delete().in('invoice_no', part);
    if (error) throw error;
  }
  const lines = p.receipts.flatMap((r) => r.lines.map((l) => ({ ...l, invoice_no: r.invoice_no })));
  for (const part of chunks(lines)) {
    const { error } = await supabase.from('jc_receipt_lines').insert(part);
    if (error) throw error;
  }
  const { error } = await supabase.rpc('jc_resolve');
  if (error) throw error;
}
