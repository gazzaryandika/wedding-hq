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
