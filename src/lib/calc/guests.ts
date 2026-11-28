// Headcount rules from P12 §11. One function, used by Undangan, Budget and Beranda.
import type { CountMode, Guest, Likelihood, Snapshot } from '../types'

export function guestCount(guests: Guest[], mode: CountMode, weights: Record<Likelihood, number>): number {
  let sum = 0
  for (const g of guests) {
    if (g.stage === 'hadir') { sum += g.pax; continue }
    if (g.stage === 'tidak_hadir') continue
    if (mode === 'semua') sum += g.pax
    else if (mode === 'pasti') sum += g.likelihood === 'pasti' ? g.pax : 0
    else if (mode === 'pasti_mungkin') sum += g.likelihood !== 'kayaknya_enggak' ? g.pax : 0
    else sum += g.pax * weights[g.likelihood]
  }
  return Math.ceil(sum)
}

export function byLikelihood(guests: Guest[]): Record<Likelihood, number> {
  const out: Record<Likelihood, number> = { pasti: 0, mungkin: 0, kayaknya_enggak: 0 }
  for (const g of guests) out[g.likelihood] += g.pax
  return out
}

export function bySide(guests: Guest[], mode: CountMode, weights: Record<Likelihood, number>) {
  const pick = (side: string) => guestCount(guests.filter((g) => g.side === side), mode, weights)
  const gazza = pick('gazza'), puteri = pick('puteri'), bersama = pick('bersama')
  return { gazza, puteri, bersama, gazzaWithShared: gazza + bersama, puteriWithShared: puteri + bersama }
}

/**
 * The venue package: the package on the active scenario's venue line (P02 §4.2).
 * Settings hold only a fallback while no venue package is picked.
 */
export function venuePackage(s: Snapshot): { pax: number; extraPrice: number; vendorName: string | null; fallback: boolean } {
  const scenario = s.scenarios.find((x) => x.is_active)
  const venueCat = s.vendor_categories.find((c) => c.key === 'venue')
  const line = s.budget_lines.find((l) => l.scenario_id === scenario?.id && l.category_id === venueCat?.id && l.package_id)
  const pkg = line ? s.vendor_packages.find((p) => p.id === line.package_id) : undefined
  if (pkg?.pax_included && pkg.extra_pax_price != null) {
    const vendor = s.vendors.find((v) => v.id === pkg.vendor_id)
    return { pax: pkg.pax_included, extraPrice: pkg.extra_pax_price, vendorName: vendor?.name ?? null, fallback: false }
  }
  return { pax: s.settings.package_pax, extraPrice: s.settings.extra_pax_price, vendorName: null, fallback: true }
}

export function extraPax(count: number, pax: number, price: number) {
  const over = Math.max(0, count - pax)
  return { over, cost: over * price }
}
