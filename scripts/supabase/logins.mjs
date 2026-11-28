// Shared by db:users and db:connect: hidden prompts and the two logins.
import { createInterface } from 'node:readline'
import { LOGIN_EMAIL } from './lib.mjs'

/** Asks in the terminal. hidden: nothing typed or pasted is shown. */
export function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s) }
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()) })
  })
}

/** Creates (or resets) gazza@ and puteri@ logins. Passwords are stored in UPPER CASE: the app upper-cases what is typed. */
export async function createLogins(url, serviceKey) {
  const base = url.replace(/\/$/, '')
  // New-style secret keys (sb_secret_...) are not JWTs: they go in apikey only. Legacy service_role JWTs go in both.
  const headers = { apikey: serviceKey, ...(serviceKey.startsWith('sb_') ? {} : { Authorization: `Bearer ${serviceKey}` }), 'Content-Type': 'application/json' }

  async function findUser(email) {
    for (let page = 1; page < 20; page++) {
      const r = await fetch(`${base}/auth/v1/admin/users?page=${page}&per_page=100`, { headers })
      if (!r.ok) throw new Error(`Supabase did not accept the secret key (${r.status}). Check you copied the sb_secret_ key.`)
      const { users } = await r.json()
      const hit = users.find((u) => u.email === email)
      if (hit || users.length < 100) return hit ?? null
    }
    return null
  }

  for (const [person, email] of Object.entries(LOGIN_EMAIL)) {
    const name = person === 'gazza' ? 'Gazza' : 'Puteri'
    let pw = ''
    while (pw.length < 6) {
      pw = (await ask(`  ${name}'s app password (hidden while you type): `, { hidden: true })).toUpperCase()
      if (pw.length < 6) console.log('  At least 6 characters. Try again.')
    }
    const existing = await findUser(email)
    const r = existing
      ? await fetch(`${base}/auth/v1/admin/users/${existing.id}`, { method: 'PUT', headers, body: JSON.stringify({ password: pw, email_confirm: true }) })
      : await fetch(`${base}/auth/v1/admin/users`, { method: 'POST', headers, body: JSON.stringify({ email, password: pw, email_confirm: true }) })
    if (!r.ok) throw new Error(`${email}: ${r.status} ${(await r.text()).slice(0, 200)}`)
    console.log(`  ✓ ${name}'s login ${existing ? 'updated' : 'created'}`)
  }
}
