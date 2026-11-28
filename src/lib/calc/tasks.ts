// Task rules from P11 §11. The Dashboard and Timeline both call these.
import type { Milestone, Pic, Settings, Task } from '../types'
import { milestoneDate, resolveRule } from './dates'

export type Who = 'semua' | 'gazza' | 'puteri' | 'berdua'

export const isOpen = (t: Task) => t.status === 'belum' || t.status === 'jalan' || t.status === 'nunggu'

/** Deadline if set (or from its milestone or H-n rule), else the end of the period. */
export function effectiveDeadline(t: Task, milestones: Map<string, Milestone>, s: Settings): string | null {
  if (t.deadline_follows_milestone && t.milestone_id) {
    const m = milestones.get(t.milestone_id)
    const d = m ? milestoneDate(m, s) : null
    if (d) return d
  }
  return resolveRule(t.deadline_rule, s) ?? t.deadline ?? t.end_date
}

export function isActiveThisWeek(t: Task, eff: string | null, week: { start: string; end: string }): boolean {
  if (!isOpen(t)) return false
  const start = t.start_date ?? t.end_date
  const end = t.end_date ?? t.start_date
  const periodOverlaps = !!start && !!end && start <= week.end && end >= week.start
  const deadlineInWeek = !!eff && eff >= week.start && eff <= week.end
  return periodOverlaps || deadlineInWeek || isBehindPlan(t, eff, week.start)
}

/** Open, the planned period has ended, but the deadline is still ahead: carried into this week. */
export function isBehindPlan(t: Task, eff: string | null, today: string): boolean {
  return isOpen(t) && !!t.end_date && t.end_date < today && !!eff && eff >= today
}

export const isOverdue = (t: Task, eff: string | null, today: string) => isOpen(t) && !!eff && eff < today

export function matchesWho(pic: Pic, who: Who, includeShared = true): boolean {
  if (who === 'semua') return true
  if (who === 'berdua') return pic === 'berdua'
  return pic === who || (includeShared && (pic === 'berdua' || pic === 'lainnya'))
}

export interface Progress { done: number; total: number; pct: number }

export function progress(tasks: Task[]): Progress {
  const live = tasks.filter((t) => t.status !== 'batal')
  const done = live.filter((t) => t.status === 'kelar').length
  return { done, total: live.length, pct: live.length ? done / live.length : 0 }
}
