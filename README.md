# Resale Ledger

Bookkeeping for reselling: eBay sales, things you sell in person, the stock you
buy, and running expenses. It works in a browser and on your iPhone's Home Screen
like an app.

- **Sales:** sale price, postage charged, fees, postage paid, refunds and the
  profit on each sale.
- **Purchases:** what you bought, where and for how much, with a photo of the
  receipt. Split a bulk lot into individual items.
- **Stock:** every item you have to sell, what it cost you, and whether it's
  listed or sold. Selling an item marks it sold automatically.
- **Expenses:** mailers, fuel, subscriptions, with receipt photos.
- **Overview:** profit for this month, last month, this tax year, last tax year
  or all time, plus a month-by-month breakdown.
- **Export:** download a CSV of any of the above for your accountant or tax return.

Connecting your eBay account to bring sales in automatically is the next step
(see [Roadmap](#roadmap)).

---

## Put it online (about 20 minutes, all free)

You need three free accounts: **GitHub** (where the code lives), **Supabase**
(the database, login and receipt storage) and **Vercel** (which runs the website).

### 1. Set up the database on Supabase

1. Go to [supabase.com](https://supabase.com), sign up and click **New project**.
   Pick a name, set a database password (save it somewhere) and choose the region
   closest to you.
2. When the project is ready, open **SQL Editor** in the left menu and click
   **New query**.
3. Open [`supabase/migrations/20261215000000_bookkeeping.sql`](supabase/migrations/20261215000000_bookkeeping.sql)
   in this repository, copy all of it, paste it into the editor and click **Run**.
   You should see "Success. No rows returned". (Once the site is online, its
   **`/setup-check/script`** page has the same script with a Copy button.)
   The script is safe to run again at any time: it adds whatever is missing
   and keeps your data.
4. Open **Project Settings → API Keys** (or click **Connect** at the top) and keep
   the page open. You'll need the **Project URL** and the **Publishable key**
   (starts with `sb_publishable_`) in the next step.

### 2. Put the website on Vercel

1. Go to [vercel.com](https://vercel.com) and sign up with your GitHub account.
2. Click **Add New → Project** and import the `ebay-bookkeeping` repository.
3. Open **Environment Variables** and add these two:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Your Supabase Publishable key |

4. Click **Deploy**. When it finishes, Vercel shows your site's address, something
   like `https://ebay-bookkeeping-abc.vercel.app`.

### 3. Tell Supabase your site's address

In Supabase, open **Authentication → URL Configuration**:

- **Site URL:** your Vercel address, e.g. `https://ebay-bookkeeping-abc.vercel.app`
- **Redirect URLs:** add `https://ebay-bookkeeping-abc.vercel.app/auth/callback`

This makes the "confirm your email" link take you back to your site.

### 4. Create your account, then lock the door

1. In Supabase, open **Authentication → Sign In / Providers → Email** and turn off
   **Confirm email**. Supabase's built-in email only sends a couple of emails an
   hour, and only to people on your Supabase team, so the confirmation email
   often never arrives and sign-up fails.
2. Open your site, tap **Create account**, and enter your email and a password.
   You'll go straight in.
3. Back in Supabase, open **Authentication → Sign In / Providers** and turn off
   **Allow new users to sign up**. Now nobody else can make an account on your site.
   (Even if they could, each account only ever sees its own data.)

### 5. Add it to your iPhone

Open your site in **Safari**, tap the **Share** button, then **Add to Home Screen**.
It gets its own icon and opens full screen, like an app.

---

## If you can't sign in

Open **`/setup-check`** on your site (there's also a link under the sign-in box),
for example `https://ebay-bookkeeping-abc.vercel.app/setup-check`. It checks the
Supabase settings the site is using, tests the connection, and says what to fix.

The site fixes small slips in the project URL itself: spaces or quote marks,
`http` instead of `https`, extra bits like `/rest/v1` on the end, or the
dashboard address pasted instead of the project URL.

After changing a setting in Vercel, redeploy: **Deployments → ⋯ → Redeploy**.
Vercel only uses new settings after a fresh deploy.

## If you can sign in but a page won't load

The page says what's wrong. "Your database isn't set up yet" means the setup
script hasn't been run on this Supabase project, or only part of it ran. Tap
**Get the setup script** (or open **`/setup-check/script`**), copy it, then in
Supabase open **SQL Editor → New query**, paste it and click **Run**. While
you're signed in, `/setup-check` also tests your tables, the reports and
receipt uploads.

---

## How the numbers work

- **Sales** = sale price + postage charged − refunds.
- **Fees & postage** = selling fees + postage you paid.
- **Profit** = sales − fees & postage − stock bought − expenses. This is money in
  minus money out for the period.
- **Profit on items sold** = sales − fees & postage − what the sold items cost you
  − expenses. It ignores stock you bought but haven't sold yet.

Talk to an accountant about which figure your tax return needs. The CSV exports
include all the detail either way.

---

## For developers

Built with Next.js 16 (App Router, Server Actions, Cache Components), Supabase
(Postgres with row level security, Auth, Storage) and Tailwind CSS 4.

```bash
npm install
npm run db:start          # local Supabase in Docker
cp .env.example .env.local  # then fill in the values `npx supabase status` prints
npm run dev               # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests (money maths, date ranges, CSV) |
| `npm run db:test` | Checks the database rules against the local Supabase |
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint |
| `npm run db:types` | Regenerates `src/database.types.ts` after a schema change |

### Layout

```
supabase/migrations/   Database tables, security rules and report functions
src/proxy.ts           Refreshes the login session; sends signed-out visitors to /login
src/app/(app)/         Signed-in pages: overview, sales, purchases, stock, expenses, settings
src/app/export/        CSV downloads
src/lib/               Money and date logic (with tests), Supabase clients, form checking
src/components/        Shared UI: navigation, form fields, receipt uploader
```

### Data rules (enforced in the database)

- Every row belongs to one user; row level security stops anyone reading or
  changing another user's rows. Receipts live in a private storage bucket, one
  folder per user.
- A sale linked to a stock item takes that item's cost, and marks it sold.
  Deleting the sale puts the item back in stock. An item can only be sold once.
- Money is stored as `numeric(12,2)` and added up in whole cents in TypeScript.

---

## Roadmap

1. **Connect eBay.** Sign in with eBay, then import orders (Fulfillment API) and
   fees, refunds and payouts (Finances API) every few minutes, matched by order
   line so nothing is counted twice. Needs a free
   [eBay Developers Program](https://developer.ebay.com) account.
2. **CSV import** of older sales from eBay Seller Hub reports.
3. **Notifications** when something sells.
