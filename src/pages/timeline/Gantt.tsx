import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Milestone, Pic, Settings, Task } from '../../lib/types'
import { addDays, addMonths, dayDate, diffDays, firstOfMonth, milestoneDate } from '../../lib/calc/dates'
import { daysInMonth, monthLabel, weekOf, weeksOfMonth } from '../../lib/calc/weeks'
import { isOpen } from '../../lib/calc/tasks'
import { Icon } from '../../components/Icon'
import { OwnerChip } from '../../components/ui'
import { byDeadline, type Item } from './model'
import { Flags, periodLabel, useMenuGesture } from './parts'
import type { useTaskActions } from './actions'
import type { PaymentView } from '../../lib/calc/payments'
import { rpShort } from '../../lib/format'
import { payState } from '../vendor/Payments'

type Actions = ReturnType<typeof useTaskActions>
export type GanttGroup = 'workstream' | 'owner'
export type GanttScale = 'minggu' | 'bulan'

const ROW = 40
const OWNER_ORDER: Pic[] = ['gazza', 'berdua', 'puteri', 'lainnya']
const fill = (p: Pic) => (p === 'lainnya' ? 'var(--ink-3)' : `var(--${p})`)

type Drag = { id: string; mode: 'move' | 'start' | 'end' | 'flag' | 'create'; x0: number; delta: number; wsId?: string; anchor?: string; moved: boolean }

interface Row { kind: 'group' | 'task' | 'empty'; key: string; label: React.ReactNode; item?: Item; wsId?: string; span?: { from: string; to: string } | null; createWs?: string }

export function Gantt({ items, pays, today, settings, milestones, group, scale, a, openMenu, onMoveMilestone, onEditMilestone, onOpenPay, onMovePay }: {
  items: Item[]; pays: PaymentView[]; today: string; settings: Settings; milestones: Milestone[]; group: GanttGroup; scale: GanttScale; a: Actions
  openMenu: (i: Item, x: number, y: number) => void
  onMoveMilestone: (m: Milestone, date: string) => void
  onEditMilestone: (m: Milestone) => void
  onOpenPay: (pv: PaymentView) => void
  onMovePay: (pv: PaymentView, date: string) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(() => window.innerWidth < 640)
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 640)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  const dayW = scale === 'bulan' ? 4 : narrow ? 12 : 20
  const leftW = narrow ? 132 : 260

  // Range: a month before today (or the earliest bar) to the end of the wedding month.
  const wedding = settings.wedding_date ?? settings.target_month
  const earliestTask = items.reduce((m, i) => (i.task.start_date && i.task.start_date < m ? i.task.start_date : m), addMonths(firstOfMonth(today), -1))
  const earliest = pays.reduce((m, pv) => (!pv.paid && pv.p.due_date && pv.p.due_date < m ? pv.p.due_date : m), earliestTask)
  const from = firstOfMonth(earliest)
  const lastMonth = firstOfMonth(wedding)
  const to = addDays(addMonths(lastMonth, 1), -1)
  const totalDays = diffDays(to, from) + 1
  const totalW = totalDays * dayW
  const x = (d: string) => diffDays(d, from) * dayW
  const dateAt = (px: number) => addDays(from, Math.max(0, Math.min(totalDays - 1, Math.floor(px / dayW))))

  const months = useMemo(() => {
    const out: string[] = []
    for (let m = from; m <= lastMonth; m = addMonths(m, 1)) out.push(m)
    return out
  }, [from, lastMonth])

  // Paid payments from before the chart's range are history; the Gantt is for what is coming.
  const gPays = pays.filter((pv) => !pv.paid || (pv.p.paid_at ?? pv.p.due_date ?? '') >= from)

  const msResolved = milestones.map((m) => ({ m, d: milestoneDate(m, settings) })).filter((x): x is { m: Milestone; d: string } => !!x.d && x.d >= from && x.d <= to)

  // Rows
  const rows: Row[] = useMemo(() => {
    const out: Row[] = []
    const dated = items.filter((i) => !i.undated)
    const undated = items.filter((i) => i.undated)
    const spanOf = (list: Item[]) => {
      const open = list.filter((i) => isOpen(i.task))
      const pts = open.flatMap((i) => [i.task.start_date, i.task.end_date, i.eff].filter(Boolean) as string[])
      return pts.length ? { from: pts.reduce((a, b) => (a < b ? a : b)), to: pts.reduce((a, b) => (a > b ? a : b)) } : null
    }
    const sortTasks = (l: Item[]) => [...l].sort((p, q) => (p.task.start_date ?? p.eff ?? '').localeCompare(q.task.start_date ?? q.eff ?? '') || byDeadline(p, q))
    if (group === 'workstream') {
      const byWs = new Map<string, Item[]>()
      for (const i of dated) byWs.set(i.ws.id, [...(byWs.get(i.ws.id) ?? []), i])
      const wsList = [...new Map(items.map((i) => [i.ws.id, i.ws])).values()].sort((p, q) => p.priority - q.priority || p.sort_order - q.sort_order)
      for (const ws of wsList) {
        const list = byWs.get(ws.id) ?? []
        out.push({ kind: 'group', key: `g-${ws.id}`, label: <span className="flex min-w-0 items-center gap-2"><span className="truncate">{ws.name}</span><OwnerChip pic={ws.pic} size="xs" /></span>, span: spanOf(list), createWs: ws.id })
        for (const i of sortTasks(list)) out.push({ kind: 'task', key: i.task.id, label: i.task.title, item: i, wsId: ws.id })
      }
    } else {
      for (const p of OWNER_ORDER) {
        const list = dated.filter((i) => i.task.pic === p)
        if (!list.length) continue
        out.push({ kind: 'group', key: `o-${p}`, label: <OwnerChip pic={p} />, span: spanOf(list) })
        for (const i of [...list].sort((q, r) => q.ws.sort_order - r.ws.sort_order || (q.task.start_date ?? '').localeCompare(r.task.start_date ?? ''))) {
          out.push({ kind: 'task', key: i.task.id, label: i.task.title, item: i, wsId: i.ws.id })
        }
      }
    }
    if (undated.length) {
      out.push({ kind: 'group', key: 'g-undated', label: <span>Tanpa tanggal <span className="font-normal text-ink-3">· {undated.length}</span></span>, span: null })
      for (const i of [...undated].sort(byDeadline)) out.push({ kind: 'empty', key: i.task.id, label: i.task.title, item: i, wsId: i.ws.id })
    }
    return out
  }, [items, group])

  // Open scrolled to today.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = Math.max(0, x(today) - (narrow ? 40 : 160))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, narrow])

  /* ---------- dragging (mouse and pen) ---------- */
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  dragRef.current = drag

  const begin = (e: React.PointerEvent, d: Omit<Drag, 'x0' | 'delta' | 'moved'>) => {
    if (e.pointerType === 'touch' || e.button !== 0) return
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setDrag({ ...d, x0: e.clientX, delta: 0, moved: false })
  }
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    const delta = Math.round((e.clientX - d.x0) / dayW)
    if (delta !== d.delta || (!d.moved && Math.abs(e.clientX - d.x0) > 3)) setDrag({ ...d, delta, moved: d.moved || Math.abs(e.clientX - d.x0) > 3 })
  }
  const end = () => {
    const d = dragRef.current
    setDrag(null)
    if (!d) return
    if (d.mode === 'create') {
      if (!d.moved || !d.anchor || !d.wsId) return
      const b = addDays(d.anchor, d.delta)
      const [s, en] = d.anchor <= b ? [d.anchor, b] : [b, d.anchor]
      a.editor.newTask({ workstream_id: d.wsId, start_date: s, end_date: en })
      return
    }
    const it = items.find((i) => i.task.id === d.id)
    if (!it) return
    const t = it.task
    if (!d.moved) { a.editor.openTask(t.id); return }
    if (d.delta === 0) return
    if (d.mode === 'flag') {
      if (!it.eff) return
      const nd = addDays(it.eff, d.delta)
      if ((t.deadline_follows_milestone || t.deadline_rule) && !window.confirm('Deadline ini ikut milestone atau hari H. Lepas dan pakai tanggal sendiri?')) return
      void a.updateTask(t.id, { deadline: nd, deadline_rule: null, deadline_follows_milestone: false }, `Deadline ${t.title}: ${dayDate(nd)}`)
      return
    }
    const s0 = t.start_date!, e0 = t.end_date!
    let s = s0, en = e0
    if (d.mode === 'move') { s = addDays(s0, d.delta); en = addDays(e0, d.delta) }
    if (d.mode === 'start') { s = addDays(s0, d.delta); if (s > en) s = en }
    if (d.mode === 'end') { en = addDays(e0, d.delta); if (en < s) en = s }
    a.moveDates(t, s, en, it.eff, `${t.title}: ${weekOf(s).label}${weekOf(s).key !== weekOf(en).key ? ` s/d ${weekOf(en).label}` : ''}`)
  }

  const shown = (i: Item) => {
    const t = i.task
    let s = t.start_date, en = t.end_date, eff = i.eff
    if (drag && drag.id === t.id && drag.moved) {
      if (drag.mode === 'move' && s && en) { s = addDays(s, drag.delta); en = addDays(en, drag.delta) }
      if (drag.mode === 'start' && s && en) { s = addDays(s, drag.delta); if (s > en) s = en }
      if (drag.mode === 'end' && s && en) { en = addDays(en, drag.delta); if (en < s) en = s }
      if (drag.mode === 'flag' && eff) eff = addDays(eff, drag.delta)
    }
    return { s, en, eff }
  }

  const [msDrag, setMsDrag] = useState<{ m: Milestone; x0: number; delta: number } | null>(null)
  const msMoved = useRef(false)

  return (
    <section className="card overflow-hidden">
      <div ref={scroller} className="relative overflow-x-auto" onPointerMove={onMove} onPointerUp={end} onPointerCancel={() => setDrag(null)}>
        <div style={{ width: leftW + totalW }} className="relative select-none">
          {/* Header: months, then weeks */}
          <div className="sticky top-0 z-20 flex border-b border-[var(--hairline)] bg-surface">
            <div className="sticky left-0 z-30 shrink-0 border-r border-[var(--hairline)] bg-surface px-3 py-2 text-[12px] text-ink-3" style={{ width: leftW }}>
              {scale === 'minggu' ? 'Minggu' : 'Bulan'}
            </div>
            <div className="relative" style={{ width: totalW, height: scale === 'minggu' ? 52 : 34 }}>
              {months.map((m) => (
                <div key={m} className="absolute top-0 border-l border-[var(--hairline)]" style={{ left: x(m), width: daysInMonth(m) * dayW }}>
                  <p className="truncate px-2 pt-1.5 text-[12px] font-semibold">{monthLabel(m, true)}</p>
                  {scale === 'minggu' && (
                    <div className="relative mt-1 h-5">
                      {weeksOfMonth(m).map((w) => (
                        <span key={w.key} className={`absolute top-0 text-[11px] tnum ${today >= w.start && today <= w.end ? 'font-semibold text-critical-ink' : 'text-ink-3'}`} style={{ left: x(w.start) - x(m) + 4 }}>W{w.w}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {msResolved.map(({ m, d }) => {
                const delta = msDrag?.m.id === m.id ? msDrag.delta : 0
                return (
                  <button key={m.id} title={`${m.title} · ${dayDate(d)}`}
                    onPointerDown={(e) => { if (m.is_system || e.pointerType === 'touch') return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setMsDrag({ m, x0: e.clientX, delta: 0 }) }}
                    onPointerMove={(e) => { if (msDrag?.m.id === m.id) setMsDrag({ ...msDrag, delta: Math.round((e.clientX - msDrag.x0) / dayW) }) }}
                    onPointerUp={() => {
                      if (msDrag?.m.id !== m.id) return
                      const dl = msDrag.delta
                      setMsDrag(null)
                      if (dl !== 0) { msMoved.current = true; onMoveMilestone(m, addDays(d, dl)) }
                    }}
                    onClick={() => { if (msMoved.current) { msMoved.current = false; return } onEditMilestone(m) }}
                    className={`absolute bottom-0.5 z-10 flex max-w-[160px] -translate-x-1/2 items-center gap-1 truncate rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-ink shadow-[0_0_0_1px_var(--baseline)] ${m.is_system ? '' : 'cursor-ew-resize'}`}
                    style={{ left: x(addDays(d, delta)) + dayW / 2 }}>
                    <Icon name="flag" size={11} />{narrow ? '' : m.title}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Vertical lines: weeks, months, milestones, today */}
          <div className="pointer-events-none absolute bottom-0 z-0" style={{ left: leftW, top: 0, width: totalW }}>
            {months.map((m) => (
              <div key={m}>
                <div className="absolute inset-y-0 w-px bg-[var(--hairline)]" style={{ left: x(m) }} />
                {scale === 'minggu' && weeksOfMonth(m).slice(1).map((w) => <div key={w.key} className="absolute inset-y-0 w-px bg-[var(--hairline)] opacity-50" style={{ left: x(w.start) }} />)}
              </div>
            ))}
            {msResolved.map(({ m, d }) => <div key={m.id} className="absolute inset-y-0 w-px bg-[var(--ink-3)]" style={{ left: x(addDays(d, msDrag?.m.id === m.id ? msDrag.delta : 0)) + dayW / 2 }} />)}
            <div className="absolute inset-y-0 w-0.5 bg-critical" style={{ left: x(today) + dayW / 2 }} aria-label="Hari ini" />
          </div>

          {/* Payments first: money with a date is the least movable thing on the plan (P11 §6.7). */}
          {gPays.length > 0 && (
            <>
              <GroupRow r={{ kind: 'group', key: 'g-pay', label: <span>Pembayaran <span className="font-normal text-ink-3">· {rpShort(gPays.filter((p) => !p.paid).reduce((s2, p) => s2 + p.p.amount, 0))} belum dibayar</span></span>, span: null }}
                leftW={leftW} totalW={totalW} x={x} dayW={dayW} />
              {gPays.map((pv) => <PayRow key={pv.p.id} pv={pv} leftW={leftW} totalW={totalW} x={x} dayW={dayW} narrow={narrow} from={from} to={to} onOpen={() => onOpenPay(pv)} onMove={(d) => onMovePay(pv, d)} />)}
            </>
          )}

          {/* Rows */}
          {rows.map((r) => r.kind === 'group'
            ? <GroupRow key={r.key} r={r} leftW={leftW} totalW={totalW} x={x} dayW={dayW} onCreate={r.createWs ? () => a.editor.newTask({ workstream_id: r.createWs }) : undefined} />
            : <TaskRow key={r.key} r={r} leftW={leftW} totalW={totalW} x={x} dayW={dayW} narrow={narrow}
                shown={shown(r.item!)} dragging={drag?.id === r.item!.task.id && drag.moved}
                createPreview={drag?.mode === 'create' && drag.wsId === r.wsId && drag.id === r.key && drag.moved && drag.anchor ? [drag.anchor, addDays(drag.anchor, drag.delta)] : null}
                begin={begin} dateAt={dateAt} a={a} openMenu={openMenu} />)}
        </div>
      </div>
      <Legend />
    </section>
  )
}

function GroupRow({ r, leftW, totalW, x, dayW, onCreate }: { r: Row; leftW: number; totalW: number; x: (d: string) => number; dayW: number; onCreate?: () => void }) {
  return (
    <div className="flex border-b border-[var(--hairline)] bg-surface-2/60" style={{ height: ROW - 6 }}>
      <div className="sticky left-0 z-10 flex shrink-0 items-center justify-between gap-1 border-r border-[var(--hairline)] bg-surface-2 px-3 text-[12px] font-semibold" style={{ width: leftW }}>
        <span className="min-w-0 flex-1 truncate">{r.label}</span>
        {onCreate && <button onClick={onCreate} aria-label="Tambah tugas di sini" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-surface hover:text-ink"><Icon name="plus" size={14} /></button>}
      </div>
      <div className="relative" style={{ width: totalW }}>
        {r.span && <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-[var(--baseline)]" style={{ left: x(r.span.from), width: Math.max(dayW, x(r.span.to) - x(r.span.from) + dayW) }} />}
      </div>
    </div>
  )
}

function TaskRow({ r, leftW, totalW, x, dayW, narrow, shown, dragging, createPreview, begin, dateAt, a, openMenu }: {
  r: Row; leftW: number; totalW: number; x: (d: string) => number; dayW: number; narrow: boolean
  shown: { s: string | null; en: string | null; eff: string | null }; dragging: boolean; createPreview: [string, string] | null
  begin: (e: React.PointerEvent, d: Omit<Drag, 'x0' | 'delta' | 'moved'>) => void; dateAt: (px: number) => string
  a: Actions; openMenu: (i: Item, x: number, y: number) => void
}) {
  const i = r.item!
  const t: Task = i.task
  const gesture = useMenuGesture((cx, cy) => openMenu(i, cx, cy))
  const done = t.status === 'kelar' || t.status === 'batal'
  const { s, en, eff } = shown
  const hasBar = !!s && !!en
  const overrunFrom = hasBar && eff && en! > eff ? eff : null
  const barLeft = hasBar ? x(s!) : 0
  const barW = hasBar ? x(en!) - x(s!) + dayW : 0
  const okW = overrunFrom ? x(overrunFrom) - x(s!) + dayW : barW

  return (
    <div className="flex border-b border-[var(--hairline)]" style={{ height: ROW }}>
      <button onClick={() => a.editor.openTask(t.id)} {...gesture}
        className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-[var(--hairline)] bg-surface px-3 text-left hover:bg-surface-2" style={{ width: leftW }}>
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: fill(t.pic) }} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[13px] ${done ? 'text-ink-3 line-through' : ''}`}>{r.label}</span>
          {!narrow && <span className="flex items-center gap-2 truncate text-[11px] text-ink-3">{periodLabel(t) ?? 'Tanpa periode'}<Flags i={i} /></span>}
        </span>
      </button>
      <div className="relative" style={{ width: totalW }}
        onPointerDown={(e) => {
          if (r.kind === 'empty') return
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
          begin(e, { id: r.key, mode: 'create', wsId: r.wsId, anchor: dateAt(e.clientX - rect.left) })
        }}
        onClick={(e) => {
          // Phone: tap an empty cell to add a task starting that week (P11 §6.6.3).
          if (!narrow || (e.target as HTMLElement) !== e.currentTarget) return
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
          const w = weekOf(dateAt(e.clientX - rect.left))
          a.editor.newTask({ workstream_id: r.wsId, start_date: w.start, end_date: w.end })
        }}>
        {r.kind === 'empty' && (
          <button onClick={() => a.editor.openTask(t.id, 'waktu')} style={{ left: leftW + 8 }} className="sticky mt-2 inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-[12px] text-ink-2 hover:text-ink">
            <Icon name="calendar" size={13} />Set tanggal
          </button>
        )}
        {createPreview && (
          <div className="absolute top-2 h-6 rounded-md border-2 border-dashed border-accent bg-accent-wash" style={{ left: x(createPreview[0] < createPreview[1] ? createPreview[0] : createPreview[1]), width: Math.abs(x(createPreview[1]) - x(createPreview[0])) + dayW }} />
        )}
        {hasBar && (
          <div {...gesture} title={`${t.title} · ${periodLabel({ ...t, start_date: s, end_date: en })}${eff ? ` · deadline ${dayDate(eff)}` : ''}`}
            onPointerDown={(e) => {
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
              const off = e.clientX - rect.left
              const mode = off < 8 ? 'start' : off > rect.width - 8 ? 'end' : 'move'
              begin(e, { id: t.id, mode })
            }}
            className={`group absolute top-2 flex h-6 gap-[2px] ${dragging ? 'z-20 cursor-grabbing' : 'cursor-grab'} ${done ? 'opacity-40' : ''}`}
            style={{ left: barLeft, width: Math.max(barW, 6) }}>
            <div className="h-full rounded-[4px]" style={{ width: Math.max(okW - (overrunFrom ? 2 : 0), 4), background: fill(t.pic) }} />
            {overrunFrom && <div className="h-full flex-1 rounded-[4px] bg-critical" title="Melewati deadline" />}
            <span className="absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l-[4px] group-hover:bg-black/15" />
            <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-[4px] group-hover:bg-black/15" />
            {done && t.status === 'kelar' && <span className="absolute inset-0 grid place-items-center text-white"><Icon name="check" size={13} strokeWidth={3} /></span>}
          </div>
        )}
        {eff && (
          hasBar ? (
            <span role="slider" aria-label={`Deadline ${dayDate(eff)}`} aria-valuetext={dayDate(eff)} title={`Deadline ${dayDate(eff)}. Geser untuk mengubah`}
              onPointerDown={(e) => begin(e, { id: t.id, mode: 'flag' })}
              className={`absolute top-1 z-10 grid h-8 w-5 -translate-x-1/2 cursor-ew-resize place-items-center ${i.overdue ? 'text-critical-ink' : 'text-ink'}`}
              style={{ left: x(eff) + dayW / 2 }}>
              <Icon name="flag" size={15} strokeWidth={2.25} />
            </span>
          ) : (
            <span title={`Deadline ${dayDate(eff)}`} onPointerDown={(e) => begin(e, { id: t.id, mode: 'flag' })} {...gesture}
              className="absolute top-[11px] z-10 h-[18px] w-[18px] -translate-x-1/2 rotate-45 cursor-ew-resize rounded-[3px] ring-2 ring-[var(--surface-1)]"
              style={{ left: x(eff) + dayW / 2, background: i.overdue ? 'var(--critical)' : fill(t.pic), opacity: done ? 0.4 : 1 }} />
          )
        )}
      </div>
    </div>
  )
}

/** One payment: a coin on its due date, coloured by who pays. Drag it (mouse) to move the date. */
function PayRow({ pv, leftW, totalW, x, dayW, narrow, from, to, onOpen, onMove }: {
  pv: PaymentView; leftW: number; totalW: number; x: (d: string) => number; dayW: number; narrow: boolean; from: string; to: string
  onOpen: () => void; onMove: (date: string) => void
}) {
  const [drag, setDrag] = useState<{ x0: number; delta: number; moved: boolean } | null>(null)
  const st = payState(pv)
  const at = pv.paid ? pv.p.paid_at ?? pv.p.due_date : pv.p.due_date
  const due = at ? addDays(at, drag?.delta ?? 0) : null
  const inRange = !!due && due >= from && due <= to
  const color = pv.overdue ? 'var(--critical)' : fill(pv.owner)
  return (
    <div className="flex border-b border-[var(--hairline)]" style={{ height: ROW }}>
      <button onClick={onOpen} className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-[var(--hairline)] bg-surface px-3 text-left hover:bg-surface-2" style={{ width: leftW }}>
        <span className={`shrink-0 ${pv.paid ? 'text-good-ink' : 'text-ink-2'}`}><Icon name="coin" size={14} /></span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[13px] ${pv.paid ? 'text-ink-3' : ''}`}>{pv.title}</span>
          {!narrow && <span className={`flex items-center gap-1 truncate text-[11px] ${st.cls}`}><span className="text-ink-3">{rpShort(pv.p.amount)} ·</span>{st.text}</span>}
        </span>
      </button>
      <div className="relative" style={{ width: totalW }}>
        {!due && !pv.paid && (
          <button onClick={onOpen} style={{ left: leftW + 8 }} className="sticky mt-2 inline-flex items-center gap-1 rounded-md bg-warning-wash px-2 py-1 text-[12px] text-warning-ink">
            <Icon name="calendar" size={13} />Tanggal belum ada · atur
          </button>
        )}
        {inRange && (
          <button title={`${pv.title} · ${rpShort(pv.p.amount)} · ${st.text}${pv.paid ? '' : '. Geser untuk mengubah tanggal'}`}
            onPointerDown={(e) => {
              if (pv.paid || e.pointerType === 'touch' || e.button !== 0) return
              e.stopPropagation()
              ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
              setDrag({ x0: e.clientX, delta: 0, moved: false })
            }}
            onPointerMove={(e) => {
              if (!drag) return
              const delta = Math.round((e.clientX - drag.x0) / dayW)
              const moved = drag.moved || Math.abs(e.clientX - drag.x0) > 3
              if (delta !== drag.delta || moved !== drag.moved) setDrag({ ...drag, delta, moved })
            }}
            onPointerUp={() => {
              const d = drag
              setDrag(null)
              if (d?.moved) { if (d.delta !== 0) onMove(addDays(pv.p.due_date!, d.delta)) } else onOpen()
            }}
            onClick={(e) => { if (e.detail === 0) onOpen() }}
            className={`absolute top-[8px] z-10 flex items-center gap-1.5 ${pv.paid ? 'cursor-pointer' : 'cursor-ew-resize'}`}
            style={{ left: x(due!) + dayW / 2 - 11 }}>
            <span className="grid h-[22px] w-[22px] place-items-center rounded-full text-white ring-2 ring-[var(--surface-1)]" style={{ background: color, opacity: pv.paid ? 0.45 : 1 }}>
              {pv.paid ? <Icon name="check" size={12} strokeWidth={3} /> : <span className="text-[9px] font-bold">Rp</span>}
            </span>
            {!narrow && <span className="whitespace-nowrap rounded bg-surface/80 px-1 text-[11px] text-ink-2 tnum">{rpShort(pv.p.amount)}</span>}
          </button>
        )}
      </div>
    </div>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--hairline)] px-4 py-2.5 text-[12px] text-ink-2">
      <OwnerChip pic="gazza" size="xs" /><OwnerChip pic="puteri" size="xs" /><OwnerChip pic="berdua" size="xs" />
      <span className="flex items-center gap-1"><Icon name="flag" size={12} />deadline</span>
      <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[2px] bg-[var(--ink-3)]" />deadline saja</span>
      <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-4 rounded-sm bg-critical" />melewati deadline</span>
      <span className="flex items-center gap-1.5"><span className="grid h-3.5 w-3.5 place-items-center rounded-full bg-[var(--ink-3)] text-[6px] font-bold text-white">Rp</span>pembayaran</span>
      <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-0.5 bg-critical" />hari ini</span>
      <span className="hidden text-ink-3 lg:inline">Geser batang untuk memindah, tarik ujungnya untuk mengubah, tarik di baris kosong untuk tugas baru. Klik kanan untuk menu.</span>
      <span className="text-ink-3 lg:hidden">Ketuk batang untuk edit, tekan lama untuk menu, ketuk sel kosong untuk tugas baru.</span>
    </div>
  )
}
