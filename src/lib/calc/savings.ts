// Savings rules from P15 §11. "Available" and "still to pay" never subtract a payment twice.
import type { Person, Snapshot } from '../types'
import { addMonths, firstOfMonth, weddingDay } from './dates'

export interface SavingsSummary {
  deposits: number
  expenses: number
  owed: { person: Person; amount: number }[]
  balance: number
  eurHeld: number
  gramHeld: number
  rupiahHeld: number
  marketValue: number
  plannedDeposits: number
  plannedMonths: number
  available: number
  stillToPay: number
  gap: number
  nikahAllocated: number
  nikahTarget: number
  thisMonth: { month: string; status: Record<Person, 'masuk' | 'belum' | 'terlambat'> }
}

export function savingsSummary(s: Snapshot, savingsShare: number, paidFromSavings: number, today: string): SavingsSummary {
  const deposits = s.savings_deposits.reduce((a, d) => a + d.amount_idr, 0)
  const expenses = s.expenses.reduce((a, e) => a + e.amount_idr, 0)
  const repaid = s.expenses.filter((e) => e.kind === 'pinjaman' && e.repaid_at).reduce((a, e) => a + e.amount_idr, 0)
  const balance = deposits - expenses + repaid

  const owedMap = new Map<Person, number>()
  for (const e of s.expenses) {
    if (e.kind === 'pinjaman' && !e.repaid_at && e.owed_by) owedMap.set(e.owed_by, (owedMap.get(e.owed_by) ?? 0) + e.amount_idr)
  }

  const eurIn = s.savings_deposits.filter((d) => d.currency === 'EUR').reduce((a, d) => a + d.amount_original, 0)
  const eurOut = s.expenses.filter((e) => e.currency_used === 'EUR').reduce((a, e) => a + (e.amount_original ?? 0), 0)
  const eurHeld = eurIn - eurOut
  const gramHeld = s.savings_deposits.filter((d) => d.currency === 'EMAS').reduce((a, d) => a + d.amount_original, 0)
  const eurBook = s.savings_deposits.filter((d) => d.currency === 'EUR').reduce((a, d) => a + d.amount_idr, 0) * (eurIn ? eurHeld / eurIn : 0)
  const goldBook = s.savings_deposits.filter((d) => d.currency === 'EMAS').reduce((a, d) => a + d.amount_idr, 0)
  const rupiahHeld = Math.round(balance - eurBook - goldBook)
  const marketValue = Math.round(rupiahHeld + eurHeld * s.settings.eur_idr_rate + gramHeld * s.settings.gold_price_per_gram)

  // Planned deposits: every month from this one up to (not including) the wedding month, per person not yet deposited.
  const wedMonth = firstOfMonth(weddingDay(s.settings).date)
  let plannedDeposits = 0
  let plannedMonths = 0
  for (let m = firstOfMonth(today); m < wedMonth; m = addMonths(m, 1)) {
    let any = false
    for (const p of ['gazza', 'puteri'] as Person[]) {
      const done = s.savings_deposits.some((d) => d.contributor === p && d.period_month === m)
      if (!done) { plannedDeposits += s.settings.monthly_deposit_target[p]; any = true }
    }
    if (any) plannedMonths++
  }

  const available = balance + plannedDeposits
  const stillToPay = Math.max(0, savingsShare - paidFromSavings)
  const goals = [...s.savings_goals].sort((a, b) => a.priority - b.priority)
  const nikah = goals.find((g) => g.name.toLowerCase() === 'nikah')
  const nikahTarget = nikah?.target_amount ?? 0
  const nikahAllocated = Math.min(Math.max(balance, 0), nikahTarget || balance)

  const month = firstOfMonth(today)
  const lateFrom = month.slice(0, 8) + String(s.settings.deposit_day + 1).padStart(2, '0')
  const status = {} as Record<Person, 'masuk' | 'belum' | 'terlambat'>
  for (const p of ['gazza', 'puteri'] as Person[]) {
    const done = s.savings_deposits.some((d) => d.contributor === p && d.period_month === month)
    status[p] = done ? 'masuk' : today >= lateFrom ? 'terlambat' : 'belum'
  }

  return {
    deposits,
    expenses,
    owed: [...owedMap.entries()].map(([person, amount]) => ({ person, amount })),
    balance,
    eurHeld,
    gramHeld,
    rupiahHeld,
    marketValue,
    plannedDeposits,
    plannedMonths,
    available,
    stillToPay,
    gap: available - stillToPay,
    nikahAllocated,
    nikahTarget,
    thisMonth: { month, status },
  }
}

/* ---------- Tabungan page (P15 §6, §11) ---------- */

const PEOPLE: Person[] = ['gazza', 'puteri']
const SAVINGS_PAYERS = new Set(['tabungan_bersama', 'tbd'])

export interface MonthPoint {
  month: string
  /** Book balance at the end of the month: actual up to last month, projected from this month on. */
  balance: number
  /** Balance plus what savings already paid out: the money the plan can draw on. Compared with `owed`. */
  collected: number
  projected: boolean
  /** What savings must have paid by the end of this month: paid, scheduled, and the rest of the plan at the wedding month. */
  owed: number
  short: boolean
}

/**
 * Month-by-month book balance against what savings must have paid by then (P15 §6.1, cash-flow line §11).
 * Deposits count in their period month, expenses in the month they happened. Future months add the
 * monthly target of each person who has not deposited for that month yet. Payments from joint savings
 * (or a payer still tbd) step the "owed" line up on their due date; whatever is not scheduled yet lands
 * on the wedding month, so the last point equals the savings share of the plan.
 */
export function savingsTimeline(s: Snapshot, savingsShare: number, today: string): MonthPoint[] {
  const wedMonth = firstOfMonth(weddingDay(s.settings).date)
  const nowMonth = firstOfMonth(today)
  const starts = s.savings_deposits.map((d) => d.period_month).sort()
  const first = starts[0] ? firstOfMonth(starts[0]) : nowMonth
  const lines = new Map(s.budget_lines.map((l) => [l.id, l]))

  const paidByMonth = new Map<string, number>()
  for (const e of s.expenses.filter((x) => x.kind === 'pembayaran')) {
    const m = firstOfMonth(e.date)
    paidByMonth.set(m, (paidByMonth.get(m) ?? 0) + e.amount_idr)
  }
  const scheduledByMonth = new Map<string, number>()
  let scheduledTotal = 0
  for (const p of s.vendor_payments.filter((x) => x.status === 'terjadwal')) {
    if (!SAVINGS_PAYERS.has(lines.get(p.budget_line_id)?.payer ?? 'tbd')) continue
    const m = p.due_date ? firstOfMonth(p.due_date) : wedMonth
    const at = m > wedMonth ? wedMonth : m < nowMonth ? nowMonth : m
    scheduledByMonth.set(at, (scheduledByMonth.get(at) ?? 0) + p.amount)
    scheduledTotal += p.amount
  }
  const paidTotal = [...paidByMonth.values()].reduce((a, b) => a + b, 0)
  const unscheduled = Math.max(0, savingsShare - paidTotal - scheduledTotal)

  const out: MonthPoint[] = []
  let balance = 0
  let owed = 0
  let paidCum = 0
  for (let m = first; m <= wedMonth; m = addMonths(m, 1)) {
    const projected = m >= nowMonth
    for (const d of s.savings_deposits) if (firstOfMonth(d.period_month) === m) balance += d.amount_idr
    for (const e of s.expenses) {
      if (firstOfMonth(e.date) !== m) continue
      balance -= e.amount_idr
      if (e.kind === 'pinjaman' && e.repaid_at) balance += e.amount_idr
    }
    // Planned deposits stop before the wedding month, the same as savingsSummary, so both tell the same gap.
    if (projected && m < wedMonth) {
      for (const p of PEOPLE) {
        if (!s.savings_deposits.some((d) => d.contributor === p && firstOfMonth(d.period_month) === m)) balance += s.settings.monthly_deposit_target[p] ?? 0
      }
    }
    paidCum += paidByMonth.get(m) ?? 0
    owed += (paidByMonth.get(m) ?? 0) + (scheduledByMonth.get(m) ?? 0) + (m === wedMonth ? unscheduled : 0)
    const collected = balance + paidCum
    out.push({ month: m, balance: Math.round(balance), collected: Math.round(collected), projected, owed: Math.round(owed), short: collected < owed })
  }
  return out
}

export type CellState = 'masuk' | 'tanpa_bukti' | 'terlambat' | 'belum' | 'rencana'

export interface GridRow {
  month: string
  cells: Record<Person, { deposits: Snapshot['savings_deposits']; total: number; state: CellState }>
  total: number
}

/** Month-by-person deposit grid from the first deposit to the wedding month (P15 §6.2). */
export function depositGrid(s: Snapshot, today: string, proofIds: Set<string>): GridRow[] {
  const wedMonth = firstOfMonth(weddingDay(s.settings).date)
  const nowMonth = firstOfMonth(today)
  const starts = s.savings_deposits.map((d) => firstOfMonth(d.period_month)).sort()
  const first = starts[0] && starts[0] < nowMonth ? starts[0] : nowMonth
  const rows: GridRow[] = []
  for (let m = first; m <= wedMonth; m = addMonths(m, 1)) {
    const lateFrom = m.slice(0, 8) + String(s.settings.deposit_day + 1).padStart(2, '0')
    const cells = {} as GridRow['cells']
    for (const p of PEOPLE) {
      const deps = s.savings_deposits.filter((d) => d.contributor === p && firstOfMonth(d.period_month) === m)
      const total = deps.reduce((a, d) => a + d.amount_idr, 0)
      const state: CellState = deps.length
        ? (deps.every((d) => proofIds.has(d.id)) ? 'masuk' : 'tanpa_bukti')
        : m > nowMonth ? 'rencana' : today >= lateFrom ? 'terlambat' : 'belum'
      cells[p] = { deposits: deps, total, state }
    }
    rows.push({ month: m, cells, total: cells.gazza.total + cells.puteri.total })
  }
  return rows
}

export interface GoalView { goal: Snapshot['savings_goals'][number]; allocated: number; pct: number; monthsLeft: number | null; perMonth: number | null }

/** "Nikah first" (P15 open question 1): the balance fills goals in priority order. */
export function goalViews(s: Snapshot, balance: number, today: string): GoalView[] {
  let left = Math.max(0, balance)
  const wed = weddingDay(s.settings).date
  return [...s.savings_goals].sort((a, b) => a.priority - b.priority).map((goal) => {
    const allocated = Math.min(left, goal.target_amount)
    left -= allocated
    const end = goal.target_date ?? (goal.priority === 1 ? wed : null)
    const monthsLeft = end ? Math.max(0, (Number(end.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(end.slice(5, 7)) - Number(today.slice(5, 7))) : null
    const rest = Math.max(0, goal.target_amount - allocated)
    return { goal, allocated, pct: goal.target_amount ? allocated / goal.target_amount : 0, monthsLeft, perMonth: monthsLeft ? Math.ceil(rest / monthsLeft) : null }
  })
}
