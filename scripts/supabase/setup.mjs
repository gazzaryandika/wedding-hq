// npm run db:setup: applies supabase/migrations/*.sql to the live project, once each.
// Safe to run again: applied files are recorded in public._hq_migrations.
import { connect, loadEnv } from './lib.mjs'
import { applyMigrations } from './core.mjs'

loadEnv()
const client = await connect()
try {
  await applyMigrations(client)
  console.log('Schema is up to date.')
} catch (e) {
  console.error(`Setup failed, that file was rolled back: ${e.message}`)
  process.exitCode = 1
} finally {
  await client.end()
}
