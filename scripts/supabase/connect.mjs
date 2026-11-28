// npm run db:connect: one guided pass for a new Supabase project. Asks for each value in turn
// (copy it in the Supabase dashboard, paste here, Enter), checks it works, saves .env.supabase,
// then creates the two logins. Secrets are never shown on screen.
import { readFileSync, writeFileSync, chmodSync, existsSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { ROOT, loadEnv } from './lib.mjs'
import { ask, createLogins } from './logins.mjs'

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

const keysPage = `https://supabase.com/dashboard/project/${ref}/settings/api-keys`
const dbPage = `https://supabase.com/dashboard/project/${ref}/database/settings`
console.log(`\nWedding HQ: connect Supabase (5 short steps)\n`)

// 1. Publishable key (public)
console.log(`1/5  In Chrome, on the API Keys page (${keysPage}),`)
console.log(`     click the copy icon next to the key starting with sb_publishable_`)
let pub = ''
while (!/^(sb_publishable_|eyJ)/.test(pub)) {
  pub = await ask('     Paste it here and press Enter: ')
  if (!/^(sb_publishable_|eyJ)/.test(pub)) console.log('     That does not look like the publishable key. It starts with sb_publishable_')
}
save('VITE_SUPABASE_ANON_KEY', pub)
console.log('     ✓ saved\n')

// 2. Secret key (private)
console.log('2/5  Same page, "Secret keys": click the copy icon next to sb_secret_ (right of the eye icon)')
let secret = ''
while (!/^(sb_secret_|eyJ)/.test(secret)) {
  secret = await ask('     Paste it here (hidden) and press Enter: ', { hidden: true })
  if (!/^(sb_secret_|eyJ)/.test(secret)) console.log('     That does not look like the secret key. It starts with sb_secret_')
}
save('SUPABASE_SERVICE_ROLE_KEY', secret)
console.log('     ✓ saved\n')

// 3. Database password, checked against the database before it is saved
console.log(`3/5  Open ${dbPage}`)
console.log('     Click "Reset database password", then "Generate a password", then copy it.')
let ok = false
while (!ok) {
  const pw = await ask('     Paste it here (hidden), click "Reset password" in Supabase, then press Enter: ', { hidden: true })
  if (!pw) continue
  const client = new pg.Client({ connectionString: dbUrl.replace(/\[YOUR-(DATABASE-)?PASSWORD\]/, encodeURIComponent(pw)), ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 })
  try {
    await client.connect()
    await client.query('select 1')
    ok = true
    save('DB_PASSWORD', pw)
    console.log('     ✓ database reached, saved\n')
  } catch (e) {
    console.log(`     Could not log in to the database yet (${e.code ?? e.message}).`)
    console.log('     Make sure you clicked "Reset password" in Supabase (it can take a minute), then paste the password again.')
  } finally {
    await client.end().catch(() => {})
  }
}

// 4-5. The two app logins
console.log('4/5 and 5/5  The passwords you two will type to open the app')
try {
  await createLogins(url, secret)
} catch (e) {
  console.error(`     ${e.message}`)
  process.exit(1)
}
console.log('\nAll done. Go back to the chat and say "done".\n')
