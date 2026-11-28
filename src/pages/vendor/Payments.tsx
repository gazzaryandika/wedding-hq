import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../lib/data/store'
import type { Payer, VendorPayment } from '../../lib/types'
import { KIND_LABEL, PAYER_LABEL, PAYER_OPTIONS, paymentViews, scheduleOf, type PaymentView } from '../../lib/calc/payments'
import { dayDate, shortDate, todayIn } from '../../lib/calc/dates'
import { rp, rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { Meter, OwnerChip } from '../../components/ui'
import { Sheet } from '../../components/overlays'
import { Files } from '../../components/Files'
import { MoneyInput } from './Booking'

/* ---------- actions ---------- */

/**
 * Marking a payment lunas from joint savings files an expense in Tabungan, linked both ways
 * (P14 §11). Un-marking removes that expense. Each shows one toast whose Undo reverses all of it.
 */
export function usePaymentActions() {
  const { current, insert, update, remove, toast } = useStore()

  async function markPaid(p: VendorPayment, paidAt: string, from: Payer, quiet = false) {
    const s = current()!
    const vendor = s.vendors.find((v) => v.id === p.vendor_id)
    const line = s.budget_lines.find((l) => l.id === p.budget_line_id)
    let expense_id: string | null = null
    if (from === 'tabungan_bersama') {
      expense_id = crypto.randomUUID()
      await insert('expenses', {
        id: expense_id, date: paidAt, purpose: `${p.label || KIND_LABEL[p.kind]} ${vendor?.name ?? ''}`.trim(), description: null, kind: 'pembayaran',
        amount_idr: p.amount, currency_used: 'IDR', amount_original: p.amount, taken_from: null, owed_by: null, repaid_at: null,
        vendor_payment_id: p.id, category_id: line?.category_id ?? null, proof_attachment_id: null, source_ref: null,
      })
    }
    await update('vendor_payments', p.id, { status: 'lunas', paid_at: paidAt, paid_from: from, expense_id })
    if (!quiet) toast(`Lunas: ${p.label || KIND_LABEL[p.kind]} ${vendor?.name ?? ''}`, { label: 'Undo', run: () => void markUnpaid({ ...p, status: 'lunas', expense_id }, true) }, 10_000)
  }

  async function markUnpaid(p: VendorPayment, quiet = false) {
    const s = current()!
    const expense = p.expense_id ? s.expenses.find((e) => e.id === p.expense_id) : undefined
    const before = { status: p.status, paid_at: p.paid_at, paid_from: p.paid_from, expense_id: p.expense_id }
    if (expense) await remove('expenses', expense.id)
    await update('vendor_payments', p.id, { status: 'terjadwal', paid_at: null, paid_from: null, expense_id: null })
    if (!quiet) toast(`Belum lunas: ${p.label || KIND_LABEL[p.kind]}`, { label: 'Undo', run: () => {
      void (async () => {
        if (expense) await insert('expenses', expense as unknown as { id: string })
        await update('vendor_payments', p.id, before)
      })()
    } }, 10_000)
  }

  return { markPaid, markUnpaid }
}

/* ---------- status in words ---------- */

export function payState(pv: Pick<PaymentView, 'paid' | 'overdue' | 'undated' | 'p'>): { icon: string; text: string; cls: string } {
  if (pv.paid) return { icon: 'check', text: `Lunas${pv.p.paid_at ? ` ${dayDate(pv.p.paid_at)}` : ''}`, cls: 'text-good-ink' }
  if (pv.undated) return { icon: 'question', text: 'Tanggal belum ada', cls: 'text-warning-ink' }
  if (pv.overdue) return { icon: 'alert', text: `Terlambat · ${dayDate(pv.p.due_date!)}`, cls: 'text-critical-ink' }
  return { icon: 'calendar', text: `Jatuh tempo ${dayDate(pv.p.due_date!)}`, cls: 'text-ink-3' }
}

/** One payment in a Timeline list: same rhythm as a task line, a coin instead of a checkbox. */
export function PayLine({ pv, showOwner = true, onOpen }: { pv: PaymentView; showOwner?: boolean; onOpen: () => void }) {
  const st = payState(pv)
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={`-m-2 grid h-10 w-10 shrink-0 place-items-center ${pv.paid ? 'text-good-ink' : 'text-ink-2'}`} aria-hidden><Icon name="coin" size={19} /></span>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className={`block text-[14px] leading-snug ${pv.paid ? 'text-ink-3' : ''}`}>{pv.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-3">
          <span>Pembayaran</span>
          {showOwner && <OwnerChip pic={pv.owner} size="xs" />}
          <span className={`flex items-center gap-1 ${st.cls}`}><Icon name={st.icon} size={12} />{st.text}</span>
        </span>
      </button>
      <span className="flex shrink-0 flex-col items-end text-[12px]">
        <span className="font-semibold text-ink tnum">{rpShort(pv.p.amount)}</span>
        {pv.p.due_date && !pv.paid && <span className={pv.overdue ? 'font-semibold text-critical-ink' : 'text-ink-2'}>{shortDate(pv.p.due_date)}</span>}
      </span>
    </li>
  )
}

/* ---------- vendor page section ---------- */

export function PaymentsSection({ vendorId }: { vendorId: string }) {
  const { snapshot, viewer } = useStore()
  const s = snapshot!
  const v = s.vendors.find((x) => x.id === vendorId)!
  const tz = s.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const today = todayIn(tz)
  const [edit, setEdit] = useState<{ p: VendorPayment | null; prefill?: Partial<VendorPayment> } | null>(null)
  const [showCancelled, setShowCancelled] = useState(false)

  const sch = scheduleOf(s, v)
  // History first (paid, by date paid), then what is coming, then rows still without a date.
  const pays = paymentViews(s, today).filter((x) => x.vendor.id === v.id)
    .sort((a, b) => Number(b.paid) - Number(a.paid) || (a.paid ? (a.p.paid_at ?? '').localeCompare(b.p.paid_at ?? '') : 0))
  const cancelled = s.vendor_payments.filter((p) => p.vendor_id === v.id && p.status === 'batal')
  const hasLine = s.budget_lines.some((l) => l.vendor_id === v.id)
  if (v.status !== 'booked' && !pays.length && !cancelled.length) return null

  return (
    <section className="card p-4 sm:p-5">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Pembayaran</h2>
        <span className="flex items-center gap-3">
          <Link to="/timeline" className="text-[12px] text-ink-3 hover:text-ink">Di Timeline</Link>
          {hasLine && <button onClick={() => setEdit({ p: null })} className="flex items-center gap-1 text-[13px] font-semibold text-accent-ink"><Icon name="plus" size={14} />Pembayaran</button>}
        </span>
      </header>

      {sch.free && !pays.length ? (
        <p className="flex items-center gap-1.5 text-[13px] text-ink-2"><Icon name="check" size={14} className="text-good-ink" />Gratis. Tidak ada pembayaran.</p>
      ) : sch.price != null && sch.price > 0 && (
        <div className="mb-2">
          <p className="text-[13px] text-ink-2"><span className="font-semibold text-ink">{rp(sch.paid)}</span> dari {rp(sch.price)} lunas</p>
          <div className="mt-1.5"><Meter value={sch.paid / sch.price} height={6} label={`${Math.round((sch.paid / sch.price) * 100)}% lunas`} /></div>
          {sch.unplanned > 0 && (
            <button onClick={() => setEdit({ p: null, prefill: { kind: sch.paid > 0 ? 'pelunasan' : 'dp', label: sch.paid > 0 ? 'Pelunasan' : 'DP', amount: sch.unplanned } })}
              className="mt-2 flex w-full items-center gap-1.5 rounded-lg bg-warning-wash px-3 py-2 text-left text-[13px] text-warning-ink">
              <Icon name="question" size={14} className="shrink-0" /><span className="flex-1">{rp(sch.unplanned)} belum masuk jadwal</span><span className="font-semibold">Atur</span>
            </button>
          )}
          {sch.unplanned < 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-[13px] text-critical-ink"><Icon name="alert" size={14} />Jadwal {rp(-sch.unplanned)} lebih dari harga</p>
          )}
        </div>
      )}

      {pays.length > 0 && (
        <ul className="divide-y divide-[var(--hairline)] text-[13px]">
          {pays.map((pv) => {
            const st = payState(pv)
            return (
              <li key={pv.p.id}>
                <button onClick={() => setEdit({ p: pv.p })} className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-surface-2/50">
                  <span className="min-w-0">
                    <span className="block font-medium">{pv.p.label || KIND_LABEL[pv.p.kind]}</span>
                    <span className={`mt-0.5 flex items-center gap-1 text-[12px] ${st.cls}`}><Icon name={st.icon} size={12} />{st.text}{pv.paid && pv.p.paid_from ? <span className="text-ink-3">· {PAYER_LABEL[pv.p.paid_from]}</span> : null}</span>
                  </span>
                  <span className={`shrink-0 tnum ${pv.paid ? 'text-ink-2' : 'font-semibold'}`}>{rpShort(pv.p.amount)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {sch.undatedCount > 0 && <p className="mt-2 text-[12px] text-ink-3">Tanggal yang belum ada tetap tampil di Timeline, di grup Pembayaran, sampai diisi.</p>}

      {cancelled.length > 0 && (
        <div className="mt-2 border-t border-[var(--hairline)] pt-2">
          <button onClick={() => setShowCancelled((x) => !x)} className="text-[12px] text-ink-3 hover:text-ink">{showCancelled ? 'Sembunyikan' : 'Lihat'} {cancelled.length} dibatalkan</button>
          {showCancelled && (
            <ul className="mt-1 text-[12px] text-ink-3">
              {cancelled.map((p) => <li key={p.id} className="flex justify-between py-1"><span className="line-through">{p.label || KIND_LABEL[p.kind]}</span><span>Dibatalkan · <span className="line-through">{rpShort(p.amount)}</span></span></li>)}
            </ul>
          )}
        </div>
      )}

      {edit && <PaymentEditor payment={edit.p} vendorId={v.id} prefill={edit.prefill} onClose={() => setEdit(null)} />}
    </section>
  )
}

/* ---------- editor ---------- */

const KINDS: VendorPayment['kind'][] = ['dp', 'termin', 'pelunasan', 'tambahan']

/** Add or edit one payment. The date may stay empty: "belum tahu" is a real answer (P13 §6.4). */
export function PaymentEditor({ payment, vendorId, prefill, onClose }: { payment: VendorPayment | null; vendorId: string; prefill?: Partial<VendorPayment>; onClose: () => void }) {
  const { snapshot, viewer, insert, update, remove } = useStore()
  const actions = usePaymentActions()
  const s = snapshot!
  const tz = s.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const today = todayIn(tz)
  const vendor = s.vendors.find((v) => v.id === vendorId)!
  const scenario = s.scenarios.find((x) => x.is_active)
  const line = payment
    ? s.budget_lines.find((l) => l.id === payment.budget_line_id)
    : s.budget_lines.find((l) => l.vendor_id === vendorId && l.scenario_id === scenario?.id) ?? s.budget_lines.find((l) => l.vendor_id === vendorId)
  const planned: Payer = line?.payer && line.payer !== 'tbd' ? line.payer : 'tabungan_bersama'
  const init = payment ?? { kind: 'termin' as const, label: 'Termin', amount: 0, due_date: null, status: 'terjadwal' as const, paid_at: null, paid_from: null, notes: null, ...prefill }
  const [f, setF] = useState({
    label: init.label ?? '', kind: init.kind, amount: init.amount, due: init.due_date ?? '', unknown: !init.due_date,
    paid: init.status === 'lunas', paidAt: init.paid_at ?? today, paidFrom: (init.paid_from ?? planned) as Payer, notes: init.notes ?? '',
  })
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const sch = scheduleOf(s, vendor)
  const leftover = sch.unplanned + (payment && payment.status !== 'batal' ? payment.amount : 0)

  async function save() {
    const base = { label: f.label.trim() || null, kind: f.kind, amount: f.amount, due_date: f.due || null, notes: f.notes.trim() || null }
    if (!payment) {
      if (!line) return
      const row = { id: crypto.randomUUID(), vendor_id: vendorId, budget_line_id: line.id, ...base, status: 'terjadwal', paid_at: null, paid_from: null, expense_id: null } as VendorPayment
      await insert('vendor_payments', row as unknown as { id: string }, `Pembayaran ditambah: ${row.label ?? KIND_LABEL[row.kind]} ${vendor.name}`)
      if (f.paid) await actions.markPaid(row, f.paidAt, f.paidFrom, true)
      onClose()
      return
    }
    const changed = (Object.keys(base) as (keyof typeof base)[]).some((k) => (payment[k] ?? null) !== base[k])
    if (changed) await update('vendor_payments', payment.id, base, 'Pembayaran diubah')
    const merged = { ...payment, ...base }
    if (f.paid && payment.status !== 'lunas') await actions.markPaid(merged, f.paidAt, f.paidFrom)
    else if (!f.paid && payment.status === 'lunas') await actions.markUnpaid(merged)
    else if (f.paid && payment.status === 'lunas') {
      if (payment.paid_from !== f.paidFrom) { await actions.markUnpaid(merged, true); await actions.markPaid({ ...merged, expense_id: null }, f.paidAt, f.paidFrom) }
      else if (payment.paid_at !== f.paidAt) {
        await update('vendor_payments', payment.id, { paid_at: f.paidAt })
        if (payment.expense_id) await update('expenses', payment.expense_id, { date: f.paidAt })
      }
      const ex = payment.expense_id ? s.expenses.find((e) => e.id === payment.expense_id) : undefined
      if (ex && base.amount !== payment.amount && ex.amount_idr === payment.amount) await update('expenses', ex.id, { amount_idr: base.amount, amount_original: base.amount })
    }
    onClose()
  }

  const canDelete = !!payment && payment.status !== 'lunas'
  return (
    <Sheet open onClose={onClose} title={<div><p className="text-[12px] text-ink-3">{payment ? 'Pembayaran' : 'Pembayaran baru'} · {vendor.name}</p><p className="text-[17px] font-semibold">{f.label || KIND_LABEL[f.kind]}</p></div>}
      footer={
        <div className="flex items-center justify-between gap-2">
          {canDelete
            ? <button onClick={() => { void remove('vendor_payments', payment!.id, `Pembayaran dihapus: ${payment!.label ?? KIND_LABEL[payment!.kind]}`); onClose() }} className="rounded-lg px-3 py-2.5 text-[14px] text-critical-ink hover:bg-critical-wash">Hapus</button>
            : <span />}
          <span className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2 hover:bg-surface-2">Batal</button>
            <button onClick={() => void save()} disabled={f.amount <= 0 || (!payment && !line)} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Simpan</button>
          </span>
        </div>
      }>
      {!payment && !line && <p className="mb-3 rounded-lg bg-warning-wash px-3 py-2 text-[13px] text-warning-ink">Vendor ini belum ada di rencana budget. Booking dulu supaya pembayarannya punya baris budget.</p>}
      <div className="space-y-4">
        <div>
          <label className="block text-[12px] text-ink-3">Nama
            <input value={f.label} onChange={(e) => set({ label: e.target.value })} placeholder={KIND_LABEL[f.kind]} className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px] text-ink" />
          </label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <button key={k} onClick={() => set({ kind: k, label: !f.label || f.label === KIND_LABEL[f.kind] ? KIND_LABEL[k] : f.label })} aria-pressed={f.kind === k}
                className={`rounded-lg px-3 py-1.5 text-[13px] ${f.kind === k ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`}>{KIND_LABEL[k]}</button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[12px] text-ink-3">Jumlah</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <MoneyInput value={f.amount} onChange={(n) => set({ amount: n })} />
            {leftover > 0 && leftover !== f.amount && <button onClick={() => set({ amount: leftover })} className="rounded-md bg-surface-2 px-2 py-1 text-[12px] text-ink-2">Sisa {rpShort(leftover)}</button>}
          </div>
        </div>

        <div>
          <p className="text-[12px] text-ink-3">Jatuh tempo</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <input type="date" value={f.due} onChange={(e) => set({ due: e.target.value, unknown: !e.target.value })} aria-label="Tanggal jatuh tempo"
              className="rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[14px]" />
            <label className="flex items-center gap-2 text-[13px] text-ink-2">
              <input type="checkbox" checked={f.unknown} onChange={(e) => set({ unknown: e.target.checked, due: e.target.checked ? '' : f.due })} className="h-4 w-4 accent-[var(--accent)]" />Belum tahu
            </label>
          </div>
          {f.unknown && !f.paid && <p className="mt-1.5 text-[12px] text-ink-3">Tetap dihitung di budget. Muncul di Timeline sebagai "Tanggal belum ada" sampai diisi.</p>}
        </div>

        <div>
          <p className="text-[12px] text-ink-3">Status</p>
          <div className="mt-1 flex w-fit rounded-lg bg-surface-2 p-0.5 text-[13px]">
            {([false, true] as const).map((paid) => (
              <button key={String(paid)} onClick={() => set({ paid })} aria-pressed={f.paid === paid}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${f.paid === paid ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>
                {paid && <Icon name="check" size={13} />}{paid ? 'Lunas' : 'Belum dibayar'}
              </button>
            ))}
          </div>
          {f.paid && (
            <div className="mt-3 space-y-2.5 rounded-lg bg-surface-2 p-3">
              <label className="block text-[12px] text-ink-3">Tanggal bayar
                <input type="date" value={f.paidAt} onChange={(e) => set({ paidAt: e.target.value })} className="mt-1 block rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[14px] text-ink" />
              </label>
              <div>
                <p className="text-[12px] text-ink-3">Dibayar dari</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {PAYER_OPTIONS.filter((o) => o.v !== 'tbd').map((o) => (
                    <button key={o.v} onClick={() => set({ paidFrom: o.v })} aria-pressed={f.paidFrom === o.v}
                      className={`rounded-lg px-2.5 py-1.5 text-[12px] ${f.paidFrom === o.v ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface text-ink-2'}`}>{o.l}</button>
                  ))}
                </div>
                {f.paidFrom === 'tabungan_bersama' && <p className="mt-1.5 text-[12px] text-ink-3">Tercatat juga sebagai pengeluaran di Tabungan.</p>}
              </div>
            </div>
          )}
        </div>

        <label className="block text-[12px] text-ink-3">Catatan
          <textarea value={f.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} placeholder="Misalnya: termin 2 setelah technical meeting" className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[14px] text-ink" />
        </label>

        <div>
          <p className="mb-1.5 text-[12px] text-ink-3">Bukti bayar dan file</p>
          {payment
            ? <Files entityType="vendor_payments" entityId={payment.id} defaultPurpose="bukti_bayar" emptyText="Belum ada bukti." />
            : <p className="text-[13px] text-ink-3">Simpan dulu, lalu tambahkan bukti bayar.</p>}
        </div>
      </div>
    </Sheet>
  )
}
