import { useState } from 'react';
import { previewExakTime, saveExakTime, previewSherwin, saveSherwin, type TimePreview, type ReceiptPreview } from '../lib/importers';
import { s, usd, hrs, ErrorNote } from './ui';

export function ImportTab({ onDone }: { onDone: () => void }) {
  const [time, setTime] = useState<TimePreview | null>(null);
  const [rec, setRec] = useState<ReceiptPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState('');

  async function run<T>(fn: () => Promise<T>) {
    setErr(null); setMsg(''); setBusy(true);
    try { return await fn(); } catch (e) { setErr(e); } finally { setBusy(false); }
  }

  return (
    <div>
      <div style={s.card}>
        <div style={{ fontWeight: 500 }}>ExakTime hours</div>
        <div style={{ ...s.muted, margin: '4px 0 10px' }}>The "Employee Exec Summary by Hours Type" report, exported as JSON. Re-importing a week updates it; nothing is counted twice.</div>
        <input type="file" accept=".json,application/json" disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) run(async () => setTime(await previewExakTime(f))); e.target.value = ''; }} />
        {time && (
          <div style={{ marginTop: 10 }}>
            <div style={s.row}><span>Dates</span><span>{time.dates[0]} to {time.dates[1]}</span></div>
            <div style={s.row}><span>Rows</span><span>{time.rows.length}</span></div>
            <div style={s.row}><span>Hours</span><span>{hrs(time.hours)} ({hrs(time.otHours)} overtime)</span></div>
            <div style={s.row}><span>People</span><span>{new Set(time.rows.map((r) => r.employee_raw)).size}</span></div>
            <div style={s.row}><span>Jobs</span><span>{[...new Set(time.rows.map((r) => r.location_raw))].join(', ')}</span></div>
            <button style={{ ...s.primary, marginTop: 10 }} disabled={busy}
              onClick={() => run(async () => { await saveExakTime(time); setTime(null); setMsg('Hours saved.'); onDone(); })}>Save hours</button>
          </div>
        )}
      </div>

      <div style={s.card}>
        <div style={{ fontWeight: 500 }}>Sherwin-Williams receipts</div>
        <div style={{ ...s.muted, margin: '4px 0 10px' }}>The PDFs Kevin sends. Pick one or several. Receipts already saved are updated, not duplicated.</div>
        <input type="file" accept=".pdf,application/pdf" multiple disabled={busy}
          onChange={(e) => { const fs = [...(e.target.files ?? [])]; if (fs.length) run(async () => setRec(await previewSherwin(fs))); e.target.value = ''; }} />
        {rec && (
          <div style={{ marginTop: 10 }}>
            <div style={s.row}><span>Receipts</span><span>{rec.receipts.length}</span></div>
            <div style={s.row}><span>Line items</span><span>{rec.receipts.reduce((t, r) => t + r.lines.length, 0)}</span></div>
            <div style={s.row}><span>Total before tax</span><span>{usd(rec.amount, 2)}</span></div>
            <div style={s.row}><span>Dates</span><span>{rec.receipts.map((r) => r.receipt_date).sort()[0]} to {rec.receipts.map((r) => r.receipt_date).sort().slice(-1)[0]}</span></div>
            {rec.problems.length > 0
              ? <div style={s.bad}>These receipts did not add up, so check them before saving:<ul style={{ margin: '4px 0 0 16px', padding: 0 }}>{rec.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>
              : <div style={{ ...s.muted, marginTop: 8 }}>Every receipt's lines add up to its printed subtotal.</div>}
            <button style={{ ...s.primary, marginTop: 10 }} disabled={busy}
              onClick={() => run(async () => { await saveSherwin(rec); setRec(null); setMsg('Receipts saved.'); onDone(); })}>Save receipts</button>
          </div>
        )}
      </div>

      {busy && <div style={s.muted}>Working…</div>}
      {msg && <div style={{ ...s.muted, color: '#15803d' }}>{msg} Anything that didn't match a job is waiting in Review.</div>}
      <ErrorNote error={err} />
    </div>
  );
}
