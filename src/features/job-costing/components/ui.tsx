import type { CSSProperties, ReactNode } from 'react';

export const usd = (n: number | null | undefined, digits = 0) =>
  n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits, minimumFractionDigits: digits });
export const pct = (n: number | null | undefined) => (n == null ? '—' : `${(n * 100).toFixed(1)}%`);
export const hrs = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 1 }));

export const s = {
  card: { border: '1px solid #e5e5e5', borderRadius: 12, padding: 16, marginBottom: 12, background: '#fff' } as CSSProperties,
  muted: { color: '#6b6b6b', fontSize: 13 } as CSSProperties,
  row: { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: 14 } as CSSProperties,
  grid2: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 } as CSSProperties,
  input: { padding: '8px 10px', border: '1px solid #d4d4d4', borderRadius: 8, fontSize: 14, width: '100%', boxSizing: 'border-box' } as CSSProperties,
  btn: { padding: '8px 14px', border: '1px solid #c8c8c8', borderRadius: 8, background: '#fff', cursor: 'pointer', fontSize: 14 } as CSSProperties,
  primary: { padding: '8px 14px', border: 'none', borderRadius: 8, background: '#1f2937', color: '#fff', cursor: 'pointer', fontSize: 14 } as CSSProperties,
  warn: { background: '#fff7e6', color: '#8a5a00', borderRadius: 8, padding: '6px 10px', fontSize: 13, marginTop: 8 } as CSSProperties,
  bad: { background: '#fdecec', color: '#9b1c1c', borderRadius: 8, padding: '6px 10px', fontSize: 13, marginTop: 8 } as CSSProperties,
};

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'good' | 'bad' }) {
  const color = tone === 'good' ? '#15803d' : tone === 'bad' ? '#b91c1c' : undefined;
  return (
    <div style={{ background: '#f6f6f6', borderRadius: 8, padding: '10px 12px' }}>
      <div style={s.muted}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 500, color }}>{value}</div>
    </div>
  );
}

export function Bar({ value, warnAt = 0.8, goal = false }: { value: number; warnAt?: number; goal?: boolean }) {
  const v = Math.max(0, Math.min(value, 1.5));
  // goal bars (overhead covered) are good when full; budget bars (hours used) are bad when full
  const color = goal ? (value >= 1 ? '#15803d' : '#2563eb') : value > 1 ? '#b91c1c' : value >= warnAt ? '#d97706' : '#2563eb';
  return (
    <div style={{ height: 8, background: '#eee', borderRadius: 4, overflow: 'hidden' }}>
      <div style={{ width: `${Math.min(v, 1) * 100}%`, height: '100%', background: color }} />
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error);
  return <div style={s.bad}>{msg}</div>;
}
