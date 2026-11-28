// Shared helpers for the Supabase scripts. Secrets come from .env.supabase (git-ignored).
// Vite never reads that file, so `npm run dev` stays in local mode unless .env.local says otherwise.
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'

export const ROOT = join(import.meta.dirname, '..', '..')

export function loadEnv() {
  const file = join(ROOT, '.env.supabase')
  if (!existsSync(file)) {
    console.error('Missing .env.supabase. Copy .env.supabase.example and fill it in (see the README).')
    process.exit(1)
  }
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  // The pooler URI from Supabase has a [YOUR-PASSWORD] or [YOUR-DATABASE-PASSWORD] placeholder; fill it from DB_PASSWORD.
  const url = process.env.SUPABASE_DB_URL
  const slot = /\[YOUR-(DATABASE-)?PASSWORD\]/
  if (url && slot.test(url) && process.env.DB_PASSWORD) {
    process.env.SUPABASE_DB_URL = url.replace(slot, encodeURIComponent(process.env.DB_PASSWORD))
  }
}

export function need(...keys) {
  const missing = keys.filter((k) => !process.env[k])
  if (missing.length) {
    console.error(`Fill these in .env.supabase first: ${missing.join(', ')}`)
    process.exit(1)
  }
}

export async function connect() {
  need('SUPABASE_DB_URL')
  // Supabase's pooler presents its own certificate chain; the URL itself carries the password.
  const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } })
  await client.connect()
  return client
}

/** Column name → data type for a public table, so imports only send columns that exist. */
export async function columns(client, table) {
  const { rows } = await client.query(
    `select column_name, data_type, udt_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [table])
  return new Map(rows.map((r) => [r.column_name, r.data_type === 'USER-DEFINED' ? 'enum' : r.data_type]))
}

export const LOGIN_EMAIL = { gazza: 'gazza@hq.internal', puteri: 'puteri@hq.internal' }
