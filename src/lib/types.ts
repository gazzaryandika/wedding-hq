// Row shapes for every table in PRD 02. snake_case to match Postgres.

export type Person = 'gazza' | 'puteri'
export type Pic = Person | 'berdua' | 'lainnya'
export type TaskStatus = 'belum' | 'jalan' | 'nunggu' | 'kelar' | 'batal'
export type GuestSide = 'gazza' | 'puteri' | 'bersama'
export type Likelihood = 'pasti' | 'mungkin' | 'kayaknya_enggak'
export type GuestStage = 'draft' | 'disetujui_ortu' | 'diundang' | 'hadir' | 'tidak_hadir'
export type VendorStatus = 'lead' | 'dihubungi' | 'quoted' | 'shortlist' | 'booked' | 'ditolak'
export type Review = 'ya' | 'mungkin' | 'tidak'
export type Payer = 'tabungan_bersama' | Person | 'keluarga_gazza' | 'keluarga_puteri' | 'tbd'
export type CountMode = 'pasti' | 'pasti_mungkin' | 'tertimbang' | 'semua'

export interface Settings {
  id: 1
  wedding_date: string | null
  wedding_date_status: 'target' | 'tentatif' | 'fix'
  target_month: string
  akad_time: string | null
  resepsi_time: string | null
  city: string
  budget_ceiling: number
  contingency_pct: number
  package_pax: number
  extra_pax_price: number
  attendance_weights: Record<Likelihood, number>
  eur_idr_rate: number
  eur_rate_date: string
  gold_price_per_gram: number
  gold_price_date: string
  /** Set by the daily refresh_rates() job (migration 0004). */
  rates_updated_at?: string | null
  rates_status?: string | null
  monthly_deposit_target: Record<Person, number>
  deposit_day: number
  guest_count_mode: CountMode
  wa_templates: Record<string, { label: string; text: string }>
  vault_last_sync_at: string | null
}

export interface Profile {
  id: string
  person: Person
  display_name: string
  role_label: string | null
  timezone: string
  color: string
  active: boolean
  last_seen_at: string | null
}

export interface Workstream {
  id: string
  name: string
  pic: Pic
  priority: 1 | 2 | 3
  color: string | null
  sort_order: number
  archived: boolean
}

export interface Milestone {
  id: string
  title: string
  kind: 'keluarga' | 'vendor' | 'legal' | 'acara' | 'hari_h'
  date: string | null
  date_rule: string | null
  description: string | null
  done_at: string | null
  is_system: boolean
  remind_tasks: boolean
}

export interface Task {
  id: string
  workstream_id: string
  title: string
  description: string | null
  pic: Pic
  pic_note: string | null
  priority: 1 | 2 | 3
  status: TaskStatus
  start_date: string | null
  end_date: string | null
  deadline: string | null
  deadline_rule: string | null
  deadline_follows_milestone: boolean
  milestone_id: string | null
  remind_enabled: boolean
  remind_offsets: number[] | null
  remind_time: string | null
  remind_on_start: boolean
  remind_both: boolean
  vendor_id: string | null
  sort_order: number
  completed_at: string | null
  completed_by: string | null
}

export interface GuestGroup { id: string; name: string; side: GuestSide | null; sort_order: number }

export interface Guest {
  id: string
  name: string
  side: GuestSide
  relation: string
  group_id: string | null
  likelihood: Likelihood
  stage: GuestStage
  pax: number
  is_child: boolean
  partner_of: string | null
  vendor_id: string | null
  phone: string | null
  invite_type?: 'fisik' | 'digital' | 'keduanya' | null
  address?: string | null
  rsvp_at?: string | null
  notes?: string | null
  source_ref?: string | null
}

export type GuestRelation = 'keluarga_dekat' | 'keluarga_sedang' | 'teman' | 'kolega' | 'lainnya'

export interface VendorCategory {
  id: string
  key: string
  name: string
  budget_group: 'resepsi' | 'pihak_pria' | 'lainnya'
  target_amount: number | null
  tier_low: number | null
  tier_mid: number | null
  tier_high: number | null
  required: boolean
  sort_order: number
}

export type ExclusionState = 'termasuk' | 'tidak_termasuk' | 'belum_tahu'
export const EXCLUSION_KEYS = ['vendor_meals', 'overtime', 'transport', 'parkir', 'access_fee', 'corkage', 'sound_power'] as const
export type ExclusionKey = typeof EXCLUSION_KEYS[number]

export interface Vendor {
  id: string
  name: string
  category_id: string
  status: VendorStatus
  price_low: number | null
  price_high: number | null
  price_final: number | null
  instagram: string | null
  website: string | null
  location: string | null
  capacity: number | null
  rating: number | null
  review_gazza: Review | null
  review_puteri: Review | null
  review_gazza_note: string | null
  review_puteri_note: string | null
  inclusions: string | null
  exclusions: string | null
  exclusions_check: Record<ExclusionKey, ExclusionState>
  terms: string | null
  labels: string[]
  vault_note_path: string | null
  decided_on: string | null
  rejected_reason: string | null
}

export interface VendorPackage {
  id: string
  vendor_id: string
  name: string
  price: number
  price_unit: 'flat' | 'per_pax'
  pax_included: number | null
  extra_pax_price: number | null
  covers: string[]
  inclusions: string | null
  notes: string | null
  needs_check?: boolean
}

export interface Scenario { id: string; name: string; is_active: boolean }

export interface BudgetLine {
  id: string
  scenario_id: string
  category_id: string
  label: string
  vendor_id: string | null
  package_id: string | null
  source: 'paket_vendor' | 'harga_vendor' | 'estimasi' | 'otomatis' | 'manual'
  amount: number
  qty: number
  payer: Payer
  needs_check: boolean
  notes: string | null
  sort_order: number
}

export interface VendorPayment {
  id: string
  vendor_id: string
  budget_line_id: string
  kind: 'dp' | 'termin' | 'pelunasan' | 'tambahan'
  label: string | null
  amount: number
  due_date: string | null
  status: 'terjadwal' | 'lunas' | 'batal'
  paid_at: string | null
  paid_from: Payer | null
  expense_id: string | null
  notes?: string | null
}

/** A file in Storage or a link, hung on any row (P02 attachments). */
export interface Attachment {
  id: string
  entity_type: 'vendors' | 'vendor_payments' | 'savings_deposits' | 'expenses'
  entity_id: string
  kind: 'file' | 'link'
  url: string | null
  bucket: string | null
  path: string | null
  filename: string | null
  mime: string | null
  size_bytes: number | null
  label: string | null
  purpose: 'price_list' | 'kontrak' | 'bukti_bayar' | 'lainnya' | null
  created_at?: string | null
  created_by?: string | null
}

export interface OpenQuestion {
  id: string
  question: string
  impact: string | null
  impact_amount: number | null
  owner: Pic
  status: 'terbuka' | 'terjawab' | 'ditunda'
  answer: string | null
  answered_on: string | null
  due_date: string | null
  related_category_id: string | null
}

export interface SavingsGoal { id: string; name: string; target_amount: number; target_date: string | null; priority: number; allocation_pct?: number | null }

export interface SavingsDeposit {
  id: string
  contributor: Person
  period_month: string
  deposit_date: string | null
  currency: 'IDR' | 'EUR' | 'EMAS'
  amount_original: number
  unit_price: number | null
  amount_idr: number
  notes: string | null
  proof_attachment_id?: string | null
  source_ref?: string | null
  /** When and by whom the row was recorded (audit columns, set by the database). */
  created_at?: string | null
  created_by?: string | null
}

export interface Expense {
  id: string
  date: string
  purpose: string
  kind: 'pembayaran' | 'pinjaman' | 'koreksi'
  amount_idr: number
  currency_used: 'IDR' | 'EUR' | 'EMAS' | null
  amount_original: number | null
  taken_from: Person | null
  owed_by: Person | null
  repaid_at: string | null
  vendor_payment_id: string | null
  category_id: string | null
  description?: string | null
  proof_attachment_id?: string | null
  source_ref?: string | null
  created_at?: string | null
  created_by?: string | null
}

export interface Contact {
  id: string
  name: string
  organization: string | null
  role_tags: string[]
  phone: string | null
  email: string | null
  instagram: string | null
  vendor_id: string | null
  guest_id: string | null
  side: GuestSide | null
  is_day_of: boolean
  notes: string | null
}

export interface Role {
  id: string
  name: string
  group: 'panitia' | 'acara' | 'akad'
  side: GuestSide | null
  contact_id: string | null
  task_id: string | null
  required: boolean
  needed_by: string | null
  always_show: boolean
  sort_order: number
}

export interface Reminder {
  id: string
  title: string
  remind_at: string
  recipients: Person[]
  entity_type: string | null
  entity_id: string | null
  status: 'aktif' | 'terkirim' | 'ditunda' | 'selesai' | 'batal'
}

export interface ActivityEntry {
  id: string
  actor: string | null
  action: 'create' | 'update' | 'delete' | 'complete'
  entity_type: string
  entity_id: string
  entity_label: string | null
  changes: Record<string, unknown> | null
  created_at: string
}

export interface Snapshot {
  settings: Settings
  profiles: Profile[]
  workstreams: Workstream[]
  milestones: Milestone[]
  tasks: Task[]
  guest_groups: GuestGroup[]
  guests: Guest[]
  vendor_categories: VendorCategory[]
  vendors: Vendor[]
  vendor_packages: VendorPackage[]
  scenarios: Scenario[]
  budget_lines: BudgetLine[]
  vendor_payments: VendorPayment[]
  open_questions: OpenQuestion[]
  savings_goals: SavingsGoal[]
  savings_deposits: SavingsDeposit[]
  expenses: Expense[]
  contacts: Contact[]
  roles: Role[]
  reminders: Reminder[]
  activity_log: ActivityEntry[]
  attachments: Attachment[]
}
