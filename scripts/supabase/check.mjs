// npm run db:check: dry run with no live database. Applies every migration and imports the
// snapshot into an in-memory Postgres (PGlite) with stand-ins for Supabase's own schemas.
// Run it before db:setup or after writing a new migration.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { LOGIN_EMAIL, ROOT } from './lib.mjs'
import { applyMigrations, importCheck, importSnapshot, loadSnapshot } from './core.mjs'

const db = new PGlite({ extensions: { pgcrypto } })
// node-postgres runs multi-statement text without parameters; PGlite needs exec() for that.
const client = { query: async (text, values) => (values ? db.query(text, values) : { rows: (await db.exec(text)).at(-1)?.rows ?? [] }) }

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create publication supabase_realtime;
`)
try {
  await applyMigrations(client)
  if (!existsSync(join(ROOT, 'scripts', 'import-sheets', 'data', 'snapshot.json'))) { console.log('Schema OK. No snapshot to test the import with.'); process.exit(0) }
  for (const email of Object.values(LOGIN_EMAIL)) await client.query('insert into auth.users (email) values ($1)', [email])
  const snap = loadSnapshot()
  await importSnapshot(client, snap)
  await importSnapshot(client, snap) // a second run must not fail or duplicate
  console.log('Import OK, twice. Check:', await importCheck(client))
} catch (e) {
  console.error(`Check failed: ${e.message}`)
  process.exitCode = 1
}
