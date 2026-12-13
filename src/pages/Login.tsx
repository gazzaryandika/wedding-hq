import { useState, type FormEvent } from 'react'
import { useStore } from '../lib/data/store'
import { UNREACHABLE_HELP } from '../lib/data/messages'
import type { Person } from '../lib/types'

/** One field, nothing about the wedding on screen (P18 §4.1). */
export function Login() {
  const { signIn, mode } = useStore()
  const [password, setPassword] = useState('')
  const [as, setAs] = useState<Person>('gazza')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signIn(password, as)
    } catch (err) {
      const m = err instanceof Error ? err.message : ''
      setError(m === 'rate_limited' ? 'Terlalu banyak percobaan. Coba lagi sebentar lagi.' : m === 'unreachable' ? UNREACHABLE_HELP : 'Password salah')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-full place-items-center px-6">
      <form onSubmit={submit} className="card w-full max-w-sm p-6">
        <div className="mb-6 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent text-[13px] font-bold text-white">HQ</span>
          <span className="text-[17px] font-semibold">HQ</span>
        </div>
        <label htmlFor="pw" className="mb-1.5 block text-[13px] font-medium text-ink-2">Password</label>
        <input id="pw" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-xl border border-[var(--baseline)] bg-surface px-3.5 py-3 text-[16px] outline-none focus:border-accent" />
        {mode === 'local' && (
          <fieldset className="mt-4">
            <legend className="mb-1.5 text-[12px] text-ink-3">Mode lokal: masuk sebagai</legend>
            <div className="flex gap-2">
              {(['gazza', 'puteri'] as Person[]).map((p) => (
                <button type="button" key={p} onClick={() => setAs(p)} aria-pressed={as === p}
                  className={`flex-1 rounded-lg px-3 py-2 text-[13px] ${as === p ? 'bg-accent-wash font-semibold text-accent-ink' : 'bg-surface-2 text-ink-2'}`}>
                  {p === 'gazza' ? 'Gazza' : 'Puteri'}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {error && <p role="alert" className="mt-3 text-[13px] text-critical-ink">{error}</p>}
        <button disabled={busy || !password} className="mt-5 w-full rounded-xl bg-accent py-3 text-[15px] font-semibold text-white disabled:opacity-50">
          {busy ? 'Masuk…' : 'Masuk'}
        </button>
      </form>
    </div>
  )
}
