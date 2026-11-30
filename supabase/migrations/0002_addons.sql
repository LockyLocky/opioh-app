-- Opioh add-ons: GC follow-up reminders, accounting export, daily reports,
-- pay applications and retainage, job cost vs. budget, lien waivers.
--
-- Run this once in Supabase > SQL Editor, after 0001_init.sql. It only adds
-- things, so existing data is untouched. Safe to run again if it stops halfway.

-- Admin-only tables (they hold dollar amounts, so foremen can't read them either).
create or replace function public.add_admin_policies(t text)
returns void language plpgsql as $$
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists "admins read %1$s" on public.%1$I', t);
  execute format('drop policy if exists "admins insert %1$s" on public.%1$I', t);
  execute format('drop policy if exists "admins update %1$s" on public.%1$I', t);
  execute format('drop policy if exists "admins delete %1$s" on public.%1$I', t);
  execute format('create policy "admins read %1$s" on public.%1$I for select using (public.is_company_admin(company_id))', t);
  execute format('create policy "admins insert %1$s" on public.%1$I for insert with check (public.is_company_admin(company_id))', t);
  execute format('create policy "admins update %1$s" on public.%1$I for update using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id))', t);
  execute format('create policy "admins delete %1$s" on public.%1$I for delete using (public.is_company_admin(company_id))', t);
end $$;

-- A row that points at another table (a ticket, a project, a pay app...) must
-- point at one in the same company. Usage: check_ref('ticket_reminders', 'tickets', 'ticket_id').
create or replace function public.check_ref_company()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ref_id uuid;
  ok boolean;
begin
  execute format('select ($1).%I', TG_ARGV[1]) into ref_id using new;
  if ref_id is null then return new; end if;
  execute format('select exists (select 1 from public.%I where id = $1 and company_id = $2)', TG_ARGV[0]) into ok using ref_id, new.company_id;
  if not ok then raise exception '% % belongs to a different company', TG_ARGV[0], ref_id; end if;
  return new;
end $$;

create or replace function public.check_ref(t text, ref_table text, ref_col text)
returns void language plpgsql as $$
begin
  execute format('drop trigger if exists %I on public.%I', t || '_' || ref_col || '_company', t);
  execute format('create trigger %I before insert or update on public.%I for each row execute function public.check_ref_company(%L, %L)',
    t || '_' || ref_col || '_company', t, ref_table, ref_col);
end $$;

-- ================= 1. GC follow-up reminders =================

alter table public.companies
  add column if not exists reminders_enabled boolean not null default false,
  add column if not exists reminder_first_days integer not null default 7,
  add column if not exists reminder_repeat_days integer not null default 7,
  add column if not exists reminder_max integer not null default 3,
  add column if not exists reminder_reply_to text not null default '';

alter table public.tickets add column if not exists reminders_paused boolean not null default false;

create table if not exists public.ticket_reminders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  sent_at timestamptz not null default now(),
  to_email text not null default '',
  kind text not null default 'auto' check (kind in ('auto','manual')),
  status text not null default 'sent' check (status in ('sent','failed')),
  detail text not null default ''
);
create index if not exists ticket_reminders_ticket on public.ticket_reminders (ticket_id);
select public.add_admin_policies('ticket_reminders');
select public.check_ref('ticket_reminders', 'tickets', 'ticket_id');

-- ================= 2. Accounting export =================

alter table public.companies
  add column if not exists acct_ar_account text not null default 'Accounts Receivable',
  add column if not exists acct_income_account text not null default 'Construction Income',
  add column if not exists acct_item_name text not null default 'Change Order',
  add column if not exists acct_terms_days integer not null default 30;

alter table public.tickets add column if not exists exported_at timestamptz;

-- ================= 3. Daily reports =================
-- Foremen write these, so everyone in the company can read and write them.
-- No dollar amounts are stored here. Only admins can delete a report.

create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete restrict,
  report_date date not null default current_date,
  weather text not null default '',
  temp_high integer,
  temp_low integer,
  work_performed text not null default '',
  delays text not null default '',
  delay_hours numeric(6,2) not null default 0,
  deliveries text not null default '',
  visitors text not null default '',
  safety text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists daily_reports_project on public.daily_reports (company_id, project_id, report_date);

create table if not exists public.daily_report_crew (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  report_id uuid not null references public.daily_reports(id) on delete cascade,
  position integer not null default 0,
  labor_rate_id uuid references public.labor_rates(id) on delete set null,
  classification text not null default '',
  workers numeric(6,2) not null default 1,
  hours numeric(6,2) not null default 0,
  ot_hours numeric(6,2) not null default 0,
  names text not null default ''
);
create index if not exists daily_report_crew_report on public.daily_report_crew (report_id);

create table if not exists public.daily_report_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  report_id uuid not null references public.daily_reports(id) on delete cascade,
  storage_path text not null,
  caption text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists daily_report_photos_report on public.daily_report_photos (report_id);

do $$
declare t text;
begin
  foreach t in array array['daily_reports','daily_report_crew','daily_report_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members read %1$s" on public.%1$I', t);
    execute format('drop policy if exists "members insert %1$s" on public.%1$I', t);
    execute format('drop policy if exists "members update %1$s" on public.%1$I', t);
    execute format('create policy "members read %1$s" on public.%1$I for select using (company_id in (select public.my_company_ids()))', t);
    execute format('create policy "members insert %1$s" on public.%1$I for insert with check (company_id in (select public.my_company_ids()))', t);
    execute format('create policy "members update %1$s" on public.%1$I for update using (company_id in (select public.my_company_ids())) with check (company_id in (select public.my_company_ids()))', t);
  end loop;
end $$;
drop policy if exists "admins delete daily_reports" on public.daily_reports;
create policy "admins delete daily_reports" on public.daily_reports for delete using (public.is_company_admin(company_id));
-- Editing a report replaces its crew lines, and anyone can remove a photo they added.
drop policy if exists "members delete daily_report_crew" on public.daily_report_crew;
create policy "members delete daily_report_crew" on public.daily_report_crew for delete using (company_id in (select public.my_company_ids()));
drop policy if exists "members delete daily_report_photos" on public.daily_report_photos;
create policy "members delete daily_report_photos" on public.daily_report_photos for delete using (company_id in (select public.my_company_ids()));

select public.check_ref('daily_reports', 'projects', 'project_id');
select public.check_ref('daily_report_crew', 'daily_reports', 'report_id');
select public.check_ref('daily_report_crew', 'labor_rates', 'labor_rate_id');
select public.check_ref('daily_report_photos', 'daily_reports', 'report_id');

-- ================= 4. Pay applications and retainage =================
-- Admin-only: contract amounts and billing.

create table if not exists public.project_contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  contract_amount numeric(14,2) not null default 0,
  retainage_pct numeric(6,3) not null default 5,
  contract_date date,
  owner_name text not null default '',
  owner_address text not null default '',
  architect text not null default '',
  billing_contact text not null default '',
  unique (project_id)
);

-- Schedule of values. Approved change orders are added as lines with ticket_id set.
create table if not exists public.sov_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  position integer not null default 0,
  item_no text not null default '',
  description text not null default '',
  scheduled_value numeric(14,2) not null default 0,
  ticket_id uuid references public.tickets(id) on delete set null
);
create index if not exists sov_lines_project on public.sov_lines (project_id);

create table if not exists public.pay_apps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  number integer not null,
  period_to date not null,
  application_date date not null default current_date,
  status text not null default 'draft' check (status in ('draft','submitted','paid')),
  retainage_pct numeric(6,3) not null default 5,
  notes text not null default '',
  submitted_at timestamptz,
  paid_at date,
  amount_paid numeric(14,2),
  unique (project_id, number)
);

create table if not exists public.pay_app_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  pay_app_id uuid not null references public.pay_apps(id) on delete cascade,
  sov_line_id uuid not null references public.sov_lines(id) on delete cascade,
  this_period numeric(14,2) not null default 0,
  stored numeric(14,2) not null default 0,
  unique (pay_app_id, sov_line_id)
);
create index if not exists pay_app_lines_app on public.pay_app_lines (pay_app_id);

select public.add_admin_policies('project_contracts');
select public.add_admin_policies('sov_lines');
select public.add_admin_policies('pay_apps');
select public.add_admin_policies('pay_app_lines');
select public.check_ref('project_contracts', 'projects', 'project_id');
select public.check_ref('sov_lines', 'projects', 'project_id');
select public.check_ref('sov_lines', 'tickets', 'ticket_id');
select public.check_ref('pay_apps', 'projects', 'project_id');
select public.check_ref('pay_app_lines', 'pay_apps', 'pay_app_id');
select public.check_ref('pay_app_lines', 'sov_lines', 'sov_line_id');

-- ================= 5. Job cost vs. budget =================
-- Admin-only. Labor hours come from daily reports; cost per hour from the price book.

alter table public.labor_rates add column if not exists cost_rate numeric(10,2) not null default 0;

create table if not exists public.project_budgets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  labor_hours numeric(10,2) not null default 0,
  labor_cost numeric(14,2) not null default 0,
  material_cost numeric(14,2) not null default 0,
  equipment_cost numeric(14,2) not null default 0,
  other_cost numeric(14,2) not null default 0,
  unique (project_id)
);

create table if not exists public.job_cost_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  entry_date date not null default current_date,
  category text not null check (category in ('labor','material','equipment','other')),
  description text not null default '',
  vendor text not null default '',
  amount numeric(14,2) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists job_cost_entries_project on public.job_cost_entries (project_id);

select public.add_admin_policies('project_budgets');
select public.add_admin_policies('job_cost_entries');
select public.check_ref('project_budgets', 'projects', 'project_id');
select public.check_ref('job_cost_entries', 'projects', 'project_id');

-- ================= 6. Lien waivers and Nevada lien deadlines =================
-- Admin-only. The waiver text itself lives in the app (lib/lien-forms.ts) so it
-- always matches NRS 108.2457; these tables hold the blanks you fill in.

create table if not exists public.project_lien_info (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_name text not null default '',
  owner_address text not null default '',
  apn text not null default '',
  residential boolean not null default false,
  direct_with_owner boolean not null default false,
  first_furnished date,
  last_furnished date,
  completion_date date,
  noc_recorded date,
  nrl_delivered date,
  lien_recorded date,
  paid_in_full boolean not null default false,
  unique (project_id)
);

create table if not exists public.lien_waivers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  pay_app_id uuid references public.pay_apps(id) on delete set null,
  direction text not null default 'given' check (direction in ('given','received')),
  waiver_type text not null check (waiver_type in ('conditional_progress','unconditional_progress','conditional_final','unconditional_final')),
  status text not null default 'draft' check (status in ('draft','sent','received')),
  claimant text not null default '',
  customer text not null default '',
  property_name text not null default '',
  property_location text not null default '',
  invoice_ref text not null default '',
  payment_amount numeric(14,2) not null default 0,
  payment_period text not null default '',
  disputed_amount numeric(14,2) not null default 0,
  waiver_date date,
  signer_name text not null default '',
  signer_title text not null default '',
  notes text not null default '',
  status_date date,
  created_at timestamptz not null default now()
);
create index if not exists lien_waivers_project on public.lien_waivers (project_id);
create index if not exists lien_waivers_pay_app on public.lien_waivers (pay_app_id);

select public.add_admin_policies('project_lien_info');
select public.add_admin_policies('lien_waivers');
select public.check_ref('project_lien_info', 'projects', 'project_id');
select public.check_ref('lien_waivers', 'projects', 'project_id');
select public.check_ref('lien_waivers', 'pay_apps', 'pay_app_id');
