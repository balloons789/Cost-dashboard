import { useEffect, useState } from 'react';
import { supabase } from '../lib/db';
import { s, usd, hrs, ErrorNote } from './ui';

interface QueueRow { kind: 'time_location' | 'time_employee' | 'employee_rate' | 'receipt_po'; name: string; rows: number; amount: number | null; first_seen: string | null; last_seen: string | null }
interface Opt { id: string; name: string }
interface NoPoReceipt { invoice_no: string; receipt_date: string; subtotal: number | null; store: string }

export function ReviewTab({ onChange }: { onChange: () => void }) {
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [jobs, setJobs] = useState<Opt[]>([]);
  const [emps, setEmps] = useState<Opt[]>([]);
  const [noPo, setNoPo] = useState<NoPoReceipt[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [err, setErr] = useState<unknown>(null);

  async function load() {
    const [q, j, e, r] = await Promise.all([
      supabase.from('jc_review_queue').select('*'),
      supabase.from('jc_jobs').select('id, name').order('is_overhead').order('name'),
      supabase.from('jc_employees').select('id, name').eq('active', true).order('name'),
      supabase.from('jc_receipts').select('invoice_no, receipt_date, subtotal, store').is('job_id', null).eq('po_raw', '').order('receipt_date', { ascending: false }),
    ]);
    const x = q.error || j.error || e.error || r.error;
    if (x) return setErr(x);
    setQueue(q.data as QueueRow[]); setJobs(j.data as Opt[]); setEmps(e.data as Opt[]); setNoPo(r.data as NoPoReceipt[]);
  }
  useEffect(() => { load(); }, []);

  async function act(fn: () => PromiseLike<{ error: unknown }>) {
    setErr(null);
    const { error } = await fn();
    if (error) return setErr(error);
    await load(); onChange();
  }

  const key = (q: QueueRow) => `${q.kind}:${q.name}`;
  const locs = queue.filter((q) => q.kind === 'time_location');
  const pos = queue.filter((q) => q.kind === 'receipt_po' && q.name !== '(no PO)');
  const people = queue.filter((q) => q.kind === 'time_employee');
  const rates = queue.filter((q) => q.kind === 'employee_rate');
  const empty = !locs.length && !pos.length && !people.length && !rates.length && !noPo.length;

  const jobPicker = (q: QueueRow) => (
    <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
      <select style={{ ...s.input, flex: 1, minWidth: 160 }} value={pick[key(q)] ?? ''} onChange={(e) => setPick({ ...pick, [key(q)]: e.target.value })}>
        <option value="">Link to job…</option>
        {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
      </select>
      <button style={s.btn} disabled={!pick[key(q)]} onClick={() => act(() => supabase.rpc('jc_link_job_alias', { p_alias: q.name, p_job_id: pick[key(q)] }))}>Link</button>
    </div>
  );

  return (
    <div>
      {empty && <div style={s.card}>Nothing to review. Every hour and receipt is matched to a job.</div>}

      {locs.length > 0 && (
        <div style={s.card}>
          <div style={{ fontWeight: 500 }}>Hours clocked to a name that isn't a job</div>
          <div style={s.muted}>Link each name once; future imports match it automatically.</div>
          {locs.map((q) => (
            <div key={key(q)} style={{ padding: '10px 0', borderBottom: '1px solid #f0f0f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><b style={{ fontWeight: 500 }}>{q.name}</b><span>{hrs(q.amount)} hrs</span></div>
              <div style={s.muted}>{q.first_seen} to {q.last_seen}</div>
              {jobPicker(q)}
            </div>
          ))}
        </div>
      )}

      {pos.length > 0 && (
        <div style={s.card}>
          <div style={{ fontWeight: 500 }}>Store POs that aren't a job</div>
          <div style={s.muted}>Typos like "Zimerman" or a different name for the same job. Link once.</div>
          {pos.map((q) => (
            <div key={key(q)} style={{ padding: '10px 0', borderBottom: '1px solid #f0f0f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><b style={{ fontWeight: 500 }}>{q.name}</b><span>{usd(q.amount, 2)} · {q.rows} receipt(s)</span></div>
              <div style={s.muted}>{q.first_seen} to {q.last_seen}</div>
              {jobPicker(q)}
            </div>
          ))}
        </div>
      )}

      {noPo.length > 0 && (
        <div style={s.card}>
          <div style={{ fontWeight: 500 }}>Receipts with no PO</div>
          <div style={s.muted}>Assign each one by hand. Ask the crew to give a job name at the counter.</div>
          {noPo.map((r) => (
            <div key={r.invoice_no} style={{ padding: '10px 0', borderBottom: '1px solid #f0f0f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{r.receipt_date} · store {r.store}</span><span>{usd(r.subtotal, 2)}</span></div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <select style={{ ...s.input, flex: 1 }} value={pick[r.invoice_no] ?? ''} onChange={(e) => setPick({ ...pick, [r.invoice_no]: e.target.value })}>
                  <option value="">Assign to job…</option>
                  {jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                </select>
                <button style={s.btn} disabled={!pick[r.invoice_no]} onClick={() => act(() => supabase.from('jc_receipts').update({ job_id: pick[r.invoice_no] }).eq('invoice_no', r.invoice_no))}>Assign</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {people.length > 0 && (
        <div style={s.card}>
          <div style={{ fontWeight: 500 }}>Names from ExakTime that aren't on the crew list</div>
          {people.map((q) => (
            <div key={key(q)} style={{ padding: '10px 0', borderBottom: '1px solid #f0f0f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><b style={{ fontWeight: 500 }}>{q.name}</b><span>{hrs(q.amount)} hrs</span></div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                <select style={{ ...s.input, flex: 1, minWidth: 160 }} value={pick[key(q)] ?? ''} onChange={(e) => setPick({ ...pick, [key(q)]: e.target.value })}>
                  <option value="">Same person as…</option>
                  {emps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
                <button style={s.btn} disabled={!pick[key(q)]} onClick={() => act(() => supabase.rpc('jc_link_employee_alias', { p_alias: q.name, p_employee_id: pick[key(q)] }))}>Link</button>
                <button style={s.btn} onClick={() => act(async () => {
                  const r = await supabase.from('jc_employees').insert({ name: q.name }).select('id').single();
                  if (r.error) return { error: r.error };
                  return supabase.rpc('jc_resolve');
                })}>New employee</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {rates.length > 0 && (
        <div style={s.card}>
          <div style={{ fontWeight: 500 }}>Crew with no hourly rate</div>
          <div style={s.muted}>Their hours count as $0 until you add a rate.</div>
          {rates.map((q) => {
            const emp = emps.find((e) => e.name === q.name);
            return (
              <div key={key(q)} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 0' }}>
                <span style={{ flex: 1 }}>{q.name}</span>
                <input style={{ ...s.input, width: 100 }} inputMode="decimal" placeholder="$/hr" value={pick[key(q)] ?? ''} onChange={(e) => setPick({ ...pick, [key(q)]: e.target.value })} />
                <button style={s.btn} disabled={!emp || !(Number(pick[key(q)]) > 0)}
                  onClick={() => act(() => supabase.from('jc_employees').update({ hourly_rate: Number(pick[key(q)]) }).eq('id', emp!.id))}>Save</button>
              </div>
            );
          })}
        </div>
      )}
      <ErrorNote error={err} />
    </div>
  );
}
