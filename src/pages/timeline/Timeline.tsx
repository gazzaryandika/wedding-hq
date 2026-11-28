import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStore } from '../../lib/data/store'
import type { Milestone } from '../../lib/types'
import { dayDate, milestoneDate, weddingDay } from '../../lib/calc/dates'
import { progress } from '../../lib/calc/tasks'
import { pct } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { Meter, OwnerChip } from '../../components/ui'
import { ContextMenu, Confirm, Sheet, type MenuItem } from '../../components/overlays'
import { SiapaFilter } from '../beranda/widgets'
import { applyFilters, applyPayFilters, buildItems, DEFAULT_FILTERS, whoCounts, workload, type Filters, type Item } from './model'
import { paymentViews, type PaymentView } from '../../lib/calc/payments'
import { PaymentEditor } from '../vendor/Payments'
import { useTaskActions } from './actions'
import { BoardView, ListView, PersonView, type GroupBy } from './views'
import { Gantt, type GanttGroup, type GanttScale } from './Gantt'
import { Triage, triageCount } from './Triage'

type View = 'daftar' | 'orang' | 'papan' | 'gantt'
const KEY = 'hq.timeline.v1'
const VIEWS: { key: View; label: string }[] = [{ key: 'daftar', label: 'Daftar' }, { key: 'orang', label: 'Per orang' }, { key: 'papan', label: 'Papan' }, { key: 'gantt', label: 'Gantt' }]

interface Saved { view: View; filters: Filters; groupBy: GroupBy; ganttGroup: GanttGroup; scale: GanttScale }

export function Timeline() {
  const { snapshot, viewer, viewerId, update, insert } = useStore()
  const a = useTaskActions()
  const [params, setParams] = useSearchParams()
  const [saved, setSaved] = useState<Saved>(() => {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    const isLaptop = window.innerWidth >= 1024
    return s ?? { view: isLaptop ? 'gantt' : 'daftar', filters: DEFAULT_FILTERS, groupBy: 'workstream', ganttGroup: 'workstream', scale: 'minggu' }
  })
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(saved)), [saved])
  const set = (p: Partial<Saved>) => setSaved((s) => ({ ...s, ...p }))
  const setF = (p: Partial<Filters>) => setSaved((s) => ({ ...s, filters: { ...s.filters, ...p } }))

  // Deep link from Beranda: /timeline?view=orang
  useEffect(() => {
    const v = params.get('view') as View | null
    if (v && VIEWS.some((x) => x.key === v)) { set({ view: v }); setParams({}, { replace: true }) }
    if (params.get('triage')) { setTriage(true); setParams({}, { replace: true }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[]; title: string } | null>(null)
  const [triage, setTriage] = useState(false)
  const [moreFilters, setMoreFilters] = useState(false)
  const [msEdit, setMsEdit] = useState<Milestone | 'new' | null>(null)
  const [msMove, setMsMove] = useState<{ m: Milestone; date: string; followers: number } | null>(null)
  const [payEdit, setPayEdit] = useState<PaymentView | null>(null)

  const tz = snapshot?.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const model = useMemo(() => (snapshot ? buildItems(snapshot, tz) : null), [snapshot, tz])
  const allPays = useMemo(() => (snapshot && model ? paymentViews(snapshot, model.today) : []), [snapshot, model])
  if (!snapshot || !model || !viewer) return null

  const { items, today } = model
  const f = saved.filters
  const shown = applyFilters(items, f)
  const pays = applyPayFilters(allPays, f)
  const movePay = (pv: PaymentView, date: string) => void update('vendor_payments', pv.p.id, { due_date: date }, `${pv.title}: ${dayDate(date)}`)
  const counts = whoCounts(items, f.shared)
  const pr = progress(items.map((i) => i.task))
  const openMenu = (i: Item, x: number, y: number) => setMenu({ x, y, items: a.menu(i.task, i.eff), title: i.task.title })
  const toFix = triageCount(items, today, viewer)
  const activeExtra = [f.workstream !== 'all', f.status !== 'all', f.milestone !== 'all', f.onlyOverdue, f.onlyUndated, f.payments === false].filter(Boolean).length

  const moveMilestone = (m: Milestone, date: string) => {
    const followers = snapshot.tasks.filter((t) => t.milestone_id === m.id && t.deadline_follows_milestone).length
    setMsMove({ m, date, followers })
  }

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold">Timeline</h1>
          <p className="text-[13px] text-ink-2 tnum">{pr.done} / {pr.total} kelar · {pct(pr.pct)}</p>
        </div>
        <div className="flex items-center gap-2">
          {toFix > 0 && (
            <button onClick={() => setTriage(true)} className="flex items-center gap-1.5 rounded-lg bg-warning-wash px-3 py-2 text-[13px] font-semibold text-warning-ink">
              <Icon name="check" size={15} />Rapikan <span className="tnum">{toFix}</span>
            </button>
          )}
          <button onClick={() => a.editor.newTask()} className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-[13px] font-semibold text-white">
            <Icon name="plus" size={15} strokeWidth={2.25} />Tugas
          </button>
        </div>
      </div>

      {/* Workload cards: each of you sees the other's load (P11 §6.2). Tap to filter. */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {(['gazza', 'puteri', 'berdua'] as const).map((p) => {
          const w = workload(items, p)
          const on = f.who === p
          return (
            <button key={p} onClick={() => setF({ who: on ? 'semua' : p })} aria-pressed={on}
              className={`card p-2.5 text-left sm:p-4 ${on ? 'shadow-[0_0_0_2px_var(--accent)]' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <OwnerChip pic={p} size="xs" />{p === viewer && <span className="hidden text-[11px] text-ink-3 sm:inline">kamu</span>}
              </div>
              <p className="mt-1 text-[12px] text-ink-2 sm:mt-1.5 sm:text-[13px]"><span className="text-[18px] font-semibold text-ink sm:text-[20px]">{w.open}</span> <span className="hidden sm:inline">terbuka</span></p>
              <p className="text-[11px] text-ink-3 sm:mt-0.5 sm:text-[12px]">{w.week} minggu ini{w.overdue ? <> · <span className="text-critical-ink">{w.overdue} telat</span></> : null}</p>
              <div className="mt-2"><Meter value={w.pct} height={4} label={`${p}: ${pct(w.pct)} kelar`} /></div>
            </button>
          )
        })}
      </div>

      {/* Filters */}
      <div className="card space-y-2.5 p-2.5 sm:p-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="min-w-0 lg:w-[420px]"><SiapaFilter who={f.who} viewer={viewer} onChange={(w) => setF({ who: w })} counts={counts} countsFrom="sm" /></div>
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {(f.who === 'gazza' || f.who === 'puteri') && (
              <label className="flex items-center gap-1.5 text-[12px] text-ink-2">
                <input type="checkbox" checked={f.shared} onChange={(e) => setF({ shared: e.target.checked })} className="accent-[var(--accent)]" />termasuk tugas berdua
              </label>
            )}
            <button onClick={() => setMoreFilters((x) => !x)} className={`ml-auto flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] ${activeExtra ? 'bg-accent-wash font-semibold text-accent-ink' : 'bg-surface-2 text-ink-2'}`}>
              Filter{activeExtra ? ` · ${activeExtra}` : ''}<Icon name="chevron" size={13} className={moreFilters ? 'rotate-90' : ''} />
            </button>
          </div>
        </div>
        {moreFilters && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--hairline)] pt-2.5 text-[12px]">
            <Select value={f.workstream} onChange={(v) => setF({ workstream: v })} options={[['all', 'Semua workstream'], ...snapshot.workstreams.map((w) => [w.id, w.name] as [string, string])]} />
            <Select value={f.status} onChange={(v) => setF({ status: v as Filters['status'] })} options={[['all', 'Semua status'], ['open', 'Belum kelar'], ['belum', 'Belum'], ['jalan', 'Jalan'], ['nunggu', 'Nunggu'], ['kelar', 'Kelar'], ['batal', 'Batal']]} />
            <Select value={f.milestone} onChange={(v) => setF({ milestone: v })} options={[['all', 'Semua milestone'], ...snapshot.milestones.map((m) => [m.id, m.title] as [string, string])]} />
            <Toggle on={f.onlyOverdue} onChange={(v) => setF({ onlyOverdue: v })} label="Terlambat" />
            <Toggle on={f.onlyUndated} onChange={(v) => setF({ onlyUndated: v })} label="Tanpa tanggal" />
            <Toggle on={f.payments !== false} onChange={(v) => setF({ payments: v })} label="Pembayaran" />
            {activeExtra > 0 && <button onClick={() => setF({ workstream: 'all', status: 'all', milestone: 'all', onlyOverdue: false, onlyUndated: false, payments: true })} className="text-ink-3 hover:text-ink">Hapus filter</button>}
          </div>
        )}
      </div>

      {/* View switch + view options */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" className="flex rounded-xl bg-surface-2 p-1">
          {VIEWS.map((v) => (
            <button key={v.key} role="tab" aria-selected={saved.view === v.key} onClick={() => set({ view: v.key })}
              className={`rounded-lg px-3 py-1.5 text-[13px] ${saved.view === v.key ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{v.label}</button>
          ))}
        </div>
        {saved.view === 'daftar' && (
          <Select value={saved.groupBy} onChange={(v) => set({ groupBy: v as GroupBy })} options={[['workstream', 'Per workstream'], ['owner', 'Per orang'], ['status', 'Per status'], ['month', 'Per bulan']]} />
        )}
        {saved.view === 'gantt' && (
          <div className="flex flex-wrap items-center gap-2">
            <Seg value={saved.ganttGroup} onChange={(v) => set({ ganttGroup: v as GanttGroup })} options={[['workstream', 'Workstream'], ['owner', 'Orang']]} />
            <Seg value={saved.scale} onChange={(v) => set({ scale: v as GanttScale })} options={[['minggu', 'Minggu'], ['bulan', 'Bulan']]} />
            <button onClick={() => setMsEdit('new')} className="flex items-center gap-1 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[12px] text-ink-2 hover:text-ink"><Icon name="flag" size={13} />Milestone</button>
          </div>
        )}
      </div>

      {saved.view === 'daftar' && <ListView items={shown} pays={pays} groupBy={saved.groupBy} a={a} openMenu={openMenu} onOpenPay={setPayEdit} />}
      {saved.view === 'orang' && <PersonView items={shown} pays={pays} viewer={viewer} a={a} openMenu={openMenu} onOpenPay={setPayEdit} />}
      {saved.view === 'papan' && <BoardView items={shown} a={a} openMenu={openMenu} viewerId={viewerId} />}
      {saved.view === 'gantt' && (
        <Gantt items={shown} pays={pays} today={today} settings={snapshot.settings} milestones={snapshot.milestones} group={saved.ganttGroup} scale={saved.scale}
          a={a} openMenu={openMenu} onMoveMilestone={moveMilestone} onEditMilestone={(m) => setMsEdit(m)} onOpenPay={setPayEdit} onMovePay={movePay} />
      )}

      {payEdit && <PaymentEditor payment={snapshot.vendor_payments.find((p) => p.id === payEdit.p.id) ?? payEdit.p} vendorId={payEdit.vendor.id} onClose={() => setPayEdit(null)} />}
      <ContextMenu at={menu} items={menu?.items ?? []} title={menu?.title} onClose={() => setMenu(null)} />
      {a.deadlinePrompt}
      {triage && <Triage items={items} today={today} viewer={viewer} wedding={weddingDay(snapshot.settings).date} onClose={() => setTriage(false)} />}

      <Confirm open={!!msMove} title={`Pindah ${msMove?.m.title} ke ${msMove ? dayDate(msMove.date) : ''}?`}
        body={msMove?.followers ? `${msMove.followers} tugas ikut milestone ini. Geser deadline-nya juga?` : undefined}
        yes={msMove?.followers ? 'Ya, geser semua' : 'Pindah'} no={msMove?.followers ? 'Hanya milestone' : 'Batal'}
        onYes={() => { if (msMove) void update('milestones', msMove.m.id, { date: msMove.date }, `${msMove.m.title}: ${dayDate(msMove.date)}`); setMsMove(null) }}
        onNo={() => {
          if (msMove && msMove.followers) {
            const old = milestoneDate(msMove.m, snapshot.settings)
            for (const t of snapshot.tasks.filter((x) => x.milestone_id === msMove.m.id && x.deadline_follows_milestone)) {
              void a.updateTask(t.id, { deadline: old, deadline_follows_milestone: false })
            }
            void update('milestones', msMove.m.id, { date: msMove.date }, `${msMove.m.title}: ${dayDate(msMove.date)}`)
          }
          setMsMove(null)
        }} />
      {msEdit && <MilestoneEditor m={msEdit === 'new' ? null : msEdit} onClose={() => setMsEdit(null)}
        onSave={(m) => {
          if (msEdit === 'new') void insert('milestones', m as unknown as { id: string }, `Milestone ditambah: ${m.title}`)
          else if (msEdit.date !== m.date && snapshot.tasks.some((t) => t.milestone_id === m.id && t.deadline_follows_milestone)) moveMilestone(msEdit, m.date!)
          else void update('milestones', m.id, { title: m.title, date: m.date }, `Milestone diubah`)
          if (msEdit !== 'new' && msEdit.title !== m.title) void update('milestones', m.id, { title: m.title })
          setMsEdit(null)
        }} settings={snapshot.settings} />}
    </div>
  )
}

function MilestoneEditor({ m, onClose, onSave, settings }: { m: Milestone | null; onClose: () => void; onSave: (m: Milestone) => void; settings: Parameters<typeof milestoneDate>[1] }) {
  const [title, setTitle] = useState(m?.title ?? '')
  const [date, setDate] = useState(m ? milestoneDate(m, settings) ?? '' : '')
  const system = !!m?.is_system
  return (
    <Sheet open onClose={onClose} title={<p className="text-[16px] font-semibold">{m ? 'Milestone' : 'Milestone baru'}</p>}
      footer={!system && (
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2">Batal</button>
          <button disabled={!title.trim() || !date} onClick={() => onSave({ ...(m ?? { id: crypto.randomUUID(), kind: 'keluarga', date_rule: null, description: null, done_at: null, is_system: false, remind_tasks: true }), title: title.trim(), date } as Milestone)}
            className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Simpan</button>
        </div>
      )}>
      {system ? (
        <p className="text-[14px] text-ink-2"><span className="font-semibold text-ink">{m!.title}</span> dibuat otomatis dari tanggal pernikahan{m!.date_rule && m!.date_rule !== 'H-0' ? ` (${m!.date_rule})` : ''}: {date ? dayDate(date) : '-'}. Ubah tanggal pernikahan di Pengaturan.</p>
      ) : (
        <div className="space-y-3">
          <label className="block text-[12px] text-ink-3">Nama
            <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px] text-ink" />
          </label>
          <label className="block text-[12px] text-ink-3">Tanggal
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px] text-ink" />
          </label>
        </div>
      )}
    </Sheet>
  )
}

function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded-lg border border-[var(--hairline)] bg-surface px-2 py-1.5 text-[12px] text-ink-2">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
}

function Seg({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="flex rounded-lg bg-surface-2 p-0.5 text-[12px]">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} aria-pressed={value === v} className={`rounded-md px-2.5 py-1 ${value === v ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{l}</button>
      ))}
    </div>
  )
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button onClick={() => onChange(!on)} aria-pressed={on} className={`rounded-lg px-2.5 py-1.5 ${on ? 'bg-accent-wash font-semibold text-accent-ink' : 'bg-surface-2 text-ink-2'}`}>{label}</button>
  )
}
