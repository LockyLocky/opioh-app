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
