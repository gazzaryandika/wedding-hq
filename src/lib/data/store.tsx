import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Person, Snapshot, Task } from '../types'
import { mode, source, type Row, type WritableTable } from './source'

export interface Toast { id: number; text: string; action?: { label: string; run: () => void }; tone?: 'info' | 'warning' }

interface Store {
  mode: typeof mode
  viewer: Person | null
  viewerId: string | null
  snapshot: Snapshot | null
  /** The latest data, for callbacks that run later (a toast's Undo) and must not read a stale render. */
  current(): Snapshot | null
  error: string | null
  refreshing: boolean
  signIn(password: string, localAs?: Person): Promise<void>
  signOut(): Promise<void>
  insert(table: WritableTable, row: Row, undoLabel?: string): Promise<void>
  update(table: WritableTable, id: string, patch: Record<string, unknown>, undoLabel?: string): Promise<void>
  remove(table: WritableTable, id: string, undoLabel?: string): Promise<void>
  updateTask(id: string, patch: Partial<Task>, undoLabel?: string): Promise<void>
  toggleDone(task: Task): Promise<void>
  undo(): void
  toasts: Toast[]
  toast(text: string, action?: Toast['action'], ms?: number, tone?: Toast['tone']): void
  dismissToast(id: number): void
}

const Ctx = createContext<Store | null>(null)

type Undo = { label: string; run: () => Promise<void> }

export function StoreProvider({ children }: { children: ReactNode }) {
  const [viewer, setViewer] = useState<Person | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const snapRef = useRef<Snapshot | null>(null)
  snapRef.current = snapshot
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [booted, setBooted] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const undoStack = useRef<Undo[]>([])
  const loading = useRef(false)
  const toastSeq = useRef(0)

  const reload = useCallback(async () => {
    if (!source || loading.current) return
    loading.current = true
    setRefreshing(true)
    try {
      setSnapshot(await source.load())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      loading.current = false
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (!source) { setBooted(true); return }
    source.restore().then((p) => { setViewer(p); setBooted(true) })
  }, [])

  useEffect(() => {
    if (!viewer || !source) return
    void reload()
    return source.subscribe(() => void reload())
  }, [viewer, reload])

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const toast = useCallback((text: string, action?: Toast['action'], ms = 6000, tone: Toast['tone'] = 'info') => {
    const id = ++toastSeq.current
    setToasts((t) => [...t.slice(-2), { id, text, action, tone }])
    window.setTimeout(() => dismissToast(id), ms)
  }, [dismissToast])

  // Optimistic local apply, so the screen moves before the network answers (no skeleton flash).
  const applyLocal = (table: WritableTable, fn: (rows: Row[]) => Row[]) => {
    const s = snapRef.current
    if (!s) return
    const next = { ...s, [table]: fn(s[table] as unknown as Row[]) } as Snapshot
    snapRef.current = next
    setSnapshot(next)
  }

  const fail = (e: unknown) => { setError(e instanceof Error ? e.message : String(e)); toast('Gagal menyimpan. Coba lagi', undefined, 5000, 'warning'); void reload() }

  const pushUndo = (label: string | undefined, run: () => Promise<void>) => {
    if (!label) return
    const entry: Undo = { label, run }
    undoStack.current.push(entry)
    if (undoStack.current.length > 30) undoStack.current.shift()
    // The toast's Undo reverts this exact change, even if newer ones exist.
    toast(label, { label: 'Undo', run: () => {
      const i = undoStack.current.indexOf(entry)
      if (i >= 0) { undoStack.current.splice(i, 1); void entry.run() }
    } }, 10_000)
  }

  async function insert(table: WritableTable, row: Row, undoLabel?: string) {
    if (!source) return
    applyLocal(table, (rows) => [...rows, row])
    try { await source.insert(table, row) } catch (e) { fail(e); return }
    pushUndo(undoLabel, () => remove(table, row.id))
  }

  async function update(table: WritableTable, id: string, patch: Record<string, unknown>, undoLabel?: string) {
    if (!source) return
    const before = (snapRef.current?.[table] as unknown as Row[] | undefined)?.find((r) => r.id === id)
    const inverse: Record<string, unknown> = {}
    if (before) for (const k of Object.keys(patch)) inverse[k] = before[k] ?? null
    applyLocal(table, (rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
    try { await source.update(table, id, patch) } catch (e) { fail(e); return }
    pushUndo(undoLabel, () => update(table, id, inverse))
  }

  async function remove(table: WritableTable, id: string, undoLabel?: string) {
    if (!source) return
    const before = (snapRef.current?.[table] as unknown as Row[] | undefined)?.find((r) => r.id === id)
    applyLocal(table, (rows) => rows.filter((r) => r.id !== id))
    try { await source.remove(table, id) } catch (e) { fail(e); return }
    if (before) pushUndo(undoLabel, () => insert(table, before))
  }

  function undo() {
    const u = undoStack.current.pop()
    if (u) void u.run()
  }

  // Cmd+Z / Ctrl+Z anywhere outside a text field (P11 R11.12).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const viewerId = snapshot?.profiles.find((p) => p.person === viewer)?.id ?? null

  const value: Store = {
    mode,
    viewer,
    viewerId,
    snapshot,
    current: () => snapRef.current,
    error,
    refreshing,
    async signIn(password, localAs) {
      if (!source) throw new Error('unconfigured')
      setViewer(await source.signIn(password, localAs))
    },
    async signOut() {
      await source?.signOut()
      setViewer(null)
      setSnapshot(null)
    },
    insert,
    update,
    remove,
    updateTask: (id, patch, label) => update('tasks', id, patch as Record<string, unknown>, label),
    async toggleDone(task) {
      const done = task.status === 'kelar'
      await update('tasks', task.id, done
        ? { status: 'belum', completed_at: null, completed_by: null }
        : { status: 'kelar', completed_at: new Date().toISOString(), completed_by: viewerId },
      done ? undefined : `Kelar: ${task.title}`)
    },
    undo,
    toasts,
    toast,
    dismissToast,
  }

  if (!booted) return null
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}
