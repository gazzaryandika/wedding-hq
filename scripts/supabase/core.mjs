// The logic behind db:setup, db:import and db:check. `client` is anything with
// query(text, values?) → { rows }: node-postgres for the live database, PGlite for the check.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LOGIN_EMAIL, ROOT, columns } from './lib.mjs'

export async function applyMigrations(client, log = console.log) {
  await client.query(`create table if not exists public._hq_migrations (name text primary key, applied_at timestamptz not null default now())`)
  await client.query(`alter table public._hq_migrations enable row level security`)
  const done = new Set((await client.query('select name from public._hq_migrations')).rows.map((r) => r.name))
  const dir = join(ROOT, 'supabase', 'migrations')
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (done.has(f)) { log(`  already applied  ${f}`); continue }
    await client.query('begin')
    try {
      await client.query(readFileSync(join(dir, f), 'utf8'))
      await client.query('insert into public._hq_migrations (name) values ($1)', [f])
      await client.query('commit')
      log(`  applied          ${f}`)
    } catch (e) {
      await client.query('rollback')
      throw new Error(`${f}: ${e.message}${e.position ? ` (character ${e.position})` : ''}`)
    }
  }
}

// Parents before children. Self-references and the payment -> expense link get a second pass
// (an expense paid against a payment must name that payment when it is inserted).
const ORDER = [
  'vendor_categories', 'workstreams', 'milestones', 'vendors', 'tasks', 'guest_groups', 'guests', 'vendor_packages',
  'scenarios', 'budget_lines', 'vendor_payments', 'expenses', 'open_questions', 'savings_goals', 'savings_deposits',
  'contacts', 'roles', 'reminder_rules', 'reminders', 'attachments',
]
const LATER = { guests: ['partner_of'], scenarios: ['copied_from'], vendor_payments: ['expense_id'] }

/** Upserts the whole snapshot in one transaction. Returns row counts per table. */
export async function importSnapshot(client, snap) {
  const { rows: users } = await client.query('select id, email from auth.users where email = any($1)', [Object.values(LOGIN_EMAIL)])
  const authId = Object.fromEntries(users.map((u) => [Object.keys(LOGIN_EMAIL).find((p) => LOGIN_EMAIL[p] === u.email), u.id]))
  const missing = Object.keys(LOGIN_EMAIL).filter((p) => !authId[p])
  if (missing.length) throw new Error(`No login yet for: ${missing.join(', ')}. Run npm run db:users first.`)
  // Profile ids in the snapshot are placeholders; the real ones are the auth ids.
  const idMap = new Map((snap.profiles ?? []).map((p) => [p.id, authId[p.person]]))
  const swap = (v) => (typeof v === 'string' && idMap.has(v) ? idMap.get(v) : Array.isArray(v) ? v.map(swap) : v)

  async function upsert(table, rows, skip = []) {
    if (!rows.length) return 0
    const cols = await columns(client, table)
    if (!cols.size) throw new Error(`table ${table} does not exist. Run npm run db:setup`)
    for (const row of rows) {
      const keys = Object.keys(row).filter((k) => cols.has(k) && !skip.includes(k))
      const vals = keys.map((k) => {
        const v = swap(row[k])
        if (v == null) return v
        if (cols.get(k) === 'jsonb' || cols.get(k) === 'json') return JSON.stringify(v)
        // Array columns (text[], enum[]): an explicit literal, so node-postgres and PGlite send the same thing.
        if (cols.get(k) === 'ARRAY' && Array.isArray(v)) return `{${v.map((x) => `"${String(x).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')}}`
        return v
      })
      const set = keys.filter((k) => k !== 'id').map((k) => `"${k}" = excluded."${k}"`).join(', ')
      try {
        await client.query(
          `insert into public."${table}" (${keys.map((k) => `"${k}"`).join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})
           on conflict ("id") do ${set ? `update set ${set}` : 'nothing'}`, vals)
      } catch (e) {
        throw new Error(`${table}: ${e.message}`)
      }
    }
    return rows.length
  }

  await client.query('begin')
  try {
    const started = (await client.query('select now() as t')).rows[0].t
    await upsert('settings', [{ ...snap.settings, id: 1 }])
    await upsert('profiles', (snap.profiles ?? []).map((p) => ({ ...p, id: authId[p.person], login_email: LOGIN_EMAIL[p.person] })))
    const counts = {}
    for (const t of ORDER) counts[t] = await upsert(t, snap[t] ?? [], LATER[t] ?? [])
    for (const [t, keys] of Object.entries(LATER)) {
      for (const row of snap[t] ?? []) {
        const set = keys.filter((k) => row[k] != null)
        if (set.length) await client.query(`update public."${t}" set ${set.map((k, i) => `"${k}" = $${i + 2}`).join(', ')} where id = $1`, [row.id, ...set.map((k) => row[k])])
      }
    }
    // The audit trigger logged every imported row; the activity feed should start empty.
    await client.query('delete from public.activity_log where created_at >= $1', [started])
    await client.query('commit')
    return counts
  } catch (e) {
    await client.query('rollback').catch(() => {})
    throw e
  }
}

export function loadSnapshot() {
  return JSON.parse(readFileSync(join(ROOT, 'scripts', 'import-sheets', 'data', 'snapshot.json'), 'utf8'))
}

export async function importCheck(client) {
  const c = (await client.query(`select (select count(*) from guests) g, (select count(*) from tasks) t, (select count(*) from vendors) v,
    (select count(*) from vendor_packages) p, (select count(*) from savings_deposits) d, (select count(*) from budget_lines) b`)).rows[0]
  return `guests ${c.g}/128, tasks ${c.t}/72, vendors ${c.v}/15, packages ${c.p}/26, savings deposits ${c.d}, budget lines ${c.b}`
}
