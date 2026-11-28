// Vendor rules from P13 §11. The vendor list, the vendor page, the booking flow
// and Budget all read these, so a price or a tier is never worked out twice.
import type {
  BudgetLine, Contact, ExclusionKey, Guest, Payer, Snapshot, Task, Vendor, VendorCategory, VendorPackage, VendorPayment, VendorStatus,
} from '../types'
import { EXCLUSION_KEYS } from '../types'
import { tierOf } from './budget'

export const STATUS_ORDER: VendorStatus[] = ['lead', 'dihubungi', 'quoted', 'shortlist', 'booked', 'ditolak']
export const STATUS_LABEL: Record<VendorStatus, string> = {
  lead: 'Lead', dihubungi: 'Dihubungi', quoted: 'Quoted', shortlist: 'Shortlist', booked: 'Booked', ditolak: 'Ditolak',
}
export const EXCLUSION_LABEL: Record<ExclusionKey, string> = {
  vendor_meals: 'Makan vendor', overtime: 'Overtime', transport: 'Transport', parkir: 'Parkir',
  access_fee: 'Biaya akses vendor luar', corkage: 'Corkage', sound_power: 'Sound dan listrik',
}
/** Categories where one vendor is the norm: booking pre-ticks the others for rejection (P13 §6.4). */
export const ONE_PER_CATEGORY = new Set(['venue', 'wo', 'mua', 'photo', 'catering'])

export interface VendorView {
  v: Vendor
  cat: VendorCategory
  packages: VendorPackage[]
  low: number | null
  high: number | null
  tier: 'low' | 'mid' | 'high' | null
  unknown: number
  disagree: boolean
  bothYes: boolean
  line: BudgetLine | null
  pickedPackage: VendorPackage | null
  payer: Payer | null
  contacts: Contact[]
  payments: VendorPayment[]
  scheduled: number
  tasks: Task[]
  friend: Guest | null
}

export function vendorViews(s: Snapshot): VendorView[] {
  const cats = new Map(s.vendor_categories.map((c) => [c.id, c]))
  const scenario = s.scenarios.find((x) => x.is_active)
  return s.vendors.map((v) => {
    const cat = cats.get(v.category_id)!
    const packages = s.vendor_packages.filter((p) => p.vendor_id === v.id).sort((a, b) => a.price - b.price)
    const prices = packages.map((p) => p.price)
    const low = prices.length ? Math.min(...prices) : v.price_low
    const high = prices.length ? Math.max(...prices) : v.price_high
    const line = s.budget_lines.find((l) => l.scenario_id === scenario?.id && l.vendor_id === v.id) ?? null
    const pickedPackage = line?.package_id ? packages.find((p) => p.id === line.package_id) ?? null : null
    // Tier is computed, never typed: the picked package, else the cheapest one, against the category tiers.
    const basis = v.status === 'booked' && v.price_final != null ? v.price_final : pickedPackage?.price ?? low
    const r = [v.review_gazza, v.review_puteri]
    const payments = s.vendor_payments.filter((p) => p.vendor_id === v.id)
    return {
      v, cat, packages, low, high,
      tier: basis != null ? tierOf(basis, cat) : null,
      unknown: EXCLUSION_KEYS.filter((k) => (v.exclusions_check?.[k] ?? 'belum_tahu') === 'belum_tahu').length,
      disagree: r.includes('ya') && r.includes('tidak'),
      bothYes: v.review_gazza === 'ya' && v.review_puteri === 'ya',
      line,
      pickedPackage,
      payer: line?.payer ?? null,
      contacts: s.contacts.filter((c) => c.vendor_id === v.id),
      payments,
      scheduled: payments.filter((p) => p.status !== 'batal').reduce((a, p) => a + p.amount, 0),
      tasks: s.tasks.filter((t) => t.vendor_id === v.id),
      friend: s.guests.find((g) => g.vendor_id === v.id) ?? null,
    }
  })
}

/** "+62 812-0000 0000", "0812..." → "6281200000000". Null when it cannot be a number. */
export function waDigits(raw: string | null | undefined): string | null {
  const d = String(raw ?? '').replace(/\D/g, '')
  if (d.length < 8) return null
  if (d.startsWith('0')) return '62' + d.slice(1)
  return d
}

export function waLink(phone: string | null | undefined, text: string): string | null {
  const d = waDigits(phone)
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : null
}

const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

/** Fill {nama}, {acara}, {tamu}. {nama} is whoever is logged in, so Puteri's messages say Puteri. */
export function fillTemplate(text: string, s: Snapshot, sender: string, guests: number): string {
  const d = s.settings.wedding_date ?? s.settings.target_month
  const [y, m] = d.split('-').map(Number)
  const acara = `acara pernikahan bulan ${MONTHS_LONG[m - 1]} ${y} di ${s.settings.city}`
  return text.replaceAll('{nama}', sender).replaceAll('{acara}', acara).replaceAll('{tamu}', String(guests))
}

export function obsidianLink(path: string): string {
  return `obsidian://open?vault=${encodeURIComponent('Brain 2.0 Life')}&file=${encodeURIComponent(`10 Wedding/${path.replace(/\.md$/, '')}`)}`
}
