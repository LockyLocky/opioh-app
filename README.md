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

Roles: **Owner** and **Office admin** see prices, edit the price book and settings, and move change
orders between stages. **Foremen** log tickets, photos and signatures, and don't see dollars.

## Try it with no setup (demo mode)

If Supabase isn't configured, the app runs in **demo mode**: no login, a sample company
(Sierra Peak Electric, Reno) with 11 tickets across every stage, kept in memory. Changes reset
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
laptop and opens the email on their phone. **Settings → Setup check** in the app (owners only) shows
whether photo storage and the service key are working.

### Optional: load sample data into Supabase

To show a prospect realistic data on the real site, copy `.env.example` to `.env.local`, fill in the
three Supabase values, then:

```bash
npm run seed -- demo@opioh.com ChooseAPassword123
```

That creates a separate "Sierra Peak Electric" company with that login. It never touches other companies.

## For developers

- Next.js 16 (App Router, server actions), React 19, Tailwind 4, Supabase (`@supabase/ssr`), `pdf-lib`.
- `lib/db/repo.ts` is the storage interface. `lib/db/supabase.ts` is the real one, `lib/db/demo.ts` the
  in-memory one. Pages call `getContext()` from `lib/db/index.ts`.
- Every table has `company_id` and row-level security (`supabase/migrations/0001_init.sql`). The service
  key is only used to add team members (after an admin check) and by the seed script.
- Pricing is a pure function in `lib/pricing.ts` with tests: `npm test`.
- Checks: `npm run typecheck`, `npm run lint`, `npm run build`.
- Secrets: never commit `.env*` files (they're git-ignored). Use `.env.example` for names only.

## Not in this first version (on purpose)

- Accounting integrations (QuickBooks, Sage, Foundation). Add when pilots ask.
- Rolling several tickets into one change order. Today one signed ticket = one change order.
- Emailing the change order from the app. The "Email GC" button opens your own email with the text
  filled in; attach the PDF.
- GC approval inside the app. The office marks it approved when the signed change order comes back.
- Offline mode for job sites with no signal.
