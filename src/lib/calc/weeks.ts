// Month weeks as the Sheet and the PRD use them: W1 = days 1-7, W2 = 8-14,
// W3 = 15-21, W4 = 22 to month end (P11 §11). Used by the week chips and the Gantt.
import { addMonths, firstOfMonth } from './dates'

export interface MonthWeek { key: string; label: string; month: string; w: 1 | 2 | 3 | 4; start: string; end: string }

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

const pad = (n: number) => String(n).padStart(2, '0')

export function weeksOfMonth(month: string): MonthWeek[] {
  const m = firstOfMonth(month)
  const [y, mo] = m.split('-').map(Number)
  const last = daysInMonth(m)
  const label = MONTHS_ID[mo - 1]
  return ([1, 2, 3, 4] as const).map((w) => {
    const s = 1 + (w - 1) * 7
    const e = w === 4 ? last : s + 6
    return { key: `${m.slice(0, 7)}-W${w}`, label: `${label} W${w}`, month: m, w, start: `${y}-${pad(mo)}-${pad(s)}`, end: `${y}-${pad(mo)}-${pad(e)}` }
  })
}

export function weeksBetween(from: string, to: string): MonthWeek[] {
  const out: MonthWeek[] = []
  for (let m = firstOfMonth(from); m <= firstOfMonth(to); m = addMonths(m, 1)) out.push(...weeksOfMonth(m))
  return out
}

export function weekOf(iso: string): MonthWeek {
  return weeksOfMonth(iso).find((w) => iso >= w.start && iso <= w.end)!
}

export function monthLabel(month: string, withYear = false): string {
  const [y, m] = month.split('-').map(Number)
  return withYear ? `${MONTHS_ID[m - 1]} ${y}` : MONTHS_ID[m - 1]
}
