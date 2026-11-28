import { useRef, type ReactNode } from 'react'
import type { Task, TaskStatus } from '../../lib/types'
import { shortDate } from '../../lib/calc/dates'
import { weekOf } from '../../lib/calc/weeks'
import { Icon } from '../../components/Icon'
import { OwnerChip } from '../../components/ui'
import type { Item } from './model'

export const STATUS_LABEL: Record<TaskStatus, string> = { belum: 'Belum', jalan: 'Jalan', nunggu: 'Nunggu', kelar: 'Kelar', batal: 'Batal' }

export function Checkbox({ task, onToggle }: { task: Task; onToggle: () => void }) {
  const done = task.status === 'kelar'
  return (
    <button onClick={(e) => { e.stopPropagation(); onToggle() }} aria-label={done ? `Batalkan kelar: ${task.title}` : `Tandai kelar: ${task.title}`}
      className="-m-2 grid h-10 w-10 shrink-0 place-items-center rounded-lg">
      <span className={`grid h-5 w-5 place-items-center rounded-md border-[1.5px] transition-colors ${done ? 'border-accent bg-accent text-white' : 'border-[var(--baseline)] bg-surface'}`}>
        {done && <Icon name="check" size={13} strokeWidth={3} />}
      </span>
    </button>
  )
}

export function periodLabel(t: Task): string | null {
  if (!t.start_date || !t.end_date) return null
  const a = weekOf(t.start_date).label, b = weekOf(t.end_date).label
  return a === b ? a : `${a} s/d ${b}`
}

/** Flags in words, never colour alone. */
export function Flags({ i }: { i: Item }) {
  return (
    <>
      {i.overdue && <span className="font-medium text-critical-ink">terlambat</span>}
      {!i.overdue && i.behind && <span className="text-warning-ink">lewat jadwal</span>}
      {i.overrun && <span className="text-critical-ink">melewati deadline</span>}
      {i.task.status === 'jalan' && <span className="text-accent-ink">jalan</span>}
      {i.task.status === 'nunggu' && <span className="text-warning-ink">nunggu</span>}
      {i.task.status === 'batal' && <span className="text-ink-3 line-through">batal</span>}
      {hasOwnReminders(i.task) && <span title="Punya pengaturan pengingat sendiri" className="inline-flex items-center gap-0.5 text-ink-3"><Icon name="bell" size={12} /></span>}
    </>
  )
}

export const hasOwnReminders = (t: Task) => !t.remind_enabled || t.remind_offsets != null || t.remind_on_start || t.remind_both || t.remind_time != null

/** Long-press on touch, right-click on a mouse: both open the quick menu. */
export function useMenuGesture(open: (x: number, y: number) => void) {
  const timer = useRef<number | undefined>(undefined)
  const start = useRef<{ x: number; y: number } | null>(null)
  return {
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); open(e.clientX, e.clientY) },
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0]
      start.current = { x: t.clientX, y: t.clientY }
      timer.current = window.setTimeout(() => { if (start.current) open(start.current.x, start.current.y) }, 500)
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t = e.touches[0]
      if (start.current && Math.hypot(t.clientX - start.current.x, t.clientY - start.current.y) > 8) window.clearTimeout(timer.current)
    },
    onTouchEnd: () => { window.clearTimeout(timer.current); start.current = null },
  }
}

export function TaskLine({ i, showWs, showOwner, onOpen, onToggle, onMenu, draggable, onDragStart }: {
  i: Item; showWs: boolean; showOwner: boolean; onOpen: () => void; onToggle: () => void; onMenu: (x: number, y: number) => void
  draggable?: boolean; onDragStart?: (e: React.DragEvent) => void
}) {
  const t = i.task
  const gesture = useMenuGesture(onMenu)
  const period = periodLabel(t)
  return (
    <li className="flex items-start gap-3 py-2.5" {...gesture} draggable={draggable} onDragStart={onDragStart}>
      <Checkbox task={t} onToggle={onToggle} />
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className={`block text-[14px] leading-snug ${t.status === 'kelar' ? 'text-ink-3 line-through' : ''}`}>{t.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-3">
          {showWs && <span>{i.ws.name}</span>}
          {showOwner && <OwnerChip pic={t.pic} note={t.pic_note} size="xs" />}
          {period && <span className="tnum">{period}</span>}
          <Flags i={i} />
        </span>
      </button>
      {i.eff && (
        <span className={`flex shrink-0 items-center gap-1 text-[12px] ${i.overdue ? 'font-semibold text-critical-ink' : 'text-ink-2'}`}><Icon name="flag" size={12} />{shortDate(i.eff)}</span>
      )}
    </li>
  )
}

export function Group({ title, right, children, collapsed, onToggle }: { title: ReactNode; right?: ReactNode; children: ReactNode; collapsed?: boolean; onToggle?: () => void }) {
  return (
    <section className="card px-4 pt-3 sm:px-5">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] pb-2.5">
        <button onClick={onToggle} className="flex min-w-0 items-center gap-2 text-left text-[14px] font-semibold" disabled={!onToggle}>
          {onToggle && <span className={`text-ink-3 transition-transform ${collapsed ? '' : 'rotate-90'}`}><Icon name="chevron" size={14} /></span>}
          {title}
        </button>
        {right}
      </header>
      {!collapsed && <ul className="divide-y divide-[var(--hairline)]">{children}</ul>}
      {collapsed && <div className="h-2" />}
    </section>
  )
}
