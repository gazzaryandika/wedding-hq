// One interface, two adapters. Local mode reads the git-ignored dev snapshot;
// Supabase mode reads the live database behind RLS (PRD 01 §5).
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Person, Snapshot } from '../types'

export type Mode = 'supabase' | 'local' | 'unconfigured'

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const mode: Mode = URL && ANON ? 'supabase' : import.meta.env.DEV ? 'local' : 'unconfigured'

/** Tables the app writes to from Timeline and Beranda. More join as their pages are built. */
export type WritableTable = 'tasks' | 'milestones' | 'reminders' | 'workstreams' | 'vendors' | 'vendor_packages' | 'contacts' | 'budget_lines' | 'vendor_payments' | 'expenses' | 'attachments' | 'guests' | 'guest_groups' | 'savings_deposits' | 'savings_goals'
const WRITABLE: WritableTable[] = ['tasks', 'milestones', 'reminders', 'workstreams', 'vendors', 'vendor_packages', 'contacts', 'budget_lines', 'vendor_payments', 'expenses', 'attachments', 'guests', 'guest_groups', 'savings_deposits', 'savings_goals']

/** Private bucket for uploads (supabase/migrations/0002_files.sql). Never public, never in the repo. */
export const FILE_BUCKET = 'files'
export const MAX_FILE_BYTES = 20 * 1024 * 1024
export type Row = { id: string } & Record<string, unknown>

/** True when the database could not be reached at all (paused project, offline), as opposed to a refused request. */
export function isUnreachable(e: unknown): boolean {
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  return /unreachable|Failed to fetch|NetworkError|Load failed|AuthRetryableFetchError|fetch failed/i.test(m)
}

export interface DataSource {
  signIn(password: string, localAs?: Person): Promise<Person>
  restore(): Promise<Person | null>
  signOut(): Promise<void>
  load(): Promise<Snapshot>
  insert(table: WritableTable, row: Row): Promise<void>
  update(table: WritableTable, id: string, patch: Record<string, unknown>): Promise<void>
  remove(table: WritableTable, id: string): Promise<void>
  subscribe(onChange: () => void): () => void
  /** Files: Supabase Storage in production, IndexedDB in local mode. */
  putFile(path: string, file: File): Promise<void>
  fileUrl(path: string): Promise<string>
  dropFile(path: string): Promise<void>
}

const TABLES = [
  'profiles', 'workstreams', 'milestones', 'tasks', 'guest_groups', 'guests', 'vendor_categories', 'vendors',
  'vendor_packages', 'scenarios', 'budget_lines', 'vendor_payments', 'open_questions', 'savings_goals',
  'savings_deposits', 'expenses', 'contacts', 'roles', 'reminders', 'activity_log', 'attachments',
] as const

/* ---------------- Supabase ---------------- */

function supabaseSource(): DataSource {
  const sb: SupabaseClient = createClient(URL!, ANON!, { auth: { persistSession: true, autoRefreshToken: true } })
  const internal: Record<Person, string> = { gazza: 'gazza@hq.internal', puteri: 'puteri@hq.internal' }

  async function personOfSession(): Promise<Person | null> {
    const { data } = await sb.auth.getSession()
    const uid = data.session?.user.id
    if (!uid) return null
    const { data: prof } = await sb.from('profiles').select('person').eq('id', uid).single()
    return (prof?.person as Person) ?? null
  }

  const check = ({ error }: { error: unknown }) => { if (error) throw error }

  return {
    async signIn(password) {
      const pw = password.trim().toUpperCase()
      for (const p of ['puteri', 'gazza'] as Person[]) {
        const { error } = await sb.auth.signInWithPassword({ email: internal[p], password: pw })
        if (!error) return p
        if (error.status === 429) throw new Error('rate_limited')
        // status 0: no answer at all. A paused Supabase project looks like this, not like a wrong password.
        if (!error.status || isUnreachable(error)) throw new Error('unreachable')
      }
      throw new Error('wrong_password')
    },
    restore: personOfSession,
    async signOut() { await sb.auth.signOut() },
    async load() {
      const results = await Promise.all(TABLES.map((t) => sb.from(t).select('*')))
      const snap: Record<string, unknown> = {}
      TABLES.forEach((t, i) => {
        if (results[i].error) throw results[i].error
        snap[t] = results[i].data
      })
      const { data: settings, error } = await sb.from('settings').select('*').eq('id', 1).single()
      if (error) throw error
      snap.settings = settings
      return snap as unknown as Snapshot
    },
    async insert(table, row) { check(await sb.from(table).insert(row)) },
    async update(table, id, patch) { check(await sb.from(table).update(patch).eq('id', id)) },
    async remove(table, id) { check(await sb.from(table).delete().eq('id', id)) },
    subscribe(onChange) {
      const ch = sb.channel('hq-all').on('postgres_changes', { event: '*', schema: 'public' }, () => onChange()).subscribe()
      return () => { void sb.removeChannel(ch) }
    },
    async putFile(path, file) {
      check(await sb.storage.from(FILE_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false }))
    },
    async fileUrl(path) {
      const { data, error } = await sb.storage.from(FILE_BUCKET).createSignedUrl(path, 600)
      if (error || !data) throw error ?? new Error('no_url')
      return data.signedUrl
    },
    async dropFile(path) { check(await sb.storage.from(FILE_BUCKET).remove([path])) },
  }
}

/* ---------------- Local file store (IndexedDB, dev only) ---------------- */

function idb<T>(mode: IDBTransactionMode, run: (st: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('hq-local-files', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode)
      const req = run(tx.objectStore('files'))
      req.onsuccess = () => resolve(req.result as T)
      req.onerror = () => reject(req.error)
      tx.oncomplete = () => open.result.close()
    }
  })
}

/* ---------------- Local (dev only) ---------------- */

const LOCAL_KEY = 'hq.local.overlay.v2'
const LOCAL_WHO = 'hq.local.person'

/** Local edits sit on top of the snapshot: per table, changed or new rows, and deleted ids. */
type Overlay = Partial<Record<WritableTable, { rows: Record<string, Row & { __new?: boolean }>; deleted: string[] }>>

export function applyOverlay<T extends { id: string }>(base: T[], o?: Overlay[WritableTable]): T[] {
  if (!o) return base
  const gone = new Set(o.deleted)
  const ids = new Set(base.map((r) => r.id))
  const merged = base.filter((r) => !gone.has(r.id)).map((r) => (o.rows[r.id] ? ({ ...r, ...o.rows[r.id] } as T) : r))
  const added = Object.values(o.rows).filter((r) => r.__new && !ids.has(r.id) && !gone.has(r.id)) as unknown as T[]
  return merged.concat(added)
}

function localSource(): DataSource {
  const listeners = new Set<() => void>()
  const read = (): Overlay => JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '{}')
  const write = (o: Overlay) => { localStorage.setItem(LOCAL_KEY, JSON.stringify(o)); listeners.forEach((l) => l()) }
  const slot = (o: Overlay, t: WritableTable) => (o[t] ??= { rows: {}, deleted: [] })

  return {
    async signIn(password, localAs = 'gazza') {
      if (!password.trim()) throw new Error('wrong_password')
      localStorage.setItem(LOCAL_WHO, localAs)
      return localAs
    },
    async restore() { return (localStorage.getItem(LOCAL_WHO) as Person | null) ?? null },
    async signOut() { localStorage.removeItem(LOCAL_WHO) },
    async load() {
      const res = await fetch('/__dev/snapshot.json', { cache: 'no-store' })
      if (!res.ok) throw new Error('no_snapshot')
      const snap = (await res.json()) as Snapshot
      const o = read()
      const s = snap as unknown as Record<WritableTable, { id: string }[]>
      for (const t of WRITABLE) s[t] = applyOverlay(s[t] ?? [], o[t])
      return snap
    },
    async insert(table, row) {
      const o = read()
      const s = slot(o, table)
      s.rows[row.id] = { ...row, __new: true }
      s.deleted = s.deleted.filter((id) => id !== row.id)
      write(o)
    },
    async update(table, id, patch) {
      const o = read()
      const s = slot(o, table)
      s.rows[id] = { ...(s.rows[id] ?? { id }), ...patch } as Row
      write(o)
    },
    async remove(table, id) {
      const o = read()
      const s = slot(o, table)
      if (s.rows[id]?.__new) delete s.rows[id]
      else { delete s.rows[id]; s.deleted.push(id) }
      write(o)
    },
    subscribe(onChange) {
      listeners.add(onChange)
      const onStorage = (e: StorageEvent) => { if (e.key === LOCAL_KEY) onChange() } // a second tab acts as "the other phone"
      window.addEventListener('storage', onStorage)
      return () => { listeners.delete(onChange); window.removeEventListener('storage', onStorage) }
    },
    async putFile(path, file) { await idb('readwrite', (st) => st.put(file, path)) },
    async fileUrl(path) {
      const blob = await idb<Blob | undefined>('readonly', (st) => st.get(path))
      if (!blob) throw new Error('file_missing')
      return globalThis.URL.createObjectURL(blob)
    },
    async dropFile(path) { await idb('readwrite', (st) => st.delete(path)) },
  }
}

export const source: DataSource | null = mode === 'supabase' ? supabaseSource() : mode === 'local' ? localSource() : null
