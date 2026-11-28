// Vendor payments as one list for every page: the vendor page, the Timeline and Beranda read
// the same rows and the same flags (P13 §6.2, P14 §6.3, P11 §6.7).
import type { BudgetLine, Payer, Pic, Snapshot, Vendor, VendorCategory, VendorPayment } from '../types'
import { weekBounds } from './dates'

export const PAYER_OPTIONS: { v: Payer; l: string }[] = [
  { v: 'tabungan_bersama', l: 'Tabungan bersama' }, { v: 'gazza', l: 'Gazza' }, { v: 'puteri', l: 'Puteri' },
  { v: 'keluarga_gazza', l: 'Keluarga Gazza' }, { v: 'keluarga_puteri', l: 'Keluarga Puteri' }, { v: 'tbd', l: 'Belum ditentukan' },
]
export const PAYER_LABEL = Object.fromEntries(PAYER_OPTIONS.map((p) => [p.v, p.l])) as Record<Payer, string>

export const KIND_LABEL: Record<VendorPayment['kind'], string> = { dp: 'DP', termin: 'Termin', pelunasan: 'Pelunasan', tambahan: 'Tambahan' }

/** Who handles a payment, from the planned payer (same rule as P17 payment_due). */
export function payerOwner(payer: Payer): Pic {
  if (payer === 'gazza' || payer === 'keluarga_gazza') return 'gazza'
  if (payer === 'puteri' || payer === 'keluarga_puteri') return 'puteri'
  return 'berdua'
}

export interface PaymentView {
  p: VendorPayment
  vendor: Vendor
  line: BudgetLine | null
  cat: VendorCategory | null
  title: string
  /** Planned payer from the budget line; the payment's own paid_from once it is lunas. */
  payer: Payer
  owner: Pic
  paid: boolean
  undated: boolean
  overdue: boolean
  thisWeek: boolean
}

/** Every payment that still counts (batal left out), soonest first, undated last. */
export function paymentViews(s: Snapshot, today: string): PaymentView[] {
  const vendors = new Map(s.vendors.map((v) => [v.id, v]))
  const lines = new Map(s.budget_lines.map((l) => [l.id, l]))
  const cats = new Map(s.vendor_categories.map((c) => [c.id, c]))
  const week = weekBounds(today)
  return s.vendor_payments
    .filter((p) => p.status !== 'batal' && vendors.has(p.vendor_id))
    .map((p) => {
      const vendor = vendors.get(p.vendor_id)!
      const line = lines.get(p.budget_line_id) ?? null
      const paid = p.status === 'lunas'
      const payer = (paid && p.paid_from) || line?.payer || 'tbd'
      const due = p.due_date
      return {
        p, vendor, line,
        cat: cats.get(vendor.category_id) ?? null,
        title: `${p.label || KIND_LABEL[p.kind]} ${vendor.name}`,
        payer,
        owner: payerOwner(payer),
        paid,
        undated: !paid && !due,
        overdue: !paid && !!due && due < today,
        thisWeek: !paid && !!due && due >= week.start && due <= week.end,
      }
    })
    .sort((a, b) => (a.p.due_date ?? '9999').localeCompare(b.p.due_date ?? '9999') || a.vendor.name.localeCompare(b.vendor.name))
}

export interface Schedule {
  price: number | null
  paid: number
  scheduled: number
  undatedCount: number
  /** price − paid − scheduled. Positive: money not on any row yet. Negative: rows exceed the price. */
  unplanned: number
  free: boolean
}

/** The schedule check for one vendor (P14 §11): rows against the final price. */
export function scheduleOf(s: Snapshot, vendor: Vendor): Schedule {
  const rows = s.vendor_payments.filter((p) => p.vendor_id === vendor.id && p.status !== 'batal')
  const paid = rows.filter((p) => p.status === 'lunas').reduce((a, p) => a + p.amount, 0)
  const scheduled = rows.filter((p) => p.status === 'terjadwal').reduce((a, p) => a + p.amount, 0)
  const price = vendor.status === 'booked' ? vendor.price_final : null
  return {
    price,
    paid,
    scheduled,
    undatedCount: rows.filter((p) => p.status === 'terjadwal' && !p.due_date).length,
    unplanned: price == null ? 0 : price - paid - scheduled,
    free: price === 0,
  }
}
