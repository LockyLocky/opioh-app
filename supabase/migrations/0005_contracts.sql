-- Opioh: original contracts with general contractors.
--
-- A contract (your proposal) holds the scope, inclusions and exclusions, your
-- cost estimate, the price, the schedule of values, retainage and terms. The
-- GC accepts it online through a private link. Once accepted it sets up the
-- job's pay applications, budget and lien details.
--
-- Run this once in Supabase > SQL Editor, after 0001-0004. It only adds
-- things, so existing data is untouched. Safe to run again.

create table if not exists public.contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  number integer not null,
  title text not null default '',
  status text not null default 'draft' check (status in ('draft','sent','accepted','declined')),
  project_name text not null default '',
  project_address text not null default '',
  gc_name text not null default '',
  gc_contact_name text not null default '',
  gc_contact_email text not null default '',
  owner_name text not null default '',
  owner_address text not null default '',
  architect text not null default '',
  scope text not null default '',
  inclusions text not null default '',
  exclusions text not null default '',
  clarifications text not null default '',
  start_date date,
  completion_date date,
  schedule_notes text not null default '',
  pricing text not null default 'estimate' check (pricing in ('estimate','lump_sum')),
  lump_sum numeric(14,2) not null default 0,
  markup_pct numeric(6,3) not null default 15,
  material_tax_pct numeric(6,3) not null default 0,
  estimate jsonb not null default '[]'::jsonb,
  sov jsonb not null default '[]'::jsonb,
  contract_amount numeric(14,2) not null default 0,
  retainage_pct numeric(6,3) not null default 5,
  payment_terms text not null default '',
  terms text not null default '',
  valid_until date,
  sub_signer_name text not null default '',
  sub_signer_title text not null default '',
  share_token text,
  sent_at timestamptz,
  viewed_at timestamptz,
  accepted_at timestamptz,
  declined_at timestamptz,
  decline_reason text not null default '',
  gc_signer_name text not null default '',
  gc_signer_title text not null default '',
  gc_signer_email text not null default '',
  gc_signature text,
  accept_method text check (accept_method in ('online','paper')),
  accept_ip text not null default '',
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, number)
);
create index if not exists contracts_project on public.contracts (project_id);
create unique index if not exists contracts_share_token on public.contracts (share_token) where share_token is not null;

-- Only one accepted contract per job.
create unique index if not exists contracts_one_accepted on public.contracts (project_id) where status = 'accepted';

-- Admin-only: contracts hold your prices and estimate. Foremen can't read them.
select public.add_admin_policies('contracts');
select public.check_ref('contracts', 'projects', 'project_id');

-- The job's billing setup remembers which contract it came from.
alter table public.project_contracts add column if not exists contract_id uuid references public.contracts(id) on delete set null;
select public.check_ref('project_contracts', 'contracts', 'contract_id');

-- Same subscription rule as every other table (0004_billing.sql): changes need a live subscription.
do $$ begin
  if exists (select 1 from pg_proc where proname = 'company_can_write') then
    drop policy if exists "paid insert contracts" on public.contracts;
    drop policy if exists "paid update contracts" on public.contracts;
    drop policy if exists "paid delete contracts" on public.contracts;
    create policy "paid insert contracts" on public.contracts as restrictive for insert to authenticated with check (public.company_can_write(company_id));
    create policy "paid update contracts" on public.contracts as restrictive for update to authenticated using (public.company_can_write(company_id)) with check (public.company_can_write(company_id));
    create policy "paid delete contracts" on public.contracts as restrictive for delete to authenticated using (public.company_can_write(company_id));
  end if;
end $$;

-- The GC's signing page reads and writes one contract by its private link,
-- on the server with the service key. Nothing here is opened to the public.
