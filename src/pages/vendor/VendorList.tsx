import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../../lib/data/store'
import type { VendorStatus } from '../../lib/types'
import { STATUS_LABEL, STATUS_ORDER, vendorViews, type VendorView } from '../../lib/calc/vendors'
import { budgetSummary } from '../../lib/calc/budget'
import { rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/overlays'
import { StatusChip, TierBadge, VendorCard, Verdicts, priceText } from './parts'
import { useVendorActions } from './useVendorActions'
import { Compare } from './Compare'

type View = 'kategori' | 'tabel' | 'pipeline'
const KEY = 'hq.vendor.v1'

export function VendorList() {
  const { snapshot, insert } = useStore()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<View>(() => (localStorage.getItem(KEY) as View | null) ?? 'kategori')
  useEffect(() => localStorage.setItem(KEY, view), [view])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<VendorStatus | 'aktif' | 'semua'>('aktif')
  const [onlyDisagree, setOnlyDisagree] = useState(false)
  const [comparing, setComparing] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [showCompare, setShowCompare] = useState(false)
  const [adding, setAdding] = useState<string | null>(null) // category id, or '' for any
  useEffect(() => { if (params.get('new')) { setAdding(''); setParams({}, { replace: true }) } }, [params, setParams])

  const views = useMemo(() => (snapshot ? vendorViews(snapshot) : []), [snapshot])
  const covered = useMemo(() => (snapshot ? budgetSummary(snapshot).covered : new Map<string, string>()), [snapshot])
  const actions = useVendorActions(views)
  if (!snapshot) return null

  // The pipeline is itself a split by status, so it skips the status filter.
  const searched = views.filter((vw) => {
    if (onlyDisagree && !vw.disagree) return false
    if (q && !`${vw.v.name} ${vw.cat.name} ${vw.v.labels.join(' ')}`.toLowerCase().includes(q.toLowerCase())) return false
    return true
  })
  const shown = searched.filter((vw) => {
    if (status === 'aktif' && vw.v.status === 'ditolak') return false
    if (status !== 'aktif' && status !== 'semua' && vw.v.status !== status) return false
    return true
  })
  const booked = views.filter((v) => v.v.status === 'booked').length
  const togglePick = (vw: VendorView) => setPicked((p) => {
    if (p.includes(vw.v.id)) return p.filter((x) => x !== vw.v.id)
    const sameCat = p.filter((id) => views.find((x) => x.v.id === id)?.cat.id === vw.cat.id)
    return [...sameCat, vw.v.id].slice(-4) // compare only inside one category, max 4
  })
  const open = (vw: VendorView) => nav(`/vendor/${vw.v.id}`)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold">Vendor</h1>
          <p className="text-[13px] text-ink-2">{views.length} vendor · {booked} booked · {views.filter((v) => v.v.status === 'ditolak').length} ditolak</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setComparing((c) => !c); setPicked([]) }} aria-pressed={comparing}
            className={`rounded-lg px-3 py-2 text-[13px] font-semibold ${comparing ? 'bg-accent-wash text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`}>Bandingkan</button>
          <button onClick={() => setAdding('')} className="hidden items-center gap-1.5 rounded-lg bg-accent lg:flex px-3 py-2 text-[13px] font-semibold text-white"><Icon name="plus" size={15} strokeWidth={2.25} />Vendor</button>
        </div>
      </div>

      <div className="card flex flex-wrap items-center gap-2 p-2.5">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari vendor, kategori, label" className="min-w-0 basis-full rounded-lg bg-surface-2 px-3 py-2 text-[14px] outline-none sm:basis-auto sm:flex-1" />
        {view !== 'pipeline' && <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="min-w-0 flex-1 rounded-lg border border-[var(--hairline)] bg-surface px-2 py-2 text-[13px] text-ink-2 sm:flex-none">
          <option value="aktif">Semua kecuali ditolak</option>
          <option value="semua">Semua, termasuk ditolak</option>
          {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>}
        <button onClick={() => setOnlyDisagree((x) => !x)} aria-pressed={onlyDisagree} className={`rounded-lg px-2.5 py-2 text-[13px] ${onlyDisagree ? 'bg-critical-wash font-semibold text-critical-ink' : 'bg-surface-2 text-ink-2'}`}>Beda pendapat</button>
      </div>

      <div role="tablist" className="flex w-fit rounded-xl bg-surface-2 p-1">
        {(['kategori', 'tabel', 'pipeline'] as View[]).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={`rounded-lg px-3 py-1.5 text-[13px] capitalize ${view === v ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{v === 'kategori' ? 'Kategori' : v === 'tabel' ? 'Tabel' : 'Pipeline'}</button>
        ))}
      </div>
      {comparing && <p className="text-[13px] text-ink-2">Pilih 2 sampai 4 vendor dalam satu kategori.</p>}

      {view === 'kategori' && (
        <ByCategory views={shown} all={views} covered={covered} snapshotCats={snapshot.vendor_categories} onOpen={open}
          comparing={comparing} picked={picked} onPick={togglePick} onAdd={(catId) => setAdding(catId)} />
      )}
      {view === 'tabel' && <Table views={shown} onOpen={open} />}
      {view === 'pipeline' && <Pipeline views={searched} onOpen={open} onMove={actions.changeStatus} />}

      {comparing && picked.length >= 2 && (
        <div className="fixed inset-x-3 bottom-[84px] z-30 mx-auto flex max-w-md items-center justify-between rounded-xl bg-[var(--ink-1)] px-4 py-3 text-[14px] text-[var(--surface-1)] shadow-lg lg:bottom-6">
          <span>{picked.length} vendor dipilih</span>
          <button onClick={() => setShowCompare(true)} className="font-semibold text-[var(--accent-track)]">Bandingkan</button>
        </div>
      )}
      {showCompare && <Compare views={views.filter((v) => picked.includes(v.v.id))} onClose={() => setShowCompare(false)} />}
      {adding !== null && (
        <NewVendor defaultCat={adding} onClose={() => setAdding(null)} onCreate={async (v, contact) => {
          await insert('vendors', v, `Vendor ditambah: ${v.name}`)
          if (contact) await insert('contacts', contact)
          setAdding(null)
          nav(`/vendor/${v.id}`)
        }} />
      )}
      {actions.dialogs}
    </div>
  )
}

/* ---------- Kategori ---------- */

function ByCategory({ views, all, covered, snapshotCats, onOpen, comparing, picked, onPick, onAdd }: {
  views: VendorView[]; all: VendorView[]; covered: Map<string, string>; snapshotCats: { id: string; name: string; target_amount: number | null; required: boolean; sort_order: number }[]
  onOpen: (vw: VendorView) => void; comparing: boolean; picked: string[]; onPick: (vw: VendorView) => void; onAdd: (catId: string) => void
}) {
  const cats = [...snapshotCats].sort((a, b) => a.sort_order - b.sort_order)
  const withVendors = cats.filter((c) => views.some((v) => v.cat.id === c.id))
  const empty = cats.filter((c) => c.required && !all.some((v) => v.cat.id === c.id) && !covered.has(c.id))
  return (
    <div className="space-y-5">
      {withVendors.map((c) => {
        const list = views.filter((v) => v.cat.id === c.id).sort((a, b) => STATUS_ORDER.indexOf(b.v.status === 'ditolak' ? 'lead' : b.v.status) - STATUS_ORDER.indexOf(a.v.status === 'ditolak' ? 'lead' : a.v.status) || (a.low ?? 0) - (b.low ?? 0))
        const bookedHere = all.filter((v) => v.cat.id === c.id && v.v.status === 'booked')
        return (
          <section key={c.id}>
            <header className="mb-2 flex flex-wrap items-baseline justify-between gap-2 px-1">
              <h2 className="text-[16px] font-semibold">{c.name}</h2>
              <div className="flex items-center gap-3 text-[12px] text-ink-2">
                {c.target_amount != null && <span>Target {rpShort(c.target_amount)}</span>}
                {bookedHere.length ? <span className="flex items-center gap-1 font-semibold text-good-ink"><Icon name="check" size={13} strokeWidth={2.5} />Booked: {bookedHere.map((b) => b.v.name).join(', ')}</span>
                  : <span>{all.filter((v) => v.cat.id === c.id && v.v.status !== 'ditolak').length} opsi</span>}
                <button onClick={() => onAdd(c.id)} aria-label={`Tambah vendor ${c.name}`} className="grid h-7 w-7 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink"><Icon name="plus" size={15} /></button>
              </div>
            </header>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((vw) => <VendorCard key={vw.v.id} vw={vw} onOpen={() => onOpen(vw)} selectable={comparing} selected={picked.includes(vw.v.id)} onSelect={() => onPick(vw)} />)}
            </div>
          </section>
        )
      })}
      {(covered.size > 0 || empty.length > 0) && (
        <section className="card p-4">
          {covered.size > 0 && (
            <p className="text-[13px] text-ink-2"><span className="font-semibold text-ink">Sudah termasuk paket:</span> {[...covered.entries()].map(([id, by]) => `${cats.find((c) => c.id === id)?.name} (${by})`).join(', ')}</p>
          )}
          {empty.length > 0 && (
            <div className={covered.size ? 'mt-3 border-t border-[var(--hairline)] pt-3' : ''}>
              <p className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-warning-ink"><Icon name="alert" size={14} />Belum ada vendor sama sekali</p>
              <div className="flex flex-wrap gap-1.5">
                {empty.map((c) => (
                  <button key={c.id} onClick={() => onAdd(c.id)} className="flex items-center gap-1 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[13px] text-ink-2 hover:text-ink">
                    <Icon name="plus" size={13} />{c.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

/* ---------- Tabel ---------- */

type SortKey = 'name' | 'cat' | 'status' | 'low' | 'high' | 'unknown'

function Table({ views, onOpen }: { views: VendorView[]; onOpen: (vw: VendorView) => void }) {
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'cat', dir: 1 })
  const val = (vw: VendorView): string | number => ({ name: vw.v.name, cat: vw.cat.sort_order, status: STATUS_ORDER.indexOf(vw.v.status), low: vw.low ?? Infinity, high: vw.high ?? Infinity, unknown: vw.unknown })[sort.k]
  const rows = [...views].sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort.dir)
  const H = ({ k, children, right }: { k: SortKey; children: string; right?: boolean }) => (
    <th className={`whitespace-nowrap px-3 py-2.5 font-medium ${right ? 'text-right' : 'text-left'}`}>
      <button onClick={() => setSort((s) => ({ k, dir: s.k === k ? (-s.dir as 1 | -1) : 1 }))} className="inline-flex items-center gap-1 hover:text-ink">
        {children}{sort.k === k && <span aria-hidden>{sort.dir === 1 ? '↑' : '↓'}</span>}
      </button>
    </th>
  )
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[820px] text-[13px]">
        <thead className="border-b border-[var(--hairline)] text-[12px] text-ink-3">
          <tr><H k="name">Nama</H><H k="cat">Kategori</H><H k="status">Status</H><th className="px-3 text-left font-medium">Tier</th><H k="low" right>Termurah</H><H k="high" right>Termahal</H><th className="px-3 text-left font-medium">Pendapat</th><H k="unknown" right>Belum tahu</H></tr>
        </thead>
        <tbody className="divide-y divide-[var(--hairline)]">
          {rows.map((vw) => (
            <tr key={vw.v.id} onClick={() => onOpen(vw)} className="cursor-pointer hover:bg-surface-2">
              <td className="px-3 py-2.5 font-medium">{vw.v.name}</td>
              <td className="px-3 text-ink-2">{vw.cat.name}</td>
              <td className="px-3"><StatusChip s={vw.v.status} /></td>
              <td className="px-3"><TierBadge tier={vw.tier} /></td>
              <td className="px-3 text-right tnum">{vw.v.status === 'booked' && vw.v.price_final != null ? rpShort(vw.v.price_final) : vw.low != null ? rpShort(vw.low) : '-'}</td>
              <td className="px-3 text-right tnum">{vw.high != null && vw.v.status !== 'booked' ? rpShort(vw.high) : '-'}</td>
              <td className="px-3"><Verdicts vw={vw} /></td>
              <td className={`px-3 text-right tnum ${vw.unknown ? 'text-warning-ink' : 'text-ink-3'}`}>{vw.unknown}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ---------- Pipeline ---------- */

function Pipeline({ views, onOpen, onMove }: { views: VendorView[]; onOpen: (vw: VendorView) => void; onMove: (vw: VendorView, s: VendorStatus) => void }) {
  const [over, setOver] = useState<VendorStatus | null>(null)
  return (
    <div className="-mx-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:px-0">
      <div className="grid min-w-[1150px] grid-cols-6 gap-3">
        {STATUS_ORDER.map((s) => {
          const list = views.filter((v) => v.v.status === s)
          return (
            <div key={s} onDragOver={(e) => { e.preventDefault(); setOver(s) }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { setOver(null); const vw = views.find((v) => v.v.id === e.dataTransfer.getData('text/vendor')); if (vw) onMove(vw, s) }}
              className={`rounded-2xl bg-surface-2 p-2 transition-shadow ${over === s ? 'shadow-[0_0_0_2px_var(--accent)]' : ''}`}>
              <h3 className="flex items-center justify-between px-2 py-1.5 text-[13px] font-semibold">{STATUS_LABEL[s]}<span className="font-normal text-ink-3 tnum">{list.length}</span></h3>
              <ul className="space-y-2">
                {list.map((vw) => (
                  <li key={vw.v.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/vendor', vw.v.id)} className="card cursor-grab p-3 active:cursor-grabbing">
                    <button onClick={() => onOpen(vw)} className="block w-full text-left">
                      <span className="block text-[13px] font-semibold leading-snug">{vw.v.name}</span>
                      <span className="mt-0.5 block text-[11px] text-ink-3">{vw.cat.name} · {priceText(vw)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">Seret kartu antar kolom. Ke Booked membuka alur booking, ke Ditolak meminta alasan. Di HP, ubah status dari halaman vendor.</p>
    </div>
  )
}

/* ---------- New vendor ---------- */

function NewVendor({ defaultCat, onClose, onCreate }: { defaultCat: string; onClose: () => void; onCreate: (v: { id: string } & Record<string, unknown>, contact: ({ id: string } & Record<string, unknown>) | null) => void }) {
  const { snapshot } = useStore()
  const cats = [...snapshot!.vendor_categories].sort((a, b) => a.sort_order - b.sort_order)
  const [f, setF] = useState({ name: '', category_id: defaultCat || cats[0].id, status: 'lead' as VendorStatus, instagram: '', person: '', phone: '' })
  const create = () => {
    const id = crypto.randomUUID()
    const v = {
      id, name: f.name.trim(), category_id: f.category_id, status: f.status, price_low: null, price_high: null, price_final: null,
      instagram: f.instagram.trim() || null, website: null, location: null, capacity: null, rating: null,
      review_gazza: null, review_puteri: null, review_gazza_note: null, review_puteri_note: null, inclusions: null, exclusions: null,
      exclusions_check: { vendor_meals: 'belum_tahu', overtime: 'belum_tahu', transport: 'belum_tahu', parkir: 'belum_tahu', access_fee: 'belum_tahu', corkage: 'belum_tahu', sound_power: 'belum_tahu' },
      terms: null, labels: [], vault_note_path: null, decided_on: null, rejected_reason: null,
    }
    // A contact person or number goes to Kontak, the one home for phone numbers (P13 R13.17).
    const contact = f.person.trim() || f.phone.trim() ? {
      id: crypto.randomUUID(), name: f.person.trim() || f.name.trim(), organization: f.name.trim(), role_tags: ['vendor'], phone: f.phone.trim() || null,
      email: null, instagram: null, vendor_id: id, guest_id: null, side: null, is_day_of: false, notes: null,
    } : null
    onCreate(v, contact)
  }
  const input = 'mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px] text-ink'
  return (
    <Sheet open onClose={onClose} title={<p className="text-[16px] font-semibold">Vendor baru</p>}
      footer={<div className="flex justify-end gap-2"><button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2">Batal</button><button onClick={create} disabled={!f.name.trim()} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Tambah vendor</button></div>}>
      <div className="space-y-3">
        <label className="block text-[12px] text-ink-3">Nama<input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={input} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[12px] text-ink-3">Kategori
            <select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })} className={input}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
          <label className="block text-[12px] text-ink-3">Status
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as VendorStatus })} className={input}>{(['lead', 'dihubungi', 'quoted', 'shortlist'] as VendorStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
          </label>
        </div>
        <label className="block text-[12px] text-ink-3">Instagram<input value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} placeholder="@vendor" className={input} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[12px] text-ink-3">Nama PIC<input value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} className={input} /></label>
          <label className="block text-[12px] text-ink-3">Nomor WA<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" placeholder="08…" className={input} /></label>
        </div>
        <p className="text-[12px] text-ink-3">Paket, harga dan yang tidak termasuk diisi di halaman vendor setelah ini.</p>
      </div>
    </Sheet>
  )
}
