import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import type { Task } from '../lib/types'
import { TaskEditor } from '../pages/timeline/TaskEditor'

type Open = { mode: 'edit'; id: string; focus?: 'waktu' | 'pengingat' } | { mode: 'new'; defaults: Partial<Task> } | null

interface EditorCtx {
  openTask(id: string, focus?: 'waktu' | 'pengingat'): void
  newTask(defaults?: Partial<Task>): void
  close(): void
}

const Ctx = createContext<EditorCtx | null>(null)

/** One task editor for the whole app: Beranda, Timeline and Quick Add all open the same one. */
export function EditorProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open>(null)
  const close = useCallback(() => setOpen(null), [])
  const value: EditorCtx = {
    openTask: (id, focus) => setOpen({ mode: 'edit', id, focus }),
    newTask: (defaults = {}) => setOpen({ mode: 'new', defaults }),
    close,
  }
  return (
    <Ctx.Provider value={value}>
      {children}
      {open && <TaskEditor key={open.mode === 'edit' ? open.id : 'new'} open={open} onClose={close} onCreated={(id) => setOpen({ mode: 'edit', id })} />}
    </Ctx.Provider>
  )
}

export function useEditor(): EditorCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('EditorProvider missing')
  return c
}
