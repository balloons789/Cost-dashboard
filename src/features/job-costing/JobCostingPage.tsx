// Job costing: one page with four tabs. Add it to your router behind your admin check, e.g.
//   <Route path="/admin/job-costing" element={<JobCostingPage />} />
import { useEffect, useState } from 'react';
import { supabase } from './lib/db';
import { JobsTab } from './components/JobsTab';
import { JobDetail } from './components/JobDetail';
import { ImportTab } from './components/ImportTab';
import { ReviewTab } from './components/ReviewTab';
import { SettingsTab } from './components/SettingsTab';

type Tab = 'jobs' | 'import' | 'review' | 'settings';

export default function JobCostingPage() {
  const [tab, setTab] = useState<Tab>('jobs');
  const [open, setOpen] = useState<string | null>(null);
  const [toReview, setToReview] = useState(0);
  const [rev, setRev] = useState(0);   // bump to refresh the review count after imports or edits

  useEffect(() => {
    supabase.from('jc_review_queue').select('name', { count: 'exact', head: true }).then(({ count }) => setToReview(count ?? 0));
  }, [rev]);

  const bump = () => setRev((r) => r + 1);
  const tabs: [Tab, string][] = [['jobs', 'Jobs'], ['import', 'Import'], ['review', toReview ? `Review (${toReview})` : 'Review'], ['settings', 'Settings']];

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: 16, fontFamily: 'inherit' }}>
      <h1 style={{ fontSize: 22, fontWeight: 500, margin: '0 0 12px' }}>Job costing</h1>
      <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => { setTab(k); setOpen(null); }}
            style={{ padding: '6px 14px', borderRadius: 999, border: '1px solid #d4d4d4', cursor: 'pointer', fontSize: 14,
              background: tab === k ? '#1f2937' : '#fff', color: tab === k ? '#fff' : '#1f2937' }}>
            {label}
          </button>
        ))}
      </div>
      <div>
        {tab === 'jobs' && (open ? <JobDetail id={open} onBack={() => setOpen(null)} /> : <JobsTab onOpen={setOpen} />)}
        {tab === 'import' && <ImportTab onDone={bump} />}
        {tab === 'review' && <ReviewTab onChange={bump} />}
        {tab === 'settings' && <SettingsTab onChange={bump} />}
      </div>
    </div>
  );
}
