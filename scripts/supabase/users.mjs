// npm run db:users: creates (or resets) the two logins. Run it yourself in a terminal:
// it asks for each password without showing it, stores it in UPPER CASE (the app
// upper-cases what is typed at login), and prints nothing secret.
import { createInterface } from 'node:readline'
import { LOGIN_EMAIL, loadEnv, need } from './lib.mjs'

loadEnv()
need('VITE_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')
const base = process.env.VITE_SUPABASE_URL.replace(/\/$/, '')
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
// New-style secret keys (sb_secret_...) are not JWTs: they go in apikey only. Legacy service_role JWTs go in both.
const headers = { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }), 'Content-Type': 'application/json' }

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s) }
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer) })
  })
}

async function findUser(email) {
  for (let page = 1; page < 20; page++) {
    const r = await fetch(`${base}/auth/v1/admin/users?page=${page}&per_page=100`, { headers })
    if (!r.ok) throw new Error(`list users: ${r.status}`)
    const { users } = await r.json()
    const hit = users.find((u) => u.email === email)
    if (hit || users.length < 100) return hit ?? null
  }
  return null
}

for (const [person, email] of Object.entries(LOGIN_EMAIL)) {
  const name = person === 'gazza' ? 'Gazza' : 'Puteri'
  const pw = (await askHidden(`Password untuk ${name} (tidak ditampilkan): `)).trim().toUpperCase()
  if (pw.length < 6) { console.error('  Minimal 6 karakter. Jalankan lagi.'); process.exit(1) }
  const existing = await findUser(email)
  const r = existing
    ? await fetch(`${base}/auth/v1/admin/users/${existing.id}`, { method: 'PUT', headers, body: JSON.stringify({ password: pw, email_confirm: true }) })
    : await fetch(`${base}/auth/v1/admin/users`, { method: 'POST', headers, body: JSON.stringify({ email, password: pw, email_confirm: true }) })
  if (!r.ok) { console.error(`  ${email}: ${r.status} ${(await r.text()).slice(0, 200)}`); process.exit(1) }
  console.log(`  ${existing ? 'password diganti' : 'dibuat'}: ${email}`)
}
console.log('Login siap. Lanjut: npm run db:import')
