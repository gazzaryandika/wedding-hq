// Budget rules from P14 §11. Single source for P14, P15 and the Dashboard.
import type { BudgetLine, Snapshot, Vendor, VendorCategory } from '../types'
import { guestCount, venuePackage, extraPax } from './guests'

export interface LineView {
  line: BudgetLine
  category: VendorCategory
  vendor: Vendor | null
  amount: number
  booked: boolean
  tier: 'low' | 'mid' | 'high' | null
}

export interface BudgetSummary {
  scenarioName: string
  lines: LineView[]
  covered: Map<string, string> // category id -> vendor name that covers it
  subtotal: number
  contingency: number
  total: number
  ceiling: number
  gap: number
  committed: number
  paidVendors: number
  paidExpenses: number
  paid: number
  savingsShare: number
  paidFromSavings: number
  missingRequired: VendorCategory[]
  needsCheck: number
  requiredCount: number
  requiredDecided: VendorCategory[]
  scheduleGaps: { vendor: Vendor; scheduled: number; price: number }[]
  extraPax: { count: number; over: number; cost: number; pax: number; price: number }
}

export function tierOf(amount: number, c: VendorCategory): LineView['tier'] {
  if (c.tier_low == null || c.tier_mid == null || c.tier_high == null || amount <= 0) return null
  if (amount <= (c.tier_low + c.tier_mid) / 2) return 'low'
  if (amount <= (c.tier_mid + c.tier_high) / 2) return 'mid'
  return 'high'
}

export function budgetSummary(s: Snapshot): BudgetSummary {
  const scenario = s.scenarios.find((x) => x.is_active)
  const cats = new Map(s.vendor_categories.map((c) => [c.id, c]))
  const catByKey = new Map(s.vendor_categories.map((c) => [c.key, c]))
  const vendors = new Map(s.vendors.map((v) => [v.id, v]))
  const packages = new Map(s.vendor_packages.map((p) => [p.id, p]))
  const lines = s.budget_lines.filter((l) => l.scenario_id === scenario?.id).sort((a, b) => a.sort_order - b.sort_order)

  // Covered categories: from the covers of any package picked in this scenario, minus the line's own category.
  const covered = new Map<string, string>()
  for (const l of lines) {
    const p = l.package_id ? packages.get(l.package_id) : undefined
    if (!p) continue
    for (const key of p.covers) {
      const c = catByKey.get(key)
      if (c && c.id !== l.category_id) covered.set(c.id, vendors.get(p.vendor_id)?.name ?? 'paket')
    }
  }

  const venue = venuePackage(s)
  const count = guestCount(s.guests, s.settings.guest_count_mode, s.settings.attendance_weights)
  const extra = extraPax(count, venue.pax, venue.extraPrice)

  const views: LineView[] = lines.map((line) => {
    const category = cats.get(line.category_id)!
    const vendor = line.vendor_id ? vendors.get(line.vendor_id) ?? null : null
    const booked = vendor?.status === 'booked'
    let amount: number
    if (line.source === 'otomatis') amount = extra.cost
    else if (covered.has(line.category_id)) amount = 0
    else if (booked && vendor?.price_final != null) amount = vendor.price_final
    else if (line.package_id && packages.get(line.package_id)) amount = packages.get(line.package_id)!.price * line.qty
    else amount = line.amount * line.qty
    return { line, category, vendor, amount, booked, tier: tierOf(amount, category) }
  })

  const subtotal = views.reduce((a, v) => a + v.amount, 0)
  const pct = s.settings.contingency_pct / 100
  const contingency = Math.round((subtotal * pct) / 1000) * 1000
  const total = subtotal + contingency

  const bookedVendors = new Map<string, Vendor>()
  for (const v of views) if (v.booked && v.vendor) bookedVendors.set(v.vendor.id, v.vendor)
  const committed = [...bookedVendors.values()].reduce((a, v) => a + (v.price_final ?? 0), 0)

  const paidVendors = s.vendor_payments.filter((p) => p.status === 'lunas').reduce((a, p) => a + p.amount, 0)
  const paidExpenses = s.expenses
    .filter((e) => e.kind === 'pembayaran' && !e.vendor_payment_id && e.category_id)
    .reduce((a, e) => a + e.amount_idr, 0)

  const savingsLines = views.filter((v) => v.line.payer === 'tabungan_bersama' || v.line.payer === 'tbd')
  const savingsSub = savingsLines.reduce((a, v) => a + v.amount, 0)
  const savingsShare = subtotal ? savingsSub + Math.round((contingency * savingsSub) / subtotal) : 0
  const paidFromSavings = s.expenses.filter((e) => e.kind === 'pembayaran').reduce((a, e) => a + e.amount_idr, 0)

  const withLine = new Set(lines.map((l) => l.category_id))
  const required = s.vendor_categories.filter((c) => c.required)
  const missingRequired = required.filter((c) => !withLine.has(c.id) && !covered.has(c.id))

  // Keputusan: a required category is decided when a booked vendor's line sits in it, or a booked package covers it.
  const decided = new Set<string>()
  for (const v of views) {
    if (!v.booked) continue
    decided.add(v.category.id)
    const p = v.line.package_id ? packages.get(v.line.package_id) : undefined
    p?.covers.forEach((k) => { const c = catByKey.get(k); if (c) decided.add(c.id) })
  }
  const requiredDecided = required.filter((c) => decided.has(c.id))

  const scheduleGaps = [...bookedVendors.values()].map((vendor) => {
    const scheduled = s.vendor_payments.filter((p) => p.vendor_id === vendor.id && p.status !== 'batal').reduce((a, p) => a + p.amount, 0)
    return { vendor, scheduled, price: vendor.price_final ?? 0 }
  }).filter((g) => g.scheduled !== g.price)

  return {
    scenarioName: scenario?.name ?? '',
    lines: views,
    covered,
    subtotal,
    contingency,
    total,
    ceiling: s.settings.budget_ceiling,
    gap: total - s.settings.budget_ceiling,
    committed,
    paidVendors,
    paidExpenses,
    paid: paidVendors + paidExpenses,
    savingsShare,
    paidFromSavings,
    missingRequired,
    needsCheck: views.filter((v) => v.line.needs_check).length,
    requiredCount: required.length,
    requiredDecided,
    scheduleGaps,
    extraPax: { count, over: extra.over, cost: extra.cost, pax: venue.pax, price: venue.extraPrice },
  }
}
