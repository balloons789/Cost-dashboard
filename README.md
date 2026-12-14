# ColorTrends job costing

A small web app that shows profit on each job while it runs. You enter a job's name, contract price and estimated hours once. ExakTime hours and Sherwin-Williams receipts are imported from the files you already get, and every job shows labor, materials, gross profit and hours used against the estimate.

Built with React, TypeScript, Vite and Supabase; deploys to Vercel.

## Setup (about 30 minutes, once)

### 1. Database (Supabase)
1. Use the field ops app's Supabase project (recommended: one login, and job costing can use its jobs and crew later) or create a new one. Everything here is prefixed `jc_`, so it can't collide with existing tables.
2. In the SQL Editor, run `supabase/migrations/20261214000000_job_costing.sql`. It's safe to run twice.
3. Run the crew file you were sent separately (`seed_crew.local.sql`). It holds names and wage rates, so it is **not** in this repo.
4. Give yourself access. Admins are anyone whose `profiles.role` is `admin` (field ops project) or anyone listed in `jc_admins`:
   ```sql
   insert into jc_admins (user_id, note)
   select id, 'Ric' from auth.users where email = 'YOUR EMAIL';
   ```
   On a new project, first create your login under Authentication → Users → Add user.

### 2. App (Vercel)
1. In Vercel, import this repo. It detects Vite on its own.
2. Add two environment variables from Supabase → Project Settings → API:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Deploy, then sign in with your Supabase email and password.

To run it on your computer instead: copy `.env.example` to `.env`, fill in the two values, then `npm install` and `npm run dev`.

### 3. Before the first job (Settings tab)
- Replace the 30% payroll burden with the real figure from your payroll provider (payroll taxes plus workers' comp, as a percent of wages).
- Check the crew rates; they came from the March 2025 pay sheet plus later updates.
- Add Hector Javier Atilano's rate. Until you do, his hours count as $0 and his jobs show a red warning.
- In ExakTime, replace "Colortrends Painting LLC" with three locations: Shop, Store run and Estimate.

## Day to day

**When you win a job:** add it on the Jobs tab with the name, contract price and estimated crew hours. Use the exact name you create in ExakTime, and have the crew give that name as the PO at Sherwin-Williams.

**Each week (about 5 minutes):**
1. Import: the ExakTime JSON ("Employee Exec Summary by Hours Type") and any Sherwin-Williams PDFs. Check the preview, then save. Re-importing the same week or receipt updates it; nothing is counted twice.
2. Review: link anything that didn't match. A typo like "Zimerman" is linked once and matched automatically from then on. Receipts with no PO are assigned one at a time.

**What the numbers mean**
- Labor = hours × wage × 1.5 for overtime × (1 + burden).
- Materials = receipt lines after discounts, plus sales tax (7.95%).
- Gross profit = contract price − labor − materials. Owner salary isn't in it; the overhead bar shows whether gross profit covers yearly overhead.
- The hours bar turns amber at 80% of the estimate and red past 100%.

## Code map

```
supabase/migrations/   tables, name matching, profit views, admin-only access
src/App.tsx            sign-in and admin check
src/features/job-costing/
  JobCostingPage.tsx   tabs: Jobs, Import, Review, Settings
  components/          the tabs and job detail
  lib/exaktime.ts      reads the ExakTime JSON export
  lib/sherwin.ts       reads Sherwin-Williams receipt PDFs
  lib/categories.ts    material categories
  lib/pdfText.ts       pulls positioned text out of a PDF with pdf.js
  lib/importers.ts     saves imports to Supabase
```

## Tested

- ExakTime reader on a real weekly export: 28 rows, 200.06 hours, overtime kept on the right job.
- Sherwin-Williams reader on all twelve 2026 monthly statements through pdf.js: 313 receipts, 890 line items, $65,957.05, matching the year-end workbook to the penny (multi-page receipts, discounts, returns and correction slips included).
- Migration on Postgres 16, with and without a `profiles` table: re-runs safely, re-imports don't duplicate, non-admins see nothing.
- Screens rendered in Chromium at phone width with sample data.
