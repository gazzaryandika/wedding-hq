import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../lib/data/store'
import type { Expense, Person, SavingsDeposit, SavingsGoal } from '../../lib/types'
import { addMonths, dayDate, firstOfMonth, monthYear, todayIn, weddingDay } from '../../lib/calc/dates'
import { KIND_LABEL } from '../../lib/calc/payments'
import { rp, rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/overlays'
import { Files, PendingFiles, useUploader } from '../../components/Files'
import { MoneyInput } from '../vendor/Booking'
import { usePaymentActions } from '../vendor/Payments'

const field = 'mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px] text-ink'
const NAME: Record<Person, string> = { gazza: 'Gazza', puteri: 'Puteri' }
export const CURRENCY_LABEL = { IDR: 'Rupiah', EUR: 'Euro', EMAS: 'Emas' } as const
export const EXPENSE_KIND = { pembayaran: 'Pembayaran', pinjaman: 'Pinjaman', koreksi: 'Koreksi' } as const

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit rounded-lg bg-surface-2 p-0.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`rounded-md px-3 py-1.5 text-[13px] ${value === v ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{l}</button>
      ))}
    </div>
  )
}
function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <div><p className="mb-1 text-[12px] text-ink-3">{label}</p>{children}{hint && <p className="mt-1 text-[12px] text-ink-3">{hint}</p>}</div>
}
/** Whole or decimal numbers typed the Indonesian or the English way ("2,5" and "2.5" both mean 2.5). */
const num = (t: string) => Number(t.replace(/\s/g, '').replace(',', '.')) || 0

/** Every month from the first deposit to the wedding month, for the month picker. */
export function savingsMonths(deposits: SavingsDeposit[], weddingIso: string, today: string): string[] {
  const first = [...deposits.map((d) => firstOfMonth(d.period_month)), firstOfMonth(today)].sort()[0]
  const out: string[] = []
  for (let m = first; m <= firstOfMonth(weddingIso); m = addMonths(m, 1)) out.push(m)
  return out
}

/* ---------- Deposit (P15 §6.2) ---------- */

export function DepositEditor({ deposit, person, month, onClose }: { deposit: SavingsDeposit | null; person: Person; month: string; onClose: () => void }) {
  const { snapshot, viewer, viewerId, insert, update, remove } = useStore()
  const uploader = useUploader()
  const [proofs, setProofs] = useState<File[]>([])
  const s = snapshot!
  const today = todayIn(s.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta')
  const months = savingsMonths(s.savings_deposits, weddingDay(s.settings).date, today)
  const startCurrency: SavingsDeposit['currency'] = deposit?.currency ?? (person === 'gazza' ? 'EUR' : 'IDR')
  const rateFor = (c: SavingsDeposit['currency']) => (c === 'EUR' ? s.settings.eur_idr_rate : c === 'EMAS' ? s.settings.gold_price_per_gram : null)
  const [f, setF] = useState(() => ({
    contributor: deposit?.contributor ?? person,
    period_month: deposit ? firstOfMonth(deposit.period_month) : month,
    deposit_date: deposit?.deposit_date ?? today,
    currency: startCurrency,
    amountText: deposit ? String(deposit.amount_original).replace('.', ',') : '',
    amountIdr: deposit?.amount_original ?? 0,
    unit: (deposit ? deposit.unit_price : rateFor(startCurrency)) as number | null,
    idr: deposit?.amount_idr ?? 0,
    idrTouched: !!deposit,
    notes: deposit?.notes ?? '',
  }))
  const set = (p: Partial<typeof f>) => setF((x) => {
    const n = { ...x, ...p }
    if (n.currency === 'IDR') n.idr = n.amountIdr
    else if (!n.idrTouched || 'currency' in p) n.idr = Math.round(num(n.amountText) * (n.unit ?? 0))
    return n
  })
  const pickCurrency = (c: SavingsDeposit['currency']) => set({ currency: c, idrTouched: false, unit: rateFor(c) })

  const original = f.currency === 'IDR' ? f.amountIdr : num(f.amountText)
  const ok = original > 0 && f.idr > 0
  const save = () => {
    const row = {
      contributor: f.contributor, period_month: f.period_month, deposit_date: f.deposit_date || null, currency: f.currency,
      amount_original: original, unit_price: f.currency === 'IDR' ? null : f.unit, amount_idr: f.idr, notes: f.notes.trim() || null,
    }
    if (deposit) void update('savings_deposits', deposit.id, row, 'Setoran diubah')
    else {
      const id = crypto.randomUUID()
      void insert('savings_deposits', { id, ...row, proof_attachment_id: null, source_ref: null, created_at: new Date().toISOString(), created_by: viewerId }, `Setoran ${NAME[f.contributor]} ${monthYear(f.period_month)}`)
        .then(() => { if (proofs.length) void uploader.upload('savings_deposits', id, proofs, 'bukti_bayar') })
    }
    onClose()
  }

  return (
    <Sheet open onClose={onClose} title={<div><p className="text-[12px] text-ink-3">{deposit ? 'Setoran' : 'Setoran baru'}</p><p className="text-[17px] font-semibold">{NAME[f.contributor]} · {monthYear(f.period_month)}</p></div>}
      footer={<div className="flex items-center justify-between gap-2">
        {deposit ? <button onClick={() => { void remove('savings_deposits', deposit.id, 'Setoran dihapus'); onClose() }} className="rounded-lg px-3 py-2.5 text-[14px] text-critical-ink hover:bg-critical-wash">Hapus</button> : <span />}
        <span className="flex gap-2"><button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2">Batal</button>
          <button disabled={!ok} onClick={save} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Simpan</button></span>
      </div>}>
      <div className="space-y-4">
        <Row label="Siapa"><Seg value={f.contributor} options={[['gazza', 'Gazza'], ['puteri', 'Puteri']]} onChange={(v) => set({ contributor: v })} label="Siapa" /></Row>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-[12px] text-ink-3">Untuk bulan
            <select value={f.period_month} onChange={(e) => set({ period_month: e.target.value })} className={field}>
              {months.map((m) => <option key={m} value={m}>{monthYear(m)}</option>)}
            </select>
          </label>
          <label className="block text-[12px] text-ink-3">Tanggal setor
            <input type="date" value={f.deposit_date ?? ''} onChange={(e) => set({ deposit_date: e.target.value })} className={field} />
          </label>
        </div>
        <Row label="Bentuk"><Seg value={f.currency} options={[['IDR', 'Rupiah'], ['EUR', 'Euro'], ['EMAS', 'Emas']]} onChange={pickCurrency} label="Bentuk" /></Row>
        {f.currency === 'IDR' ? (
          <Row label="Jumlah"><MoneyInput value={f.amountIdr} onChange={(n) => set({ amountIdr: n })} /></Row>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-[12px] text-ink-3">{f.currency === 'EUR' ? 'Jumlah euro (€)' : 'Berat emas (gram)'}
              <input inputMode="decimal" value={f.amountText} onChange={(e) => set({ amountText: e.target.value })} placeholder={f.currency === 'EUR' ? '250' : '2'} className={field} />
            </label>
            <div className="text-[12px] text-ink-3">{f.currency === 'EUR' ? 'Kurs per €' : 'Harga per gram'}
              <div className="mt-1"><MoneyInput value={f.unit ?? 0} onChange={(n) => set({ unit: n, idrTouched: false })} /></div>
              <p className="mt-1">{f.currency === 'EUR' ? 'Terisi kurs hari ini. Ganti dengan kurs yang dipakai saat transfer.' : 'Terisi harga emas dunia hari ini. Ganti dengan harga beli Antam.'}</p>
            </div>
          </div>
        )}
        {f.currency !== 'IDR' && (
          <Row label="Nilai dalam rupiah" hint="Dihitung dari jumlah × kurs. Ubah kalau harga belinya beda sedikit.">
            <MoneyInput value={f.idr} onChange={(n) => set({ idr: n, idrTouched: true })} />
          </Row>
        )}
        <label className="block text-[12px] text-ink-3">Catatan
          <input value={f.notes} onChange={(e) => set({ notes: e.target.value })} className={field} />
        </label>
        <Row label="Bukti transfer">
          {deposit ? <Files entityType="savings_deposits" entityId={deposit.id} defaultPurpose="bukti_bayar" emptyText="Belum ada bukti." />
            : <PendingFiles files={proofs} onChange={setProofs} label="Pilih screenshot transfer" />}
        </Row>
      </div>
    </Sheet>
  )
}

/* ---------- Expense (P15 §6.3) ---------- */

export function ExpenseEditor({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { snapshot, viewer, viewerId, insert, update, remove } = useStore()
  const uploader = useUploader()
  const [proofs, setProofs] = useState<File[]>([])
  const pay = usePaymentActions()
  const s = snapshot!
  const today = todayIn(s.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta')
  const [forVendor, setForVendor] = useState<boolean | null>(expense ? false : null)
  const [payId, setPayId] = useState('')
  const [payDate, setPayDate] = useState(today)
  const [f, setF] = useState(() => ({
    purpose: expense?.purpose ?? '', description: expense?.description ?? '', date: expense?.date ?? today,
    kind: expense?.kind ?? 'pembayaran' as Expense['kind'], amount: expense?.amount_idr ?? 0,
    category: expense?.category_id ?? '', taken: (expense?.taken_from ?? viewer ?? 'gazza') as Person,
    owed: (expense?.owed_by ?? viewer ?? 'gazza') as Person, repaid: expense?.repaid_at ?? null as string | null,
    currency: expense?.currency_used ?? 'IDR' as NonNullable<Expense['currency_used']>, originalText: expense?.amount_original != null && expense.currency_used !== 'IDR' ? String(expense.amount_original) : '',
  }))
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const cats = [...s.vendor_categories].sort((a, b) => a.sort_order - b.sort_order)
  const vendors = new Map(s.vendors.map((v) => [v.id, v]))
  const scheduled = s.vendor_payments.filter((p) => p.status === 'terjadwal')

  // Owned by a vendor payment: read-only here, edited from the vendor page (P15 §6.3).
  const linked = expense?.vendor_payment_id ? s.vendor_payments.find((p) => p.id === expense.vendor_payment_id) : undefined
  if (expense && linked) {
    const v = vendors.get(linked.vendor_id)
    return (
      <Sheet open onClose={onClose} title={<div><p className="text-[12px] text-ink-3">Pengeluaran · {dayDate(expense.date)}</p><p className="text-[17px] font-semibold">{expense.purpose}</p></div>}
        footer={<div className="flex justify-end"><button onClick={onClose} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white">Tutup</button></div>}>
        <p className="text-[24px] font-semibold tnum">{rp(expense.amount_idr)}</p>
        <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2.5 text-[14px] text-ink-2">
          Ini dari pembayaran <span className="font-semibold text-ink">{linked.label || KIND_LABEL[linked.kind]} {v?.name}</span>. Ubah atau batalkan dari halaman vendor, supaya pembayaran dan tabungan tetap sama.
        </p>
        {v && <Link to={`/vendor/${v.id}`} onClick={onClose} className="mt-3 inline-flex items-center gap-1 text-[14px] font-semibold text-accent-ink">Buka {v.name}<Icon name="chevron" size={14} /></Link>}
        <div className="mt-5"><p className="mb-1.5 text-[12px] text-ink-3">Bukti</p><Files entityType="vendor_payments" entityId={linked.id} defaultPurpose="bukti_bayar" emptyText="Belum ada bukti." /></div>
      </Sheet>
    )
  }

  // New: "Untuk vendor?" first (R15.15). One record either way, never double counted.
  if (forVendor === null) {
    return (
      <Sheet open onClose={onClose} title={<p className="text-[17px] font-semibold">Pengeluaran baru</p>}>
        <p className="text-[15px]">Untuk vendor?</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button onClick={() => setForVendor(true)} className="rounded-xl bg-surface-2 p-4 text-left hover:shadow-[0_0_0_1.5px_var(--accent)]">
            <span className="block text-[15px] font-semibold">Ya, bayar vendor</span><span className="text-[13px] text-ink-2">Pilih pembayaran terjadwal. Pembayaran itu ditandai lunas, dan tercatat di sini.</span>
          </button>
          <button onClick={() => setForVendor(false)} className="rounded-xl bg-surface-2 p-4 text-left hover:shadow-[0_0_0_1.5px_var(--accent)]">
            <span className="block text-[15px] font-semibold">Tidak</span><span className="text-[13px] text-ink-2">Contoh sampel souvenir, biaya fitting, pinjaman, atau koreksi saldo.</span>
          </button>
        </div>
      </Sheet>
    )
  }
  if (forVendor) {
    const p = scheduled.find((x) => x.id === payId)
    return (
      <Sheet open onClose={onClose} title={<p className="text-[17px] font-semibold">Bayar vendor dari tabungan</p>}
        footer={<div className="flex items-center justify-between gap-2"><button onClick={() => setForVendor(null)} className="rounded-lg px-3 py-2.5 text-[14px] text-ink-2">Kembali</button>
          <button disabled={!p} onClick={() => {
            if (p) void pay.markPaid(p, payDate, 'tabungan_bersama').then(() => { if (proofs.length) void uploader.upload('vendor_payments', p.id, proofs, 'bukti_bayar') })
            onClose()
          }} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Tandai lunas</button></div>}>
        {scheduled.length ? (
          <ul className="space-y-1.5">
            {scheduled.map((x) => (
              <li key={x.id}>
                <label className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${payId === x.id ? 'bg-accent-wash shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2'}`}>
                  <input type="radio" name="pay" checked={payId === x.id} onChange={() => setPayId(x.id)} className="accent-[var(--accent)]" />
                  <span className="min-w-0 flex-1"><span className="block text-[14px]">{x.label || KIND_LABEL[x.kind]} {vendors.get(x.vendor_id)?.name}</span>
                    <span className="text-[12px] text-ink-3">{x.due_date ? `Jatuh tempo ${dayDate(x.due_date)}` : 'Tanggal belum ada'}</span></span>
                  <span className="text-[14px] font-semibold tnum">{rpShort(x.amount)}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : <p className="text-[14px] text-ink-3">Belum ada pembayaran terjadwal. Atur jadwal bayar dari halaman vendor dulu.</p>}
        <label className="mt-4 block text-[12px] text-ink-3">Tanggal bayar<input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={field} /></label>
        <p className="mt-2 text-[12px] text-ink-3">Jumlahnya mengikuti pembayaran itu.</p>
        <div className="mt-4"><p className="mb-1.5 text-[12px] text-ink-3">Bukti transfer</p><PendingFiles files={proofs} onChange={setProofs} label="Pilih bukti transfer" /></div>
      </Sheet>
    )
  }

  const needsCategory = f.kind === 'pembayaran'
  const ok = f.purpose.trim() && f.amount > 0 && (!needsCategory || f.category)
  const save = () => {
    const row = {
      date: f.date, purpose: f.purpose.trim(), description: f.description.trim() || null, kind: f.kind, amount_idr: f.amount,
      currency_used: f.currency, amount_original: f.currency === 'IDR' ? f.amount : num(f.originalText) || null,
      taken_from: f.taken, owed_by: f.kind === 'pinjaman' ? f.owed : null, repaid_at: f.kind === 'pinjaman' ? f.repaid : null,
      category_id: needsCategory ? f.category : f.category || null, vendor_payment_id: null,
    }
    if (expense) void update('expenses', expense.id, row, 'Pengeluaran diubah')
    else {
      const id = crypto.randomUUID()
      void insert('expenses', { id, ...row, proof_attachment_id: null, source_ref: null, created_at: new Date().toISOString(), created_by: viewerId }, `Pengeluaran: ${row.purpose}`)
        .then(() => { if (proofs.length) void uploader.upload('expenses', id, proofs, 'bukti_bayar') })
    }
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={<div><p className="text-[12px] text-ink-3">{expense ? 'Pengeluaran' : 'Pengeluaran baru'}</p><p className="text-[17px] font-semibold">{f.purpose || 'Tanpa nama'}</p></div>}
      footer={<div className="flex items-center justify-between gap-2">
        {expense ? <button onClick={() => { void remove('expenses', expense.id, 'Pengeluaran dihapus'); onClose() }} className="rounded-lg px-3 py-2.5 text-[14px] text-critical-ink hover:bg-critical-wash">Hapus</button>
          : <button onClick={() => setForVendor(null)} className="rounded-lg px-3 py-2.5 text-[14px] text-ink-2">Kembali</button>}
        <span className="flex gap-2"><button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2">Batal</button>
          <button disabled={!ok} onClick={save} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Simpan</button></span>
      </div>}>
      <div className="space-y-4">
        <label className="block text-[12px] text-ink-3">Untuk apa<input autoFocus={!expense} value={f.purpose} onChange={(e) => set({ purpose: e.target.value })} placeholder="Misalnya: sampel souvenir" className={field} /></label>
        <Row label="Jenis"><Seg value={f.kind} options={[['pembayaran', 'Pembayaran'], ['pinjaman', 'Pinjaman'], ['koreksi', 'Koreksi']]} onChange={(v) => set({ kind: v })} label="Jenis" /></Row>
        <div className="grid grid-cols-2 gap-3">
          <Row label="Jumlah (Rp)"><MoneyInput value={f.amount} onChange={(n) => set({ amount: n })} /></Row>
          <label className="block text-[12px] text-ink-3">Tanggal<input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} className={field} /></label>
        </div>
        <label className="block text-[12px] text-ink-3">Kategori budget{needsCategory ? '' : ' (boleh kosong)'}
          <select value={f.category} onChange={(e) => set({ category: e.target.value })} className={field}>
            <option value="">{needsCategory ? 'Pilih kategori' : 'Tanpa kategori'}</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <Row label="Diambil dari bagian"><Seg value={f.taken} options={[['gazza', 'Gazza'], ['puteri', 'Puteri']]} onChange={(v) => set({ taken: v })} label="Diambil dari" /></Row>
        <Row label="Bentuk uang yang dipakai" hint={f.currency === 'IDR' ? undefined : 'Supaya jumlah euro atau emas yang tersisa tetap benar.'}>
          <div className="flex flex-wrap items-center gap-3">
            <Seg value={f.currency} options={[['IDR', 'Rupiah'], ['EUR', 'Euro'], ['EMAS', 'Emas']]} onChange={(v) => set({ currency: v })} label="Bentuk uang" />
            {f.currency !== 'IDR' && <input inputMode="decimal" value={f.originalText} onChange={(e) => set({ originalText: e.target.value })} placeholder={f.currency === 'EUR' ? '€' : 'gram'} aria-label="Jumlah asli" className="w-24 rounded-lg border border-[var(--baseline)] bg-surface px-2 py-1.5 text-[14px]" />}
          </div>
        </Row>
        {f.kind === 'pinjaman' && (
          <div className="space-y-3 rounded-lg bg-surface-2 p-3">
            <Row label="Yang berutang ke tabungan"><Seg value={f.owed} options={[['gazza', 'Gazza'], ['puteri', 'Puteri']]} onChange={(v) => set({ owed: v })} label="Yang berutang" /></Row>
            <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={!!f.repaid} onChange={(e) => set({ repaid: e.target.checked ? today : null })} className="h-4 w-4 accent-[var(--accent)]" />Sudah dikembalikan{f.repaid ? ` (${dayDate(f.repaid)})` : ''}</label>
          </div>
        )}
        <label className="block text-[12px] text-ink-3">Keterangan<textarea value={f.description} onChange={(e) => set({ description: e.target.value })} rows={2} className={field} /></label>
        <Row label="Bukti">
          {expense ? <Files entityType="expenses" entityId={expense.id} defaultPurpose="bukti_bayar" emptyText="Belum ada bukti." /> : <PendingFiles files={proofs} onChange={setProofs} label="Pilih bukti" />}
        </Row>
      </div>
    </Sheet>
  )
}

/* ---------- Goal (P15 §6.4) ---------- */

export function GoalEditor({ goal, onClose }: { goal: SavingsGoal | null; onClose: () => void }) {
  const { snapshot, insert, update, remove } = useStore()
  const s = snapshot!
  const [f, setF] = useState({ name: goal?.name ?? '', target: goal?.target_amount ?? 0, date: goal?.target_date ?? '' })
  const ok = f.name.trim() && f.target > 0
  const save = () => {
    const row = { name: f.name.trim(), target_amount: f.target, target_date: f.date || null }
    if (goal) void update('savings_goals', goal.id, row, 'Tujuan diubah')
    else void insert('savings_goals', { id: crypto.randomUUID(), ...row, priority: Math.max(0, ...s.savings_goals.map((g) => g.priority)) + 1, allocation_pct: null }, `Tujuan: ${row.name}`)
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={<p className="text-[17px] font-semibold">{goal ? 'Tujuan' : 'Tujuan baru'}</p>}
      footer={<div className="flex items-center justify-between gap-2">
        {goal ? <button onClick={() => { void remove('savings_goals', goal.id, 'Tujuan dihapus'); onClose() }} className="rounded-lg px-3 py-2.5 text-[14px] text-critical-ink hover:bg-critical-wash">Hapus</button> : <span />}
        <span className="flex gap-2"><button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2">Batal</button>
          <button disabled={!ok} onClick={save} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Simpan</button></span>
      </div>}>
      <div className="space-y-4">
        <label className="block text-[12px] text-ink-3">Nama<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} /></label>
        <Row label="Target"><MoneyInput value={f.target} onChange={(n) => setF({ ...f, target: n })} /></Row>
        <label className="block text-[12px] text-ink-3">Target tanggal (boleh kosong)<input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={field} /></label>
        <p className="text-[12px] text-ink-3">Saldo mengisi tujuan sesuai urutan: tujuan pertama penuh dulu, sisanya ke tujuan berikutnya.</p>
      </div>
    </Sheet>
  )
}
