import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import JobCostingPage from './features/job-costing/JobCostingPage';
import { s, ErrorNote } from './features/job-costing/components/ui';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [admin, setAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, sess) => setSession(sess));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setAdmin(null); return; }
    supabase.rpc('jc_is_admin').then(({ data }) => setAdmin(Boolean(data)));
  }, [session]);

  if (!ready) return null;
  if (!session) return <SignIn />;
  if (admin === null) return null;
  if (!admin) return (
    <Centered>
      <p>Signed in as {session.user.email}, but this account doesn't have access to job costing.</p>
      <button style={s.btn} onClick={() => supabase.auth.signOut()}>Sign out</button>
    </Centered>
  );
  return (
    <>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '12px 16px 0', display: 'flex', justifyContent: 'flex-end' }}>
        <button style={s.btn} onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
      <JobCostingPage />
    </>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div style={{ maxWidth: 380, margin: '15vh auto', padding: 16 }}>{children}</div>;
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function go(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (!email || !password) return setErr(new Error('Enter your email and password.'));
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setErr(error);
  }

  return (
    <Centered>
      <h1 style={{ fontSize: 22, fontWeight: 500 }}>ColorTrends job costing</h1>
      <form onSubmit={go} style={{ display: 'grid', gap: 10 }}>
        <input style={s.input} type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input style={s.input} type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button style={s.primary} disabled={busy} type="submit">{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <ErrorNote error={err} />
    </Centered>
  );
}
