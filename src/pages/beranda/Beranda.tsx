import { useMemo, useState } from 'react'
import { useStore } from '../../lib/data/store'
import { buildDashboard } from '../../lib/calc/dashboard'
import { diffDays, milestoneDate, monthShort, weddingDay } from '../../lib/calc/dates'
import type { Who } from '../../lib/calc/tasks'
import { rpShort } from '../../lib/format'
import {
  Activity, BudgetHealth, Countdown, Decisions, Guests, MilestoneReady, Overdue, Payments,
  ProgressMeters, SavingsHealth, ThisWeek, Upcoming, Workstreams,
} from './widgets'

const WHO_KEY = 'hq.who' // remembered per device (P10 R10.3)

export function Beranda() {
  const { snapshot, viewer, toggleDone, refreshing } = useStore()
  const [who, setWhoState] = useState<Who>(() => (localStorage.getItem(WHO_KEY) as Who | null) ?? viewer ?? 'semua')
  const setWho = (w: Who) => { setWhoState(w); localStorage.setItem(WHO_KEY, w) }

  const d = useMemo(() => (snapshot && viewer ? buildDashboard(snapshot, viewer, who) : null), [snapshot, viewer, who])


  const upcoming = useMemo(() => {
    if (!snapshot || !d) return []
    const within = (date: string | null) => !!date && diffDays(date, d.today) >= 0 && diffDays(date, d.today) <= 14
    const out: { date: string; title: string; detail: string }[] = []
    for (const m of snapshot.milestones) {
      const date = milestoneDate(m, snapshot.settings)
      if (!m.done_at && within(date)) out.push({ date: date!, title: m.title, detail: 'Milestone' })
    }
    const byDate = new Map<string, number>()
    const ms = new Map(snapshot.milestones.map((m) => [m.id, m]))
    for (const t of snapshot.tasks) {
      if (t.status === 'kelar' || t.status === 'batal') continue
      const eff = t.deadline_follows_milestone && t.milestone_id ? milestoneDate(ms.get(t.milestone_id)!, snapshot.settings) : t.deadline ?? t.end_date
      if (within(eff)) byDate.set(eff!, (byDate.get(eff!) ?? 0) + 1)
    }
    for (const [date, n] of byDate) out.push({ date, title: `${n} tugas deadline`, detail: 'Pengingat otomatis H-3 dan hari H' })
    for (const p of snapshot.vendor_payments) {
      if (p.status === 'terjadwal' && within(p.due_date)) out.push({ date: p.due_date!, title: `Bayar ${rpShort(p.amount)}`, detail: p.label ?? '' })
    }
    return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)
  }, [snapshot, d])

  if (!snapshot || !viewer || !d) return <Loading />

  const venue = d.guests.venueName
  const wedMonth = monthShort(weddingDay(snapshot.settings).date)
  const widgets = {
    d1: <Countdown d={d} venue={venue} city={snapshot.settings.city} />,
    d2: <ProgressMeters d={d} />,
    d3: <ThisWeek d={d} who={who} viewer={viewer} setWho={setWho} onToggle={toggleDone} />,
    d4: <Overdue d={d} onToggle={toggleDone} />,
    d5: <MilestoneReady d={d} />,
    d6: <Workstreams d={d} />,
    d7: <BudgetHealth d={d} />,
    d8: <SavingsHealth d={d} wedMonth={wedMonth} />,
    d9: <Payments d={d} />,
    d10: <Guests d={d} />,
    d11: <Decisions d={d} />,
    d12: <Upcoming d={d} items={upcoming} />,
    d13: <Activity entries={[]} />,
  }

  return (
    <div className={`transition-opacity ${refreshing ? 'opacity-80' : ''}`}>
      {/* Phone and tablet: the things you act on first, then what you monitor (P10 §5). */}
      <div className="space-y-3 lg:hidden">
        {widgets.d1}{widgets.d2}{widgets.d4}{widgets.d3}{widgets.d5}{widgets.d11}
        <div className="grid gap-3 md:grid-cols-2">{widgets.d7}{widgets.d8}</div>
        <div className="grid gap-3 md:grid-cols-2">{widgets.d10}{widgets.d9}</div>
        {widgets.d6}
        <div className="grid gap-3 md:grid-cols-2">{widgets.d12}{widgets.d13}</div>
      </div>

      {/* Laptop: act-on column first, then decisions, then the money and guest monitors (P10 §5). */}
      <div className="hidden space-y-4 lg:block">
        <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-4">
          {widgets.d1}{widgets.d2}
        </div>
        <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-4">
          <div className="space-y-4">{widgets.d4}{widgets.d3}</div>
          <div className="space-y-4">{widgets.d5}{widgets.d11}{widgets.d9}</div>
          <div className="space-y-4">{widgets.d7}{widgets.d8}{widgets.d10}</div>
        </div>
        <div className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)] items-start gap-4">
          {widgets.d6}
          <div className="space-y-4">{widgets.d12}{widgets.d13}</div>
        </div>
      </div>
    </div>
  )
}

function Loading() {
  return <div className="grid h-64 place-items-center text-[13px] text-ink-3">Memuat…</div>
}
