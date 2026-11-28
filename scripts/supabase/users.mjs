// npm run db:users: creates (or resets) the two logins. Run it yourself in a terminal:
// it asks for each password without showing it and prints nothing secret.
import { loadEnv, need } from './lib.mjs'
import { createLogins } from './logins.mjs'

loadEnv()
need('VITE_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')
try {
  await createLogins(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  console.log('Logins ready. Next: npm run db:import')
} catch (e) {
  console.error(`  ${e.message}`)
  process.exitCode = 1
}
