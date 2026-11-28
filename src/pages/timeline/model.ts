// Timeline view model: one list of tasks with every derived flag, plus the filters (P11 §6.1, §11).
import type { Milestone, Snapshot, Task, TaskStatus, Workstream } from '../../lib/types'
import type { PaymentView } from '../../lib/calc/payments'
import { effectiveDeadline, isActiveThisWeek, isBehindPlan, isOpen, isOverdue, matchesWho, progress, type Who } from '../../lib/calc/tasks'
import { todayIn, weekBounds } from '../../lib/calc/dates'

export interface Item {
  task: Task
  ws: Workstream
  eff: string | null
  overdue: boolean
  behind: boolean
  thisWeek: boolean
  undated: boolean
  overrun: boolean
  milestone: Milestone | null
}

export interface Filters {
  who: Who
  shared: boolean
  workstream: string | 'all'
  status: TaskStatus | 'open' | 'all'
  milestone: string | 'all'
  onlyOverdue: boolean
  onlyUndated: boolean
  /** Vendor payments shown next to tasks (P11 §6.7). Older saved filters lack it: treat as on. */
  payments?: boolean
}

export const DEFAULT_FILTERS: Filters = { who: 'semua', shared: true, workstream: 'all', status: 'all', milestone: 'all', onlyOverdue: false, onlyUndated: false, payments: true }

export function buildItems(s: Snapshot, tz: string): { items: Item[]; today: string; week: { start: string; end: string } } {
  const today = todayIn(tz)
  const week = weekBounds(today)
  const ms = new Map(s.milestones.map((m) => [m.id, m]))
  const ws = new Map(s.workstreams.map((w) => [w.id, w]))
  const items = s.tasks.map((task) => {
    const eff = effectiveDeadline(task, ms, s.settings)
    return {
      task,
      ws: ws.get(task.workstream_id)!,
      eff,
      overdue: isOverdue(task, eff, today),
      behind: isBehindPlan(task, eff, today),
      thisWeek: isActiveThisWeek(task, eff, week),
      undated: !eff && !task.start_date,
      overrun: !!task.end_date && !!eff && task.end_date > eff,
      milestone: task.milestone_id ? ms.get(task.milestone_id) ?? null : null,
    }
  })
  return { items, today, week }
}

export function applyFilters(items: Item[], f: Filters): Item[] {
  return items.filter((i) => {
    const t = i.task
    if (!matchesWho(t.pic, f.who, f.shared)) return false
    if (f.workstream !== 'all' && t.workstream_id !== f.workstream) return false
    if (f.status === 'open' && !isOpen(t)) return false
    if (f.status !== 'all' && f.status !== 'open' && t.status !== f.status) return false
    if (f.milestone !== 'all' && t.milestone_id !== f.milestone) return false
    if (f.onlyOverdue && !i.overdue) return false
    if (f.onlyUndated && !i.undated) return false
    return true
  })
}

/**
 * Payments follow the same filters where they mean something: Siapa by payer, the overdue and
 * no-date toggles, open or done. A workstream or milestone filter hides them, since payments
 * belong to neither.
 */
export function applyPayFilters(pays: PaymentView[], f: Filters): PaymentView[] {
  if (f.payments === false || f.workstream !== 'all' || f.milestone !== 'all') return []
  return pays.filter((pv) => {
    if (!matchesWho(pv.owner, f.who, f.shared)) return false
    if ((f.status === 'open' || f.status === 'belum') && pv.paid) return false
    if (f.status === 'kelar' && !pv.paid) return false
    if (f.status === 'jalan' || f.status === 'nunggu' || f.status === 'batal') return false
    if (f.onlyOverdue && !pv.overdue) return false
    if (f.onlyUndated && !pv.undated) return false
    return true
  })
}

/** Open-task count per Siapa chip: exactly what the list shows when that chip is picked. */
export function whoCounts(items: Item[], shared: boolean) {
  const open = items.filter((i) => isOpen(i.task))
  const c = (w: Who) => open.filter((i) => matchesWho(i.task.pic, w, shared)).length
  return { semua: open.length, gazza: c('gazza'), puteri: c('puteri'), berdua: c('berdua') }
}

export function workload(items: Item[], p: 'gazza' | 'puteri' | 'berdua') {
  const mine = items.filter((i) => i.task.pic === p)
  const pr = progress(mine.map((i) => i.task))
  return {
    open: mine.filter((i) => isOpen(i.task)).length,
    week: mine.filter((i) => i.thisWeek).length,
    overdue: mine.filter((i) => i.overdue).length,
    pct: pr.pct,
  }
}

export const byDeadline = (a: Item, b: Item) =>
  (a.eff ?? a.task.end_date ?? '9999').localeCompare(b.eff ?? b.task.end_date ?? '9999') || a.task.priority - b.task.priority || a.task.sort_order - b.task.sort_order
