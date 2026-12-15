# Resale Ledger

Bookkeeping for reselling: eBay sales, things you sell in person, what you pay
for the things you sell, and running expenses. It works in a browser and on your iPhone's Home Screen
like an app.

- **Sales:** sale price, postage charged, fees, postage paid, refunds and the
  profit on each sale.
- **Purchases:** what you bought, where and for how much, with a photo of the
  receipt, and which eBay listings and sales its cost went to.
- **Listings:** your stock. What you have for sale on eBay right now, with
  prices, watchers, quantities and days listed. Tap **Add cost** on a listing
  to record what you paid: it saves a purchase once, and when the item sells
  the cost goes onto the sale by itself. Each listing shows an estimated
  profit and ROI; estimates never go into your reports.
- **Expenses:** mailers, fuel, subscriptions, with receipt photos.
- **Overview:** profit for this month, last month, this tax year, last tax year
  or all time, plus a month-by-month breakdown.
- **Export:** download a CSV of any of the above for your accountant or tax return.

- **eBay:** connect your eBay account and your sales and listings come in by
  themselves, with eBay's fees, refunds and the postage labels you buy.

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

### 6. Connect eBay (optional, about 10 minutes)

You need a free [eBay Developers Program](https://developer.ebay.com) account.
Then open **Settings → eBay → Set up the eBay connection** on your site: it walks
you through the eBay developer site and shows the exact addresses to paste in,
with Copy buttons. In short:

1. In eBay's developer site, create a **Production** keyset (Application Keys).
2. Set up **Marketplace Account Deletion** notifications with the endpoint and
   verification token the site shows. eBay turns on Production keys after this.
3. Under **User Tokens**, add an eBay redirect with the site's privacy, accepted
   and declined addresses, and copy the **RuName** eBay gives it.
4. In Vercel, add `EBAY_CLIENT_ID` (App ID), `EBAY_CLIENT_SECRET` (Cert ID) and
   `EBAY_RU_NAME`, then redeploy.
5. Back on the site, tap **Connect eBay**.

The site can only read your orders, listings and payments; it can't change
anything on eBay. Your sales from the start of last tax year come in first, then new sales,
refunds and fees whenever you open Overview or Sales. **Postage paid** fills in
from the postage labels you buy on eBay. Your own changes to an imported sale
(title, an item cost you typed in, notes) are kept, and so is postage paid you
change, unless eBay's label charges for that sale change. Fill in what each item
cost you with **Add cost** on Listings, before or after it sells: sales are
marked **No item cost** until you do. The **Listings** tab shows your active eBay
listings (from the eBay app, website or anywhere else), refreshed with each
check; tap one to open it on eBay.

If you set up the database before eBay support (or postage costs, or listings)
was added, run the setup script again first (it won't lose anything):
`/setup-check/script` on your site. If you connected eBay before postage costs or
listings were added, Settings and the Listings tab ask you to reconnect once so
eBay lets the site see them.

eBay asks for signed requests to payment records for sellers registered in the
UK or EU. The site tries without first; if eBay asks, it makes a signing key with
eBay's Key Management API (stored encrypted) and signs from then on.

#### Background sync (optional, about 5 minutes)

Without it, new sales come in when you open the site. With it, your Supabase
database asks the site to check eBay every 10 minutes, even when it's closed.

1. In Supabase, open **Project Settings → API Keys** and copy the **secret key**
   (it starts `sb_secret_`; add one if there isn't one).
2. In Vercel, add it as `SUPABASE_SECRET_KEY` (never `NEXT_PUBLIC_`), then
   redeploy. Keep it private: it can read and change everything in the database.
3. Run the setup script again (`/setup-check/script`). It turns on Supabase's
   Cron and pg_net and schedules the check. If Supabase won't let the script turn
   Cron on, turn it on under **Integrations → Cron**, then run the script again.
4. Open Settings once, so the site can tell the database its address. Settings
   then shows when the last background check ran.

The site's **Connect eBay** guide (Settings → Set up the eBay connection) has
the same steps, and shows what's missing.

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
- **Profit** = sales − fees & postage − purchases − expenses. This is money in
  minus money out for the period.
- **Profit on items sold** = sales − fees & postage − what the sold items cost you
  − expenses. It ignores what you bought but haven't sold yet.
- A purchase is counted once, on the day you paid. Linking it to a listing only
  moves its cost onto that listing's sales for **Profit on items sold**.
- **Estimated profit** on Listings = asking price + postage the buyer pays −
  eBay fees − postage − purchase cost − packaging − ads. Fees and postage come
  from your last 90 days of eBay sales (with at least 3), or else the
  standard fee on your eBay site: on eBay US, 13.6% of what the buyer pays
  plus $0.40 an order ($0.30 on orders of $10 or less). You can change them for
  each listing. ROI = estimated profit ÷ purchase cost × 100.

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
src/app/(app)/         Signed-in pages: overview, sales, purchases, listings, expenses, settings
src/app/export/        CSV downloads
src/app/marketplace/   eBay sign-in (connect and the return from eBay)
src/app/api/marketplace-account-deletion/  eBay's required account deletion notices
src/lib/ebay/          eBay settings, sign-in, orders → sales, listings, sync (with tests)
src/lib/               Money and date logic (with tests), Supabase clients, form checking
src/components/        Shared UI: navigation, form fields, receipt uploader
```

### Data rules (enforced in the database)

- Every row belongs to one user; row level security stops anyone reading or
  changing another user's rows. Receipts live in a private storage bucket, one
  folder per user.
- What you paid for an eBay listing lives in `ebay_listing_costs`, keyed by
  eBay item ID, so it outlives the listing. It points at one purchase
  (`on delete restrict`, so a linked purchase can't be deleted), and a
  purchase can't be assigned more than its total. `ebay_apply_listing_costs`
  shares the cost across the listing's sales in sale order, a unit at a time
  in whole cents (5 for $100: each sale of one takes $20); fully refunded
  sales give their unit back. It only fills sales whose cost came from a
  listing or is empty: a cost typed in (`cost_source = 'manual'`) is kept
  unless you choose to replace it. Imports call it, so background sync does
  too.
- Older sales linked to a stock item (from before Listings) take that item's
  cost, and mark it sold. An item can only be sold once.
- Money is stored as `numeric(12,2)` and added up in whole cents in TypeScript.
- eBay orders come in through `ebay_import_sales`, one sale per order line,
  keyed by eBay's line item ID so nothing is counted twice. It updates eBay's
  figures (price, postage charged, fees, refunds) and leaves your own fields
  alone. Fees and order-wide discounts are split across lines in proportion,
  in whole cents. Unpaid orders are skipped; cancelled ones count as refunded.
- Postage labels come from eBay's Finances API (`SHIPPING_LABEL` records) into
  `ebay_postage_labels`. `ebay_save_postage` adds up each order's charges minus
  refunds for cancelled labels, splits it across the order's lines by what each
  sold for, and sets postage paid only when eBay's figure is new or has changed
  (`sales.postage_from_ebay` remembers the last one).
- Listings come from the Trading API's `GetMyeBaySelling` (active list, 200 a
  page), which covers listings made anywhere. `ebay_save_listings` saves each
  page into `ebay_listings`; a copy that takes more than one check carries on
  from `ebay_connections.listings_next_page`, and when the last page is saved,
  listings not seen since the copy started (ended or sold out) are removed.
  Listings belong to the eBay connection, so disconnecting removes them.
- eBay tokens (and the signing key, if eBay asks for one) are encrypted
  (AES-256-GCM, key derived from the Cert ID) before they're stored.
- Background sync: `pg_cron` runs `private.ebay_background_sync()` every 10
  minutes, which uses `pg_net` to POST to `/api/background/ebay-sync` with a
  random password kept in `private.background_sync` (a schema the API can't
  reach). The site checks it with `background_sync_check`, replies straight
  away and checks eBay for each connection in `after()`, acting for that user
  with the secret key: `ebay_import_sales`, `ebay_save_postage` and
  `ebay_save_listings` take a
  `p_user` only the `service_role` may use. Sales are dated in the time zone
  the site last saw you use (`ebay_connections.time_zone`).

---

## Roadmap

1. ~~Connect eBay~~ (done).
2. ~~Postage labels bought on eBay~~ (done). **Payouts**, from the same Finances API.
3. ~~Background sync~~ (done: every 10 minutes, even with the site closed).
4. **CSV import** of older sales from eBay Seller Hub reports.
5. **Notifications** when something sells.
