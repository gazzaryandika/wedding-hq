// Shared by db:users and db:connect: terminal prompts and the two logins.
import { createInterface } from 'node:readline'
import { LOGIN_EMAIL } from './lib.mjs'

/** A visible prompt (for non-secret values). */
export function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl.question(question, (answer) => { rl.close(); resolve(answer.trim()) })
  })
}

/**
 * A hidden prompt. Reads keystrokes in raw mode and echoes nothing, then says how many
 * characters arrived so a paste can be confirmed without showing it. Strips bracketed-paste
 * markers. Ctrl-C quits.
 */
export function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin
    process.stdout.write(question)
    if (!stdin.isTTY) { ask('').then(resolve); return }
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    let buf = ''
    const finish = () => {
      stdin.removeListener('data', onData)
      stdin.setRawMode(false)
      stdin.pause()
      const v = buf.trim()
      process.stdout.write(v ? `  (${v.length} characters received)\n` : '\n')
      resolve(v)
    }
    const onData = (chunk) => {
      for (const ch of chunk.replace(/\x1b\[20[01]~/g, '')) {
        if (ch === '\r' || ch === '\n') { finish(); return }
        if (ch === '\u0003') { stdin.setRawMode(false); process.stdout.write('\n'); process.exit(130) }
        if (ch === '\u007f' || ch === '\b') { buf = buf.slice(0, -1); continue }
        if (ch >= ' ') buf += ch
      }
    }
    stdin.on('data', onData)
  })
}

/** usedByOther(pw) says whether the other person's login already has this password. */
async function choosePassword(name, usedByOther) {
  for (;;) {
    const a = await askHidden(`  Choose the password ${name} will type to open the app, then Enter: `)
    if (a.length < 6) { console.log('  At least 6 characters. Try again.'); continue }
    const b = await askHidden(`  Type ${name}'s password again to confirm: `)
    if (a !== b) { console.log('  The two did not match. Try again.'); continue }
    const pw = a.toUpperCase() // the app upper-cases what is typed at login
    // The app tells the two of you apart by password alone, so they must differ.
    if (await usedByOther(pw)) { console.log('  That is the other person\'s password. The app knows who you are by your password, so pick a different one.'); continue }
    return pw
  }
}

/** Columns GoTrue reads as strings and fails on when NULL; set to '' on insert. */
async function blankColumns(client) {
  const cols = new Set((await client.query(`select column_name from information_schema.columns where table_schema = 'auth' and table_name = 'users'`)).rows.map((r) => r.column_name))
  return ['confirmation_token', 'recovery_token', 'email_change_token_new', 'email_change', 'email_change_token_current', 'phone_change', 'phone_change_token', 'reauthentication_token'].filter((c) => cols.has(c))
}

/**
 * Saves one login in auth.users plus its email identity, in one transaction. Updates the password
 * when the login exists, and repairs a login left without an identity by an earlier failed run.
 */
export async function saveLogin(client, email, pw, blank) {
  const found = (await client.query('select id from auth.users where email = $1::text', [email])).rows[0]
  const id = found?.id ?? (await client.query('select gen_random_uuid() as id')).rows[0].id
  await client.query('begin')
  try {
    if (found) {
      await client.query(`update auth.users set encrypted_password = extensions.crypt($2::text, extensions.gen_salt('bf')), email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()${blank.map((c) => `, ${c} = coalesce(${c}, '')`).join('')} where id = $1::uuid`, [id, pw])
    } else {
      await client.query(
        `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at${blank.map((c) => `, ${c}`).join('')})
         values ('00000000-0000-0000-0000-000000000000', $1::uuid, 'authenticated', 'authenticated', $2::text, extensions.crypt($3::text, extensions.gen_salt('bf')), now(),
                 '{"provider":"email","providers":["email"]}', '{}', now(), now()${blank.map(() => `, ''`).join('')})`, [id, email, pw])
    }
    await client.query(
      `insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
       select gen_random_uuid(), $1::uuid, $2::text, jsonb_build_object('sub', $2::text, 'email', $3::text, 'email_verified', true), 'email', now(), now(), now()
       where not exists (select 1 from auth.identities where user_id = $1::uuid and provider = 'email')`, [id, String(id), email])
    await client.query('commit')
  } catch (e) {
    await client.query('rollback').catch(() => {})
    throw e
  }
  return { id, existed: !!found }
}

/** Asks for both passwords, saves the logins, and proves each by signing in through the public auth endpoint. */
export async function createLogins(client, url, publishableKey, only = Object.keys(LOGIN_EMAIL)) {
  const blank = await blankColumns(client)
  for (const [person, email] of Object.entries(LOGIN_EMAIL).filter(([p]) => only.includes(p))) {
    const name = person === 'gazza' ? 'Gazza' : 'Puteri'
    const otherEmail = Object.entries(LOGIN_EMAIL).find(([p]) => p !== person)[1]
    const usedByOther = async (pw) => (await client.query(
      `select exists (select 1 from auth.users where email = $1::text and encrypted_password = extensions.crypt($2::text, encrypted_password)) as v`, [otherEmail, pw])).rows[0].v
    const pw = await choosePassword(name, usedByOther)
    const { existed } = await saveLogin(client, email, pw, blank)
    const r = await fetch(`${url.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: publishableKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }),
    })
    if (!r.ok) throw new Error(`${name}'s login was saved but signing in failed (${r.status}). Tell Claude.`)
    console.log(`  ✓ ${name}'s login ${existed ? 'updated' : 'created'} and tested`)
  }
}

export { blankColumns }
