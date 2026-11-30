-- Opioh: subscriptions (Stripe) and the getting-started checklist.
--
-- Adds billing columns to companies and blocks every change to a company's
-- data unless its subscription is live. Someone who signs up but hasn't paid
-- sees the sample company (kept in the app, not in the database) and can't
-- write anything here, even by calling the database directly.
--
-- Run this in Supabase > SQL Editor AFTER the Stripe settings are in Vercel and
-- the new version of the app is deployed (see README, "Subscriptions").
-- Safe to run again.

alter table public.companies add column if not exists billing_status text not null default 'none';
alter table public.companies add column if not exists stripe_customer_id text;
alter table public.companies add column if not exists stripe_subscription_id text;
alter table public.companies add column if not exists billing_period_end timestamptz;
alter table public.companies add column if not exists billing_cancel_at_period_end boolean not null default false;
alter table public.companies add column if not exists onboarding jsonb not null default '{}'::jsonb;

do $$ begin
  alter table public.companies add constraint companies_billing_status_check check (billing_status in
    ('none','comp','trialing','active','past_due','unpaid','canceled','incomplete','incomplete_expired','paused'));
exception when duplicate_object then null; end $$;

create unique index if not exists companies_stripe_customer_idx on public.companies (stripe_customer_id) where stripe_customer_id is not null;

-- Companies that already exist when this first runs keep working for free
-- ("comp"), so nobody already using the app gets locked out. Only runs once:
-- the marker below remembers it.
create table if not exists public.opioh_migrations (name text primary key, ran_at timestamptz not null default now());
alter table public.opioh_migrations enable row level security; -- nobody but the service key reads it
do $$ begin
  if not exists (select 1 from public.opioh_migrations where name = '0004_billing') then
    update public.companies set billing_status = 'comp' where billing_status = 'none';
    insert into public.opioh_migrations (name) values ('0004_billing');
  end if;
end $$;

-- Signed-in users can't read or change billing columns at all. (0003 already
-- limits them to a list of columns on companies; this keeps it that way.)
revoke update on public.companies from anon, authenticated;

-- True when the company's subscription lets it change data.
-- Keep in step with WRITABLE in lib/billing.ts.
create or replace function public.company_can_write(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.companies where id = cid and billing_status in ('comp','trialing','active','past_due'))
$$;
revoke all on function public.company_can_write(uuid) from public, anon;
grant execute on function public.company_can_write(uuid) to authenticated;

-- A "restrictive" rule is added on top of the existing ones: every insert,
-- update and delete on a company table also needs a live subscription.
do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'company_id' and c.table_name <> 'company_members'
  loop
    execute format('drop policy if exists "paid insert %1$s" on public.%1$I', t);
    execute format('drop policy if exists "paid update %1$s" on public.%1$I', t);
    execute format('drop policy if exists "paid delete %1$s" on public.%1$I', t);
    execute format('create policy "paid insert %1$s" on public.%1$I as restrictive for insert to authenticated with check (public.company_can_write(company_id))', t);
    execute format('create policy "paid update %1$s" on public.%1$I as restrictive for update to authenticated using (public.company_can_write(company_id)) with check (public.company_can_write(company_id))', t);
    execute format('create policy "paid delete %1$s" on public.%1$I as restrictive for delete to authenticated using (public.company_can_write(company_id))', t);
  end loop;
end $$;

-- Same for photo uploads and deletes.
drop policy if exists "paid upload photos" on storage.objects;
drop policy if exists "paid delete photos" on storage.objects;
create policy "paid upload photos" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'ticket-photos' or public.company_can_write(((storage.foldername(name))[1])::uuid));
create policy "paid delete photos" on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'ticket-photos' or public.company_can_write(((storage.foldername(name))[1])::uuid));

-- To give a pilot customer free access, run (with their company's name):
--   update public.companies set billing_status = 'comp' where name = 'Their Company';
