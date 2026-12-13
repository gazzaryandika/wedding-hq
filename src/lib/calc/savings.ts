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

/* ---------- Buku kas: the savings ledger ---------- */

export interface LedgerEntry {
  key: string
  type: 'setoran' | 'pengeluaran' | 'pengembalian'
  /** When the money moved: transfer date, expense date or repayment date. */
  date: string
  /** False when only the month is known (old Sheet rows without a date). */
  dateKnown: boolean
  recordedAt: string | null
  recordedBy: Person | null
  imported: boolean
  person: Person | null
  title: string
  detail: string
  amountIn: number
  amountOut: number
  /** Book balance right after this line. */
  balance: number
  proof: { entityType: 'savings_deposits' | 'expenses' | 'vendor_payments'; entityId: string; count: number }
  deposit?: Snapshot['savings_deposits'][number]
  expense?: Snapshot['expenses'][number]
}

const idr = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`

/**
 * Every rupiah in and out of the joint savings, oldest to newest with a running book balance,
 * returned newest first. A repaid loan adds its own "pengembalian" line on the repayment date,
 * so the last balance always equals savingsSummary().balance.
 */
export function savingsLedger(s: Snapshot): LedgerEntry[] {
  const personOf = new Map(s.profiles.map((p) => [p.id, p.person]))
  const count = (type: LedgerEntry['proof']['entityType'], id: string) => s.attachments.filter((a) => a.entity_type === type && a.entity_id === id && a.kind === 'file').length
  const cats = new Map(s.vendor_categories.map((c) => [c.id, c.name]))
  const vendorOfPayment = new Map(s.vendor_payments.map((p) => [p.id, s.vendors.find((v) => v.id === p.vendor_id)?.name ?? '']))
  const rows: Omit<LedgerEntry, 'balance'>[] = []

  for (const d of s.savings_deposits) {
    const detail = d.currency === 'EUR' ? `€${d.amount_original.toLocaleString('id-ID')} × ${idr(d.unit_price ?? 0)}`
      : d.currency === 'EMAS' ? `${d.amount_original.toLocaleString('id-ID')} g emas${d.unit_price ? ` × ${idr(d.unit_price)}/g` : ''}` : 'Rupiah'
    rows.push({
      key: `d-${d.id}`, type: 'setoran', date: d.deposit_date ?? d.period_month, dateKnown: !!d.deposit_date,
      recordedAt: d.created_at ?? null, recordedBy: d.created_by ? personOf.get(d.created_by) ?? null : null, imported: !!d.source_ref,
      person: d.contributor, title: `Setoran ${d.contributor === 'gazza' ? 'Gazza' : 'Puteri'}`, detail,
      amountIn: d.amount_idr, amountOut: 0, proof: { entityType: 'savings_deposits', entityId: d.id, count: count('savings_deposits', d.id) }, deposit: d,
    })
  }
  for (const e of s.expenses) {
    const where = e.vendor_payment_id ? vendorOfPayment.get(e.vendor_payment_id) : e.category_id ? cats.get(e.category_id) : null
    const proof = e.vendor_payment_id
      ? { entityType: 'vendor_payments' as const, entityId: e.vendor_payment_id, count: count('vendor_payments', e.vendor_payment_id) }
      : { entityType: 'expenses' as const, entityId: e.id, count: count('expenses', e.id) }
    const base = { recordedAt: e.created_at ?? null, recordedBy: e.created_by ? personOf.get(e.created_by) ?? null : null, imported: !!e.source_ref, expense: e, proof }
    rows.push({
      ...base, key: `e-${e.id}`, type: 'pengeluaran', date: e.date, dateKnown: true, person: e.taken_from, title: e.purpose,
      detail: [e.kind === 'pinjaman' ? 'Pinjaman' : e.kind === 'koreksi' ? 'Koreksi' : 'Pembayaran', where].filter(Boolean).join(' · '),
      amountIn: 0, amountOut: e.amount_idr,
    })
    if (e.kind === 'pinjaman' && e.repaid_at) {
      rows.push({
        ...base, key: `r-${e.id}`, type: 'pengembalian', date: e.repaid_at, dateKnown: true, person: e.owed_by,
        title: `Pengembalian: ${e.purpose}`, detail: 'Pinjaman dikembalikan', amountIn: e.amount_idr, amountOut: 0,
      })
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || (a.recordedAt ?? '').localeCompare(b.recordedAt ?? '') || a.key.localeCompare(b.key))
  let balance = 0
  return rows.map((r) => ({ ...r, balance: (balance += r.amountIn - r.amountOut) })).reverse()
}

/** The ledger as CSV, oldest first, for a spreadsheet or the bank. Built in the browser, never uploaded. */
export function ledgerCsv(entries: LedgerEntry[]): string {
  const esc = (v: unknown) => { const t = v == null ? '' : String(v); return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
  const head = ['Tanggal transfer', 'Jenis', 'Siapa', 'Keterangan', 'Rincian', 'Masuk', 'Keluar', 'Saldo', 'Bukti', 'Dicatat', 'Dicatat oleh']
  const rows = [...entries].reverse().map((e) => [
    e.dateKnown ? e.date : `${e.date.slice(0, 7)} (bulan)`, e.type, e.person ?? '', e.title, e.detail, e.amountIn || '', e.amountOut || '', e.balance,
    e.proof.count ? `${e.proof.count} file` : 'tidak ada', e.imported ? 'diimpor dari Sheet' : e.recordedAt?.slice(0, 16).replace('T', ' ') ?? '', e.recordedBy ?? '',
  ].map(esc).join(','))
  return '﻿' + [head.join(','), ...rows].join('\n')
}
