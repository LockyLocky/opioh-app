# Opioh app

Turns signed T&M tickets into priced change orders, and tracks each one until it is billed.
Built for commercial specialty subcontractors (electrical, mechanical, plumbing, fire protection).
Served at **app.opioh.com**. The marketing site lives in the separate `Opioh-Website` repo.

## What it does

1. **Field entry (phone).** A foreman logs crew hours (regular, overtime, double time), materials
   from the price book (or anything typed in, for the office to price), and equipment. Snaps photos
   of the work or of a paper ticket. Hands the phone to the GC's super to sign on screen. The signing
   screen shows quantities only, never dollars.
2. **Auto-pricing.** Every line is priced from the firm's own labor rates, material costs and equipment
   rates, plus sales tax on materials and the firm's markup on labor, materials and equipment. Rates and
   markups are copied onto the ticket, so later price changes never alter an old change order.
3. **Change order PDF.** One click builds a clean change order with the company header, the GC, the
   priced lines, the markup, the total, the field signature and a blank approval line.
4. **Tracking board.** Signed → Submitted → Approved → Billed, with the dollars and the days sitting in
   each stage. Cards turn red when they've waited too long (3 days signed, 14 submitted, 30 approved).

### Original contracts

Before any change order, there's the original contract. **Contracts** (owners and admins) builds it:

- **Scope, inclusions, exclusions and clarifications**, schedule dates, retainage, payment terms and your
  terms and conditions. Your latest exclusions, terms and wording carry over to the next contract.
- **Estimate from the price book** (yours only, the GC never sees it): labor hours at your cost per hour,
  materials and equipment at price-book cost, lump material and sub lines, sales tax, then overhead and
  profit. Use the estimated price, or type a lump sum and see your margin.
- **Schedule of values** that must add up to the price (one click spreads the price across the lines).
- **Send for signature.** Locks the proposal and emails the GC a private link plus the PDF. The GC reads it on
  any phone or computer and signs on screen, or declines with a note. You see when they opened it. Signed on
  paper or on the GC's own subcontract form? Record that instead.
- **When it's accepted, the job is set up:** the contract sum, retainage and schedule of values for pay
  applications, the estimate as the job budget (unless you already set one), and the owner for lien notices
  and waivers. Change orders then add to the contract sum: the contract page, each change order and the
  change order PDF show original contract + approved change orders = contract sum to date.

The default terms are plain-English wording that has been reviewed by an attorney. Each company can edit them,
and its edits carry forward to its next contract. The app still notes they are **not legal advice** for a specific job.

### Add-ons

5. **GC follow-up emails.** Change orders sitting with the GC get a polite reminder email on a schedule
   you set (for example after 7 days, then weekly, up to 3 times), with the PDF linked. You can send one
   now or pause them on any change order. Every email sent is listed on the change order.
6. **Export to accounting.** Download approved change orders as a file QuickBooks Online, QuickBooks
   Desktop (IIF), Sage or Foundation can import, then mark them exported (and billed) in one click.
   No live connection to your accounting system: you download a file and import it.
7. **Daily reports.** Foremen log each day's crew and hours, weather, work done, delays, deliveries,
   visitors and photos from their phone. The office gets a clean PDF per day.
8. **Pay applications.** Monthly billing laid out like the AIA G702 and G703: schedule of values,
   work this period, stored materials, retainage, and the amount due. Approved change orders are added
   to the next pay application automatically and move to Billed when it's sent. A final application
   releases retainage.
9. **Job cost vs. budget.** Labor hours from daily reports (at your cost rates) plus the supplier,
   rental and sub costs you log, against each job's estimate, with a projected final cost.
10. **Lien waivers and Nevada lien deadlines.** Nevada's four statutory waiver forms (NRS 108.2457), word
    for word, as PDFs to sign. Sending a pay application drafts the conditional waiver; recording the
    payment drafts the unconditional one. Track waivers you collect from suppliers and subs too. Each
    job shows its lien deadlines (notice of right to lien, 15-day notice of intent on residential work,
    recording a lien, and enforcing it). The deadlines are a reminder tool, not legal advice: check
    dates with a construction attorney before you rely on them.

Pay applications, job cost, lien waivers, exports and follow-up emails are for owners and office admins
only. Foremen see daily reports, never dollars.

Roles: **Owner** and **Office admin** see prices, edit the price book and settings, and move change
orders between stages. **Foremen** log tickets, photos and signatures, and don't see dollars.

## Try it with no setup (demo mode)

If Supabase isn't configured, the app runs in **demo mode**: no login, a sample company
(Copperhawk Electric, Reno) with 11 tickets across every stage, kept in memory. Changes reset
from time to time. Good for a look around or a quick Vercel preview; not for real data.

```bash
npm install
npm run dev        # open http://localhost:3000
```

## Going live: what you need to set up

You'll do this once. It takes about 30 minutes. Nothing here costs money on the free tiers.

### 1. Supabase (database, logins, photo storage)

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and click **New project**. Name it
   `opioh-app`, pick region **West US**, and save the database password somewhere safe.
2. When it's ready, open **SQL Editor → New query**, paste the whole of
   [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql), and click **Run**. You should
   see "Success. No rows returned."
3. Open **Authentication → Sign In / Providers → Email**. For the pilot, turn **off** "Confirm email" so
   new accounts work right away. (Leave it on if you'd rather people confirm by email.)
4. Open **Authentication → URL Configuration**. Set **Site URL** to `https://app.opioh.com` and add
   `https://app.opioh.com/**` and `http://localhost:3000/**` under Redirect URLs.
5. Open **Project Settings → API Keys** (or the **Connect** button) and copy three values:
   the **Project URL**, the **anon / publishable** key, and the **service_role / secret** key.
   The service key can do anything in the database. Only ever paste it into Vercel or `.env.local`,
   never into code, chat, or email.

### 2. Vercel (hosting)

1. In [vercel.com/new](https://vercel.com/new), import the `LockyLocky/opioh-app` repo. Framework: Next.js
   (it detects it). Don't deploy yet.
2. Under **Environment Variables**, add:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL from Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role / secret key |

3. Click **Deploy**.
4. In the project, open **Settings → Domains**, add `app.opioh.com`, and follow the DNS instruction it
   shows (usually a `CNAME` record for `app` pointing to `cname.vercel-dns.com`) wherever opioh.com's DNS
   is managed.

To get a click-through demo on Vercel *without* Supabase, deploy with no Supabase variables, or set
`DEMO_MODE=1` on Preview only.

### 3. First login

Go to `https://app.opioh.com/signup`, enter your name, a company and a password. You'll be the owner.
Then, in **Settings**:

- **Company & markups:** address, phone, license number, markups and sales tax (Washoe County is 8.265%).
- **Price book:** labor rates, materials, equipment.
- **Team:** add each foreman with a temporary password and text it to them.

For a pilot firm, either have their owner sign up, or sign up for them and add them as an owner.

### 4. Email from opioh.com (via Resend)

Supabase's built-in email only sends a few messages an hour, which breaks sign-ups. Send through Resend instead:

1. **Resend → API Keys → Create API Key.** Name it `Supabase auth`, permission **Sending access**, domain
   **opioh.com**. Copy it. (Delete any old Resend key that was ever committed to a repo.)
2. **Supabase → Authentication → Emails → SMTP Settings →** turn on **Enable custom SMTP** and fill in:
   sender email `noreply@opioh.com`, sender name `Opioh`, host `smtp.resend.com`, port `465`,
   username `resend`, password = the key from step 1. Save.
3. **Supabase → Authentication → Emails → Templates.** For each of these, set the subject and paste the
   whole file from `supabase/templates/`:
   - Confirm signup: subject `Confirm your Opioh account`, file `confirm-signup.html`
   - Reset password: subject `Reset your Opioh password`, file `reset-password.html`
   - Change email address: subject `Confirm your new email for Opioh`, file `change-email.html`
4. **Supabase → Authentication → Sign In / Providers → Email:** turn **Confirm email** back on.

The links in these emails go to `app.opioh.com/auth/confirm`, which works even if someone signs up on a
laptop and opens the email on their phone.

### 5. Turn on the add-ons (follow-up emails, daily reports, pay apps, job cost, lien waivers)

Do this once, after steps 1 to 4. About 10 minutes.

1. **Supabase → SQL Editor → New query.** Paste the whole of
   [`supabase/migrations/0002_addons.sql`](supabase/migrations/0002_addons.sql) and click **Run**. It only
   adds new tables and columns, so your existing tickets are untouched, and it's safe to run again.
   Then do the same with [`supabase/migrations/0003_server_pricing.sql`](supabase/migrations/0003_server_pricing.sql).
   That one locks prices away from foremen in the database itself. Run it only after this version of the app
   is live on Vercel (the older version reads prices the old way and would stop working), and make sure
   `SUPABASE_SERVICE_ROLE_KEY` is set in Vercel (it is if you can add team members).
2. **Resend → API Keys → Create API Key.** Name it `Opioh app`, permission **Sending access**, domain
   **opioh.com**. Copy it. (This is a second key, separate from the one Supabase uses for logins.)
3. **Make a cron password.** Any long random string works. The easiest way is a password manager's
   generator (1Password, Bitwarden, Apple Passwords): 32 or more letters and numbers, no spaces. It stops
   strangers from triggering the follow-up emails.
4. **Vercel → your project → Settings → Environment Variables.** Add these for Production:

   | Name | Value |
   | --- | --- |
   | `RESEND_API_KEY` | the key from step 2 |
   | `CRON_SECRET` | the password from step 3 |
   | `EMAIL_FROM_ADDRESS` | optional, defaults to `noreply@opioh.com` |

5. **Vercel → Deployments →** the latest one **→ ⋯ → Redeploy**, so the new values take effect.
   Vercel reads `vercel.json` and runs the follow-up job every weekday at 15:00 UTC (7 AM Pacific in
   winter, 8 AM in summer). You can see it under **Settings → Cron Jobs**.
6. **In the app:** on the **Settings** page, turn on **GC follow-up reminders**, choose the timing,
   and fill in **GC replies go to** with your office email so GCs' replies come to you. In **Price book**, fill in
   **Your cost $/hr** for each labor class so job cost has real numbers.

### 5b. Turn on Contracts

**Supabase → SQL Editor:** paste and run [`supabase/migrations/0005_contracts.sql`](supabase/migrations/0005_contracts.sql)
(after 0001 through 0004). It only adds a table and one column, so nothing existing changes. Until it's run, the
Contracts page tells you to run it and the rest of the app works as before. Emails to GCs use the same
`RESEND_API_KEY` as follow-ups; without it, copy the signing link from the contract page and send it yourself.

### 6. Subscriptions (Stripe)

New sign-ups look around a sample company (Copperhawk Electric) and can't change anything. Once they pay
through Stripe, they get their own blank company and a **Getting started** checklist. Until the Stripe
values below are in Vercel there's no paywall, so deploying this changes nothing by itself.

1. **Stripe → Product catalog → Add product.** Name it `Opioh`, add a **Recurring** monthly price (the amount
   you want to charge). Save, open the price, and copy its ID (starts with `price_`).
2. **Stripe → Developers → API keys.** Copy the **Secret key** (starts with `sk_`). Like the Supabase service key,
   only paste it into Vercel.
3. **Stripe → Developers → Webhooks → Add endpoint.** URL `https://app.opioh.com/api/stripe/webhook`. Events:
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`. Save, then
   reveal and copy the **Signing secret** (starts with `whsec_`).
4. **Stripe → Settings → Billing → Customer portal.** Turn on: update payment method, view invoices, cancel
   subscription. Save (the "Manage billing" button needs this).
5. **Vercel → Settings → Environment Variables (Production):** `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`,
   `STRIPE_WEBHOOK_SECRET`. Then **Deployments → ⋯ → Redeploy**.
6. **Supabase → SQL Editor:** paste and run
   [`supabase/migrations/0004_billing.sql`](supabase/migrations/0004_billing.sql). Companies that already exist
   get free ("complimentary") access, so nobody is locked out. From then on the database itself refuses changes
   from a company without a live subscription.

To try it without real money, use Stripe's **test mode** keys and price, and pay with card `4242 4242 4242 4242`
(any future date, any CVC). Switch to the live keys and live price when you're ready.

To give a pilot customer free access, run this in the SQL Editor with their company name:
`update public.companies set billing_status = 'comp' where name = 'Their Company';`

### Optional: load sample data into Supabase

To show a prospect realistic data on the real site, copy `.env.example` to `.env.local`, fill in the
three Supabase values, then:

```bash
npm run seed -- demo@opioh.com ChooseAPassword123
```

That creates a separate "Copperhawk Electric" company with that login, including sample contracts, daily
reports, pay applications, budgets and lien waivers. It never touches other companies. Run the SQL in steps 5
and 5b first.

## For developers

- Next.js 16 (App Router, server actions), React 19, Tailwind 4, Supabase (`@supabase/ssr`), `pdf-lib`.
- `lib/db/repo.ts` is the storage interface. `lib/db/supabase.ts` is the real one, `lib/db/demo.ts` the
  in-memory one. Pages call `getContext()` from `lib/db/index.ts`.
- Every table has `company_id` and row-level security (`supabase/migrations/0001_init.sql`). Add-on
  tables are in `0002_addons.sql`: dollar tables are admin-only, and triggers reject a row that points at
  another company's ticket, project or pay app. The add-on tables go through the generic
  `list/get/insert/update/remove` calls on the `Repo`; numeric column names must be listed in `NUM` in
  `lib/db/supabase.ts`.
- Prices are hidden from foremen in the database too (`0003_server_pricing.sql`): signed-in users can only
  read and write non-price columns of the company, price book and ticket tables. `lib/db/supabase.ts` reads
  and writes prices with the service key after its own role check, always filtered by `company_id`, and
  prices a foreman's ticket from the price book (`applyPriceBook` in `lib/pricing.ts`). A new non-price
  column on those tables needs a grant in a migration and an entry in the column lists in `supabase.ts`.
- Pure, tested logic: `lib/reminders.ts`, `lib/export.ts`, `lib/payapp.ts`, `lib/jobcost.ts`, `lib/lien.ts`,
  `lib/billing.ts`, `lib/stripe.ts`, `lib/onboarding.ts`, `lib/contracts.ts`.
- Subscriptions: `getContext()` picks access from `companies.billing_status` (`lib/billing.ts`). Never paid →
  the in-memory sample company behind `readOnlyRepo` (`lib/db/readonly.ts`); subscription ended → their own data
  behind `readOnlyRepo`. Every Repo write must be listed in `REPO_WRITES` (a test enforces it); side effects that
  aren't Repo writes (like emails) call `repo.assertWritable()` first. `0004_billing.sql` adds restrictive RLS so
  the database refuses writes too. Billing columns are read and written only with the service key. Stripe calls
  are plain `fetch` in `lib/stripe.ts`; the webhook is `app/api/stripe/webhook/route.ts`.
- Contracts: one `contracts` table (`0005_contracts.sql`, admin-only) with the estimate and schedule of values
  as JSON. Pure logic in `lib/contracts.ts` (tested), storage and "set up the job when accepted" in
  `lib/contracts-store.ts`. The GC signing page is `app/accept/[token]` (public in `proxy.ts`): it finds the
  contract by its random link with the service key (`lib/contracts-public.ts`) and only ever touches that one
  company. Pages outside Contracts use `listContractsSafe`, so they keep working before 0005 is run.
- `lib/lien-forms.ts` holds the statutory waiver text. Don't edit it unless the Legislature amends NRS 108.2457.
- The follow-up job is `app/api/cron/reminders/route.ts`, called by Vercel Cron with `CRON_SECRET`. The service
  key is only used to add team members (after an admin check) and by the seed script.
- Pricing is a pure function in `lib/pricing.ts` with tests: `npm test`.
- Checks: `npm run typecheck`, `npm run lint`, `npm run build`.
- Secrets: never commit `.env*` files (they're git-ignored). Use `.env.example` for names only.

## Not in this first version (on purpose)

- Live accounting integrations. Exports are files you import; a live QuickBooks connection can come later.
- Rolling several tickets into one change order. Today one signed ticket = one change order.
- Emailing the first copy of a change order from the app. The "Email GC" button opens your own email with
  the text filled in; attach the PDF. (Follow-up reminders are sent by the app.)
- Sending pay applications or lien waivers from the app, or e-signatures on them. Download the PDF, sign,
  and send as usual.
- Notice of right to lien and notice of lien documents. The app tracks their deadlines; have them
  prepared and served or recorded as usual.
- GC approval inside the app. The office marks it approved when the signed change order comes back.
- Offline mode for job sites with no signal.
