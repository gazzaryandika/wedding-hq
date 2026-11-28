// npm run db:import: loads scripts/import-sheets/data/snapshot.json (git-ignored) into the live project.
// One transaction, safe to run again (upsert by id). Run db:setup and db:users first.
// Prints counts only, never the data.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, connect, loadEnv } from './lib.mjs'
import { importCheck, importSnapshot, loadSnapshot } from './core.mjs'

loadEnv()
if (!existsSync(join(ROOT, 'scripts', 'import-sheets', 'data', 'snapshot.json'))) { console.error('No snapshot. Run npm run snapshot first.'); process.exit(1) }
const client = await connect()
try {
  const counts = await importSnapshot(client, loadSnapshot())
  console.log('Imported rows:', Object.entries(counts).filter(([, n]) => n).map(([t, n]) => `${t} ${n}`).join(', '))
  console.log('Check:', await importCheck(client))
} catch (e) {
  console.error(`Import failed, nothing was saved: ${e.message}`)
  process.exitCode = 1
} finally {
  await client.end()
}
