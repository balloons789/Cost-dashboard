import { useEffect, useState } from 'react';
import { supabase } from '../lib/db';
import { s, ErrorNote } from './ui';

interface Emp { id: string; name: string; hourly_rate: number | null; active: boolean }

export function SettingsTab({ onChange }: { onChange: () => void }) {
  const [st, setSt] = useState({ burden_pct: '', ot_multiplier: '', materials_tax_pct: '', annual_overhead: '' });
  const [emps, setEmps] = useState<Emp[]>([]);
  const [aliases, setAliases] = useState<{ alias: string; jc_jobs: { name: string } }[]>([]);
  const [newEmp, setNewEmp] = useState({ name: '', rate: '' });
  const [err, setErr] = useState<unknown>(null);
  const [saved, setSaved] = useState('');

  async function load() {
    const [a, e, al] = await Promise.all([
      supabase.from('jc_settings').select('*').single(),
      supabase.from('jc_employees').select('id, name, hourly_rate, active').order('active', { ascending: false }).order('name'),
      supabase.from('jc_job_aliases').select('alias, jc_jobs(name)').order('alias'),
    ]);
    const x = a.error || e.error || al.error;
    if (x) return setErr(x);
    setSt({
      burden_pct: String(Math.round(a.data.burden_pct * 1000) / 10),
      ot_multiplier: String(a.data.ot_multiplier),
      materials_tax_pct: String(Math.round(a.data.materials_tax_pct * 10000) / 100),
      annual_overhead: String(a.data.annual_overhead),
    });
    setEmps(e.data as Emp[]);
    setAliases(al.data as unknown as { alias: string; jc_jobs: { name: string } }[]);
  }
  useEffect(() => { load(); }, []);

  async function saveSettings() {
    setErr(null); setSaved('');
    const vals = { burden: Number(st.burden_pct), ot: Number(st.ot_multiplier), tax: Number(st.materials_tax_pct), oh: Number(st.annual_overhead) };
    if ([vals.burden, vals.ot, vals.tax, vals.oh].some((v) => !Number.isFinite(v) || v < 0)) return setErr(new Error('Enter numbers only.'));
    const { error } = await supabase.from('jc_settings').update({
      burden_pct: vals.burden / 100, ot_multiplier: vals.ot, materials_tax_pct: vals.tax / 100, annual_overhead: vals.oh, updated_at: new Date().toISOString(),
    }).eq('id', true);
    if (error) return setErr(error);
    setSaved('Settings saved'); onChange();
  }

  async function updEmp(id: string, patch: Partial<Emp>) {
    const { error } = await supabase.from('jc_employees').update(patch).eq('id', id);
    if (error) return setErr(error);
    load(); onChange();
  }

  async function addEmp() {
    setErr(null);
    if (!newEmp.name.trim()) return setErr(new Error('Enter the name.'));
    const { error } = await supabase.from('jc_employees').insert({ name: newEmp.name.trim(), hourly_rate: newEmp.rate ? Number(newEmp.rate) : null });
    if (error) return setErr(error);
    await supabase.rpc('jc_resolve');
    setNewEmp({ name: '', rate: '' }); load(); onChange();
  }

  async function dropAlias(alias: string) {
    const { error } = await supabase.from('jc_job_aliases').delete().eq('alias', alias);
    if (error) return setErr(error);
    load();
  }

  return (
    <div>
      <div style={s.card}>
        <div style={{ fontWeight: 500, marginBottom: 8 }}>Costs</div>
        <div style={s.grid2}>
          <label style={s.muted}>Payroll burden %<input style={s.input} inputMode="decimal" value={st.burden_pct} onChange={(e) => setSt({ ...st, burden_pct: e.target.value })} /></label>
          <label style={s.muted}>Overtime multiplier<input style={s.input} inputMode="decimal" value={st.ot_multiplier} onChange={(e) => setSt({ ...st, ot_multiplier: e.target.value })} /></label>
          <label style={s.muted}>Sales tax on materials %<input style={s.input} inputMode="decimal" value={st.materials_tax_pct} onChange={(e) => setSt({ ...st, materials_tax_pct: e.target.value })} /></label>
          <label style={s.muted}>Yearly overhead $<input style={s.input} inputMode="decimal" value={st.annual_overhead} onChange={(e) => setSt({ ...st, annual_overhead: e.target.value })} /></label>
        </div>
        <div style={s.warn}>Burden is a 30% placeholder. Replace it with the real rate from your payroll provider: payroll taxes plus workers' comp as a percent of wages.</div>
        <button style={{ ...s.primary, marginTop: 10 }} onClick={saveSettings}>Save</button>
        {saved && <span style={{ ...s.muted, marginLeft: 10 }}>{saved}</span>}
      </div>

      <div style={s.card}>
        <div style={{ fontWeight: 500, marginBottom: 8 }}>Crew rates (base wage per hour)</div>
        {emps.map((e) => (
          <div key={e.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #f0f0f0', opacity: e.active ? 1 : 0.5 }}>
            <span style={{ flex: 1, fontSize: 14 }}>{e.name}</span>
            <input style={{ ...s.input, width: 90 }} inputMode="decimal" defaultValue={e.hourly_rate ?? ''} placeholder="$/hr"
              onBlur={(ev) => { const v = ev.target.value ? Number(ev.target.value) : null; if (v !== e.hourly_rate) updEmp(e.id, { hourly_rate: v }); }} />
            <button style={s.btn} onClick={() => updEmp(e.id, { active: !e.active })}>{e.active ? 'Remove' : 'Restore'}</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <input style={s.input} placeholder="New employee name" value={newEmp.name} onChange={(e) => setNewEmp({ ...newEmp, name: e.target.value })} />
          <input style={{ ...s.input, width: 90 }} placeholder="$/hr" inputMode="decimal" value={newEmp.rate} onChange={(e) => setNewEmp({ ...newEmp, rate: e.target.value })} />
          <button style={s.btn} onClick={addEmp}>Add</button>
        </div>
      </div>

      <div style={s.card}>
        <div style={{ fontWeight: 500, marginBottom: 8 }}>Name links</div>
        {aliases.map((a) => (
          <div key={a.alias} style={s.row}>
            <span>{a.alias} → {a.jc_jobs?.name}</span>
            <button style={s.btn} onClick={() => dropAlias(a.alias)}>Unlink</button>
          </div>
        ))}
        {!aliases.length && <div style={s.muted}>None yet.</div>}
      </div>
      <ErrorNote error={err} />
    </div>
  );
}
