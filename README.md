# Monthly Expense Tracker

A personal finance app built with Next.js 16 (App Router), TypeScript and Tailwind CSS. It tracks monthly income, expenses and savings against a percentage-based budget, produces monthly and yearly reports, and emails an alert (Gmail SMTP, or Resend) when a month's balance goes negative. All data is stored as JSON documents: in a **MySQL-compatible database such as TiDB Cloud** (`DATABASE_URL`) in production, or in `./data` during local development.

## Features

- **Authentication**: email + password sign-in. Passwords are hashed with scrypt, and sessions are HMAC-signed, httpOnly cookies that last 7 days. `proxy.ts` redirects signed-out visitors, and every page, Server Action and API route re-verifies the session against `users.json`. Changing your password signs out every other device. Failed logins are throttled.
- **Multiple users**: every account has its own private income, expenses, categories, budget, alerts and loans. There is no public sign-up: an admin adds people on the **Users** page (Administration section of the sidebar) with a generated or chosen temporary password, which the user must replace after signing in. By default the new user is emailed their sign-in email, temporary password and a sign-in link (also on a password reset); if sending fails, the admin sees a warning and the password on screen. Admins can edit, disable, reset the password of, or delete an account (deleting removes all of its data). The account created from `ADMIN_EMAIL` is the first admin, and at least one active admin always remains.
- **Budget**: NPR 80,000 default monthly income, with optional per-month overrides. The default allocation is Daily Expenses 55%, Clothes & Entertainment 5%, Loan & Interest 10%, Travel & Festival Savings 15% and Future Savings/Investment 15%. Income, overrides, categories and percentages all have full create, read, update and delete (CRUD). Total allocation can't exceed 100%.
- **Records**: create, list, filter, edit and delete income and expense records. Each record has an amount, type, category, reason, date, and the year and month derived from the date. Changing a record's date moves it to the right month and day (or to another year's file).
- **Dashboard**: income, expenses, savings and remaining balance; budget vs. actual per category; daily spending chart; the year's month-by-month chart and table; recent records. If a month has no income recorded yet, a one-click "Record salary" button adds it.
- **Reports**: a monthly report (category breakdown, income sources, daily activity, every record, comparison with last month) and a yearly report (month-wise summary, category totals). Both can be exported to CSV or printed.
- **Negative balance alert**: when a month's balance (income − expenses − savings) first drops below zero, the app sends one email over SMTP (Gmail) or Resend, by default to `anishsilakar5@gmail.com`. It sends again only if the balance recovers and then goes negative again. You can change the recipient, turn alerts off, or send a test email in Settings.

## Data layout

```
users.json                 # accounts (shared): name, email, password hash, role
users/<userId>/            # one private folder per account
  settings.json            # currency, timezone, default income, per-month income, alert settings
  categories.json          # name, type, percentage, savings flag, colour
  transactions/
    2026.json              # every 2026 record, grouped month → day → entries
    2027.json
  loans/
    loan_001.json          # one file per loan
```

The folder is chosen from the signed-in session on the server, never from the request, so one user can't reach another's data. Data saved by the earlier single-user version (at the store's root) is moved into the original account's folder automatically on the first request after upgrading.

Inside a year file, each month holds its days and each day holds any number of entries:

```json
{
  "version": 2,
  "year": 2026,
  "months": {
    "12": {
      "days": {
        "01": [{ "type": "income", "amount": 80000, "categoryId": "salary", "date": "2026-12-01", "...": "..." }],
        "05": [{ "type": "expense", "amount": 1200, "...": "..." }, { "type": "expense", "amount": 350, "...": "..." }]
      },
      "negativeBalanceAlert": null
    }
  },
  "updatedAt": "2026-12-20T10:00:00.000Z"
}
```

Files from the older one-file-per-month layout (`transactions/YYYY/MM.json`) are merged into the year file automatically the first time that year is read, and then removed.

Every write is validated with zod before it is saved. Writes are read-modify-write with optimistic concurrency: in the database, an `UPDATE … WHERE etag = ?` on a SHA-256 content hash; locally, content hashes plus atomic temp-file renames. A concurrent update is retried and is never silently overwritten.

## Local development

```bash
npm install
cp .env.example .env.local   # then fill in SESSION_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run dev
```

Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The account is created on first start, and only the password hash is stored. Without `DATABASE_URL`, data goes to `./data` (git-ignored).

Generate a session secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Database: migrations and seeders

The schema lives in `db/migrations/` (numbered `.sql` files, each applied once and recorded in the `schema_migrations` table). Seeders in `db/seeders/` create the admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` and the default budget (settings and categories) for every account. Seeders never overwrite existing data, so they are safe to run again.

```bash
npm run db:status                    # applied / pending migrations
npm run db:migrate                   # apply pending migrations
npm run db:seed                      # run the seeders
npm run db:setup                     # migrate + seed
npm run db:setup -- --env .env.vercel   # against the database configured in another env file
```

The commands read `DATABASE_URL` from the environment or `.env.local`. `npm run build` applies pending migrations first, so every Vercel deployment migrates the database automatically (it skips this when `DATABASE_URL` is not set, e.g. local builds). To change the schema, add a new file such as `db/migrations/002_add_something.sql`; never edit one that has already run.

## Deploying to Vercel

1. Push the repository to GitHub and import it in Vercel.
2. **Storage (TiDB Cloud, free tier):** create a Serverless cluster and a database (e.g. `expense_tracker`), click **Connect**, copy the connection string, and add it as `DATABASE_URL` (`mysql://USER:PASSWORD@HOST:4000/expense_tracker`). Migrations create its one table, `app_documents` (one row per JSON document), during the build.
3. Add these environment variables in **Settings → Environment Variables**:

   | Variable | Value |
   |---|---|
   | `SESSION_SECRET` | random string, at least 32 characters |
   | `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | initial account (password at least 8 characters) |
   | `SMTP_HOST` / `SMTP_PORT` | `smtp.gmail.com` / `465` |
   | `SMTP_USER` | the Gmail address that sends alerts |
   | `SMTP_PASS` | a Google **App Password** for that account (not the normal password) |
   | `EMAIL_FROM` | e.g. `Expense Tracker <your-address@gmail.com>` |
   | `ALERT_EMAIL_TO` | `anishsilakar5@gmail.com` (default recipient on first run) |
   | `APP_URL` | your deployment URL, used for links in alert emails |

4. Deploy, sign in, then open **Profile & Settings → Email delivery**: use **Check SMTP login** and **Send test email** to confirm that alerts are delivered.

On Vercel the app refuses to start writing data if `DATABASE_URL` is not set. Vercel's filesystem is ephemeral, so it never falls back to local files there.

> **Resend sender:** the `onboarding@resend.dev` test sender only delivers to the email address that owns the Resend account. To deliver to any other address, verify a domain in Resend and use it in `ALERT_EMAIL_FROM`.

## Project structure

```
proxy.ts                     optimistic auth redirect (Next 16 "proxy", formerly middleware)
app/login                    sign-in page + login/logout actions
app/(app)/dashboard          overview
app/(app)/transactions       list, new, [year]/[month]/[id]/edit, actions
app/(app)/budget             monthly income + allocation editor
app/(app)/categories         category CRUD
app/(app)/reports/monthly    monthly report
app/(app)/reports/yearly     yearly report
app/(app)/settings           profile, password, alerts, preferences
app/api/export               CSV export (authenticated)
lib/storage                  MySQL/TiDB and filesystem drivers + validated JSON store
lib/repo                     users, settings, categories, transactions
lib/auth                     password hashing, session tokens, Data Access Layer
lib/finance.ts               monthly / yearly calculations
lib/alerts.ts, lib/email.ts  negative balance alert via Resend
```
