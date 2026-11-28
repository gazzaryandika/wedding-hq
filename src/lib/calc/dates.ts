// Calendar maths on plain ISO dates (YYYY-MM-DD). No time-of-day, no Date drift.
import type { Milestone, Settings } from '../types'

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const MONTHS_ID_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']

/** Today's date in a time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

function toUTC(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function fromUTC(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function addDays(iso: string, n: number): string {
  const d = toUTC(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return fromUTC(d)
}

export function diffDays(a: string, b: string): number {
  return Math.round((toUTC(a).getTime() - toUTC(b).getTime()) / 86_400_000)
}

/** Monday to Sunday containing the given day. */
export function weekBounds(iso: string): { start: string; end: string } {
  const dow = toUTC(iso).getUTCDay() // 0 = Sunday
  const start = addDays(iso, dow === 0 ? -6 : 1 - dow)
  return { start, end: addDays(start, 6) }
}

/** "Des W1": W1 = days 1 to 7, W4 = 22 to month end (P11 §11). */
export function weekLabel(iso: string): string {
  const d = toUTC(iso)
  const w = Math.min(4, Math.floor((d.getUTCDate() - 1) / 7) + 1)
  return `${MONTHS_ID[d.getUTCMonth()]} W${w}`
}

export function shortDate(iso: string): string {
  const d = toUTC(iso)
  return `${d.getUTCDate()} ${MONTHS_ID[d.getUTCMonth()]}`
}

export function dayDate(iso: string): string {
  const d = toUTC(iso)
  return `${DAYS_ID[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS_ID[d.getUTCMonth()]}`
}

export function dayName(iso: string): string {
  return DAYS_ID[toUTC(iso).getUTCDay()]
}

export function monthYear(iso: string): string {
  const d = toUTC(iso)
  return `${MONTHS_ID_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

export function monthShort(iso: string): string {
  const d = toUTC(iso)
  return `${MONTHS_ID_LONG[d.getUTCMonth()]}`
}

export function firstOfMonth(iso: string): string {
  return iso.slice(0, 7) + '-01'
}

export function addMonths(iso: string, n: number): string {
  const d = toUTC(firstOfMonth(iso))
  d.setUTCMonth(d.getUTCMonth() + n)
  return fromUTC(d)
}

/** The wedding day, or the start of the target month while the date is not fixed. */
export function weddingDay(s: Settings): { date: string; estimate: boolean } {
  return s.wedding_date ? { date: s.wedding_date, estimate: false } : { date: s.target_month, estimate: true }
}

/** Resolve "H-30" style rules against the wedding day. */
export function resolveRule(rule: string | null, s: Settings): string | null {
  if (!rule) return null
  const m = /^H-(\d+)$/.exec(rule)
  if (!m) return null
  return addDays(weddingDay(s).date, -Number(m[1]))
}

export function milestoneDate(m: Milestone, s: Settings): string | null {
  return resolveRule(m.date_rule, s) ?? m.date
}
