-- Opioh: hide prices from foremen in the database itself.
--
-- Before this, any signed-in member could read price-book rates, markups and
-- ticket totals straight from the database (the app only hid them on screen).
-- Now a signed-in user can only read and write the non-price columns below.
-- The app reads and writes prices on the server with the service key, after
-- checking the person is an owner or admin, and prices a foreman's ticket from
-- the price book itself.
--
-- Run this in Supabase > SQL Editor after 0002_addons.sql. Safe to run again.
-- Needs SUPABASE_SERVICE_ROLE_KEY set in Vercel (it already is if you can add team members).
--
-- If a later migration adds a non-price column to one of these tables, grant it
-- here too (and add it to the column lists in lib/db/supabase.ts).

do $$
declare
  t text;
  cols text;
  spec record;
begin
  for spec in
    select * from (values
      ('companies',
       'id, name, address, phone, license_no, co_terms, created_at, reminders_enabled, reminder_first_days, reminder_repeat_days, reminder_max, reminder_reply_to, acct_ar_account, acct_income_account, acct_item_name, acct_terms_days'),
      ('labor_rates', 'id, company_id, name, active, created_at'),
      ('materials', 'id, company_id, name, unit, active, created_at'),
      ('equipment', 'id, company_id, name, unit, active, created_at'),
      ('tickets',
       'id, company_id, project_id, number, co_number, work_date, title, description, gc_reference, status, needs_pricing, gc_signer_name, gc_signature, signed_at, submitted_at, approved_at, billed_at, created_by, created_by_name, created_at, reminders_paused, exported_at'),
      ('ticket_labor', 'id, ticket_id, company_id, position, labor_rate_id, description, workers, reg_hours, ot_hours, dt_hours'),
      ('ticket_materials', 'id, ticket_id, company_id, position, material_id, description, quantity, unit'),
      ('ticket_equipment', 'id, ticket_id, company_id, position, equipment_id, description, quantity, unit')
    ) as v(tbl, cols)
  loop
    t := spec.tbl;
    cols := spec.cols;
    execute format('revoke select, insert, update on public.%I from anon, authenticated', t);
    execute format('grant select (%s) on public.%I to authenticated', cols, t);
    -- Company settings and the price book are changed on the server (admins only).
    if t not in ('companies', 'labor_rates', 'materials', 'equipment') then
      execute format('grant insert (%s), update (%s) on public.%I to authenticated', cols, cols, t);
    end if;
  end loop;
end $$;

-- Row-level security still applies on top of these column rules, so a person
-- only ever sees their own company's rows.
