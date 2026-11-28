import { useState } from 'react'
import type { Person, Pic, TaskStatus } from '../../lib/types'
import { isOpen } from '../../lib/calc/tasks'
import { monthLabel } from '../../lib/calc/weeks'
import { firstOfMonth } from '../../lib/calc/dates'
import { personName } from '../../lib/format'
import { OwnerChip } from '../../components/ui'
import { byDeadline, type Item } from './model'
import { Group, STATUS_LABEL, TaskLine } from './parts'
import type { useTaskActions } from './actions'
import type { PaymentView } from '../../lib/calc/payments'
import { rpShort } from '../../lib/format'
import { PayLine } from '../vendor/Payments'

type OpenPay = (pv: PaymentView) => void
const unpaidTotal = (pays: PaymentView[]) => pays.filter((p) => !p.paid).reduce((a, p) => a + p.p.amount, 0)

type Actions = ReturnType<typeof useTaskActions>
type OpenMenu = (i: Item, x: number, y: number) => void
const PRIO = { 1: 'Tinggi', 2: 'Sedang', 3: 'Rendah' } as const

/* ---------- Daftar ---------- */

export type GroupBy = 'workstream' | 'owner' | 'status' | 'month'

export function ListView({ items, pays, groupBy, a, openMenu, onOpenPay }: { items: Item[]; pays: PaymentView[]; groupBy: GroupBy; a: Actions; openMenu: OpenMenu; onOpenPay: OpenPay }) {
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const toggle = (key: string) => setClosed((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n })
  const groups = new Map<string, { title: React.ReactNode; right?: React.ReactNode; items: Item[]; pays: PaymentView[]; order: number }>()
  for (const i of items) {
    let key: string, title: React.ReactNode, order: number
    if (groupBy === 'workstream') { key = i.ws.id; title = i.ws.name; order = i.ws.priority * 100 + i.ws.sort_order }
    else if (groupBy === 'owner') { key = i.task.pic; title = <OwnerChip pic={i.task.pic} />; order = ['gazza', 'berdua', 'puteri', 'lainnya'].indexOf(i.task.pic) }
    else if (groupBy === 'status') { key = i.task.status; title = STATUS_LABEL[i.task.status]; order = ['belum', 'jalan', 'nunggu', 'kelar', 'batal'].indexOf(i.task.status) }
    else {
      const d = i.eff ?? i.task.end_date
      key = d ? firstOfMonth(d) : 'zzz'; title = d ? monthLabel(key, true) : 'Tanpa tanggal'; order = d ? Number(key.replace(/-/g, '')) : 99999999
    }
    const g = groups.get(key) ?? { title, items: [], pays: [], order }
    g.items.push(i)
    groups.set(key, g)
  }
  // Per bulan: payments sit in their month next to the tasks. Other groupings: one Pembayaran group on top.
  if (groupBy === 'month') {
    for (const pv of pays) {
      const d = pv.paid ? pv.p.paid_at ?? pv.p.due_date : pv.p.due_date
      const key = d ? firstOfMonth(d) : 'zzz'
      const g = groups.get(key) ?? { title: d ? monthLabel(key, true) : 'Tanpa tanggal', items: [], pays: [], order: d ? Number(key.replace(/-/g, '')) : 99999999 }
      g.pays.push(pv)
      groups.set(key, g)
    }
  }
  const sorted = [...groups.entries()].sort((x, y) => x[1].order - y[1].order)
  const payGroup = groupBy !== 'month' && pays.length > 0
  if (!sorted.length && !payGroup) return <p className="card p-6 text-center text-[14px] text-ink-3">Tidak ada tugas yang cocok.</p>
  return (
    <div className="space-y-3">
      {payGroup && (
        <Group collapsed={closed.has('__pay')} onToggle={() => toggle('__pay')}
          title={<span className="flex items-center gap-2">Pembayaran<span className="text-[11px] font-normal text-ink-3">dari halaman vendor</span></span>}
          right={<span className="shrink-0 text-[12px] text-ink-3 tnum">{rpShort(unpaidTotal(pays))} belum dibayar</span>}>
          {pays.map((pv) => <PayLine key={pv.p.id} pv={pv} onOpen={() => onOpenPay(pv)} />)}
        </Group>
      )}
      {sorted.map(([key, g]) => {
        const done = g.items.filter((i) => i.task.status === 'kelar').length
        const total = g.items.filter((i) => i.task.status !== 'batal').length
        const ws = groupBy === 'workstream' ? g.items[0].ws : null
        return (
          <Group key={key} collapsed={closed.has(key)} onToggle={() => toggle(key)}
            title={<span className="flex min-w-0 items-center gap-2"><span className="truncate">{g.title}</span>{ws && <OwnerChip pic={ws.pic} size="xs" />}{ws && <span className="text-[11px] font-normal text-ink-3">{PRIO[ws.priority]}</span>}</span>}
            right={<span className="shrink-0 text-[12px] text-ink-3 tnum">{done} / {total}</span>}>
            {[
              ...[...g.items].sort(byDeadline).map((i) => ({ d: i.eff ?? i.task.end_date ?? '9999', el: (
                <TaskLine key={i.task.id} i={i} showWs={groupBy !== 'workstream'} showOwner={groupBy !== 'owner' && (groupBy !== 'workstream' || i.task.pic !== i.ws.pic)}
                  onOpen={() => a.editor.openTask(i.task.id)} onToggle={() => void a.toggleDone(i.task)} onMenu={(x, y) => openMenu(i, x, y)} />
              ) })),
              ...g.pays.map((pv) => ({ d: pv.p.due_date ?? '9999', el: <PayLine key={pv.p.id} pv={pv} onOpen={() => onOpenPay(pv)} /> })),
            ].sort((p, q) => (g.pays.length ? p.d.localeCompare(q.d) : 0)).map((x) => x.el)}
          </Group>
        )
      })}
    </div>
  )
}

/* ---------- Per orang ---------- */

const BUCKETS = [
  { key: 'late', label: 'Terlambat', test: (i: Item) => i.overdue, pay: (p: PaymentView) => p.overdue },
  { key: 'week', label: 'Minggu ini', test: (i: Item) => !i.overdue && i.thisWeek, pay: (p: PaymentView) => p.thisWeek },
  { key: 'next', label: 'Berikutnya', test: (i: Item) => isOpen(i.task) && !i.overdue && !i.thisWeek && !i.undated, pay: (p: PaymentView) => !p.paid && !p.overdue && !p.thisWeek && !p.undated },
  { key: 'none', label: 'Tanpa tanggal', test: (i: Item) => isOpen(i.task) && i.undated, pay: (p: PaymentView) => p.undated },
  { key: 'done', label: 'Kelar', test: (i: Item) => i.task.status === 'kelar', pay: (p: PaymentView) => p.paid },
] as const

export function PersonView({ items, pays, viewer, a, openMenu, onOpenPay }: { items: Item[]; pays: PaymentView[]; viewer: Person; a: Actions; openMenu: OpenMenu; onOpenPay: OpenPay }) {
  // Task counts match the workload cards; open payments are counted on their own.
  const openCount = (p: Pic) => items.filter((i) => i.task.pic === p && isOpen(i.task)).length
  const payCount = (p: Pic) => pays.filter((x) => x.owner === p && !x.paid).length
  const cols: Pic[] = ['gazza', 'berdua', 'puteri']
  const [tab, setTab] = useState<Pic>(viewer)
  const [dragOver, setDragOver] = useState<Pic | null>(null)
  const column = (p: Pic) => {
    const mine = items.filter((i) => i.task.pic === p)
    return (
      <div key={p} onDragOver={(e) => { e.preventDefault(); setDragOver(p) }} onDragLeave={() => setDragOver(null)}
        onDrop={(e) => {
          setDragOver(null)
          const id = e.dataTransfer.getData('text/task')
          const it = items.find((x) => x.task.id === id)
          if (it && it.task.pic !== p && window.confirm(`Pindahkan "${it.task.title}" ke ${personName[p]}?`)) a.setOwner(it.task, p)
        }}
        className={`min-w-0 space-y-3 rounded-2xl transition-shadow ${dragOver === p ? 'shadow-[0_0_0_2px_var(--accent)]' : ''}`}>
        <h3 className="hidden items-center justify-between px-1 lg:flex">
          <OwnerChip pic={p} /><span className="text-[12px] text-ink-3 tnum">{openCount(p)} terbuka{payCount(p) ? ` · ${payCount(p)} pembayaran` : ''}</span>
        </h3>
        <Buckets items={mine} pays={pays.filter((x) => x.owner === p)} a={a} openMenu={openMenu} onOpenPay={onOpenPay} draggable />
      </div>
    )
  }
  return (
    <>
      <div className="mb-3 flex gap-1 rounded-xl bg-surface-2 p-1 lg:hidden" role="tablist">
        {cols.map((p) => (
          <button key={p} role="tab" aria-selected={tab === p} onClick={() => setTab(p)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[13px] ${tab === p ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>
            <OwnerChip pic={p} size="xs" /><span className="tnum text-ink-3">{openCount(p)}</span>
          </button>
        ))}
      </div>
      <div className="lg:hidden">{column(tab)}</div>
      <div className="hidden gap-4 lg:grid lg:grid-cols-3">{cols.map(column)}</div>
    </>
  )
}

function Buckets({ items, pays, a, openMenu, onOpenPay, draggable }: { items: Item[]; pays: PaymentView[]; a: Actions; openMenu: OpenMenu; onOpenPay: OpenPay; draggable?: boolean }) {
  const [openDone, setOpenDone] = useState(false)
  return (
    <>
      {BUCKETS.map((b) => {
        const list = items.filter(b.test).sort(byDeadline)
        const pl = pays.filter(b.pay)
        const n = list.length + pl.length
        if (!n && b.key !== 'week') return null
        const isDone = b.key === 'done'
        return (
          <Group key={b.key} collapsed={isDone && !openDone} onToggle={isDone ? () => setOpenDone((x) => !x) : undefined}
            title={<span className={b.key === 'late' ? 'text-critical-ink' : ''}>{b.label}</span>} right={<span className="text-[12px] text-ink-3 tnum">{n}</span>}>
            {n ? <>
              {pl.map((pv) => <PayLine key={pv.p.id} pv={pv} showOwner={false} onOpen={() => onOpenPay(pv)} />)}
              {list.map((i) => (
                <TaskLine key={i.task.id} i={i} showWs showOwner={false} onOpen={() => a.editor.openTask(i.task.id)} onToggle={() => void a.toggleDone(i.task)}
                  onMenu={(x, y) => openMenu(i, x, y)} draggable={draggable} onDragStart={(e) => e.dataTransfer.setData('text/task', i.task.id)} />
              ))}
            </> : <li className="py-3 text-[13px] text-ink-3">Kosong minggu ini.</li>}
          </Group>
        )
      })}
    </>
  )
}

/* ---------- Papan ---------- */

const STATUSES: TaskStatus[] = ['belum', 'jalan', 'nunggu', 'kelar', 'batal']

export function BoardView({ items, a, openMenu, viewerId }: { items: Item[]; a: Actions; openMenu: OpenMenu; viewerId: string | null }) {
  const [over, setOver] = useState<TaskStatus | null>(null)
  const move = (id: string, s: TaskStatus) => {
    const it = items.find((x) => x.task.id === id)
    if (!it || it.task.status === s) return
    const patch = s === 'kelar' ? { status: s, completed_at: new Date().toISOString(), completed_by: viewerId } : { status: s, completed_at: null, completed_by: null }
    void a.updateTask(id, patch, `${it.task.title}: ${STATUS_LABEL[s]}`)
  }
  return (
    <div className="-mx-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:px-0">
      <div className="grid min-w-[1050px] grid-cols-5 gap-3">
        {STATUSES.map((s) => {
          const list = items.filter((i) => i.task.status === s).sort(byDeadline)
          return (
            <div key={s} onDragOver={(e) => { e.preventDefault(); setOver(s) }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { setOver(null); move(e.dataTransfer.getData('text/task'), s) }}
              className={`rounded-2xl bg-surface-2 p-2 transition-shadow ${over === s ? 'shadow-[0_0_0_2px_var(--accent)]' : ''}`}>
              <h3 className="flex items-center justify-between px-2 py-1.5 text-[13px] font-semibold">{STATUS_LABEL[s]}<span className="font-normal text-ink-3 tnum">{list.length}</span></h3>
              <ul className="space-y-2">
                {list.slice(0, 60).map((i) => (
                  <li key={i.task.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/task', i.task.id)}
                    onContextMenu={(e) => { e.preventDefault(); openMenu(i, e.clientX, e.clientY) }}
                    className="card cursor-grab p-3 active:cursor-grabbing">
                    <button onClick={() => a.editor.openTask(i.task.id)} className="block w-full text-left">
                      <span className="block text-[13px] leading-snug">{i.task.title}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-3">
                        <OwnerChip pic={i.task.pic} note={i.task.pic_note} size="xs" />
                        <span>{i.ws.name}</span>
                        {i.eff && <span className={i.overdue ? 'font-semibold text-critical-ink' : ''}>⚑ {i.eff.slice(8, 10)}/{i.eff.slice(5, 7)}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}
