-- Opioh change order app: first schema.
-- Every row belongs to a company. Row-level security makes sure people only
-- ever see their own company's data. Run this once in Supabase > SQL Editor.

create extension if not exists pgcrypto;

-- ---------- Companies and people ----------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  phone text not null default '',
  license_no text not null default '',
  labor_markup_pct numeric(6,3) not null default 15,
  material_markup_pct numeric(6,3) not null default 10,
  equipment_markup_pct numeric(6,3) not null default 10,
  material_tax_pct numeric(6,3) not null default 8.265,
  co_terms text not null default 'This change order covers only the work described above. Pricing is based on signed time and material tickets. Please sign and return to authorize billing.',
  created_at timestamptz not null default now()
);

create table public.company_members (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  role text not null default 'foreman' check (role in ('owner','admin','foreman')),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index on public.company_members (user_id);

-- Helpers used by the security rules. "security definer" lets them read
-- company_members without tripping over that table's own rules.
create or replace function public.my_company_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select company_id from public.company_members where user_id = auth.uid()
$$;

create or replace function public.is_company_admin(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.company_members
    where user_id = auth.uid() and company_id = cid and role in ('owner','admin')
  )
$$;

-- Called right after someone signs up: creates their company and makes them the owner.
create or replace function public.create_company_for_me(company_name text, my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.company_members where user_id = auth.uid()) then
    select company_id into cid from public.company_members where user_id = auth.uid() limit 1;
    return cid;
  end if;
  insert into public.companies (name) values (left(trim(company_name), 120)) returning id into cid;
  insert into public.company_members (company_id, user_id, full_name, email, role)
  values (cid, auth.uid(), left(trim(my_name), 120), coalesce((select email from auth.users where id = auth.uid()), ''), 'owner');
  return cid;
end $$;
revoke all on function public.create_company_for_me(text, text) from public, anon;
grant execute on function public.create_company_for_me(text, text) to authenticated;

-- ---------- The firm's price book ----------

create table public.labor_rates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  reg_rate numeric(10,2) not null default 0,
  ot_rate numeric(10,2) not null default 0,
  dt_rate numeric(10,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  unit text not null default 'ea',
  unit_cost numeric(12,4) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  unit text not null default 'hr',
  rate numeric(10,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Jobs ----------

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  number text not null default '',
  address text not null default '',
  gc_name text not null default '',
  gc_contact_name text not null default '',
  gc_contact_email text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- T&M tickets (each one becomes a change order) ----------

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete restrict,
  number integer not null,
  co_number integer,
  work_date date not null default current_date,
  title text not null default '',
  description text not null default '',
  gc_reference text not null default '',
  status text not null default 'draft' check (status in ('draft','signed','submitted','approved','billed')),
  -- Markups are copied from the company when the ticket is made, so later
  -- changes to company settings never change an old change order.
  labor_markup_pct numeric(6,3) not null default 0,
  material_markup_pct numeric(6,3) not null default 0,
  equipment_markup_pct numeric(6,3) not null default 0,
  material_tax_pct numeric(6,3) not null default 0,
  total numeric(12,2) not null default 0,
  needs_pricing boolean not null default false,
  gc_signer_name text,
  gc_signature text, -- PNG image as a data URL
  signed_at timestamptz,
  submitted_at timestamptz,
  approved_at timestamptz,
  billed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, number)
);
create index on public.tickets (company_id, status);

-- Lines are stored with the rates used at the time, for the same reason.
create table public.ticket_labor (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  position integer not null default 0,
  labor_rate_id uuid references public.labor_rates(id) on delete set null,
  description text not null default '',
  workers numeric(6,2) not null default 1,
  reg_hours numeric(6,2) not null default 0,
  ot_hours numeric(6,2) not null default 0,
  dt_hours numeric(6,2) not null default 0,
  reg_rate numeric(10,2) not null default 0,
  ot_rate numeric(10,2) not null default 0,
  dt_rate numeric(10,2) not null default 0
);

create table public.ticket_materials (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  position integer not null default 0,
  material_id uuid references public.materials(id) on delete set null,
  description text not null default '',
  quantity numeric(12,2) not null default 0,
  unit text not null default 'ea',
  unit_cost numeric(12,4) -- null = still needs a price
);

create table public.ticket_equipment (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  position integer not null default 0,
  equipment_id uuid references public.equipment(id) on delete set null,
  description text not null default '',
  quantity numeric(10,2) not null default 0,
  unit text not null default 'hr',
  rate numeric(10,2)
);

create table public.ticket_photos (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  storage_path text not null,
  caption text not null default '',
  created_at timestamptz not null default now()
);

create index on public.ticket_labor (ticket_id);
create index on public.ticket_materials (ticket_id);
create index on public.ticket_equipment (ticket_id);
create index on public.ticket_photos (ticket_id);

-- ---------- Security rules ----------

alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.labor_rates enable row level security;
alter table public.materials enable row level security;
alter table public.equipment enable row level security;
alter table public.projects enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_labor enable row level security;
alter table public.ticket_materials enable row level security;
alter table public.ticket_equipment enable row level security;
alter table public.ticket_photos enable row level security;

-- Company: members read, owners/admins edit.
create policy "members read company" on public.companies for select
  using (id in (select public.my_company_ids()));
create policy "admins update company" on public.companies for update
  using (public.is_company_admin(id)) with check (public.is_company_admin(id));

-- Team list: members read their own company's people. Adding people is done
-- on the server with the service key, after checking the caller is an admin.
create policy "members read team" on public.company_members for select
  using (company_id in (select public.my_company_ids()));

-- Price book and projects: everyone in the company reads, admins change.
do $$
declare t text;
begin
  foreach t in array array['labor_rates','materials','equipment','projects'] loop
    execute format('create policy "members read %1$s" on public.%1$I for select using (company_id in (select public.my_company_ids()))', t);
    execute format('create policy "admins insert %1$s" on public.%1$I for insert with check (public.is_company_admin(company_id))', t);
    execute format('create policy "admins update %1$s" on public.%1$I for update using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id))', t);
    execute format('create policy "admins delete %1$s" on public.%1$I for delete using (public.is_company_admin(company_id))', t);
  end loop;
end $$;

-- Foremen can add projects too (they are often first to hear about a new job).
create policy "members insert projects" on public.projects for insert
  with check (company_id in (select public.my_company_ids()));

-- Tickets and their lines: anyone in the company can read and write.
-- Deleting a ticket is limited to admins.
do $$
declare t text;
begin
  foreach t in array array['tickets','ticket_labor','ticket_materials','ticket_equipment','ticket_photos'] loop
    execute format('create policy "members read %1$s" on public.%1$I for select using (company_id in (select public.my_company_ids()))', t);
    execute format('create policy "members insert %1$s" on public.%1$I for insert with check (company_id in (select public.my_company_ids()))', t);
    execute format('create policy "members update %1$s" on public.%1$I for update using (company_id in (select public.my_company_ids())) with check (company_id in (select public.my_company_ids()))', t);
  end loop;
end $$;
create policy "admins delete tickets" on public.tickets for delete using (public.is_company_admin(company_id));
create policy "members delete ticket_labor" on public.ticket_labor for delete using (company_id in (select public.my_company_ids()));
create policy "members delete ticket_materials" on public.ticket_materials for delete using (company_id in (select public.my_company_ids()));
create policy "members delete ticket_equipment" on public.ticket_equipment for delete using (company_id in (select public.my_company_ids()));
create policy "members delete ticket_photos" on public.ticket_photos for delete using (company_id in (select public.my_company_ids()));

-- Lines must belong to a ticket of the same company.
create or replace function public.check_line_company()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.tickets where id = new.ticket_id and company_id = new.company_id) then
    raise exception 'ticket and line belong to different companies';
  end if;
  return new;
end $$;
create trigger ticket_labor_company before insert or update on public.ticket_labor for each row execute function public.check_line_company();
create trigger ticket_materials_company before insert or update on public.ticket_materials for each row execute function public.check_line_company();
create trigger ticket_equipment_company before insert or update on public.ticket_equipment for each row execute function public.check_line_company();
create trigger ticket_photos_company before insert or update on public.ticket_photos for each row execute function public.check_line_company();

-- A ticket's project must be in the same company.
create or replace function public.check_ticket_project()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.projects where id = new.project_id and company_id = new.company_id) then
    raise exception 'project belongs to a different company';
  end if;
  return new;
end $$;
create trigger tickets_project before insert or update on public.tickets for each row execute function public.check_ticket_project();

-- ---------- Photo storage ----------
-- Private bucket. Files live under "<company_id>/<ticket_id>/<file>".

insert into storage.buckets (id, name, public) values ('ticket-photos', 'ticket-photos', false)
on conflict (id) do nothing;

create policy "members read photos" on storage.objects for select
  using (bucket_id = 'ticket-photos' and (storage.foldername(name))[1]::uuid in (select public.my_company_ids()));
create policy "members upload photos" on storage.objects for insert
  with check (bucket_id = 'ticket-photos' and (storage.foldername(name))[1]::uuid in (select public.my_company_ids()));
create policy "members delete photos" on storage.objects for delete
  using (bucket_id = 'ticket-photos' and (storage.foldername(name))[1]::uuid in (select public.my_company_ids()));
