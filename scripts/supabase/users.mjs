// npm run db:users: creates (or resets) the logins through the database connection.
// `npm run db:users -- puteri` (or gazza) resets just that one. Run it yourself in a terminal:
// passwords are typed hidden, must differ between the two of you, and each login is tested.
import { connect, loadEnv, need } from './lib.mjs'
import { createLogins } from './logins.mjs'

loadEnv()
need('VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY')
const client = await connect()
try {
  const only = process.argv.slice(2).filter((a) => a === 'gazza' || a === 'puteri')
  await createLogins(client, process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY, only.length ? only : undefined)
  console.log('Logins ready.')
} catch (e) {
  console.error(`  ${e.message}`)
  process.exitCode = 1
} finally {
  await client.end()
}
