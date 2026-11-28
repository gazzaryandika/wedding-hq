import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Local mode only. Serves the git-ignored snapshot built from the Google Sheets
 * (scripts/import-sheets/data/snapshot.json) at /__dev/snapshot.json while the
 * dev server runs. It is never part of a build, so personal data cannot end up
 * in dist/ or on GitHub Pages (PRD 01 §6, §15).
 */
function devSnapshot(): Plugin {
  const file = resolve(import.meta.dirname, 'scripts/import-sheets/data/snapshot.json')
  return {
    name: 'dev-snapshot',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/snapshot.json', (_req, res) => {
        if (!existsSync(file)) {
          res.statusCode = 404
          res.end('{"error":"no snapshot, run npm run snapshot"}')
          return
        }
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(readFileSync(file))
      })
    },
  }
}

export default defineConfig(({ command }) => ({
  // GitHub Pages serves the project at /wedding-hq/
  base: command === 'build' ? '/wedding-hq/' : '/',
  plugins: [react(), tailwindcss(), devSnapshot()],
  server: { port: 5173, strictPort: true },
}))
