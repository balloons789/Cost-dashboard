import { useEffect, useState } from 'react';
import { supabase } from '../lib/db';
import { s, usd, pct, hrs, Stat, Bar, ErrorNote } from './ui';
import type { JobProfit } from './JobsTab';

interface LaborRow { employee_name: string | null; employee_raw: string; hours: number; hours_type: string; labor_cost: number | null; work_date: string }
interface MatRow { amount: number; category: string; description: string; invoice_no: string; jc_receipts: { receipt_date: string; po_raw: string } }

export function JobDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [job, setJob] = useState<JobProfit | null>(null);
  const [labor, setLabor] = useState<LaborRow[]>([]);
  const [mats, setMats] = useState<MatRow[]>([]);
  const [aliases, setAliases] = useState<string[]>([]);
  const [edit, setEdit] = useState({ contract_price: '', estimated_hours: '', status: 'active', notes: '' });
  const [err, setErr] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  async function load() {
    const [j, raw, l, m, a] = await Promise.all([
      supabase.from('jc_job_profit').select('*').eq('id', id).single(),
      supabase.from('jc_jobs').select('contract_price, estimated_hours, status, notes').eq('id', id).single(),
      supabase.from('jc_time_costed').select('employee_name, employee_raw, hours, hours_type, labor_cost, work_date').eq('job_id', id),
      supabase.from('jc_receipt_lines').select('amount, category, description, invoice_no, jc_receipts!inner(receipt_date, po_raw, job_id)').eq('jc_receipts.job_id', id),
      supabase.from('jc_job_aliases').select('alias').eq('job_id', id),
    ]);
    const e = j.error || raw.error || l.error || m.error || a.error;
    if (e) return setErr(e);
    setJob(j.data as JobProfit);
    setLabor(l.data as LaborRow[]);
    setMats(m.data as unknown as MatRow[]);
    setAliases((a.data ?? []).map((x) => x.alias as string));
    const r = raw.data!;
    setEdit({
      contract_price: r.contract_price?.toString() ?? '',
      estimated_hours: r.estimated_hours?.toString() ?? '',
      status: r.status, notes: r.notes ?? '',
    });
  }
  useEffect(() => { load(); }, [id]);

  async function save() {
    setErr(null); setSaved(false);
    const { error } = await supabase.from('jc_jobs').update({
      contract_price: edit.contract_price ? Number(edit.contract_price) : null,
      estimated_hours: edit.estimated_hours ? Number(edit.estimated_hours) : null,
      status: edit.status, notes: edit.notes || null,
      end_date: edit.status === 'complete' ? new Date().toISOString().slice(0, 10) : null,
    }).eq('id', id);
    if (error) return setErr(error);
    setSaved(true); load();
  }

  if (!job) return <div><button style={s.btn} onClick={onBack}>Back</button><ErrorNote error={err} /></div>;

  // Labor by person
  const people = new Map<string, { hours: number; ot: number; cost: number; missing: boolean }>();
  for (const r of labor) {
    const k = r.employee_name ?? `${r.employee_raw} (not matched)`;
    const p = people.get(k) ?? { hours: 0, ot: 0, cost: 0, missing: false };
    p.hours += r.hours; if (r.hours_type !== 'Regular') p.ot += r.hours;
    p.cost += r.labor_cost ?? 0; if (r.labor_cost == null) p.missing = true;
    people.set(k, p);
  }
  // Materials by category
  const cats = new Map<string, number>();
  for (const m of mats) cats.set(m.category, (cats.get(m.category) ?? 0) + m.amount);
  const weeks = new Set(labor.map((r) => r.work_date.slice(0, 7))).size;

  return (
    <div>
      <button style={{ ...s.btn, marginBottom: 12 }} onClick={onBack}>Back to jobs</button>
      <div style={s.card}>
        <div style={{ fontSize: 18, fontWeight: 500, marginBottom: 10 }}>{job.name}</div>
        <div style={s.grid2}>
          <Stat label="Contract" value={usd(job.contract_price)} />
          <Stat label="Labor (burdened)" value={usd(job.labor_cost)} />
          <Stat label="Materials (with tax)" value={usd(job.materials_cost)} />
          <Stat label={`Gross profit · ${pct(job.margin)}`} value={usd(job.gross_profit)} tone={job.margin != null && job.margin < 0.2 ? 'bad' : 'good'} />
        </div>
        {job.estimated_hours ? (
          <div style={{ marginTop: 12 }}>
            <div style={{ ...s.muted, marginBottom: 4 }}>{hrs(job.hours)} of {hrs(job.estimated_hours)} estimated hours · {hrs(job.ot_hours)} overtime</div>
            <Bar value={job.pct_hours_used ?? 0} />
          </div>
        ) : null}
        <div style={{ ...s.muted, marginTop: 8 }}>
          Wages before burden {usd(job.wages)} · materials before tax {usd(job.materials_subtotal)} on {job.receipts} receipts{weeks ? ` · active in ${weeks} month(s)` : ''}
        </div>
      </div>

      <div style={s.card}>
        <div style={{ fontWeight: 500, marginBottom: 6 }}>Crew on this job</div>
        {[...people.entries()].sort((a, b) => b[1].cost - a[1].cost).map(([name, p]) => (
          <div key={name} style={s.row}>
            <span>{name}{p.missing ? ' · no rate' : ''}</span>
            <span>{hrs(p.hours)} hrs{p.ot ? ` (${hrs(p.ot)} OT)` : ''} · {usd(p.cost)}</span>
          </div>
        ))}
        {!people.size && <div style={s.muted}>No hours clocked to this job yet.</div>}
      </div>

      <div style={s.card}>
        <div style={{ fontWeight: 500, marginBottom: 6 }}>Materials by type (before tax)</div>
        {[...cats.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => (
          <div key={c} style={s.row}><span>{c}</span><span>{usd(v, 2)}</span></div>
        ))}
        {!cats.size && <div style={s.muted}>No receipts matched to this job yet.</div>}
      </div>

      <div style={s.card}>
        <div style={{ fontWeight: 500, marginBottom: 8 }}>Edit job</div>
        <div style={s.grid2}>
          <label style={s.muted}>Contract price<input style={s.input} inputMode="decimal" value={edit.contract_price} onChange={(e) => setEdit({ ...edit, contract_price: e.target.value })} /></label>
          <label style={s.muted}>Estimated hours<input style={s.input} inputMode="decimal" value={edit.estimated_hours} onChange={(e) => setEdit({ ...edit, estimated_hours: e.target.value })} /></label>
          <label style={s.muted}>Status
            <select style={s.input} value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
              <option value="active">Active</option><option value="complete">Complete</option>
            </select>
          </label>
        </div>
        <label style={{ ...s.muted, display: 'block', marginTop: 8 }}>Notes (change orders, what went wrong)
          <textarea style={{ ...s.input, minHeight: 60 }} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
        </label>
        <button style={{ ...s.primary, marginTop: 10 }} onClick={save}>Save</button>
        {saved && <span style={{ ...s.muted, marginLeft: 10 }}>Saved</span>}
        <ErrorNote error={err} />
        {aliases.length > 0 && <div style={{ ...s.muted, marginTop: 10 }}>Also matches: {aliases.join(', ')}</div>}
      </div>
    </div>
  );
}
