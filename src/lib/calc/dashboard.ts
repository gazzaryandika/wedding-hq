// Builds every Beranda widget (P10 §6) from one snapshot. Pages call the same
// modules, so a number here always equals the number on its source page.
import type { Milestone, Person, Pic, Snapshot, Task, VendorCategory, Workstream, CountMode } from '../types'
import { budgetSummary, type BudgetSummary } from './budget'
import { savingsSummary, type SavingsSummary } from './savings'
import { byLikelihood, bySide } from './guests'
import { diffDays, milestoneDate, todayIn, weekBounds, weddingDay } from './dates'
import { effectiveDeadline, isActiveThisWeek, isOpen, isOverdue, matchesWho, progress, type Progress, type Who } from './tasks'

export type Health = 'good' | 'warning' | 'critical' | 'unknown'

export interface TaskItem { task: Task; workstream: Workstream; deadline: string | null }

export interface DecisionItem {
  kind: 'question' | 'categories' | 'disagreement' | 'both_yes' | 'role'
  text: string
  detail?: string
  owner: Pic | null
  impact: number | null
  href: string
}

export interface Dashboard {
  today: string
  week: { start: string; end: string }
  wedding: { date: string; estimate: boolean; daysLeft: number }
  nextMilestone: (Milestone & { resolved: string; daysLeft: number }) | null
  meters: { key: 'tugas' | 'keputusan' | 'dana' | 'tamu'; label: string; pct: number; done: number; total: number; unit: string; href: string; note?: string }[]
  week_counts: Record<'gazza' | 'puteri' | 'berdua', number>
  week_total: number
  thisWeek: TaskItem[]
  undatedForWho: number
  overdue: TaskItem[]
  milestone: { total: number; done: number; byOwner: Record<'gazza' | 'puteri' | 'berdua', { done: number; total: number }>; open: TaskItem[] } | null
  workstreams: { ws: Workstream; p: Progress; overdue: number; undated: number }[]
  budget: BudgetSummary & { health: Health; overPct: number }
  savings: SavingsSummary & { health: Health; ratio: number; tbdShare: boolean }
  payments: { id: string; vendorId: string; vendor: string; label: string; amount: number; due: string | null }[]
  guests: { count: number; mode: CountMode; pax: number; venueName: string | null; over: number; cost: number; pasti: number; mungkin: number; enggak: number; gazzaSide: number; puteriSide: number; total: number; health: Health }
  decisions: DecisionItem[]
}

function ratioHealth(ratio: number, warnBand: number): Health {
  if (!Number.isFinite(ratio)) return 'unknown'
  if (ratio <= 1) return 'good'
  if (ratio <= 1 + warnBand) return 'warning'
  return 'critical'
}

export function buildDashboard(s: Snapshot, viewer: Person, who: Who, now = new Date()): Dashboard {
  const tz = s.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const today = todayIn(tz, now)
  const week = weekBounds(today)
  const msMap = new Map(s.milestones.map((m) => [m.id, m]))
  const wsMap = new Map(s.workstreams.map((w) => [w.id, w]))
  const wd = weddingDay(s.settings)

  const items: TaskItem[] = s.tasks.map((task) => ({ task, workstream: wsMap.get(task.workstream_id)!, deadline: effectiveDeadline(task, msMap, s.settings) }))
  const mine = items.filter((i) => matchesWho(i.task.pic, who))
  const sortByDeadline = (a: TaskItem, b: TaskItem) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.task.priority - b.task.priority

  const thisWeekAll = items.filter((i) => isActiveThisWeek(i.task, i.deadline, week))
  // Each count equals what the list shows for that chip (shared tasks included, P11 §11).
  const week_counts = {
    gazza: thisWeekAll.filter((i) => matchesWho(i.task.pic, 'gazza')).length,
    puteri: thisWeekAll.filter((i) => matchesWho(i.task.pic, 'puteri')).length,
    berdua: thisWeekAll.filter((i) => matchesWho(i.task.pic, 'berdua')).length,
  }
  const thisWeek = mine.filter((i) => isActiveThisWeek(i.task, i.deadline, week)).sort(sortByDeadline)
  const overdue = mine.filter((i) => isOverdue(i.task, i.deadline, today)).sort(sortByDeadline)
  const undatedForWho = mine.filter((i) => isOpen(i.task) && !i.deadline && !i.task.start_date).length

  // Next milestone, system ones included.
  const upcoming = s.milestones
    .filter((m) => !m.done_at)
    .map((m) => ({ ...m, resolved: milestoneDate(m, s.settings) }))
    .filter((m): m is Milestone & { resolved: string } => !!m.resolved && m.resolved >= today)
    .sort((a, b) => a.resolved.localeCompare(b.resolved))
  const next = upcoming[0] ? { ...upcoming[0], daysLeft: diffDays(upcoming[0].resolved, today) } : null

  let milestone: Dashboard['milestone'] = null
  if (next) {
    const linked = items.filter((i) => i.task.milestone_id === next.id && i.task.status !== 'batal')
    const own = (p: 'gazza' | 'puteri' | 'berdua') => {
      const l = linked.filter((i) => i.task.pic === p)
      return { done: l.filter((i) => i.task.status === 'kelar').length, total: l.length }
    }
    milestone = {
      total: linked.length,
      done: linked.filter((i) => i.task.status === 'kelar').length,
      byOwner: { gazza: own('gazza'), puteri: own('puteri'), berdua: own('berdua') },
      open: linked.filter((i) => isOpen(i.task) && matchesWho(i.task.pic, who)).sort(sortByDeadline),
    }
  }

  const workstreams = [...s.workstreams]
    .filter((w) => !w.archived)
    .map((ws) => {
      const t = items.filter((i) => i.task.workstream_id === ws.id)
      return {
        ws,
        p: progress(t.map((i) => i.task)),
        overdue: t.filter((i) => isOverdue(i.task, i.deadline, today)).length,
        undated: t.filter((i) => isOpen(i.task) && !i.deadline && !i.task.start_date).length,
      }
    })
    .sort((a, b) => a.ws.priority - b.ws.priority || a.p.pct - b.p.pct || a.ws.sort_order - b.ws.sort_order)

  // Money
  const b = budgetSummary(s)
  const sv = savingsSummary(s, b.savingsShare, b.paidFromSavings, today)
  const budgetHealth = ratioHealth(b.total / b.ceiling, 0.05)
  const savingsRatio = sv.stillToPay ? sv.available / sv.stillToPay : 1
  const savingsHealth: Health = savingsRatio >= 1 ? 'good' : savingsRatio >= 0.9 ? 'warning' : 'critical'
  const tbdShare = b.lines.some((l) => l.line.payer === 'tbd' && l.amount > 0)

  const vendorsById = new Map(s.vendors.map((v) => [v.id, v]))
  const horizon = 60
  const payments = s.vendor_payments
    .filter((p) => p.status === 'terjadwal')
    .filter((p) => !p.due_date || diffDays(p.due_date, today) <= horizon)
    .map((p) => ({ id: p.id, vendorId: p.vendor_id, vendor: vendorsById.get(p.vendor_id)?.name ?? '', label: p.label ?? p.kind, amount: p.amount, due: p.due_date }))
    .sort((a, b2) => (a.due ?? '9999').localeCompare(b2.due ?? '9999'))

  // Guests
  const lk = byLikelihood(s.guests)
  const sides = bySide(s.guests, s.settings.guest_count_mode, s.settings.attendance_weights)
  const guests = {
    count: b.extraPax.count,
    mode: s.settings.guest_count_mode,
    pax: b.extraPax.pax,
    venueName: s.vendors.find((v) => v.status === 'booked' && s.vendor_categories.find((c) => c.id === v.category_id)?.key === 'venue')?.name ?? null,
    over: b.extraPax.over,
    cost: b.extraPax.cost,
    pasti: lk.pasti,
    mungkin: lk.mungkin,
    enggak: lk.kayaknya_enggak,
    gazzaSide: sides.gazzaWithShared,
    puteriSide: sides.puteriWithShared,
    total: s.guests.length,
    health: ratioHealth(b.extraPax.count / b.extraPax.pax, 0.1),
  }

  // Decisions (P02 v_open_decisions): one sort order, rupiah impact.
  const decisions: DecisionItem[] = []
  for (const q of s.open_questions.filter((x) => x.status === 'terbuka')) {
    decisions.push({ kind: 'question', text: q.question, detail: q.impact ?? undefined, owner: q.owner, impact: q.impact_amount, href: '/budget' })
  }
  const undecided: VendorCategory[] = s.vendor_categories.filter((c) => c.required && !b.requiredDecided.some((d) => d.id === c.id))
  if (undecided.length) {
    const top = [...undecided].sort((a, c) => (c.target_amount ?? 0) - (a.target_amount ?? 0)).slice(0, 3).map((c) => c.name)
    decisions.push({
      kind: 'categories',
      text: `${undecided.length} kategori belum ada vendor booked`,
      detail: `Terbesar: ${top.join(', ')}`,
      owner: 'berdua',
      impact: undecided.reduce((a, c) => a + (c.target_amount ?? 0), 0),
      href: '/budget',
    })
  }
  for (const v of s.vendors) {
    const r = [v.review_gazza, v.review_puteri]
    if (r.includes('ya') && r.includes('tidak')) decisions.push({ kind: 'disagreement', text: `Beda pendapat: ${v.name}`, owner: 'berdua', impact: v.price_low, href: '/vendor' })
    if (v.review_gazza === 'ya' && v.review_puteri === 'ya' && v.status !== 'booked') decisions.push({ kind: 'both_yes', text: `Kalian berdua setuju ${v.name}, belum booked`, owner: 'berdua', impact: v.price_low, href: '/vendor' })
  }
  for (const r of s.roles) {
    if (!r.required || r.contact_id) continue
    const soon = r.needed_by && diffDays(r.needed_by, today) <= 60
    if (r.always_show || soon) decisions.push({ kind: 'role', text: `Peran kosong: ${r.name}`, owner: r.side === 'gazza' ? 'gazza' : r.side === 'puteri' ? 'puteri' : 'berdua', impact: null, href: '/kontak' })
  }
  decisions.sort((a, c) => (c.impact ?? -1) - (a.impact ?? -1))

  const tasksP = progress(s.tasks)
  const tamuPast = s.guests.filter((g) => g.stage !== 'draft').length
  const danaDen = b.savingsShare
  const danaNum = sv.nikahAllocated + b.paidFromSavings

  return {
    today,
    week,
    wedding: { date: wd.date, estimate: wd.estimate, daysLeft: diffDays(wd.date, today) },
    nextMilestone: next,
    meters: [
      { key: 'tugas', label: 'Tugas', pct: tasksP.pct, done: tasksP.done, total: tasksP.total, unit: 'kelar', href: '/timeline' },
      { key: 'keputusan', label: 'Keputusan', pct: b.requiredCount ? b.requiredDecided.length / b.requiredCount : 0, done: b.requiredDecided.length, total: b.requiredCount, unit: 'kategori', href: '/budget' },
      { key: 'dana', label: 'Dana', pct: danaDen ? Math.min(1, danaNum / danaDen) : 0, done: danaNum, total: danaDen, unit: 'rupiah', href: '/tabungan', note: tbdShare ? 'pembayar belum ditentukan' : undefined },
      { key: 'tamu', label: 'Tamu', pct: s.guests.length ? tamuPast / s.guests.length : 0, done: tamuPast, total: s.guests.length, unit: 'lewat draft', href: '/undangan' },
    ],
    week_counts,
    week_total: thisWeekAll.length,
    thisWeek,
    undatedForWho,
    overdue,
    milestone,
    workstreams,
    budget: { ...b, health: budgetHealth, overPct: b.total / b.ceiling - 1 },
    savings: { ...sv, health: savingsHealth, ratio: savingsRatio, tbdShare },
    payments,
    guests,
    decisions,
  }
}
