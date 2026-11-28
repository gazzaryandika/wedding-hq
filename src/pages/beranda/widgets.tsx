import { Link } from 'react-router-dom'
import { MODE_LABEL } from '../undangan/model'
import type { Dashboard, DecisionItem, TaskItem } from '../../lib/calc/dashboard'
import type { Who } from '../../lib/calc/tasks'
import { isBehindPlan } from '../../lib/calc/tasks'
import { dayDate, monthYear, shortDate, weekLabel, diffDays } from '../../lib/calc/dates'
import { pct, rp, rpShort } from '../../lib/format'
import type { Person, Task } from '../../lib/types'
import { Icon } from '../../components/Icon'
import { Card, Empty, Meter, OwnerChip, SegmentedBar, StatusBadge, Swatch } from '../../components/ui'
import { useEditor } from '../../app/editor'

/* ---------- D1 · Countdown, next milestone and the Siapa filter ---------- */

const WHO: { key: Who; label: string }[] = [
  { key: 'gazza', label: 'Gazza' },
  { key: 'puteri', label: 'Puteri' },
  { key: 'berdua', label: 'Berdua' },
  { key: 'semua', label: 'Semua' },
]

export function SiapaFilter({ who, viewer, onChange, counts, countsFrom }: { who: Who; viewer: Person; onChange: (w: Who) => void; counts?: Partial<Record<Who, number>>; countsFrom?: 'sm' }) {
  return (
    <div role="radiogroup" aria-label="Siapa" className="flex gap-0.5 rounded-xl bg-surface-2 p-1 sm:gap-1">
      {WHO.map((o) => {
        const on = o.key === who
        return (
          <button key={o.key} role="radio" aria-checked={on} onClick={() => onChange(o.key)}
            className={`flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[13px] sm:px-2.5 transition-colors ${on ? 'bg-surface font-semibold text-ink shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2 hover:text-ink'}`}>
            {o.key !== 'semua' && <span className="h-2 w-2 rounded-full" style={{ background: `var(--${o.key})` }} />}
            {o.label}
            {o.key === viewer && <span className="hidden text-[10px] font-normal text-ink-3 sm:inline">kamu</span>}
            {counts?.[o.key] != null && <span className={`tnum text-[12px] ${countsFrom === 'sm' ? 'hidden sm:inline' : ''} ${on ? 'text-ink-2' : 'text-ink-3'}`}>{counts[o.key]}</span>}
          </button>
        )
      })}
    </div>
  )
}

export function Countdown({ d, venue, city }: { d: Dashboard; venue: string | null; city: string }) {
  const m = d.nextMilestone
  return (
    <section className="card p-5 sm:p-6">
      <div className="flex items-center justify-between text-[13px] text-ink-2">
        <span className="font-semibold">Hari H</span>
        {d.wedding.estimate && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink-2">tanggal belum fix</span>}
      </div>
      <p className="mt-2 flex items-baseline gap-2">
        <span className="text-[56px] font-semibold leading-none tracking-tight sm:text-[64px]">H-{d.wedding.daysLeft}</span>
        {d.wedding.estimate && <span className="text-[15px] text-ink-3">perkiraan</span>}
      </p>
      <p className="mt-2 text-[14px] text-ink-2">
        {d.wedding.estimate ? `Target ${monthYear(d.wedding.date)}` : dayDate(d.wedding.date)} · {city}{venue ? ` · ${venue}` : ''}
      </p>
      {m && (
        <Link to="/timeline" className="mt-4 flex items-center gap-3 rounded-xl bg-surface-2 p-3 hover:bg-[var(--hairline)]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface text-accent-ink shadow-[0_0_0_1px_var(--ring)]"><Icon name="flag" size={17} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] text-ink-3">Berikutnya</span>
            <span className="block truncate text-[15px] font-semibold">{m.title}</span>
          </span>
          <span className="text-right">
            <span className="block text-[15px] font-semibold">{m.daysLeft === 0 ? 'Hari ini' : `${m.daysLeft} hari`}</span>
            <span className="block text-[12px] text-ink-3">{dayDate(m.resolved)}</span>
          </span>
        </Link>
      )}
    </section>
  )
}

/* ---------- D2 · Progress meters ---------- */

export function ProgressMeters({ d }: { d: Dashboard }) {
  const caption = (m: Dashboard['meters'][number]) =>
    m.key === 'dana' ? `${rpShort(m.done)} dari ${rpShort(m.total)}` : `${m.done} dari ${m.total} ${m.unit}`
  return (
    <>
      {/* Phone: a meter list, one row per ratio, bars aligned (dataviz: meter list). */}
      <section className="card p-4 sm:hidden" aria-label="Progress">
        <ul className="space-y-3.5">
          {d.meters.map((m) => (
            <li key={m.key}>
              <Link to={m.href} className="block">
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <span className="text-[14px] font-medium">{m.label}</span>
                  <span className="text-[12px] text-ink-3"><span className="mr-1.5 text-[15px] font-semibold text-ink">{pct(m.pct)}</span>{caption(m)}</span>
                </div>
                <Meter value={m.pct} label={`${m.label} ${pct(m.pct)}`} />
                {m.note && <span className="mt-1 flex items-center gap-1 text-[11px] text-warning-ink"><Icon name="alert" size={12} />{m.note}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {/* Tablet and laptop: a KPI row of stat tiles. */}
      <div className="hidden grid-cols-2 gap-3 sm:grid lg:grid-cols-4">
        {d.meters.map((m) => (
          <Link key={m.key} to={m.href} className="card block p-4 hover:shadow-[0_0_0_1px_var(--baseline)]">
            <span className="text-[13px] text-ink-2">{m.label}</span>
            <span className="mt-1 block text-[28px] font-semibold leading-tight">{pct(m.pct)}</span>
            <span className="mb-3 block truncate text-[12px] text-ink-3">{caption(m)}</span>
            <Meter value={m.pct} label={`${m.label} ${pct(m.pct)}`} />
            {m.note && <span className="mt-2 flex items-center gap-1 text-[11px] text-warning-ink"><Icon name="alert" size={12} />{m.note}</span>}
          </Link>
        ))}
      </div>
    </>
  )
}

/* ---------- D3 · Tugas minggu ini ---------- */

function TaskRow({ item, today, showOwner, onToggle }: { item: TaskItem; today: string; showOwner: boolean; onToggle: (t: Task) => void }) {
  const t = item.task
  const done = t.status === 'kelar'
  const overdue = !done && item.deadline != null && item.deadline < today
  const behind = !done && isBehindPlan(t, item.deadline, today)
  const days = item.deadline ? diffDays(item.deadline, today) : null
  const editor = useEditor()
  return (
    <li className="flex items-start gap-3 py-2.5">
      <button onClick={() => onToggle(t)} aria-label={done ? `Batalkan kelar: ${t.title}` : `Tandai kelar: ${t.title}`}
        className={`-m-2 grid h-10 w-10 shrink-0 place-items-center rounded-lg`}>
        <span className={`grid h-5 w-5 place-items-center rounded-md border-[1.5px] transition-colors ${done ? 'border-accent bg-accent text-white' : 'border-[var(--baseline)] bg-surface'}`}>
          {done && <Icon name="check" size={13} strokeWidth={3} />}
        </span>
      </button>
      <button onClick={() => editor.openTask(t.id)} className="min-w-0 flex-1 text-left">
        <p className={`text-[14px] leading-snug ${done ? 'text-ink-3 line-through' : ''}`}>{t.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-3">
          <span>{item.workstream.name}</span>
          {showOwner && <OwnerChip pic={t.pic} note={t.pic_note} size="xs" />}
          {t.start_date && t.end_date && <span className="tnum">{weekLabel(t.start_date)}{weekLabel(t.end_date) !== weekLabel(t.start_date) ? ` s/d ${weekLabel(t.end_date)}` : ''}</span>}
        </p>
      </button>
      <div className="shrink-0 text-right text-[12px]">
        {item.deadline && <span className={`flex items-center justify-end gap-1 ${overdue ? 'font-semibold text-critical-ink' : 'text-ink-2'}`}><Icon name="flag" size={12} />{shortDate(item.deadline)}</span>}
        {overdue && <span className="text-critical-ink">terlambat</span>}
        {!overdue && behind && <span className="text-warning-ink">lewat jadwal</span>}
        {!overdue && !behind && days != null && days <= 7 && <span className="text-ink-3">{days === 0 ? 'hari ini' : `${days} hari`}</span>}
      </div>
    </li>
  )
}

export function ThisWeek({ d, who, viewer, setWho, onToggle }: { d: Dashboard; who: Who; viewer: Person; setWho: (w: Who) => void; onToggle: (t: Task) => void }) {
  const counts = { gazza: d.week_counts.gazza, puteri: d.week_counts.puteri, berdua: d.week_counts.berdua, semua: d.week_total }
  const shown = d.thisWeek.slice(0, 5)
  return (
    <Card title="Tugas minggu ini" icon="timeline" href="/timeline" linkLabel="Timeline">
      <SiapaFilter who={who} viewer={viewer} onChange={setWho} counts={counts} />
      <p className="mt-2 text-[12px] text-ink-3">{shortDate(d.week.start)} s/d {shortDate(d.week.end)} · termasuk yang lewat jadwal dan deadline minggu ini</p>
      {shown.length ? (
        <ul className="mt-1 divide-y divide-[var(--hairline)]">
          {shown.map((i) => <TaskRow key={i.task.id} item={i} today={d.today} showOwner={who === 'semua' || who !== i.task.pic} onToggle={onToggle} />)}
        </ul>
      ) : <Empty>Minggu ini kosong untuk filter ini.</Empty>}
      {(d.thisWeek.length > shown.length || d.undatedForWho > 0) && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--hairline)] pt-3 text-[12px]">
          {d.thisWeek.length > shown.length && <Link to="/timeline?view=orang" className="font-semibold text-accent-ink">Lihat semua {d.thisWeek.length} di Timeline</Link>}
          {d.undatedForWho > 0 && <Link to="/timeline?triage=1" className="text-ink-2">{d.undatedForWho} tugas tanpa tanggal · Rapikan</Link>}
        </div>
      )}
    </Card>
  )
}

/* ---------- D4 · Terlambat (only when > 0) ---------- */

export function Overdue({ d, onToggle }: { d: Dashboard; onToggle: (t: Task) => void }) {
  if (!d.overdue.length) return null
  return (
    <Card title={`Terlambat · ${d.overdue.length}`} icon="alert" tone="critical" href="/timeline">
      <ul className="divide-y divide-[var(--hairline)]">
        {d.overdue.slice(0, 5).map((i) => <TaskRow key={i.task.id} item={i} today={d.today} showOwner onToggle={onToggle} />)}
      </ul>
    </Card>
  )
}

/* ---------- D5 · Milestone readiness ---------- */

export function MilestoneReady({ d }: { d: Dashboard }) {
  const m = d.nextMilestone
  const r = d.milestone
  if (!m || !r || !r.total) return null
  const ratio = r.total ? r.done / r.total : 0
  return (
    <Card title={`Menuju ${m.title}`} icon="flag" href="/timeline">
      <div className="flex items-baseline justify-between">
        <p><span className="text-[24px] font-semibold">{r.done}</span><span className="text-[15px] text-ink-2"> / {r.total} siap</span></p>
        <p className="text-[13px] text-ink-2">{m.daysLeft} hari · {dayDate(m.resolved)}</p>
      </div>
      <div className="mt-2"><Meter value={ratio} label={`${m.title}: ${r.done} dari ${r.total} siap`} /></div>
      <ul className="mt-4 grid grid-cols-3 gap-2">
        {(['gazza', 'puteri', 'berdua'] as const).map((p) => (
          <li key={p} className="rounded-xl bg-surface-2 px-3 py-2">
            <OwnerChip pic={p} size="xs" />
            <p className="mt-1 text-[15px] font-semibold tnum">{r.byOwner[p].done}<span className="font-normal text-ink-3"> / {r.byOwner[p].total}</span></p>
          </li>
        ))}
      </ul>
      {r.open.length > 0 && (
        <p className="mt-3 text-[12px] text-ink-3">Belum kelar untuk filter ini: {r.open.slice(0, 4).map((i) => i.task.title).join(', ')}{r.open.length > 4 ? `, +${r.open.length - 4} lagi` : ''}</p>
      )}
    </Card>
  )
}

/* ---------- D7 · Kesehatan budget ---------- */

export function BudgetHealth({ d }: { d: Dashboard }) {
  const b = d.budget
  const scale = Math.max(b.total, b.ceiling)
  const within = Math.min(b.total, b.ceiling) / scale
  const over = Math.max(0, b.total - b.ceiling) / scale
  const status = b.health === 'good' ? 'Dalam plafon' : b.health === 'warning' ? 'Sedikit di atas plafon' : 'Melebihi plafon'
  return (
    <Card title="Kesehatan budget" icon="budget" href="/budget" linkLabel="Budget">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] text-ink-3">Total rencana, termasuk cadangan {Math.round(b.contingency / b.subtotal * 100)}%</p>
          <p className="text-[28px] font-semibold leading-tight">{rpShort(b.total)}</p>
        </div>
        <StatusBadge health={b.health} label={status} />
      </div>
      {/* One bar: the part inside the ceiling, a 2px gap, the part above it. The ceiling is a labelled tick. */}
      <div className="relative mt-4 pb-5">
        <div className="flex h-2 w-full gap-[2px]" role="img" aria-label={`${rp(b.total)} terhadap plafon ${rp(b.ceiling)}`}>
          <div className="h-full rounded-full" style={{ width: `${within * 100}%`, background: 'var(--accent)' }} />
          {over > 0 && <div className="h-full rounded-full" style={{ width: `${over * 100}%`, background: 'var(--critical)' }} />}
        </div>
        <div className="absolute top-[-4px] h-4 w-px bg-[var(--ink-2)]" style={{ left: `${(b.ceiling / scale) * 100}%` }} />
        <span className="absolute top-4 -translate-x-1/2 whitespace-nowrap text-[11px] text-ink-2" style={{ left: `${(b.ceiling / scale) * 100}%` }}>Plafon {rpShort(b.ceiling)}</span>
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
        <div><dt className="text-ink-3">Selisih</dt><dd className={`text-[15px] font-semibold ${b.gap > 0 ? 'text-critical-ink' : 'text-good-ink'}`}>{b.gap > 0 ? '+' : ''}{rpShort(b.gap)}</dd></div>
        <div><dt className="text-ink-3">Sudah dikunci</dt><dd className="text-[15px] font-semibold">{rpShort(b.committed)}</dd></div>
        <div><dt className="text-ink-3">Sudah dibayar</dt><dd className="text-[15px] font-semibold">{rpShort(b.paid)}</dd></div>
      </dl>
      {(b.needsCheck > 0 || b.missingRequired.length > 0 || b.scheduleGaps.length > 0) && (
        <ul className="mt-3 space-y-1 border-t border-[var(--hairline)] pt-3 text-[12px] text-warning-ink">
          {b.needsCheck > 0 && <li className="flex items-center gap-1.5"><Icon name="alert" size={12} />{b.needsCheck} baris perlu dicek</li>}
          {b.missingRequired.length > 0 && <li className="flex items-center gap-1.5"><Icon name="alert" size={12} />{b.missingRequired.length} kategori belum dihitung</li>}
          {b.scheduleGaps.map((g) => (
            <li key={g.vendor.id} className="flex items-center gap-1.5"><Icon name="alert" size={12} />Jadwal bayar {g.vendor.name}: {rpShort(g.scheduled)} dari {rpShort(g.price)}</li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/* ---------- D8 · Kesehatan tabungan ---------- */

export function SavingsHealth({ d, wedMonth }: { d: Dashboard; wedMonth: string }) {
  const s = d.savings
  const status = s.health === 'good' ? 'Cukup' : s.health === 'warning' ? 'Hampir cukup' : `Kurang ${rpShort(-s.gap)}`
  const month = new Date(Date.parse(d.today)).getUTCMonth()
  const monthName = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][month]
  return (
    <Card title="Kesehatan tabungan" icon="wallet" href="/tabungan" linkLabel="Tabungan">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] text-ink-3">Saldo hari ini</p>
          <p className="text-[28px] font-semibold leading-tight">{rpShort(s.balance)}</p>
        </div>
        <StatusBadge health={s.health} label={status} />
      </div>
      <div className="mt-4 space-y-2 text-[13px]">
        <div className="flex justify-between"><span className="text-ink-2">Tersedia sebelum {wedMonth}</span><span className="font-semibold">{rpShort(s.available)}</span></div>
        <Meter value={s.ratio} tone={s.health} label={`Tersedia ${pct(s.ratio)} dari yang masih harus dibayar`} />
        <div className="flex justify-between"><span className="text-ink-2">Masih harus dibayar dari tabungan</span><span className="font-semibold">{rpShort(s.stillToPay)}</span></div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--hairline)] pt-3 text-[12px] text-ink-2">
        <span>Setoran {monthName}:</span>
        {(['gazza', 'puteri'] as const).map((p) => (
          <span key={p} className="flex items-center gap-1.5">
            <OwnerChip pic={p} size="xs" />
            {s.thisMonth.status[p] === 'masuk' ? <span className="flex items-center text-good-ink"><Icon name="check" size={13} strokeWidth={2.5} />masuk</span>
              : s.thisMonth.status[p] === 'terlambat' ? <span className="text-critical-ink">terlambat</span> : <span className="text-ink-3">belum</span>}
          </span>
        ))}
      </div>
      {s.tbdShare && <p className="mt-2 flex items-center gap-1.5 text-[12px] text-warning-ink"><Icon name="alert" size={12} />Pembayar belum ditentukan, semua baris dihitung dari tabungan</p>}
      {s.owed.map((o) => <p key={o.person} className="mt-1 text-[12px] text-ink-3">Piutang: {o.person === 'gazza' ? 'Gazza' : 'Puteri'} {rp(o.amount)}</p>)}
    </Card>
  )
}

/* ---------- D9 · Pembayaran mendatang ---------- */

export function Payments({ d }: { d: Dashboard }) {
  return (
    <Card title="Pembayaran mendatang" icon="calendar" href="/timeline" linkLabel="Di Timeline">
      {d.payments.length ? (
        <ul className="divide-y divide-[var(--hairline)]">
          {d.payments.map((p) => (
            <li key={p.id}><Link to={`/vendor/${p.vendorId}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-surface-2/50">
              <div className="min-w-0">
                <p className="truncate text-[14px]">{p.vendor}</p>
                <p className="text-[12px] text-ink-3">{p.label}</p>
              </div>
              <div className="text-right">
                <p className="text-[14px] font-semibold">{rpShort(p.amount)}</p>
                {p.due ? <p className="text-[12px] text-ink-2">{dayDate(p.due)}</p> : <p className="flex items-center justify-end gap-1 text-[12px] text-warning-ink"><Icon name="question" size={12} />tanggal belum ada</p>}
              </div>
            </Link></li>
          ))}
        </ul>
      ) : <Empty>Tidak ada pembayaran dalam 60 hari.</Empty>}
    </Card>
  )
}

/* ---------- D10 · Tamu ---------- */

export function Guests({ d }: { d: Dashboard }) {
  const g = d.guests
  const ratio = g.count / g.pax
  const status = g.health === 'good' ? 'Muat di paket' : g.health === 'warning' ? `${g.over} di atas paket` : `${g.over} di atas paket`
  const parts = [
    { name: 'Pasti', value: g.pasti, color: 'var(--ord-1)' },
    { name: 'Mungkin', value: g.mungkin, color: 'var(--ord-2)' },
    { name: 'Kayaknya enggak', value: g.enggak, color: 'var(--ord-3)' },
  ]
  return (
    <Card title="Tamu" icon="guests" href="/undangan" linkLabel="Undangan">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] text-ink-3">{MODE_LABEL[g.mode]}</p>
          <p className="text-[28px] font-semibold leading-tight">{g.count} <span className="text-[15px] font-normal text-ink-2">orang</span></p>
        </div>
        <StatusBadge health={g.health} label={status} />
      </div>
      <div className="mt-3 flex items-center justify-between text-[12px] text-ink-2">
        <span>Paket {g.venueName ?? 'venue'}</span><span className="tnum">{g.count} / {g.pax} pax</span>
      </div>
      <div className="mt-1.5"><Meter value={ratio} tone={g.health} label={`${g.count} dari ${g.pax} pax`} /></div>
      {g.over > 0 && <p className="mt-2 text-[12px] text-ink-2">+{g.over} pax × {rpShort(g.cost / g.over)} = <span className="font-semibold text-ink">{rpShort(g.cost)}</span> di budget</p>}
      <div className="mt-4"><SegmentedBar parts={parts} label="Semua tamu menurut kemungkinan datang" /></div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
        {parts.map((p) => <li key={p.name} className="flex items-center gap-1.5"><Swatch color={p.color} />{p.name} <span className="tnum font-semibold text-ink">{p.value}</span></li>)}
        <li className="text-ink-3">dari {g.total}</li>
      </ul>
      <p className="mt-3 border-t border-[var(--hairline)] pt-3 text-[12px] text-ink-2">Sisi Gazza {g.gazzaSide} · Sisi Puteri {g.puteriSide} <span className="text-ink-3">({MODE_LABEL[g.mode].toLowerCase()}, masing-masing termasuk Bersama)</span></p>
    </Card>
  )
}

/* ---------- D11 · Keputusan terbuka ---------- */

const decisionIcon: Record<DecisionItem['kind'], string> = { question: 'question', categories: 'layers', disagreement: 'split', both_yes: 'check', role: 'user' }

export function Decisions({ d }: { d: Dashboard }) {
  const rows = d.decisions.slice(0, 5)
  return (
    <Card title="Keputusan terbuka" icon="question" href="/budget">
      {rows.length ? (
        <ul className="divide-y divide-[var(--hairline)]">
          {rows.map((r, i) => (
            <li key={i}>
              <Link to={r.href} className="flex items-start gap-3 py-2.5">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2"><Icon name={decisionIcon[r.kind]} size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] leading-snug">{r.text}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2.5 text-[12px] text-ink-3">
                    {r.owner && <OwnerChip pic={r.owner} size="xs" />}
                    {r.detail && <span>{r.detail}</span>}
                  </span>
                </span>
                {r.impact != null && <span className="shrink-0 text-[12px] font-semibold text-ink-2">{rpShort(r.impact)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : <Empty>Tidak ada keputusan yang menunggu.</Empty>}
    </Card>
  )
}

/* ---------- D6 · Progress per workstream (meter list) ---------- */

export function Workstreams({ d }: { d: Dashboard }) {
  return (
    <Card title="Progress per workstream" icon="layers" href="/timeline">
      <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {d.workstreams.map(({ ws, p, overdue, undated }) => (
          <li key={ws.id}>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px]">
              <span className="flex min-w-0 items-center gap-2"><span className="truncate">{ws.name}</span><OwnerChip pic={ws.pic} size="xs" /></span>
              <span className="tnum shrink-0 text-ink-2">{p.done}/{p.total}</span>
            </div>
            <Meter value={p.pct} height={6} label={`${ws.name}: ${p.done} dari ${p.total}`} />
            {(overdue > 0 || undated > 0) && (
              <p className="mt-1 text-[11px] text-ink-3">
                {overdue > 0 && <span className="text-critical-ink">{overdue} terlambat</span>}
                {overdue > 0 && undated > 0 && ' · '}
                {undated > 0 && `${undated} tanpa tanggal`}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

/* ---------- D12 · Akan datang, D13 · Aktivitas ---------- */

export function Upcoming({ d, items }: { d: Dashboard; items: { date: string; title: string; detail: string }[] }) {
  return (
    <Card title="Akan datang · 14 hari" icon="bell" href="/pengingat">
      {items.length ? (
        <ul className="space-y-2.5">
          {items.map((i, k) => (
            <li key={k} className="flex gap-3">
              <span className="w-14 shrink-0 text-[12px] font-semibold text-ink-2">{diffDays(i.date, d.today) === 0 ? 'Hari ini' : shortDate(i.date)}</span>
              <span className="min-w-0 text-[13px]"><span className="block">{i.title}</span><span className="block text-[12px] text-ink-3">{i.detail}</span></span>
            </li>
          ))}
        </ul>
      ) : <Empty>Tidak ada tanggal dalam 14 hari.</Empty>}
    </Card>
  )
}

export function Activity({ entries }: { entries: { text: string; when: string }[] }) {
  return (
    <Card title="Aktivitas terbaru" icon="activity">
      {entries.length ? (
        <ul className="space-y-2 text-[13px]">{entries.map((e, i) => <li key={i} className="flex justify-between gap-3"><span>{e.text}</span><span className="shrink-0 text-ink-3">{e.when}</span></li>)}</ul>
      ) : <Empty>Belum ada aktivitas. Perubahan dari kalian berdua muncul di sini.</Empty>}
    </Card>
  )
}
