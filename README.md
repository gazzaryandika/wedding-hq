# Wedding HQ

A detailed wedding planner for two people, built as one shared web app. It tracks the whole road to the wedding day: tasks on a Gantt timeline, the guest list and headcount, vendors from first contact to booking and payment, the budget, joint savings, contacts and reminders.

**Live:** https://gazzaryandika.github.io/wedding-hq/ (sign-in required)

Made for one couple's wedding. The code is public; the data is not. Guest names, money, phone numbers and passwords never enter this repository. They live in a private Supabase database behind a login.

## What it does

| Page | What you get |
|---|---|
| **Beranda** | One dashboard: days left, what to do this week, decisions still open, budget and savings health, headcount against the venue package, upcoming payments |
| **Timeline** | Tasks per workstream and per person. List, per-person, board and Gantt views. Drag bars to move dates, set deadlines that follow milestones (H-30, H-14), reminders per task. Vendor payments show next to the tasks |
| **Undangan** | Guest list with sides, groups, partners and likelihood. Headcount in four counting modes, the bar against the venue package and the cost of every extra guest. Quick add, paste a list, bulk changes, CSV and print |
| **Vendor** | Every vendor considered, by category, table or pipeline. Packages, what is not included, both partners' verdicts, side-by-side compare, WhatsApp message templates, price-list PDFs. Booking sets up the payment schedule, the day-of contact and follow-up tasks in one flow. Free vendors and open payment dates are allowed |
| Budget, Tabungan, Kontak, Pengingat | Planned next (the PRDs describe them) |

Every number on every page comes from one set of functions in `src/lib/calc/`, so the dashboard and the pages never disagree.

## Stack

Vite, React 19, TypeScript, Tailwind CSS 4. Supabase for login, Postgres with row-level security, file storage and realtime. GitHub Pages for hosting, deployed by GitHub Actions on every push to `main`.

| Folder | What |
|---|---|
| `src/pages/` | One folder per page |
| `src/lib/calc/` | Every calculation: deadlines, weeks, headcount, budget, savings, payments |
| `src/lib/data/` | One data interface with two adapters: Supabase, or a local snapshot for development |
| `supabase/migrations/` | Database schema, row-level security, the private file bucket |
| `scripts/supabase/` | Set up a new Supabase project and load the data into it |
| `scripts/import-sheets/` | Rules that turn the original Google Sheets into app data. The data folder is git-ignored |

## Run it locally

```bash
npm install
npm run snapshot   # builds the local data file from the Sheets dump (git-ignored)
npm run dev        # http://localhost:5173
```

Without Supabase settings the app runs in local mode: it reads the snapshot, keeps edits in the browser, and the login asks who you are.

## Backend (Supabase)

One-time setup for a new project. Secrets live in `.env.supabase`, which is git-ignored and never read by the dev server.

1. Create a free Supabase project. Under Authentication, turn off "Allow new users to sign up".
2. Put the project URL and the Session pooler URI in `.env.supabase` (see `.env.supabase.example`).
3. Run, in this order:

```bash
npm run db:check    # dry run: schema + import into an in-memory Postgres, no live database touched
npm run db:connect  # guided: pastes the publishable key and database password, creates and tests both logins
npm run db:setup    # applies supabase/migrations/ to the live project (safe to re-run)
npm run db:import   # loads the local snapshot into the live project (safe to re-run)
```

`db:users` resets the two app passwords later. Logins are created through the database connection, so no secret API key is stored anywhere.

4. Set the repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Settings, Secrets and variables, Actions, Variables) and re-run the deploy workflow.

New schema changes go in a new file in `supabase/migrations/`, then `npm run db:check` and `npm run db:setup`.

## Privacy model

- The repository holds code only. `scripts/**/data/`, `.env*` and every snapshot are git-ignored.
- The published site is a static app. It holds no data; it fetches it after sign-in.
- The Supabase anon key in the build is public by design. Row-level security lets only the two member accounts read or write anything.
- Uploaded files sit in a private bucket and open through links that expire after 10 minutes.
