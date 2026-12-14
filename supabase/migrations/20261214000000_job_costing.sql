-- ColorTrends job costing
-- Tables are prefixed jc_ so they never collide with the field-ops tables.
-- Access: admins only (see the RLS section at the bottom; adjust the role check
-- to match your profiles table if the column is not called "role").

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- settings
create table if not exists jc_settings (
  id                   boolean primary key default true check (id),  -- single row
  burden_pct           numeric(6,4) not null default 0.30,   -- payroll taxes + workers comp; PLACEHOLDER until confirmed
  ot_multiplier        numeric(4,2) not null default 1.5,
  materials_tax_pct    numeric(6,4) not null default 0.0795,-- receipts show 7.950% sales tax
  annual_overhead      numeric(12,2) not null default 100000,-- owner salary + other fixed costs, for the overhead check
  updated_at           timestamptz not null default now()
);
insert into jc_settings (id) values (true) on conflict do nothing;

-- ---------------------------------------------------------------- jobs
create table if not exists jc_jobs (
  id               uuid primary key default gen_random_uuid(),
  name             text not null unique,
  contract_price   numeric(12,2),          -- the one manual number per job
  estimated_hours  numeric(10,2),          -- crew hours the bid assumed
  status           text not null default 'active' check (status in ('active','complete')),
  is_overhead      boolean not null default false,  -- Shop, Store run, Estimate: tracked, but not a job
  start_date       date,
  end_date         date,
  notes            text,
  created_at       timestamptz not null default now()
);

-- Any other name a job goes by: ExakTime location, store PO, typos.
create table if not exists jc_job_aliases (
  alias      text primary key,            -- stored normalized: upper, trimmed, single spaces
  job_id     uuid not null references jc_jobs(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- crew
create table if not exists jc_employees (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  hourly_rate  numeric(8,2),              -- base wage; null = unknown, shows in the review queue
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists jc_employee_aliases (
  alias        text primary key,          -- normalized, as ExakTime spells it
  employee_id  uuid not null references jc_employees(id) on delete cascade
);

-- ---------------------------------------------------------------- imports
create table if not exists jc_imports (
  id          uuid primary key default gen_random_uuid(),
  source      text not null check (source in ('exaktime','sherwin')),
  filename    text,
  file_hash   text unique,                -- same file twice is refused
  row_count   int,
  imported_at timestamptz not null default now()
);

-- ExakTime: one row per person, day, location, hours type
create table if not exists jc_time_entries (
  id             uuid primary key default gen_random_uuid(),
  import_id      uuid references jc_imports(id) on delete set null,
  work_date      date not null,
  employee_raw   text not null,
  location_raw   text not null,
  hours_type     text not null,            -- Regular, OT1, ...
  hours          numeric(8,2) not null,
  employee_id    uuid references jc_employees(id) on delete set null,
  job_id         uuid references jc_jobs(id) on delete set null,
  unique (work_date, employee_raw, location_raw, hours_type)   -- re-importing a week updates, never doubles
);

-- Sherwin-Williams receipts
create table if not exists jc_receipts (
  invoice_no     text primary key,
  import_id      uuid references jc_imports(id) on delete set null,
  store          text,
  receipt_date   date not null,
  receipt_time   time,
  po_raw         text not null default '',
  is_correction  boolean not null default false,
  subtotal       numeric(12,2),
  tax            numeric(12,2),
  total          numeric(12,2),
  job_id         uuid references jc_jobs(id) on delete set null
);

create table if not exists jc_receipt_lines (
  invoice_no   text not null references jc_receipts(invoice_no) on delete cascade,
  line_no      int  not null,
  sku          text,
  description  text,
  category     text,
  qty          numeric(10,2),
  unit_price   numeric(12,2),
  amount       numeric(12,2) not null,    -- value after discount
  primary key (invoice_no, line_no)
);

create index if not exists jc_time_job_idx      on jc_time_entries(job_id);
create index if not exists jc_time_unmatched_idx on jc_time_entries(location_raw) where job_id is null;
create index if not exists jc_receipts_job_idx  on jc_receipts(job_id);

-- ---------------------------------------------------------------- matching
create or replace function jc_norm(t text) returns text
language sql immutable as $$
  select upper(regexp_replace(btrim(coalesce(t,'')), '\s+', ' ', 'g'))
$$;

-- Fill in job_id / employee_id wherever a name now matches a job, an alias or an employee.
-- Called after every import and every time an alias is added.
create or replace function jc_resolve() returns void
language plpgsql security invoker as $$
begin
  update jc_time_entries t set job_id = m.job_id
  from (
    select jc_norm(name) k, id job_id from jc_jobs
    union all select alias, job_id from jc_job_aliases
  ) m
  where t.job_id is null and jc_norm(t.location_raw) = m.k;

  update jc_receipts r set job_id = m.job_id
  from (
    select jc_norm(name) k, id job_id from jc_jobs
    union all select alias, job_id from jc_job_aliases
  ) m
  where r.job_id is null and jc_norm(r.po_raw) = m.k;

  update jc_time_entries t set employee_id = m.employee_id
  from (
    select jc_norm(name) k, id employee_id from jc_employees
    union all select alias, employee_id from jc_employee_aliases
  ) m
  where t.employee_id is null and jc_norm(t.employee_raw) = m.k;
end $$;

-- Link a name to a job (or employee) and re-match everything in one call.
create or replace function jc_link_job_alias(p_alias text, p_job_id uuid) returns void
language plpgsql security invoker as $$
begin
  insert into jc_job_aliases(alias, job_id) values (jc_norm(p_alias), p_job_id)
  on conflict (alias) do update set job_id = excluded.job_id;
  update jc_time_entries set job_id = null where jc_norm(location_raw) = jc_norm(p_alias);
  update jc_receipts     set job_id = null where jc_norm(po_raw)       = jc_norm(p_alias);
  perform jc_resolve();
end $$;

create or replace function jc_link_employee_alias(p_alias text, p_employee_id uuid) returns void
language plpgsql security invoker as $$
begin
  insert into jc_employee_aliases(alias, employee_id) values (jc_norm(p_alias), p_employee_id)
  on conflict (alias) do update set employee_id = excluded.employee_id;
  update jc_time_entries set employee_id = null where jc_norm(employee_raw) = jc_norm(p_alias);
  perform jc_resolve();
end $$;

-- ---------------------------------------------------------------- costed views
create or replace view jc_time_costed with (security_invoker = true) as
select t.*,
       e.name        as employee_name,
       e.hourly_rate,
       (t.hours_type <> 'Regular')                                      as is_overtime,
       t.hours * e.hourly_rate
         * case when t.hours_type <> 'Regular' then s.ot_multiplier else 1 end           as wages,
       t.hours * e.hourly_rate
         * case when t.hours_type <> 'Regular' then s.ot_multiplier else 1 end
         * (1 + s.burden_pct)                                                             as labor_cost
from jc_time_entries t
left join jc_employees e on e.id = t.employee_id
cross join jc_settings s;

create or replace view jc_job_profit with (security_invoker = true) as
with lab as (
  select job_id,
         sum(hours)                                   as hours,
         sum(hours) filter (where is_overtime)        as ot_hours,
         sum(wages)                                   as wages,
         sum(labor_cost)                              as labor_cost,
         count(*) filter (where hourly_rate is null)  as rows_missing_rate,
         max(work_date)                               as last_time_entry
  from jc_time_costed where job_id is not null group by job_id
), mat as (
  select r.job_id,
         sum(l.amount)       as materials_subtotal,
         max(r.receipt_date) as last_receipt,
         count(distinct r.invoice_no) as receipts
  from jc_receipts r join jc_receipt_lines l using (invoice_no)
  where r.job_id is not null group by r.job_id
)
select j.id, j.name, j.status, j.is_overhead, j.contract_price, j.estimated_hours,
       coalesce(lab.hours,0)                              as hours,
       coalesce(lab.ot_hours,0)                           as ot_hours,
       coalesce(lab.wages,0)                              as wages,
       coalesce(lab.labor_cost,0)                         as labor_cost,
       coalesce(mat.materials_subtotal,0)                 as materials_subtotal,
       coalesce(mat.materials_subtotal,0) * s.materials_tax_pct as materials_tax,
       coalesce(mat.materials_subtotal,0) * (1 + s.materials_tax_pct) as materials_cost,
       coalesce(mat.receipts,0)                           as receipts,
       j.contract_price
         - coalesce(lab.labor_cost,0)
         - coalesce(mat.materials_subtotal,0) * (1 + s.materials_tax_pct)  as gross_profit,
       case when j.contract_price > 0 then
         (j.contract_price - coalesce(lab.labor_cost,0)
           - coalesce(mat.materials_subtotal,0) * (1 + s.materials_tax_pct)) / j.contract_price
       end                                                as margin,
       case when j.estimated_hours > 0 then coalesce(lab.hours,0) / j.estimated_hours end as pct_hours_used,
       coalesce(lab.rows_missing_rate,0)                  as rows_missing_rate,
       greatest(lab.last_time_entry, mat.last_receipt)    as last_activity
from jc_jobs j
left join lab on lab.job_id = j.id
left join mat on mat.job_id = j.id
cross join jc_settings s;

-- Everything the app could not place, one list.
create or replace view jc_review_queue with (security_invoker = true) as
select 'time_location' as kind, location_raw as name,
       count(*)::int as rows, sum(hours) as amount, min(work_date) as first_seen, max(work_date) as last_seen
from jc_time_entries where job_id is null group by location_raw
union all
select 'time_employee', employee_raw, count(*)::int, sum(hours), min(work_date), max(work_date)
from jc_time_entries where employee_id is null group by employee_raw
union all
select 'employee_rate', e.name, 0, null, null, null
from jc_employees e where e.active and e.hourly_rate is null
union all
select 'receipt_po', case when r.po_raw = '' then '(no PO)' else r.po_raw end,
       count(distinct r.invoice_no)::int, sum(l.amount), min(r.receipt_date), max(r.receipt_date)
from jc_receipts r join jc_receipt_lines l using (invoice_no)
where r.job_id is null group by r.po_raw;

-- ---------------------------------------------------------------- seed
insert into jc_jobs (name, is_overhead, notes) values
  ('Shop',      true, 'Shop days and shop stock'),
  ('Store run', true, 'Time spent going to the store'),
  ('Estimate',  true, 'Bids and walkthroughs')
on conflict (name) do nothing;

insert into jc_job_aliases (alias, job_id)
select a, (select id from jc_jobs where name = 'Shop')
from unnest(array['SHOP','SHO[P','SJOP','SHOOP','SHOP STOCK','COLORTRENDS PAINTING LLC']) a
on conflict do nothing;

-- ---------------------------------------------------------------- security
-- Admin only. A user is an admin if listed in jc_admins, or (when this runs in the field ops
-- project) if their profiles.role is 'admin'.
create table if not exists jc_admins (
  user_id uuid primary key,
  note    text
);
alter table jc_admins enable row level security;   -- no policies: only the SQL Editor can change it

create or replace function jc_is_admin() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare ok boolean := false;
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from jc_admins where user_id = auth.uid()) then return true; end if;
  if to_regclass('public.profiles') is not null then
    begin
      execute 'select exists (select 1 from public.profiles where id = $1 and role = ''admin'')' into ok using auth.uid();
    exception when undefined_column then ok := false;
    end;
  end if;
  return ok;
end $$;

do $$
declare t text;
begin
  foreach t in array array['jc_settings','jc_jobs','jc_job_aliases','jc_employees','jc_employee_aliases',
                           'jc_imports','jc_time_entries','jc_receipts','jc_receipt_lines']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists jc_admin_all on %I', t);
    execute format('create policy jc_admin_all on %I for all to authenticated using (jc_is_admin()) with check (jc_is_admin())', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

grant select on jc_time_costed, jc_job_profit, jc_review_queue to authenticated;
grant execute on function jc_is_admin(), jc_resolve(), jc_link_job_alias(text,uuid), jc_link_employee_alias(text,uuid), jc_norm(text) to authenticated;
