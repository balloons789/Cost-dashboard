import { useEffect, useState } from 'react';
import { supabase } from '../lib/db';
import { s, usd, pct, hrs, Stat, Bar, ErrorNote } from './ui';

export interface JobProfit {
  id: string; name: string; status: 'active' | 'complete'; is_overhead: boolean;
  contract_price: number | null; estimated_hours: number | null;
  hours: number; ot_hours: number; wages: number; labor_cost: number;
  materials_subtotal: number; materials_tax: number; materials_cost: number; receipts: number;
  gross_profit: number | null; margin: number | null; pct_hours_used: number | null;
  rows_missing_rate: number; last_activity: string | null;
}

export function JobsTab({ onOpen }: { onOpen: (id: string) => void }) {
  const [jobs, setJobs] = useState<JobProfit[]>([]);
  const [overhead, setOverhead] = useState<number>(0);
  const [showDone, setShowDone] = useState(false);
  const [form, setForm] = useState({ name: '', contract_price: '', estimated_hours: '', start_date: '' });
  const [err, setErr] = useState<unknown>(null);

  async function load() {
    const [j, st] = await Promise.all([
      supabase.from('jc_job_profit').select('*').order('last_activity', { ascending: false, nullsFirst: false }),
      supabase.from('jc_settings').select('annual_overhead').single(),
    ]);
    if (j.error) return setErr(j.error);
    setJobs(j.data as JobProfit[]);
    setOverhead(Number(st.data?.annual_overhead ?? 0));
  }
  useEffect(() => { load(); }, []);

  async function addJob() {
    setErr(null);
    if (!form.name.trim()) return setErr(new Error('Enter the job name exactly as it will appear in ExakTime and on store POs.'));
    if (!(Number(form.contract_price) > 0)) return setErr(new Error('Enter the contract price.'));
    const { error } = await supabase.from('jc_jobs').insert({
      name: form.name.trim(),
      contract_price: Number(form.contract_price),
      estimated_hours: form.estimated_hours ? Number(form.estimated_hours) : null,
      start_date: form.start_date || null,
    });
    if (error) return setErr(error);
    await supabase.rpc('jc_resolve');   // picks up any hours or receipts already imported under this name
    setForm({ name: '', contract_price: '', estimated_hours: '', start_date: '' });
    load();
  }

  const real = jobs.filter((j) => !j.is_overhead);
  const shown = real.filter((j) => (showDone ? true : j.status === 'active'));
  const year = new Date().getFullYear();
  const ytdGross = real.filter((j) => (j.last_activity ?? '').startsWith(String(year))).reduce((t, j) => t + (j.gross_profit ?? 0), 0);
  const overheadJobs = jobs.filter((j) => j.is_overhead && (j.labor_cost > 0 || j.materials_cost > 0));

  return (
    <div>
      <div style={s.card}>
        <div style={{ fontWeight: 500, marginBottom: 8 }}>Add a won job</div>
        <div style={s.grid2}>
          <input style={s.input} placeholder="Job name (same as ExakTime)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input style={s.input} placeholder="Contract price" inputMode="decimal" value={form.contract_price} onChange={(e) => setForm({ ...form, contract_price: e.target.value })} />
          <input style={s.input} placeholder="Estimated crew hours" inputMode="decimal" value={form.estimated_hours} onChange={(e) => setForm({ ...form, estimated_hours: e.target.value })} />
          <input style={s.input} type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
        </div>
        <button style={{ ...s.primary, marginTop: 10 }} onClick={addJob}>Add job</button>
        <ErrorNote error={err} />
      </div>

      <div style={s.card}>
        <div style={s.muted}>Gross profit on jobs active in {year} vs. yearly overhead</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '4px 0 8px' }}>
          <span style={{ fontSize: 22, fontWeight: 500 }}>{usd(ytdGross)}</span>
          <span style={s.muted}>of {usd(overhead)} overhead covered</span>
        </div>
        <Bar value={overhead ? ytdGross / overhead : 0} goal />
      </div>

      <label style={{ ...s.muted, display: 'block', margin: '4px 0 10px' }}>
        <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show completed jobs
      </label>

      {shown.length === 0 && <div style={s.muted}>No jobs yet. Add the next job you win above.</div>}

      {shown.map((j) => {
        const tone = j.margin == null ? undefined : j.margin < 0.2 ? 'bad' : 'good';
        return (
          <div key={j.id} style={{ ...s.card, cursor: 'pointer' }} onClick={() => onOpen(j.id)}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontWeight: 500, fontSize: 16 }}>{j.name}</span>
              <span style={s.muted}>{j.status === 'complete' ? 'Complete' : 'Active'}</span>
            </div>
            <div style={s.grid2}>
              <Stat label="Contract" value={usd(j.contract_price)} />
              <Stat label="Labor (burdened)" value={usd(j.labor_cost)} />
              <Stat label="Materials (with tax)" value={usd(j.materials_cost)} />
              <Stat label={`Gross profit · ${pct(j.margin)}`} value={usd(j.gross_profit)} tone={tone} />
            </div>
            {j.estimated_hours ? (
              <div style={{ marginTop: 10 }}>
                <div style={{ ...s.muted, marginBottom: 4 }}>
                  {hrs(j.hours)} of {hrs(j.estimated_hours)} estimated hours ({pct(j.pct_hours_used)})
                </div>
                <Bar value={j.pct_hours_used ?? 0} />
              </div>
            ) : <div style={s.warn}>No estimated hours, so there is no early warning for this job.</div>}
            {j.rows_missing_rate > 0 && <div style={s.bad}>Some hours have no wage rate, so labor is understated. Fix it in Review.</div>}
            {j.contract_price == null && <div style={s.warn}>No contract price yet.</div>}
          </div>
        );
      })}

      {overheadJobs.length > 0 && (
        <div style={s.card}>
          <div style={{ fontWeight: 500, marginBottom: 6 }}>Not charged to jobs</div>
          {overheadJobs.map((j) => (
            <div key={j.id} style={s.row}>
              <span>{j.name}</span>
              <span>{hrs(j.hours)} hrs · {usd(j.labor_cost + j.materials_cost)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
