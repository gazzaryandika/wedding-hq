import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../../lib/data/store'
import type { Milestone, Person, Pic, Reminder, Task, TaskStatus } from '../../lib/types'
import { addDays, addMonths, dayDate, diffDays, firstOfMonth, milestoneDate, todayIn, weddingDay } from '../../lib/calc/dates'
import { effectiveDeadline } from '../../lib/calc/tasks'
import { monthLabel, weekOf, weeksBetween, type MonthWeek } from '../../lib/calc/weeks'
import { Sheet } from '../../components/overlays'
import { Icon } from '../../components/Icon'
import { OwnerChip } from '../../components/ui'

const STATUS: { key: TaskStatus; label: string }[] = [
  { key: 'belum', label: 'Belum' }, { key: 'jalan', label: 'Jalan' }, { key: 'nunggu', label: 'Nunggu' },
  { key: 'kelar', label: 'Kelar' }, { key: 'batal', label: 'Batal' },
]
const OWNERS: Pic[] = ['gazza', 'puteri', 'berdua', 'lainnya']
const PRIORITY = [{ v: 1, l: 'Tinggi' }, { v: 2, l: 'Sedang' }, { v: 3, l: 'Rendah' }] as const
const DEFAULT_OFFSETS = [3, 0]
const OFFSET_CHOICES = [14, 7, 3, 1, 0]

type DeadlineMode = 'akhir' | 'tanggal' | 'milestone' | 'relatif'

function deadlineMode(t: Task): DeadlineMode {
  if (t.deadline_follows_milestone && t.milestone_id) return 'milestone'
  if (t.deadline_rule) return 'relatif'
  if (t.deadline) return 'tanggal'
  return 'akhir'
}

export function TaskEditor({ open, onClose, onCreated }: {
  open: { mode: 'edit'; id: string; focus?: 'waktu' | 'pengingat' } | { mode: 'new'; defaults: Partial<Task> }
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const { snapshot, viewer, viewerId, insert, updateTask, remove, update } = useStore()
  const existing = open.mode === 'edit' ? snapshot?.tasks.find((t) => t.id === open.id) : undefined

  const blank = useMemo<Task | null>(() => {
    if (!snapshot || open.mode !== 'new') return null
    const ws = snapshot.workstreams.find((w) => w.id === open.defaults.workstream_id) ?? snapshot.workstreams[0]
    return {
      id: crypto.randomUUID(), workstream_id: ws.id, title: '', description: null, pic: ws.pic, pic_note: null,
      priority: ws.priority, status: 'belum', start_date: null, end_date: null, deadline: null, deadline_rule: null,
      deadline_follows_milestone: false, milestone_id: null, remind_enabled: true, remind_offsets: null, remind_time: null,
      remind_on_start: false, remind_both: false, vendor_id: null, sort_order: 999, completed_at: null, completed_by: null,
      ...open.defaults,
    } as Task
  }, [snapshot, open])

  const [draft, setDraft] = useState<Task | null>(existing ?? blank)
  useEffect(() => { if (existing) setDraft(existing) }, [existing])
  const waktuRef = useRef<HTMLDivElement>(null)
  const remindRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open.mode !== 'edit' || !open.focus) return
    const el = open.focus === 'waktu' ? waktuRef.current : remindRef.current
    window.setTimeout(() => el?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }, [open])

  if (!snapshot || !draft) return null
  const isNew = open.mode === 'new'
  const t = draft
  const ms = new Map(snapshot.milestones.map((m) => [m.id, m]))
  const eff = effectiveDeadline(t, ms, snapshot.settings)
  const tz = snapshot.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const today = todayIn(tz)

  /** Change fields: saved straight away for an existing task, kept in the draft for a new one. */
  const set = (patch: Partial<Task>, label?: string) => {
    setDraft({ ...t, ...patch })
    if (!isNew) void updateTask(t.id, patch, label)
  }

  const create = async () => {
    if (!t.title.trim()) return
    await insert('tasks', { ...t, title: t.title.trim() } as unknown as { id: string }, `Tugas ditambah: ${t.title.trim()}`)
    onCreated(t.id)
  }

  const del = async () => {
    onClose()
    await remove('tasks', t.id, `Dihapus: ${t.title}`)
  }

  const other: Person = viewer === 'gazza' ? 'puteri' : 'gazza'
  const otherName = other === 'gazza' ? 'Gazza' : 'Puteri'

  return (
    <Sheet open onClose={onClose}
      title={
        <div>
          <p className="text-[12px] text-ink-3">{isNew ? 'Tugas baru' : snapshot.workstreams.find((w) => w.id === t.workstream_id)?.name}</p>
          <textarea value={t.title} rows={1} autoFocus={isNew} placeholder="Nama tugas"
            onChange={(e) => setDraft({ ...t, title: e.target.value })}
            onBlur={() => { if (!isNew && existing && t.title.trim() && t.title !== existing.title) void updateTask(t.id, { title: t.title.trim() }) }}
            className="mt-0.5 w-full resize-none bg-transparent text-[18px] font-semibold leading-snug outline-none [field-sizing:content]" />
        </div>
      }
      footer={isNew ? (
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2 hover:bg-surface-2">Batal</button>
          <button onClick={create} disabled={!t.title.trim()} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Tambah tugas</button>
        </div>
      ) : (
        <div className="flex items-center justify-between text-[12px] text-ink-3">
          <span>Tersimpan otomatis</span>
          <button onClick={del} className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-[13px] text-critical-ink hover:bg-critical-wash">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>Hapus
          </button>
        </div>
      )}>
      {/* 1. Basics */}
      <Field label="Status">
        <Chips value={t.status} options={STATUS.map((s) => ({ v: s.key, l: s.label }))}
          onChange={(v) => set(v === 'kelar' ? { status: v, completed_at: new Date().toISOString(), completed_by: viewerId } : { status: v as TaskStatus, completed_at: null, completed_by: null }, v === 'kelar' ? `Kelar: ${t.title}` : undefined)} />
      </Field>
      <Field label="Siapa">
        <div className="flex flex-wrap gap-1.5">
          {OWNERS.map((o) => (
            <button key={o} onClick={() => set({ pic: o }, t.pic !== o && !isNew ? `${t.title} dipindah ke ${o === 'gazza' ? 'Gazza' : o === 'puteri' ? 'Puteri' : o === 'berdua' ? 'Berdua' : 'Lainnya'}` : undefined)}
              aria-pressed={t.pic === o}
              className={`rounded-lg px-3 py-2 ${t.pic === o ? 'bg-accent-wash shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2'}`}>
              <OwnerChip pic={o} />
            </button>
          ))}
        </div>
        {t.pic === 'lainnya' && (
          <input defaultValue={t.pic_note ?? ''} placeholder="Nama, misalnya Mama" onBlur={(e) => set({ pic_note: e.target.value || null })}
            className="mt-2 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[14px]" />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Workstream">
          <select value={t.workstream_id} onChange={(e) => set({ workstream_id: e.target.value })} className="w-full rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px]">
            {snapshot.workstreams.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </Field>
        <Field label="Prioritas">
          <select value={t.priority} onChange={(e) => set({ priority: Number(e.target.value) as 1 | 2 | 3 })} className="w-full rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px]">
            {PRIORITY.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}
          </select>
        </Field>
      </div>

      {/* 2. Waktu */}
      <div ref={waktuRef} className="mt-2 border-t border-[var(--hairline)] pt-4">
        <h3 className="mb-3 text-[13px] font-semibold text-ink-2">Waktu</h3>
        <Period task={t} today={today} wedding={weddingDay(snapshot.settings).date} onChange={(p) => set(p)} />
        <Deadline task={t} milestones={snapshot.milestones} today={today} snapshot={snapshot} onChange={(p) => set(p)} />
        <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink-2">
          {summary(t, eff, ms, snapshot)}
          {t.end_date && eff && t.end_date > eff && <span className="mt-1 flex items-center gap-1 text-critical-ink"><Icon name="alert" size={13} />Periode melewati deadline</span>}
        </p>
      </div>

      {/* 3. Pengingat */}
      <div ref={remindRef} className="mt-5 border-t border-[var(--hairline)] pt-4">
        <Reminders task={t} eff={eff} today={today} onChange={(p) => set(p)} isNew={isNew}
          milestone={t.milestone_id ? ms.get(t.milestone_id) ?? null : null} />
      </div>

      {/* 4. More */}
      <div className="mt-5 border-t border-[var(--hairline)] pt-4">
        <Field label="Catatan">
          <textarea defaultValue={t.description ?? ''} rows={3} placeholder="Detail, link Miro, apa saja"
            onBlur={(e) => { const v = e.target.value || null; if (v !== t.description) set({ description: v }) }}
            className="w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[14px]" />
        </Field>
        <Field label="Vendor">
          <select value={t.vendor_id ?? ''} onChange={(e) => set({ vendor_id: e.target.value || null })} className="w-full rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px]">
            <option value="">Tidak ada</option>
            {snapshot.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </Field>
        {!isNew && (
          <div className="mt-2 space-y-1 text-[12px] text-ink-3">
            {(t as Task & { source_ref?: string }).source_ref && <p>Diimpor dari Google Sheet</p>}
            {t.completed_at && <p>Kelar {dayDate(t.completed_at.slice(0, 10))}{t.completed_by ? ` oleh ${snapshot.profiles.find((p) => p.id === t.completed_by)?.display_name ?? ''}` : ''}</p>}
          </div>
        )}
      </div>
      <ManualReminders task={t} isNew={isNew} onAdd={(r) => insert('reminders', r as unknown as { id: string }, 'Pengingat ditambah')}
        onRemove={(id) => remove('reminders', id, 'Pengingat dihapus')} reminders={snapshot.reminders.filter((r) => r.entity_type === 'task' && r.entity_id === t.id)}
        viewer={viewer!} other={other} otherName={otherName} tz={tz} update={update} />
    </Sheet>
  )
}

function summary(t: Task, eff: string | null, ms: Map<string, Milestone>, s: { settings: Parameters<typeof milestoneDate>[1] }): string {
  const parts: string[] = []
  if (t.start_date && t.end_date) parts.push(`Jalan ${dayDate(t.start_date)} s/d ${dayDate(t.end_date)}`)
  if (eff) {
    const m = t.deadline_follows_milestone && t.milestone_id ? ms.get(t.milestone_id) : null
    const est = t.deadline_rule && !s.settings.wedding_date ? ' (perkiraan)' : ''
    parts.push(`deadline ${dayDate(eff)}${m ? ` (${m.title})` : ''}${est}`)
  }
  return parts.length ? parts.join(' · ') : 'Belum ada periode atau deadline'
}

/* ---------- Period: dates or week chips ---------- */

function Period({ task, today, wedding, onChange }: { task: Task; today: string; wedding: string; onChange: (p: Partial<Task>) => void }) {
  const [mode, setMode] = useState<'minggu' | 'tanggal'>('minggu')
  const [pick, setPick] = useState<MonthWeek | null>(null)
  const weeks = useMemo(() => weeksBetween(addMonths(firstOfMonth(today), -1), wedding), [today, wedding])
  const startKey = task.start_date ? weekOf(task.start_date).key : null
  const endKey = task.end_date ? weekOf(task.end_date).key : null
  const inRange = (w: MonthWeek) => !!task.start_date && !!task.end_date && w.end >= task.start_date && w.start <= task.end_date
  const tapWeek = (w: MonthWeek) => {
    if (!pick) { setPick(w); onChange({ start_date: w.start, end_date: w.end }); return }
    const [a, b] = w.start < pick.start ? [w, pick] : [pick, w]
    onChange({ start_date: a.start, end_date: b.end })
    setPick(null)
  }
  const weeksLen = task.start_date && task.end_date ? Math.round((diffDays(task.end_date, task.start_date) + 1) / 7) : 0

  const byMonth = new Map<string, MonthWeek[]>()
  for (const w of weeks) byMonth.set(w.month, [...(byMonth.get(w.month) ?? []), w])

  return (
    <Field label="Periode" right={
      <div className="flex rounded-lg bg-surface-2 p-0.5 text-[12px]">
        {(['minggu', 'tanggal'] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={`rounded-md px-2.5 py-1 ${mode === m ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{m === 'minggu' ? 'Minggu' : 'Tanggal'}</button>
        ))}
      </div>
    }>
      {mode === 'tanggal' ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[12px] text-ink-3">Dari
            <input type="date" value={task.start_date ?? ''} onChange={(e) => {
              const s = e.target.value || null
              onChange({ start_date: s, end_date: s && task.end_date && task.end_date < s ? s : task.end_date ?? s })
            }} className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px] text-ink" />
          </label>
          <label className="text-[12px] text-ink-3">Sampai
            <input type="date" value={task.end_date ?? ''} min={task.start_date ?? undefined} onChange={(e) => onChange({ end_date: e.target.value || null, start_date: task.start_date ?? e.target.value ?? null })}
              className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px] text-ink" />
          </label>
        </div>
      ) : (
        <div>
          <p className="mb-2 text-[12px] text-ink-3">{pick ? `Mulai ${pick.label}. Ketuk minggu terakhir.` : 'Ketuk minggu pertama, lalu minggu terakhir.'}</p>
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {[...byMonth.entries()].map(([m, ws]) => (
              <div key={m} className="flex items-center gap-1.5">
                <span className="w-16 shrink-0 text-[12px] text-ink-3">{monthLabel(m, true)}</span>
                {ws.map((w) => {
                  const on = inRange(w)
                  const edge = w.key === startKey || w.key === endKey
                  return (
                    <button key={w.key} onClick={() => tapWeek(w)} aria-pressed={on}
                      className={`h-8 flex-1 rounded-md text-[12px] tnum ${edge ? 'bg-accent font-semibold text-white' : on ? 'bg-accent-wash text-accent-ink' : 'bg-surface-2 text-ink-2 hover:bg-[var(--hairline)]'} ${w.end < today ? 'opacity-60' : ''}`}>
                      W{w.w}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mt-2 flex items-center justify-between text-[12px] text-ink-3">
        <span>{task.start_date && task.end_date ? `${weekOf(task.start_date).label} s/d ${weekOf(task.end_date).label} · ${weeksLen || 1} minggu` : 'Tanpa periode'}</span>
        {(task.start_date || task.end_date) && <button onClick={() => { setPick(null); onChange({ start_date: null, end_date: null }) }} className="text-ink-2 hover:text-ink">Hapus periode</button>}
      </div>
    </Field>
  )
}

/* ---------- Deadline: four modes ---------- */

function Deadline({ task, milestones, today, snapshot, onChange }: { task: Task; milestones: Milestone[]; today: string; snapshot: { settings: Parameters<typeof milestoneDate>[1] }; onChange: (p: Partial<Task>) => void }) {
  const m = deadlineMode(task)
  const opts: { v: DeadlineMode; l: string }[] = [
    { v: 'akhir', l: 'Sama dengan akhir periode' }, { v: 'tanggal', l: 'Tanggal' }, { v: 'milestone', l: 'Ikut milestone' }, { v: 'relatif', l: 'Relatif ke hari H' },
  ]
  const choose = (v: DeadlineMode) => {
    if (v === 'akhir') onChange({ deadline: null, deadline_rule: null, deadline_follows_milestone: false })
    if (v === 'tanggal') onChange({ deadline: task.deadline ?? task.end_date ?? addDays(today, 7), deadline_rule: null, deadline_follows_milestone: false })
    if (v === 'milestone') {
      const id = task.milestone_id ?? milestones.find((x) => !x.done_at && !x.is_system)?.id ?? milestones[0]?.id ?? null
      const d = id ? milestoneDate(milestones.find((x) => x.id === id)!, snapshot.settings) : null
      onChange({ milestone_id: id, deadline_follows_milestone: true, deadline_rule: null, deadline: d })
    }
    if (v === 'relatif') onChange({ deadline_rule: task.deadline_rule ?? 'H-30', deadline_follows_milestone: false, deadline: null })
  }
  const relDays = task.deadline_rule ? Number(task.deadline_rule.slice(2)) : 30
  return (
    <Field label="Deadline">
      <div className="grid grid-cols-2 gap-1.5">
        {opts.map((o) => (
          <button key={o.v} onClick={() => choose(o.v)} aria-pressed={m === o.v}
            className={`rounded-lg px-2.5 py-2 text-left text-[13px] ${m === o.v ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`}>
            {o.l}
          </button>
        ))}
      </div>
      {m === 'tanggal' && (
        <input type="date" value={task.deadline ?? ''} onChange={(e) => onChange({ deadline: e.target.value || null })}
          className="mt-2 w-full rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px]" />
      )}
      {m === 'relatif' && (
        <label className="mt-2 flex items-center gap-2 text-[14px]">
          H-<input type="number" min={0} value={relDays} onChange={(e) => onChange({ deadline_rule: `H-${Math.max(0, Number(e.target.value) || 0)}` })}
            className="w-20 rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 tnum" />
          <span className="text-[13px] text-ink-3">hari sebelum hari H</span>
        </label>
      )}
      {(m === 'milestone' || task.milestone_id) && (
        <label className="mt-2 block text-[12px] text-ink-3">Milestone
          <select value={task.milestone_id ?? ''} onChange={(e) => {
            const id = e.target.value || null
            onChange({ milestone_id: id, ...(m === 'milestone' && !id ? { deadline_follows_milestone: false } : {}) })
          }} className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px] text-ink">
            <option value="">Tidak ada</option>
            {milestones.map((x) => {
              const d = milestoneDate(x, snapshot.settings)
              return <option key={x.id} value={x.id}>{x.title}{d ? ` · ${dayDate(d)}` : ''}</option>
            })}
          </select>
        </label>
      )}
    </Field>
  )
}

/* ---------- Reminders for this task (P11 §6.7, sent by P17) ---------- */

function Reminders({ task, eff, today, onChange, milestone, isNew }: {
  task: Task; eff: string | null; today: string; onChange: (p: Partial<Task>) => void; milestone: Milestone | null; isNew: boolean
}) {
  const ridesMilestone = task.deadline_follows_milestone && !!milestone?.remind_tasks && task.remind_offsets == null && !task.remind_on_start && !task.remind_both
  const offsets = task.remind_offsets ?? DEFAULT_OFFSETS
  const time = task.remind_time ?? '08:00'
  const owner = task.pic === 'berdua' || task.pic === 'lainnya' ? 'kalian berdua' : task.pic === 'gazza' ? 'Gazza' : 'Puteri'
  const toggleOffset = (d: number) => {
    const next = offsets.includes(d) ? offsets.filter((x) => x !== d) : [...offsets, d].sort((a, b) => b - a)
    onChange({ remind_offsets: sameAsDefault(next) ? null : next })
  }

  // Next reminder that will fire, for the line at the bottom.
  const next = useMemo(() => {
    if (!task.remind_enabled) return null
    const c: string[] = []
    if (eff) for (const d of offsets) c.push(addDays(eff, -d))
    if (task.remind_on_start && task.start_date) c.push(task.start_date)
    return c.filter((d) => d >= today).sort()[0] ?? null
  }, [task, eff, offsets, today])

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-ink-2">Pengingat</h3>
        <Toggle on={task.remind_enabled} onChange={(v) => onChange({ remind_enabled: v })} label="Pengingat otomatis" />
      </div>
      {!task.remind_enabled ? <p className="text-[13px] text-ink-3">Pengingat otomatis mati untuk tugas ini.</p> : ridesMilestone ? (
        <div className="rounded-lg bg-surface-2 px-3 py-2.5 text-[13px]">
          <p><span className="font-semibold">Ikut pengingat milestone.</span> {milestone?.title} mengirim satu push per orang, 7, 3 dan 1 hari sebelumnya, berisi semua tugas yang belum kelar.</p>
          <button onClick={() => onChange({ remind_offsets: DEFAULT_OFFSETS })} className="mt-2 text-[13px] font-semibold text-accent-ink">Atur sendiri</button>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-[12px] text-ink-3">Hari sebelum deadline, ke {owner}</p>
            <div className="flex flex-wrap gap-1.5">
              {OFFSET_CHOICES.map((d) => (
                <button key={d} onClick={() => toggleOffset(d)} aria-pressed={offsets.includes(d)}
                  className={`rounded-lg px-3 py-1.5 text-[13px] ${offsets.includes(d) ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`}>
                  {d === 0 ? 'Hari H' : `H-${d}`}
                </button>
              ))}
              <input type="time" value={time} onChange={(e) => onChange({ remind_time: e.target.value === '08:00' ? null : e.target.value })}
                className="rounded-lg border border-[var(--baseline)] bg-surface px-2 py-1 text-[13px]" aria-label="Jam pengingat" />
            </div>
          </div>
          <Check on={task.remind_on_start} onChange={(v) => onChange({ remind_on_start: v })} label={`Ingatkan saat mulai${task.start_date ? ` (${dayDate(task.start_date)})` : ''}`} />
          {(task.pic === 'gazza' || task.pic === 'puteri') && (
            <Check on={task.remind_both} onChange={(v) => onChange({ remind_both: v })} label={`Ingatkan ${task.pic === 'gazza' ? 'Puteri' : 'Gazza'} juga`} />
          )}
        </div>
      )}
      {task.remind_enabled && !isNew && (
        <p className="mt-3 text-[12px] text-ink-3">
          {ridesMilestone ? 'Push berikutnya datang dari milestone.' : next ? `Berikutnya: ${dayDate(next)}, ${time} (zona waktu masing-masing)` : eff ? 'Tidak ada pengingat lagi sebelum deadline.' : 'Set periode atau deadline agar pengingat bisa jalan.'}
        </p>
      )}
    </div>
  )
}

function sameAsDefault(a: number[]) {
  return a.length === DEFAULT_OFFSETS.length && a.every((x, i) => x === DEFAULT_OFFSETS[i])
}

function ManualReminders({ task, isNew, reminders, onAdd, onRemove, viewer, other, otherName, tz }: {
  task: Task; isNew: boolean; reminders: Reminder[]; onAdd: (r: Reminder) => void; onRemove: (id: string) => void
  viewer: Person; other: Person; otherName: string; tz: string; update: unknown
}) {
  const [adding, setAdding] = useState(false)
  const [date, setDate] = useState(() => addDays(todayIn(tz), 1))
  const [time, setTime] = useState('09:00')
  const [msg, setMsg] = useState('')
  const [who, setWho] = useState<'saya' | 'dia' | 'berdua'>('saya')
  if (isNew) return null
  const save = () => {
    onAdd({
      id: crypto.randomUUID(), title: msg.trim() || task.title, remind_at: `${date}T${time}:00`,
      recipients: who === 'saya' ? [viewer] : who === 'dia' ? [other] : ['gazza', 'puteri'],
      entity_type: 'task', entity_id: task.id, status: 'aktif',
    })
    setAdding(false); setMsg('')
  }
  return (
    <div className="mt-4">
      {reminders.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {reminders.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[13px]">
              <span className="min-w-0"><span className="block truncate">{r.title}</span><span className="text-[12px] text-ink-3">{dayDate(r.remind_at.slice(0, 10))} {r.remind_at.slice(11, 16)} · {r.recipients.length === 2 ? 'berdua' : r.recipients[0] === 'gazza' ? 'Gazza' : 'Puteri'}</span></span>
              <button onClick={() => onRemove(r.id)} className="shrink-0 text-[12px] text-ink-3 hover:text-critical-ink">Hapus</button>
            </li>
          ))}
        </ul>
      )}
      {!adding ? (
        <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 text-[13px] font-semibold text-accent-ink"><Icon name="plus" size={15} />Pengingat lain</button>
      ) : (
        <div className="space-y-2 rounded-xl bg-surface-2 p-3">
          <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={`Pesan (default: ${task.title})`} className="w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[14px]" />
          <div className="flex gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="flex-1 rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px]" />
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-28 rounded-lg border border-[var(--baseline)] bg-surface px-2.5 py-2 text-[14px]" />
          </div>
          <Chips value={who} options={[{ v: 'saya', l: 'Saya' }, { v: 'dia', l: otherName }, { v: 'berdua', l: 'Berdua' }]} onChange={(v) => setWho(v as typeof who)} />
          <div className="flex justify-end gap-2">
            <button onClick={() => setAdding(false)} className="rounded-lg px-3 py-2 text-[13px] text-ink-2">Batal</button>
            <button onClick={save} className="rounded-lg bg-accent px-3 py-2 text-[13px] font-semibold text-white">Simpan</button>
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------- small controls ---------- */

function Field({ label, children, right }: { label: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4">
      <div className="mb-1.5 flex items-center justify-between"><span className="text-[12px] font-medium text-ink-3">{label}</span>{right}</div>
      {children}
    </div>
  )
}

function Chips<T extends string>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.v} onClick={() => onChange(o.v)} aria-pressed={value === o.v}
          className={`rounded-lg px-3 py-1.5 text-[13px] ${value === o.v ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`}>{o.l}</button>
      ))}
    </div>
  )
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-6 w-10 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-[var(--baseline)]'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  )
}

function Check({ on, onChange, label, hidden }: { on: boolean; onChange: (v: boolean) => void; label: string; hidden?: boolean }) {
  if (hidden) return null
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-[14px]">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />{label}
    </label>
  )
}
