import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStore } from '../../lib/data/store'
import type { CountMode, GuestStage, Likelihood } from '../../lib/types'
import { extraPax, guestCount, venuePackage } from '../../lib/calc/guests'
import { rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { Confirm, Sheet } from '../../components/overlays'
import { useGuestActions } from './actions'
import { Summary } from './Summary'
import { GuestList } from './GuestList'
import { BulkAdd, GuestDrawer, Groups, QuickAdd } from './sheets'
import {
  LIKES, LIKE_LABEL, MODE_LABEL, NO_FILTERS, SIDES, SIDE_LABEL, STAGES, STAGE_LABEL,
  activeFilterCount, applyGuestFilters, groupGuests, guestsCsv, isUnlinked, type GroupBy, type GuestFilters,
} from './model'

const KEY = 'hq.undangan.v1'

export function Undangan() {
  const { snapshot } = useStore()
  const a = useGuestActions()
  const [params, setParams] = useSearchParams()
  const [saved, setSaved] = useState<{ groupBy: GroupBy }>(() => JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? { groupBy: 'grup' })
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(saved)), [saved])
  const [f, setF] = useState<GuestFilters>(NO_FILTERS)
  const [mode, setMode] = useState<CountMode | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [drawer, setDrawer] = useState<string | null>(null)
  const [sheet, setSheet] = useState<'add' | 'bulk' | 'groups' | null>(null)
  const [preset, setPreset] = useState<{ groupId: string | null; n: number } | undefined>()
  const [bulkDelete, setBulkDelete] = useState(false)
  const listTop = useRef<HTMLDivElement>(null)

  // Deep links: /undangan?guest=<id> opens that guest (from a vendor page), ?add=1 from the floating + button.
  useEffect(() => {
    const gid = params.get('guest')
    if (gid) { setDrawer(gid); setParams({}, { replace: true }); return }
    if (!params.get('add')) return
    setParams({}, { replace: true })
    if (window.innerWidth >= 1024) setPreset((p) => ({ groupId: null, n: (p?.n ?? 0) + 1 }))
    else setSheet('add')
  }, [params, setParams])

  const s = snapshot
  const groupMap = useMemo(() => new Map((s?.guest_groups ?? []).map((g) => [g.id, g])), [s])
  const venue = useMemo(() => (s ? venuePackage(s) : null), [s])

  // When the budget's headcount crosses the package, say what it costs (P12 §12).
  const budgetCount = s ? guestCount(s.guests, s.settings.guest_count_mode, s.settings.attendance_weights) : 0
  const prevOver = useRef<number | null>(null)
  const { toast } = useStore()
  useEffect(() => {
    if (!venue) return
    const ex = extraPax(budgetCount, venue.pax, venue.extraPrice)
    // Only on the crossing; while already over, the summary shows the running cost.
    if (prevOver.current === 0 && ex.over > 0) toast(`${budgetCount} orang: lewat paket ${venue.pax} pax, +${rpShort(ex.cost)} di budget`, undefined, 6000)
    prevOver.current = ex.over
  }, [budgetCount, venue, toast])

  if (!s || !venue) return null
  const viewMode = mode ?? s.settings.guest_count_mode
  const shown = applyGuestFilters(s.guests, f, groupMap)
  const grouped = groupGuests(shown, saved.groupBy, s.guest_groups)
  const nFilters = activeFilterCount(f) + (f.q ? 1 : 0)
  const unlinked = s.guests.filter((g) => isUnlinked(g, groupMap)).length
  const children = s.guests.filter((g) => g.is_child).length
  const sel = [...selected]
  const setFilter = (p: Partial<GuestFilters>) => { setF({ ...NO_FILTERS, ...p }); listTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const onSelect = (ids: string[], on: boolean) => setSelected((x) => { const n = new Set(x); for (const id of ids) on ? n.add(id) : n.delete(id); return n })
  const endSelect = () => { setSelecting(false); setSelected(new Set()) }

  function exportCsv() {
    const blob = new Blob([guestsCsv(s!.guests, s!.guest_groups)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const el = Object.assign(document.createElement('a'), { href: url, download: `Daftar tamu ${a.today}.csv` })
    el.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  function printList() {
    const w = window.open('', '_blank')
    if (!w) { toast('Izinkan pop-up untuk mencetak', undefined, 5000, 'warning'); return }
    w.opener = null
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
    const byId = new Map(s!.guests.map((g) => [g.id, g.name]))
    const body = groupGuests(shown, saved.groupBy, s!.guest_groups).map((grp) => `
      <h2>${esc(grp.title)} <small>${grp.guests.length} orang</small></h2>
      <table><tr><th>Nama</th><th>Sisi</th><th>Kemungkinan</th><th>Tahap</th><th>Catatan</th></tr>
      ${grp.guests.map((g) => `<tr><td>${esc(g.name)}${g.partner_of ? ` <small>(pasangan ${esc(byId.get(g.partner_of) ?? '')})</small>` : ''}${g.is_child ? ' <small>anak</small>' : ''}</td><td>${SIDE_LABEL[g.side]}</td><td>${LIKE_LABEL[g.likelihood]}</td><td>${STAGE_LABEL[g.stage]}</td><td>${esc(g.notes ?? '')}</td></tr>`).join('')}</table>`).join('')
    w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Daftar tamu</title><style>
      body{font:12px/1.4 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 6px}small{color:#666;font-weight:normal}
      table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #ddd}th{font-size:11px;color:#555}
      @media print{h2{break-after:avoid}tr{break-inside:avoid}}</style></head><body>
      <h1>Daftar tamu</h1><p>${shown.length} orang${nFilters ? ' (difilter)' : ''} · ${MODE_LABEL[viewMode]}: ${guestCount(shown, viewMode, s!.settings.attendance_weights)} · dicetak ${a.today}</p>${body}
      <script>window.onload=()=>window.print()<\/script></body></html>`)
    w.document.close()
  }

  return (
    <div className="space-y-3 pb-20 lg:pb-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold">Undangan</h1>
          <p className="text-[13px] text-ink-2">{s.guests.length} tamu · {s.guest_groups.length} grup{children ? ` · ${children} anak` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <HeadButton icon="layers" onClick={() => setSheet('groups')}>Grup</HeadButton>
          <HeadButton icon="file" onClick={exportCsv}>CSV</HeadButton>
          <HeadButton icon="file" onClick={printList} className="hidden sm:flex">Cetak</HeadButton>
          <HeadButton icon="plus" onClick={() => setSheet('bulk')}>Tempel daftar</HeadButton>
          <button onClick={() => { if (window.innerWidth >= 1024) setPreset((p) => ({ groupId: null, n: (p?.n ?? 0) + 1 })); else setSheet('add') }}
            className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-[13px] font-semibold text-white lg:hidden"><Icon name="plus" size={15} strokeWidth={2.25} />Tamu</button>
        </div>
      </div>

      {s.guests.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-[15px]">Belum ada tamu. Tempel daftar nama untuk mulai.</p>
          <button onClick={() => setSheet('bulk')} className="mt-3 rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white">Tempel daftar</button>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0 lg:sticky lg:top-[72px]">
            <Summary guests={s.guests} groups={s.guest_groups} settings={s.settings} venue={venue} mode={viewMode} setMode={setMode} onFilter={setFilter} today={a.today} lockDate={a.lockDate} />
          </div>

          <div className="min-w-0 space-y-3" ref={listTop}>
            <div className="card hidden p-3 lg:block"><QuickAdd a={a} guests={s.guests} groups={s.guest_groups} preset={preset} layout="row" /></div>

            <div className="card space-y-2 p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Cari nama, grup, catatan" aria-label="Cari tamu"
                  className="min-w-0 basis-full rounded-lg bg-surface-2 px-3 py-2 text-[14px] outline-none sm:basis-auto sm:flex-1" />
                <select value={saved.groupBy} onChange={(e) => setSaved({ groupBy: e.target.value as GroupBy })} aria-label="Kelompokkan"
                  className="rounded-lg border border-[var(--hairline)] bg-surface px-2 py-2 text-[13px] text-ink-2">
                  <option value="grup">Per grup</option><option value="sisi">Per sisi</option><option value="az">A sampai Z</option>
                </select>
                <button onClick={() => (selecting ? endSelect() : setSelecting(true))} aria-pressed={selecting}
                  className={`rounded-lg px-3 py-2 text-[13px] ${selecting ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`}>Pilih</button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                <Chip on={f.side === 'all'} onClick={() => setF({ ...f, side: 'all' })}>Semua sisi</Chip>
                {SIDES.map((sd) => <Chip key={sd} on={f.side === sd} onClick={() => setF({ ...f, side: f.side === sd ? 'all' : sd })}>{SIDE_LABEL[sd]}</Chip>)}
                <span className="mx-0.5 h-4 w-px bg-[var(--hairline)]" />
                <MiniSelect value={f.likelihood} onChange={(v) => setF({ ...f, likelihood: v as Likelihood | 'all' })} options={[['all', 'Semua kemungkinan'], ...LIKES.map((l) => [l, LIKE_LABEL[l]] as [string, string])]} />
                <MiniSelect value={f.stage} onChange={(v) => setF({ ...f, stage: v as GuestStage | 'all' })} options={[['all', 'Semua tahap'], ...STAGES.map((st) => [st, STAGE_LABEL[st]] as [string, string])]} />
                <MiniSelect value={f.group} onChange={(v) => setF({ ...f, group: v })} options={[['all', 'Semua grup'], ...[...s.guest_groups].sort((x, y) => x.sort_order - y.sort_order).map((g) => [g.id, g.name] as [string, string]), ['none', 'Tanpa grup']]} />
                {children > 0 && <Chip on={f.onlyChild} onClick={() => setF({ ...f, onlyChild: !f.onlyChild })}>Anak</Chip>}
                {unlinked > 0 && <Chip on={f.onlyUnlinked} warn onClick={() => setF({ ...f, onlyUnlinked: !f.onlyUnlinked })}>Hubungkan pasangan · {unlinked}</Chip>}
                {nFilters > 0 && <button onClick={() => setF(NO_FILTERS)} className="ml-auto px-1 text-ink-3 hover:text-ink">Hapus filter</button>}
              </div>
              {nFilters > 0 && (
                <p className="px-1 text-[12px] text-ink-2">
                  {shown.length} dari {s.guests.length} orang · {MODE_LABEL[viewMode]}: <span className="font-semibold text-ink tnum">{guestCount(shown, viewMode, s.settings.attendance_weights)}</span>
                </p>
              )}
            </div>

            <GuestList list={grouped} groupBy={saved.groupBy} groups={groupMap} all={s.guests} a={a} selecting={selecting} selected={selected} onSelect={onSelect}
              onOpen={(g) => setDrawer(g.id)} onAddTo={(groupId) => { if (window.innerWidth >= 1024) setPreset((p) => ({ groupId, n: (p?.n ?? 0) + 1 })); else { setPreset((p) => ({ groupId, n: (p?.n ?? 0) + 1 })); setSheet('add') } }} />
          </div>
        </div>
      )}

      {/* Selection bar (P12 R12.8) */}
      {selecting && (
        <div className="fixed inset-x-3 bottom-[84px] z-30 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-xl bg-[var(--ink-1)] px-3 py-2.5 text-[13px] text-[var(--surface-1)] shadow-lg lg:bottom-6">
          <span className="font-semibold tnum">{sel.length} dipilih</span>
          <BarSelect disabled={!sel.length} label="Tahap" options={STAGES.map((st) => [st, STAGE_LABEL[st]])} onPick={(v) => { a.bulk(sel, { stage: v as GuestStage }, `${sel.length} tamu: ${STAGE_LABEL[v as GuestStage]}`); endSelect() }} />
          <BarSelect disabled={!sel.length} label="Kemungkinan" options={LIKES.map((l) => [l, LIKE_LABEL[l]])} onPick={(v) => { a.bulk(sel, { likelihood: v as Likelihood }, `${sel.length} tamu: ${LIKE_LABEL[v as Likelihood]}`); endSelect() }} />
          <BarSelect disabled={!sel.length} label="Grup" options={[...s.guest_groups].sort((x, y) => x.sort_order - y.sort_order).map((g) => [g.id, g.name])} onPick={(v) => { a.bulk(sel, { group_id: v }, `${sel.length} tamu pindah ke ${groupMap.get(v)?.name}`); endSelect() }} />
          <button disabled={!sel.length} onClick={() => setBulkDelete(true)} className="rounded-md px-2 py-1 text-[#ff9b9b] disabled:opacity-40">Hapus</button>
          <button onClick={endSelect} className="ml-auto rounded-md px-2 py-1 font-semibold">Selesai</button>
        </div>
      )}

      {drawer && <GuestDrawer id={drawer} a={a} onClose={() => setDrawer(null)} />}
      {sheet === 'add' && (
        <Sheet open onClose={() => setSheet(null)} title={<p className="text-[16px] font-semibold">Tambah tamu</p>}>
          <QuickAdd a={a} guests={s.guests} groups={s.guest_groups} preset={preset} layout="stack" />
        </Sheet>
      )}
      {sheet === 'bulk' && <BulkAdd a={a} guests={s.guests} groups={s.guest_groups} onClose={() => setSheet(null)} />}
      {sheet === 'groups' && <Groups onClose={() => setSheet(null)} />}
      <Confirm open={bulkDelete} title={`Hapus ${sel.length} tamu?`} body="Pasangan yang tidak ikut dipilih tetap di daftar. Bisa di-undo 10 detik." yes="Hapus" no="Batal"
        onNo={() => setBulkDelete(false)} onYes={() => { setBulkDelete(false); a.removeGuests(sel, false); endSelect() }} />
      {a.dialog}
    </div>
  )
}

function HeadButton({ icon, onClick, children, className = '' }: { icon: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return <button onClick={onClick} className={`flex items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink-2 hover:text-ink ${className}`}><Icon name={icon} size={15} />{children}</button>
}

function Chip({ on, onClick, children, warn }: { on: boolean; onClick: () => void; children: React.ReactNode; warn?: boolean }) {
  return (
    <button onClick={onClick} aria-pressed={on}
      className={`rounded-md px-2 py-1 ${on ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1px_var(--accent)]' : warn ? 'bg-warning-wash text-warning-ink' : 'bg-surface-2 text-ink-2'}`}>{children}</button>
  )
}

function MiniSelect({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`max-w-[150px] rounded-md border px-1.5 py-1 ${value !== 'all' ? 'border-accent bg-accent-wash font-semibold text-accent-ink' : 'border-[var(--hairline)] bg-surface text-ink-2'}`}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
}

function BarSelect({ label, options, onPick, disabled }: { label: string; options: [string, string][]; onPick: (v: string) => void; disabled?: boolean }) {
  return (
    <select value="" disabled={disabled} onChange={(e) => e.target.value && onPick(e.target.value)} aria-label={`Ubah ${label}`}
      className="rounded-md bg-white/10 px-1.5 py-1 text-[13px] text-[var(--surface-1)] disabled:opacity-40 [&>option]:text-black">
      <option value="">{label}…</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
}

