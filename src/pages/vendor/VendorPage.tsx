import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../../lib/data/store'
import { useEditor } from '../../app/editor'
import type { Contact, ExclusionKey, ExclusionState, Review, VendorPackage, VendorStatus } from '../../lib/types'
import { EXCLUSION_KEYS } from '../../lib/types'
import { EXCLUSION_LABEL, STATUS_LABEL, STATUS_ORDER, obsidianLink, vendorViews } from '../../lib/calc/vendors'
import { budgetSummary } from '../../lib/calc/budget'
import { addDays, todayIn } from '../../lib/calc/dates'
import { rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { OwnerChip } from '../../components/ui'
import { Sheet } from '../../components/overlays'
import { Files } from '../../components/Files'
import { source } from '../../lib/data/source'
import { PAYER_LABEL } from '../../lib/calc/payments'
import { Section, StatusChip, TierBadge, WaButtons, money, priceText } from './parts'
import { MoneyInput } from './Booking'
import { PaymentsSection } from './Payments'
import { useVendorActions } from './useVendorActions'

export function VendorPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const editor = useEditor()
  const { snapshot, viewer, update, insert, remove, toast } = useStore()
  const views = useMemo(() => (snapshot ? vendorViews(snapshot) : []), [snapshot])
  const actions = useVendorActions(views)
  const [pkgEdit, setPkgEdit] = useState<VendorPackage | 'new' | null>(null)
  const vw = views.find((x) => x.v.id === id)
  if (!snapshot || !viewer) return null
  if (!vw) return <p className="card p-6 text-center text-[14px] text-ink-3">Vendor tidak ditemukan. <Link to="/vendor" className="text-accent-ink">Kembali</Link></p>

  const v = vw.v
  const set = (patch: Record<string, unknown>, label?: string) => void update('vendors', v.id, patch, label)
  const tz = snapshot.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const me = viewer === 'gazza' ? 'Gazza' : 'Puteri'
  const guests = budgetSummary(snapshot).extraPax.count
  const mainContact = vw.contacts[0] ?? null
  const covered = vw.pickedPackage?.covers.filter((k) => k !== vw.cat.key) ?? []

  return (
    // Keyed by vendor: the edit-in-place fields keep their own text, so moving to another
    // vendor must start them fresh, or a blur could save the previous vendor's name here.
    <div key={v.id} className="mx-auto max-w-5xl space-y-3">
      <Link to="/vendor" className="inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink"><span className="rotate-180"><Icon name="chevron" size={14} /></span>Vendor</Link>

      {/* Header */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <select value={v.category_id} onChange={(e) => set({ category_id: e.target.value })} className="-ml-1 rounded-md bg-transparent px-1 text-[12px] text-ink-3 hover:bg-surface-2">
              {[...snapshot.vendor_categories].sort((a, b) => a.sort_order - b.sort_order).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input defaultValue={v.name} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== v.name) set({ name: n }) }}
              className="block w-full bg-transparent text-[22px] font-semibold leading-tight outline-none" aria-label="Nama vendor" />
            <p className="mt-1 text-[14px] text-ink-2">{priceText(vw)}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusChip s={v.status} />
            <TierBadge tier={vw.tier} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Status">
          {STATUS_ORDER.map((s) => (
            <button key={s} onClick={() => actions.changeStatus(vw, s as VendorStatus)} aria-pressed={v.status === s}
              className={`rounded-lg px-3 py-1.5 text-[13px] ${v.status === s ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2 hover:text-ink'}`}>{STATUS_LABEL[s]}</button>
          ))}
        </div>
        {v.status === 'ditolak' && v.rejected_reason && <p className="mt-2 text-[13px] text-ink-2">Ditolak: {v.rejected_reason}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
          <Stars value={v.rating ?? 0} onChange={(r) => set({ rating: r })} />
          <Labels labels={v.labels} onChange={(l) => set({ labels: l })} />
          {v.vault_note_path && <a href={obsidianLink(v.vault_note_path)} className="flex items-center gap-1 text-accent-ink" title={v.vault_note_path}><Icon name="layers" size={14} />Catatan vault</a>}
          {vw.friend && <Link to={`/undangan?guest=${vw.friend.id}`} className="flex items-center gap-1 text-accent-ink"><Icon name="guests" size={14} />Juga tamu: {vw.friend.name}</Link>}
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          {/* Ringkasan */}
          <Section title="Ringkasan">
            {v.status === 'ditolak' && vw.line && (
              <p className="mb-3 flex gap-1.5 rounded-lg bg-warning-wash px-3 py-2 text-[13px] text-warning-ink"><Icon name="alert" size={14} className="mt-0.5 shrink-0" />
                <span>Ditolak, tapi masih di rencana budget {vw.cat.name}. <Link to="/budget" className="font-semibold underline">Ganti di Budget</Link></span></p>
            )}
            <dl className="grid grid-cols-2 gap-3 text-[13px]">
              <div><dt className="text-ink-3">Harga final</dt><dd className="mt-0.5">{v.status === 'booked'
                ? <span className="flex items-center gap-2"><MoneyInput value={v.price_final ?? 0} onChange={(n) => set({ price_final: n })} />{v.price_final === 0 && <span className="text-[12px] font-semibold text-good-ink">Gratis</span>}</span>
                : <span className="text-ink-3">Diisi saat booking</span>}</dd></div>
              <div><dt className="text-ink-3">Yang bayar</dt><dd className="mt-0.5">{vw.line
                ? <select value={vw.line.payer} onChange={(e) => void update('budget_lines', vw.line!.id, { payer: e.target.value }, 'Pembayar diubah')} className="rounded-md border border-[var(--hairline)] bg-surface px-2 py-1.5">
                    {Object.entries(PAYER_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                : <span className="text-ink-3">Belum di rencana budget</span>}</dd></div>
              <Editable label="Lokasi" value={v.location} onSave={(x) => set({ location: x })} />
              <Editable label="Kapasitas" value={v.capacity != null ? String(v.capacity) : null} onSave={(x) => set({ capacity: x ? Number(x.replace(/\D/g, '')) || null : null })} />
            </dl>
            {covered.length > 0 && <p className="mt-3 text-[13px] text-good-ink">Paket ini juga menutup: {covered.map((k) => snapshot.vendor_categories.find((c) => c.key === k)?.name).join(', ')}</p>}
          </Section>

          {/* Paket */}
          <Section title="Paket" right={<button onClick={() => setPkgEdit('new')} className="flex items-center gap-1 text-[13px] font-semibold text-accent-ink"><Icon name="plus" size={14} />Paket</button>}>
            {vw.packages.length ? (
              <ul className="divide-y divide-[var(--hairline)]">
                {vw.packages.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => setPkgEdit(p)} className="flex w-full items-start justify-between gap-3 py-2.5 text-left">
                      <span className="min-w-0">
                        <span className="block text-[14px]">{p.name}{vw.pickedPackage?.id === p.id && <span className="ml-2 rounded bg-accent-wash px-1.5 py-0.5 text-[11px] font-semibold text-accent-ink">di rencana</span>}</span>
                        <span className="mt-0.5 block text-[12px] text-ink-3">
                          {[p.pax_included ? `${p.pax_included} pax` : null, p.extra_pax_price ? `+${rpShort(p.extra_pax_price)}/pax` : null, p.covers.length > 1 ? `menutup ${p.covers.map((k) => snapshot.vendor_categories.find((c) => c.key === k)?.name ?? k).join(', ')}` : null, p.notes].filter(Boolean).join(' · ')}
                          {p.needs_check && <span className="ml-1 text-warning-ink">perlu konfirmasi</span>}
                        </span>
                        {p.inclusions && <span className="mt-1 block text-[12px] text-ink-2">Termasuk: {p.inclusions}</span>}
                      </span>
                      <span className={`shrink-0 text-[14px] font-semibold ${p.price === 0 ? 'text-good-ink' : ''}`}>{money(p.price)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[13px] text-ink-3">Belum ada paket. Tambah dari price list.</p>}
          </Section>

          {/* File dan link: price list PDFs, contracts, screenshots */}
          <Section title="File dan link" right={<span className="text-[12px] text-ink-3">Price list, kontrak, screenshot</span>}>
            <Files entityType="vendors" entityId={v.id} defaultPurpose="price_list" emptyText="Belum ada price list atau dokumen." />
          </Section>

          {/* Termasuk / tidak termasuk */}
          <Section title="Yang termasuk">
            <TextArea value={v.inclusions} placeholder="Apa saja yang termasuk harga" onSave={(x) => set({ inclusions: x })} />
          </Section>
          <Section title="Yang tidak termasuk" right={vw.unknown > 0 ? <span className="flex items-center gap-1 text-[12px] text-warning-ink"><Icon name="alert" size={12} />{vw.unknown} belum tahu</span> : <span className="text-[12px] text-good-ink">Lengkap</span>}>
            <ul className="space-y-2">
              {EXCLUSION_KEYS.map((k) => (
                <ExclusionRow key={k} k={k} state={v.exclusions_check?.[k] ?? 'belum_tahu'} onChange={(st) => set({ exclusions_check: { ...v.exclusions_check, [k]: st } })} />
              ))}
            </ul>
            <div className="mt-3"><TextArea value={v.exclusions} placeholder="Lainnya yang tidak termasuk" onSave={(x) => set({ exclusions: x })} /></div>
          </Section>
          <Section title="Syarat">
            <TextArea value={v.terms} placeholder="DP %, refund, alur pembayaran, masa berlaku harga" onSave={(x) => set({ terms: x })} />
          </Section>
        </div>

        <div className="space-y-3">
          {/* Kontak */}
          <Section title="Kontak">
            <ContactBlock contacts={vw.contacts} vendorName={v.name} vendorId={v.id}
              onSave={(c, patch) => void update('contacts', c.id, patch)}
              onAdd={(c) => void insert('contacts', c as unknown as { id: string }, 'Kontak ditambah')} />
            <div className="mt-3"><WaButtons phone={mainContact?.phone ?? null} s={snapshot} sender={me} guests={guests} /></div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              <Editable inline label="Instagram" value={v.instagram} onSave={(x) => set({ instagram: x })}
                link={v.instagram ? `https://instagram.com/${v.instagram.replace(/^@/, '')}` : undefined} />
              <Editable inline label="Website" value={v.website} onSave={(x) => set({ website: x })}
                link={v.website ? (v.website.startsWith('http') ? v.website : `https://${v.website}`) : undefined} />
            </div>
            <button onClick={() => {
              const at = `${addDays(todayIn(tz), 3)}T09:00:00`
              void insert('reminders', { id: crypto.randomUUID(), title: `Follow up ${v.name}`, remind_at: at, recipients: [viewer], entity_type: 'vendor', entity_id: v.id, status: 'aktif' }, 'Pengingat follow up ditambah')
            }} className="mt-3 flex items-center gap-1.5 text-[13px] font-semibold text-accent-ink"><Icon name="bell" size={14} />Ingatkan follow up dalam 3 hari</button>
          </Section>

          {/* Pendapat */}
          <Section title="Pendapat" right={vw.disagree ? <span className="rounded bg-critical-wash px-1.5 py-0.5 text-[12px] font-semibold text-critical-ink">Beda pendapat</span> : undefined}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {(['gazza', 'puteri'] as const).map((p) => (
                <Verdict key={p} who={p} mine={p === viewer} value={p === 'gazza' ? v.review_gazza : v.review_puteri} note={p === 'gazza' ? v.review_gazza_note : v.review_puteri_note}
                  onChange={(r, note) => set(p === 'gazza' ? { review_gazza: r, review_gazza_note: note } : { review_puteri: r, review_puteri_note: note })} />
              ))}
            </div>
          </Section>

          {/* Pembayaran */}
          <PaymentsSection vendorId={v.id} />

          {/* Tugas */}
          <Section title="Tugas" right={<button onClick={() => editor.newTask({ vendor_id: v.id })} className="flex items-center gap-1 text-[13px] font-semibold text-accent-ink"><Icon name="plus" size={14} />Tugas</button>}>
            {vw.tasks.length ? (
              <ul className="divide-y divide-[var(--hairline)]">
                {vw.tasks.map((t) => (
                  <li key={t.id}><button onClick={() => editor.openTask(t.id)} className="flex w-full items-center justify-between gap-2 py-2 text-left text-[13px]">
                    <span className={t.status === 'kelar' ? 'text-ink-3 line-through' : ''}>{t.title}</span><OwnerChip pic={t.pic} size="xs" />
                  </button></li>
                ))}
              </ul>
            ) : <p className="text-[13px] text-ink-3">Belum ada tugas untuk vendor ini.</p>}
          </Section>

          <button onClick={() => {
            if (vw.payments.length) { toast('Vendor dengan pembayaran tidak bisa dihapus. Tolak saja.', undefined, 5000, 'warning'); return }
            for (const p of vw.packages) void remove('vendor_packages', p.id)
            for (const c of vw.contacts) void remove('contacts', c.id)
            for (const a of snapshot.attachments.filter((x) => x.entity_type === 'vendors' && x.entity_id === v.id)) {
              void remove('attachments', a.id)
              if (a.path) void source?.dropFile(a.path).catch(() => undefined)
            }
            void remove('vendors', v.id, `Dihapus: ${v.name}`)
            nav('/vendor')
          }} className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[13px] text-critical-ink hover:bg-critical-wash">Hapus vendor</button>
        </div>
      </div>

      {pkgEdit && (
        <PackageEditor pkg={pkgEdit === 'new' ? null : pkgEdit} vendorId={v.id} catKey={vw.cat.key} cats={snapshot.vendor_categories}
          onClose={() => setPkgEdit(null)}
          onSave={(p) => { if (pkgEdit === 'new') void insert('vendor_packages', p as unknown as { id: string }, `Paket ditambah: ${p.name}`); else void update('vendor_packages', p.id, p as unknown as Record<string, unknown>, 'Paket diubah'); setPkgEdit(null) }}
          onDelete={pkgEdit !== 'new' && vw.pickedPackage?.id !== pkgEdit.id ? () => { void remove('vendor_packages', (pkgEdit as VendorPackage).id, 'Paket dihapus'); setPkgEdit(null) } : undefined} />
      )}
      {actions.dialogs}
    </div>
  )
}

/* ---------- small parts ---------- */

function ExclusionRow({ k, state, onChange }: { k: ExclusionKey; state: ExclusionState; onChange: (s: ExclusionState) => void }) {
  const opts: { v: ExclusionState; l: string; on: string }[] = [
    { v: 'termasuk', l: 'Termasuk', on: 'bg-[color-mix(in_srgb,var(--good)_14%,transparent)] text-good-ink font-semibold' },
    { v: 'tidak_termasuk', l: 'Tidak', on: 'bg-critical-wash text-critical-ink font-semibold' },
    { v: 'belum_tahu', l: 'Belum tahu', on: 'bg-warning-wash text-warning-ink font-semibold' },
  ]
  return (
    <li className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-[13px]">{EXCLUSION_LABEL[k]}</span>
      <span className="flex rounded-lg bg-surface-2 p-0.5" role="radiogroup" aria-label={EXCLUSION_LABEL[k]}>
        {opts.map((o) => (
          <button key={o.v} role="radio" aria-checked={state === o.v} onClick={() => onChange(o.v)}
            className={`rounded-md px-2.5 py-1 text-[12px] ${state === o.v ? o.on : 'text-ink-3'}`}>{o.l}</button>
        ))}
      </span>
    </li>
  )
}

function Verdict({ who, mine, value, note, onChange }: { who: 'gazza' | 'puteri'; mine: boolean; value: Review | null; note: string | null; onChange: (r: Review | null, note: string | null) => void }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className="mb-2 flex items-center justify-between gap-2"><OwnerChip pic={who} />{!mine && <span className="whitespace-nowrap text-[11px] text-ink-3">diisi {who === 'gazza' ? 'Gazza' : 'Puteri'}</span>}</div>
      {mine ? (
        <>
          <div className="flex gap-1">
            {(['ya', 'mungkin', 'tidak'] as Review[]).map((r) => (
              <button key={r} onClick={() => onChange(value === r ? null : r, note)} aria-pressed={value === r}
                className={`flex-1 rounded-md py-1.5 text-[13px] capitalize ${value === r ? 'bg-surface font-semibold shadow-[0_0_0_1.5px_var(--accent)]' : 'text-ink-2'}`}>{r}</button>
            ))}
          </div>
          <input defaultValue={note ?? ''} placeholder="Catatan singkat" onBlur={(e) => { const n = e.target.value.trim() || null; if (n !== note) onChange(value, n) }}
            className="mt-2 w-full rounded-md border border-[var(--hairline)] bg-surface px-2.5 py-1.5 text-[13px]" />
        </>
      ) : (
        <p className="text-[14px]"><span className="font-semibold capitalize">{value ?? 'Belum'}</span>{note && <span className="text-ink-2">: {note}</span>}</p>
      )}
    </div>
  )
}

function ContactBlock({ contacts, vendorName, vendorId, onSave, onAdd }: { contacts: Contact[]; vendorName: string; vendorId: string; onSave: (c: Contact, patch: Partial<Contact>) => void; onAdd: (c: Contact) => void }) {
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ name: '', phone: '' })
  return (
    <div className="space-y-2">
      {contacts.map((c) => (
        <div key={c.id} className="grid grid-cols-2 gap-2">
          <input defaultValue={c.name} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== c.name) onSave(c, { name: n }) }} aria-label="Nama kontak" className="rounded-md border border-[var(--hairline)] bg-surface px-2.5 py-1.5 text-[13px]" />
          <input defaultValue={c.phone ?? ''} inputMode="tel" placeholder="Nomor WA" onBlur={(e) => { const n = e.target.value.trim() || null; if (n !== c.phone) onSave(c, { phone: n }) }} aria-label="Nomor kontak" className="rounded-md border border-[var(--hairline)] bg-surface px-2.5 py-1.5 text-[13px] tnum" />
        </div>
      ))}
      {!contacts.length && !adding && <p className="text-[13px] text-ink-3">Belum ada kontak.</p>}
      {adding ? (
        <div className="grid grid-cols-2 gap-2">
          <input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Nama PIC" className="rounded-md border border-[var(--baseline)] bg-surface px-2.5 py-1.5 text-[13px]" />
          <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Nomor WA" inputMode="tel" className="rounded-md border border-[var(--baseline)] bg-surface px-2.5 py-1.5 text-[13px]" />
          <button onClick={() => setAdding(false)} className="rounded-md py-1.5 text-[13px] text-ink-2">Batal</button>
          <button onClick={() => { onAdd({ id: crypto.randomUUID(), name: f.name.trim() || vendorName, organization: vendorName, role_tags: ['vendor'], phone: f.phone.trim() || null, email: null, instagram: null, vendor_id: vendorId, guest_id: null, side: null, is_day_of: false, notes: null }); setAdding(false); setF({ name: '', phone: '' }) }}
            className="rounded-md bg-accent py-1.5 text-[13px] font-semibold text-white">Simpan</button>
        </div>
      ) : <button onClick={() => setAdding(true)} className="flex items-center gap-1 text-[13px] font-semibold text-accent-ink"><Icon name="plus" size={14} />Kontak</button>}
      <p className="text-[11px] text-ink-3">Nomor disimpan di Kontak, satu tempat untuk semua nomor.</p>
    </div>
  )
}

function PackageEditor({ pkg, vendorId, catKey, cats, onClose, onSave, onDelete }: {
  pkg: VendorPackage | null; vendorId: string; catKey: string; cats: { key: string; name: string; sort_order: number }[]
  onClose: () => void; onSave: (p: VendorPackage) => void; onDelete?: () => void
}) {
  const [p, setP] = useState<VendorPackage>(pkg ?? { id: crypto.randomUUID(), vendor_id: vendorId, name: '', price: 0, price_unit: 'flat', pax_included: null, extra_pax_price: null, covers: [catKey], inclusions: null, notes: null, needs_check: false })
  const input = 'mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px] text-ink'
  // Price 0 means free, so it must be chosen on purpose, never left blank by accident.
  const [free, setFree] = useState(pkg?.price === 0)
  return (
    <Sheet open onClose={onClose} title={<p className="text-[16px] font-semibold">{pkg ? 'Paket' : 'Paket baru'}</p>}
      footer={<div className="flex items-center justify-between">
        {onDelete ? <button onClick={onDelete} className="text-[13px] text-critical-ink">Hapus paket</button> : <span />}
        <div className="flex gap-2"><button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2">Batal</button>
          <button disabled={!p.name.trim() || (!p.price && !free)} onClick={() => onSave({ ...p, name: p.name.trim(), price: free ? 0 : p.price })} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Simpan</button></div>
      </div>}>
      <div className="space-y-3">
        <label className="block text-[12px] text-ink-3">Nama paket<input autoFocus value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className={input} /></label>
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-ink-3">Harga
          {!free && <MoneyInput value={p.price} onChange={(n) => setP({ ...p, price: n })} />}
          <label className="flex items-center gap-1.5 text-[13px] text-ink-2"><input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />Gratis</label>
          {free && <span className="text-[12px] text-ink-3">Misalnya bantuan teman. Tetap dihitung sebagai keputusan, Rp0 di budget.</span>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[12px] text-ink-3">Pax termasuk<input inputMode="numeric" value={p.pax_included ?? ''} onChange={(e) => setP({ ...p, pax_included: Number(e.target.value.replace(/\D/g, '')) || null })} className={input} /></label>
          <div className="text-[12px] text-ink-3">Tambahan per pax<div className="mt-1"><MoneyInput value={p.extra_pax_price ?? 0} onChange={(n) => setP({ ...p, extra_pax_price: n || null })} /></div></div>
        </div>
        <div>
          <p className="mb-1.5 text-[12px] text-ink-3">Kategori yang ditutup paket ini (cara satu-satunya untuk bilang "termasuk")</p>
          <div className="flex flex-wrap gap-1.5">
            {[...cats].sort((a, b) => a.sort_order - b.sort_order).map((c) => {
              const on = p.covers.includes(c.key)
              return <button key={c.key} disabled={c.key === catKey} onClick={() => setP({ ...p, covers: on ? p.covers.filter((k) => k !== c.key) : [...p.covers, c.key] })} aria-pressed={on}
                className={`rounded-md px-2 py-1 text-[12px] ${on ? 'bg-accent-wash font-semibold text-accent-ink' : 'bg-surface-2 text-ink-2'} ${c.key === catKey ? 'opacity-70' : ''}`}>{c.name}</button>
            })}
          </div>
        </div>
        <label className="block text-[12px] text-ink-3">Catatan<input value={p.notes ?? ''} onChange={(e) => setP({ ...p, notes: e.target.value || null })} className={input} /></label>
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={!!p.needs_check} onChange={(e) => setP({ ...p, needs_check: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />Harga perlu dikonfirmasi</label>
      </div>
    </Sheet>
  )
}

function Editable({ label, value, onSave, inline, link }: { label: string; value: string | null; onSave: (v: string | null) => void; inline?: boolean; link?: string }) {
  return (
    <div className={inline ? 'flex items-center gap-1.5' : ''}>
      <dt className="text-ink-3">{label}{link && <a href={link} target="_blank" rel="noreferrer" className="ml-1 text-accent-ink">buka</a>}</dt>
      <dd className={inline ? '' : 'mt-0.5'}>
        <input defaultValue={value ?? ''} placeholder="-" onBlur={(e) => { const n = e.target.value.trim() || null; if (n !== value) onSave(n) }}
          className="w-full rounded-md border border-transparent bg-transparent px-1 py-1 text-[13px] hover:border-[var(--hairline)] focus:border-[var(--baseline)]" />
      </dd>
    </div>
  )
}

function TextArea({ value, placeholder, onSave }: { value: string | null; placeholder: string; onSave: (v: string | null) => void }) {
  return <textarea defaultValue={value ?? ''} rows={3} placeholder={placeholder} onBlur={(e) => { const n = e.target.value.trim() || null; if (n !== value) onSave(n) }}
    className="w-full rounded-lg border border-[var(--hairline)] bg-surface px-3 py-2 text-[13px] [field-sizing:content]" />
}

function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <span className="flex items-center" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} role="radio" aria-checked={value === n} aria-label={`${n} bintang`} onClick={() => onChange(value === n ? 0 : n)} className={`px-0.5 text-[16px] ${n <= value ? 'text-[var(--warning)]' : 'text-[var(--hairline)]'}`}>★</button>
      ))}
    </span>
  )
}

function Labels({ labels, onChange }: { labels: string[]; onChange: (l: string[]) => void }) {
  const [v, setV] = useState('')
  return (
    <span className="flex flex-wrap items-center gap-1">
      {labels.map((l) => <button key={l} onClick={() => onChange(labels.filter((x) => x !== l))} className="rounded bg-surface-2 px-1.5 py-0.5 text-[12px] text-ink-2 hover:line-through" title="Hapus label">{l}</button>)}
      <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) { onChange([...labels, v.trim()]); setV('') } }} placeholder="+ label" className="w-20 rounded bg-transparent px-1 text-[12px] outline-none" />
    </span>
  )
}
