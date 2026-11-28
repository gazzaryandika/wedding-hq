import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../../lib/data/store'
import type { BudgetLine, Contact, Payer, Task, VendorPayment } from '../../lib/types'
import { ONE_PER_CATEGORY, STATUS_LABEL, type VendorView } from '../../lib/calc/vendors'
import { PAYER_LABEL, PAYER_OPTIONS } from '../../lib/calc/payments'
import { usePaymentActions } from './Payments'
import { addDays, todayIn } from '../../lib/calc/dates'
import { rp, rpShort } from '../../lib/format'
import { Sheet } from '../../components/overlays'
import { Icon } from '../../components/Icon'


/** Which workstream gets the standard follow-up tasks for a category. */
const CAT_TO_WS: Record<string, string> = {
  decor: 'Dekor', photo: 'Photographer', prewed: 'Photographer', mua: 'MUA', attire: 'Baju', wo: 'WO',
  entertainment: 'Band dan soundsystem', sound: 'Band dan soundsystem', rings: 'Cincin', souvenir: 'Souvenir',
  invitation: 'Visual guideline', cake: 'Kue', mc: 'MC',
}

type PayRow = { id: string; kind: VendorPayment['kind']; label: string; amount: number; due: string; paid: boolean }

/**
 * Booking flow (P13 §6.4): package, payer, payment schedule, follow-ups. Nothing is written
 * until "Booking" is pressed, then the vendor, its budget line, payments, contact and tasks
 * are saved together.
 */
export function Booking({ vw, all, onClose }: { vw: VendorView; all: VendorView[]; onClose: () => void }) {
  const { snapshot, viewer, update, insert, toast } = useStore()
  const s = snapshot!
  const tz = s.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const today = todayIn(tz)

  const pay = usePaymentActions()
  const [pkgId, setPkgId] = useState<string>(vw.pickedPackage?.id ?? vw.packages[0]?.id ?? 'custom')
  const [custom, setCustom] = useState<number>(vw.v.price_final ?? vw.low ?? 0)
  const price = pkgId === 'free' ? 0 : pkgId === 'custom' ? custom : vw.packages.find((p) => p.id === pkgId)?.price ?? 0
  const free = pkgId === 'free' || (pkgId !== 'custom' && price === 0)
  const [payer, setPayer] = useState<Payer>(vw.payer ?? 'tbd')
  // "Belum tahu" keeps the whole price as one payment with no date, so it still counts in the budget.
  const [scheduleKnown, setScheduleKnown] = useState(true)
  const [rows, setRows] = useState<PayRow[]>(() => {
    const dp = Math.round((price * 0.3) / 100_000) * 100_000
    return [
      { id: crypto.randomUUID(), kind: 'dp', label: 'DP', amount: dp, due: addDays(today, 7), paid: false },
      { id: crypto.randomUUID(), kind: 'pelunasan', label: 'Pelunasan', amount: price - dp, due: '', paid: false },
    ]
  })
  const paidFrom: Payer = payer === 'tbd' ? 'tabungan_bersama' : payer
  // While the schedule is untouched, it follows the chosen package: 30% DP, the rest at pelunasan.
  const edited = useRef(false)
  useEffect(() => {
    if (edited.current) return
    const dp = Math.round((price * 0.3) / 100_000) * 100_000
    setRows((rs) => rs.map((r) => (r.kind === 'dp' ? { ...r, amount: dp } : r.kind === 'pelunasan' ? { ...r, amount: price - dp } : r)))
  }, [price])
  const scheduled = rows.reduce((a, r) => a + (r.amount || 0), 0)
  const gap = price - scheduled
  const finalRows: PayRow[] = free ? [] : scheduleKnown ? rows.filter((x) => x.amount > 0)
    : [{ id: rows[0]?.id ?? crypto.randomUUID(), kind: 'pelunasan', label: 'Pembayaran', amount: price, due: '', paid: false }]

  const contact: Contact | undefined = vw.contacts[0]
  const [dayOf, setDayOf] = useState(true)
  const [newContact, setNewContact] = useState({ name: '', phone: '' })
  const [tasks, setTasks] = useState({ tm: true, final: true })
  const others = all.filter((o) => o.cat.id === vw.cat.id && o.v.id !== vw.v.id && o.v.status !== 'ditolak' && o.v.status !== 'booked')
  const [reject, setReject] = useState<Set<string>>(() => new Set(ONE_PER_CATEGORY.has(vw.cat.key) ? others.map((o) => o.v.id) : []))
  const wsName = CAT_TO_WS[vw.cat.key]
  const ws = s.workstreams.find((w) => w.name === wsName) ?? s.workstreams.find((w) => w.name === 'Kepanitiaan') ?? s.workstreams[0]

  const scenario = s.scenarios.find((x) => x.is_active)
  const targetLine: BudgetLine | undefined = useMemo(() => {
    const inScenario = s.budget_lines.filter((l) => l.scenario_id === scenario?.id)
    return inScenario.find((l) => l.vendor_id === vw.v.id) ?? inScenario.find((l) => l.category_id === vw.cat.id && !l.vendor_id && l.source !== 'otomatis')
  }, [s, scenario, vw])

  async function confirm() {
    const pkg = pkgId === 'custom' || pkgId === 'free' ? null : pkgId
    await update('vendors', vw.v.id, { status: 'booked', price_final: price, decided_on: today, rejected_reason: null })
    // The line now reads price_final; source says where the number came from.
    const linePatch = { vendor_id: vw.v.id, package_id: pkg, amount: price, source: pkg ? 'paket_vendor' : 'harga_vendor', payer }
    let lineId = targetLine?.id
    if (targetLine) await update('budget_lines', targetLine.id, linePatch)
    else if (scenario) {
      lineId = crypto.randomUUID()
      await insert('budget_lines', { id: lineId, scenario_id: scenario.id, category_id: vw.cat.id, label: vw.v.name, qty: 1, needs_check: false, notes: null, sort_order: 100, ...linePatch })
    }
    for (const r of finalRows) {
      const row = { id: r.id, vendor_id: vw.v.id, budget_line_id: lineId!, kind: r.kind, label: r.label, amount: r.amount, due_date: r.due || (r.paid ? today : null), status: 'terjadwal', paid_at: null, paid_from: null, expense_id: null } as VendorPayment
      await insert('vendor_payments', row as unknown as { id: string })
      if (r.paid) await pay.markPaid(row, today, paidFrom, true)
    }
    if (contact) { if (dayOf && !contact.is_day_of) await update('contacts', contact.id, { is_day_of: true }) }
    else if (newContact.name.trim() || newContact.phone.trim()) {
      await insert('contacts', { id: crypto.randomUUID(), name: newContact.name.trim() || vw.v.name, organization: vw.v.name, role_tags: ['vendor'], phone: newContact.phone.trim() || null, email: null, instagram: null, vendor_id: vw.v.id, guest_id: null, side: null, is_day_of: dayOf, notes: null })
    }
    const base: Partial<Task> = { workstream_id: ws.id, pic: ws.pic, priority: 2, status: 'belum', vendor_id: vw.v.id, deadline_follows_milestone: false, milestone_id: null, remind_enabled: true, remind_offsets: null, remind_time: null, remind_on_start: false, remind_both: false, start_date: null, end_date: null, deadline: null, description: null, pic_note: null, completed_at: null, completed_by: null, sort_order: 900 }
    if (tasks.tm) await insert('tasks', { ...base, id: crypto.randomUUID(), title: `Technical meeting dengan ${vw.v.name}`, deadline_rule: 'H-30' } as unknown as { id: string })
    if (tasks.final) await insert('tasks', { ...base, id: crypto.randomUUID(), title: `Konfirmasi akhir ${vw.v.name}`, deadline_rule: 'H-14' } as unknown as { id: string })
    for (const id of reject) await update('vendors', id, { status: 'ditolak', rejected_reason: `Sudah booking ${vw.v.name}` })
    toast(`Booked: ${vw.v.name}`)
    onClose()
  }

  const setRow = (id: string, p: Partial<PayRow>) => { edited.current = true; setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r))) }

  return (
    <Sheet open onClose={onClose} title={<div><p className="text-[12px] text-ink-3">Booking · {vw.cat.name}</p><p className="text-[18px] font-semibold">{vw.v.name}</p></div>}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] text-ink-2">{free ? 'Gratis' : rp(price)}</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2 hover:bg-surface-2">Batal</button>
            <button onClick={confirm} disabled={!free && !price} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Booking</button>
          </div>
        </div>
      }>
      <Step n={1} title="Paket">
        <div className="space-y-1.5">
          {vw.packages.map((p) => (
            <label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${pkgId === p.id ? 'bg-accent-wash shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2'}`}>
              <input type="radio" name="pkg" checked={pkgId === p.id} onChange={() => setPkgId(p.id)} className="accent-[var(--accent)]" />
              <span className="min-w-0 flex-1 text-[14px]">{p.name}{p.needs_check && <span className="ml-1.5 text-[11px] text-warning-ink">perlu konfirmasi</span>}</span>
              <span className="text-[14px] font-semibold">{p.price === 0 ? 'Gratis' : rpShort(p.price)}</span>
            </label>
          ))}
          <label className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${pkgId === 'custom' ? 'bg-accent-wash shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2'}`}>
            <input type="radio" name="pkg" checked={pkgId === 'custom'} onChange={() => setPkgId('custom')} className="accent-[var(--accent)]" />
            <span className="flex-1 text-[14px]">Harga sendiri</span>
            {pkgId === 'custom' && <MoneyInput value={custom} onChange={setCustom} />}
          </label>
          <label className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${pkgId === 'free' ? 'bg-accent-wash shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2'}`}>
            <input type="radio" name="pkg" checked={pkgId === 'free'} onChange={() => setPkgId('free')} className="accent-[var(--accent)]" />
            <span className="flex-1 text-[14px]">Gratis</span>
            <span className="text-[12px] text-ink-3">bantuan teman, hadiah</span>
          </label>
        </div>
        <p className="mt-2 text-[12px] text-ink-3">{free ? 'Rp0 di budget, tanpa jadwal bayar. Kategori ini tetap dihitung sudah diputuskan.' : 'Ini jadi satu-satunya harga untuk vendor ini. Baris budget membacanya dari sini.'}</p>
      </Step>

      {!free && <>
      <Step n={2} title="Siapa yang bayar">
        <div className="flex flex-wrap gap-1.5">
          {PAYER_OPTIONS.map((p) => (
            <button key={p.v} onClick={() => setPayer(p.v)} aria-pressed={payer === p.v}
              className={`rounded-lg px-3 py-1.5 text-[13px] ${payer === p.v ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`}>{p.l}</button>
          ))}
        </div>
      </Step>

      <Step n={3} title="Jadwal bayar">
        <div className="mb-2.5 flex w-fit rounded-lg bg-surface-2 p-0.5 text-[13px]">
          {([true, false] as const).map((k) => (
            <button key={String(k)} onClick={() => setScheduleKnown(k)} aria-pressed={scheduleKnown === k}
              className={`rounded-md px-3 py-1.5 ${scheduleKnown === k ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{k ? 'Sudah tahu' : 'Belum tahu'}</button>
          ))}
        </div>
        {scheduleKnown ? (
          <>
            <div className="space-y-2">
              {rows.map((r) => (
                <div key={r.id} className="grid grid-cols-[1fr_auto] gap-2 rounded-lg bg-surface-2 p-2.5">
                  <input value={r.label} onChange={(e) => setRow(r.id, { label: e.target.value })} className="rounded-md border border-[var(--baseline)] bg-surface px-2 py-1.5 text-[13px]" aria-label="Nama pembayaran" />
                  <MoneyInput value={r.amount} onChange={(v) => setRow(r.id, { amount: v })} />
                  <input type="date" value={r.due} onChange={(e) => setRow(r.id, { due: e.target.value })} className="rounded-md border border-[var(--baseline)] bg-surface px-2 py-1.5 text-[13px]" aria-label="Jatuh tempo" />
                  <button onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} className="text-[12px] text-ink-3 hover:text-critical-ink">Hapus</button>
                  <label className="col-span-2 flex items-center gap-2 text-[12px] text-ink-2">
                    <input type="checkbox" checked={r.paid} onChange={(e) => setRow(r.id, { paid: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
                    Sudah dibayar hari ini{r.paid ? `, dari ${PAYER_LABEL[paidFrom]}` : ''}
                  </label>
                </div>
              ))}
            </div>
            <button onClick={() => setRows((rs) => [...rs, { id: crypto.randomUUID(), kind: 'termin', label: 'Termin', amount: Math.max(0, gap), due: '', paid: false }])} className="mt-2 flex items-center gap-1 text-[13px] font-semibold text-accent-ink"><Icon name="plus" size={14} />Termin</button>
            <p className={`mt-2 flex items-center gap-1.5 text-[13px] ${gap === 0 ? 'text-good-ink' : 'text-warning-ink'}`}>
              <Icon name={gap === 0 ? 'check' : 'alert'} size={14} />Total jadwal {rp(scheduled)} dari {rp(price)}{gap > 0 ? `. ${rp(gap)} belum masuk jadwal, bisa diatur nanti` : gap < 0 ? ` (lebih ${rp(-gap)})` : ''}
            </p>
            <p className="mt-1 text-[12px] text-ink-3">Tanggal boleh kosong kalau belum tahu.</p>
          </>
        ) : (
          <p className="rounded-lg bg-surface-2 px-3 py-2.5 text-[13px] text-ink-2">
            {rp(price)} dicatat sebagai satu pembayaran tanpa tanggal. Tetap dihitung di budget, dan muncul di Timeline sebagai "Tanggal belum ada". Pecah jadi DP dan termin nanti dari halaman vendor.
          </p>
        )}
      </Step>
      </>}

      <Step n={free ? 2 : 4} title="Ikutan">
        <div className="space-y-2.5 text-[14px]">
          {contact ? (
            <Check on={dayOf} set={setDayOf}>Masukkan {contact.name} ke daftar kontak Hari H</Check>
          ) : (
            <div className="rounded-lg bg-surface-2 p-2.5">
              <p className="mb-1.5 text-[12px] text-ink-3">Belum ada kontak. Isi kalau sudah tahu.</p>
              <div className="grid grid-cols-2 gap-2">
                <input value={newContact.name} onChange={(e) => setNewContact({ ...newContact, name: e.target.value })} placeholder="Nama PIC" className="rounded-md border border-[var(--baseline)] bg-surface px-2 py-1.5 text-[13px]" />
                <input value={newContact.phone} onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })} placeholder="Nomor WA" inputMode="tel" className="rounded-md border border-[var(--baseline)] bg-surface px-2 py-1.5 text-[13px]" />
              </div>
            </div>
          )}
          <Check on={tasks.tm} set={(v) => setTasks({ ...tasks, tm: v })}>Tugas: Technical meeting (H-30)</Check>
          <Check on={tasks.final} set={(v) => setTasks({ ...tasks, final: v })}>Tugas: Konfirmasi akhir (H-14)</Check>
          <p className="text-[12px] text-ink-3">Masuk ke workstream {ws.name}. Pembayaran tidak jadi tugas: jadwal bayar sendiri tampil di Timeline.</p>
          {others.length > 0 && (
            <div className="border-t border-[var(--hairline)] pt-2.5">
              <p className="mb-1.5 text-[12px] text-ink-3">{ONE_PER_CATEGORY.has(vw.cat.key) ? `Biasanya cukup satu ${vw.cat.name.toLowerCase()}. Tolak yang lain?` : 'Vendor lain di kategori ini. Tandai yang ditolak:'}</p>
              {others.map((o) => (
                <Check key={o.v.id} on={reject.has(o.v.id)} set={(v) => setReject((r) => { const n = new Set(r); v ? n.add(o.v.id) : n.delete(o.v.id); return n })}>
                  Tolak {o.v.name} <span className="text-[12px] text-ink-3">({STATUS_LABEL[o.v.status]})</span>
                </Check>
              ))}
            </div>
          )}
        </div>
      </Step>
    </Sheet>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold"><span className="grid h-5 w-5 place-items-center rounded-full bg-accent text-[11px] text-white">{n}</span>{title}</h3>
      {children}
    </section>
  )
}

function Check({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return <label className="flex cursor-pointer items-start gap-2.5"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--accent)]" /><span>{children}</span></label>
}

/** Rupiah input that shows thousands separators. */
export function MoneyInput({ value, onChange, className = '' }: { value: number; onChange: (v: number) => void; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-md border border-[var(--baseline)] bg-surface px-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--accent)] ${className}`}>
      <span className="text-[12px] text-ink-3">Rp</span>
      <input inputMode="numeric" value={value ? value.toLocaleString('id-ID') : ''} placeholder="0"
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)}
        className="w-28 bg-transparent py-1.5 pl-1 text-right text-[13px] tnum outline-none ring-on-parent" aria-label="Jumlah rupiah" />
    </span>
  )
}
