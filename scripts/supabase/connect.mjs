// npm run db:connect: one guided pass for a new Supabase project. Each step checks the value
// works before saving it, and steps already done are skipped. Secrets are never shown.
import { readFileSync, writeFileSync, chmodSync, existsSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { ROOT, loadEnv } from './lib.mjs'
import { ask, askHidden, createLogins } from './logins.mjs'

const file = join(ROOT, '.env.supabase')
if (!existsSync(file)) copyFileSync(join(ROOT, '.env.supabase.example'), file)
loadEnv()
const url = process.env.VITE_SUPABASE_URL
const ref = url?.match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1]
const dbUrl = process.env.SUPABASE_DB_URL
if (!ref || !dbUrl) { console.error('The project address is missing from .env.supabase. Ask Claude to fill it in.'); process.exit(1) }

function save(key, value) {
  const lines = readFileSync(file, 'utf8').split('\n')
  const i = lines.findIndex((l) => l.startsWith(`${key}=`))
  if (i >= 0) lines[i] = `${key}=${value}`
  else lines.push(`${key}=${value}`)
  writeFileSync(file, lines.join('\n'))
  chmodSync(file, 0o600)
}

const keyWorks = async (k) => k && (await fetch(`${url}/auth/v1/settings`, { headers: { apikey: k } }).catch(() => ({ ok: false }))).ok
async function dbClient(pw) {
  const c = new pg.Client({ connectionString: dbUrl.replace(/\[YOUR-(DATABASE-)?PASSWORD\]/, encodeURIComponent(pw)), ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 })
  try { await c.connect(); await c.query('select 1'); return c } catch (e) { await c.end().catch(() => {}); throw e }
}

console.log('\nWedding HQ: connect Supabase (3 steps)\n')

// 1. Publishable key (public, so it may show on screen)
let pub = process.env.VITE_SUPABASE_ANON_KEY
if (await keyWorks(pub)) console.log('1/3  Publishable key  ✓ already done')
else {
  console.log(`1/3  In Chrome, open https://supabase.com/dashboard/project/${ref}/settings/api-keys`)
  console.log('     and click the copy icon next to the key starting with sb_publishable_')
  for (;;) {
    pub = await ask('     Paste it here and press Enter: ')
    if (await keyWorks(pub)) break
    console.log('     Supabase did not accept that. Copy the sb_publishable_ key again and paste it once.')
  }
  save('VITE_SUPABASE_ANON_KEY', pub)
  console.log('     ✓ saved')
}

// 2. Database password, tested before it is saved
let client = null
try { if (process.env.DB_PASSWORD) client = await dbClient(process.env.DB_PASSWORD) } catch { /* ask below */ }
if (client) console.log('2/3  Database password  ✓ already done')
else {
  console.log(`2/3  Open https://supabase.com/dashboard/project/${ref}/database/settings`)
  console.log('     Click "Reset database password", then "Generate a password", copy it, and click "Reset password".')
  while (!client) {
    const pw = await askHidden('     Paste the password here (nothing will show) and press Enter: ')
    if (!pw) continue
    try { client = await dbClient(pw); save('DB_PASSWORD', pw); console.log('     ✓ database reached, saved') }
    catch (e) { console.log(`     Could not log in yet (${e.code ?? e.message}). Wait a minute after "Reset password", then paste again.`) }
  }
}
save('SUPABASE_SERVICE_ROLE_KEY', '') // not needed: logins are created through the database

// 3. The two app logins
console.log('\n3/3  Your app passwords. Nothing shows while you type; that is normal.')
try {
  await createLogins(client, url, pub)
} catch (e) {
  console.error(`     ${e.message}`)
  process.exitCode = 1
} finally {
  await client.end().catch(() => {})
}
if (!process.exitCode) console.log('\nAll done. Go back to the chat and say "done".\n')
