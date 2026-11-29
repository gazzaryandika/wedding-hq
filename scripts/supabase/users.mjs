// npm run db:users: creates (or resets) the two logins through the database connection.
// Run it yourself in a terminal: passwords are typed hidden and each login is tested.
import { connect, loadEnv, need } from './lib.mjs'
import { createLogins } from './logins.mjs'

loadEnv()
need('VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY')
const client = await connect()
try {
  await createLogins(client, process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY)
  console.log('Logins ready.')
} catch (e) {
  console.error(`  ${e.message}`)
  process.exitCode = 1
} finally {
  await client.end()
}
