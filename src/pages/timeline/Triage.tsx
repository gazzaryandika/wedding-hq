import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Person, Task } from '../../lib/types'
import { dayDate } from '../../lib/calc/dates'
import { isOpen } from '../../lib/calc/tasks'
import { weekOf, weeksBetween } from '../../lib/calc/weeks'
import { useStore } from '../../lib/data/store'
import { Icon } from '../../components/Icon'
import { OwnerChip } from '../../components/ui'
import type { Item } from './model'
import { periodLabel } from './parts'

/**
 * Triage (P11 §6.8): one card at a time, oldest first. Kelar, Masih jalan, Pindah, Batal.
 * This is how progress that was never written down gets into the app.
 */
export function needsTriage(i: Item, today: string): boolean {
  return i.task.status === 'belum' && (i.undated || i.overdue || i.behind || (!!i.task.end_date && i.task.end_date < today))
}

export function Triage({ items, today, viewer, wedding, onClose }: { items: Item[]; today: string; viewer: Person; wedding: string; onClose: () => void }) {
  const { updateTask, viewerId } = useStore()
  const [who, setWho] = useState<'saya' | 'semua'>('saya')
  const queue = useMemo(() => items
    .filter((i) => needsTriage(i, today))
    .filter((i) => who === 'semua' || i.task.pic === viewer || i.task.pic === 'berdua')
    .sort((a, b) => (a.task.end_date ?? a.eff ?? '0000').localeCompare(b.task.end_date ?? b.eff ?? '0000')),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [who])
  const [idx, setIdx] = useState(0)
  const [panel, setPanel] = useState<null | 'kelar' | 'pindah'>(null)
  const [doneDate, setDoneDate] = useState(today)
  const [pick, setPick] = useState<string | null>(null)
  const weeks = useMemo(() => weeksBetween(today, wedding).slice(0, 24), [today, wedding])

  const cur = queue[idx]
  const next = () => { setPanel(null); setPick(null); setDoneDate(today); setIdx((n) => n + 1) }
  const apply = (patch: Partial<Task>, label: string) => { void updateTask(cur.task.id, patch, label); next() }

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-page">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
        <div>
          <p className="text-[15px] font-semibold">Rapikan tugas lama</p>
          <p className="text-[12px] text-ink-3 tnum">{Math.min(idx + 1, queue.length)} / {queue.length}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-surface-2 p-0.5 text-[12px]">
            {(['saya', 'semua'] as const).map((w) => (
              <button key={w} onClick={() => { setWho(w); setIdx(0) }} className={`rounded-md px-2.5 py-1 ${who === w ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{w === 'saya' ? 'Punyaku' : 'Semua'}</button>
            ))}
          </div>
          <button onClick={onClose} className="rounded-lg px-3 py-2 text-[14px] font-semibold text-accent-ink hover:bg-surface-2">Selesai</button>
        </div>
      </header>
      <div className="h-1 bg-surface-2"><div className="h-full bg-accent transition-[width]" style={{ width: `${queue.length ? (idx / queue.length) * 100 : 100}%` }} /></div>

      <main className="flex flex-1 items-start justify-center overflow-y-auto px-4 py-6">
        {!cur ? (
          <div className="card max-w-md p-8 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-accent-wash text-accent-ink"><Icon name="check" size={24} strokeWidth={2.5} /></span>
            <p className="mt-4 text-[17px] font-semibold">Rapi</p>
            <p className="mt-1 text-[14px] text-ink-2">Tidak ada tugas lama lagi untuk filter ini.</p>
            <button onClick={onClose} className="mt-5 rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white">Kembali ke Timeline</button>
          </div>
        ) : (
          <div className="w-full max-w-md">
            <article className="card p-5">
              <p className="text-[12px] text-ink-3">{cur.ws.name}</p>
              <h2 className="mt-1 text-[20px] font-semibold leading-snug">{cur.task.title}</h2>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
                <OwnerChip pic={cur.task.pic} />
                <span>{periodLabel(cur.task) ?? 'Tanpa periode'}</span>
                {cur.eff && <span className="flex items-center gap-1"><Icon name="flag" size={13} />{dayDate(cur.eff)}</span>}
              </div>
            </article>

            {panel === 'kelar' ? (
              <div className="card mt-3 p-4">
                <label className="text-[13px] text-ink-2">Kelar tanggal
                  <input type="date" value={doneDate} max={today} onChange={(e) => setDoneDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px]" />
                </label>
                <div className="mt-3 flex justify-end gap-2">
                  <button onClick={() => setPanel(null)} className="rounded-lg px-3 py-2 text-[14px] text-ink-2">Batal</button>
                  <button onClick={() => apply({ status: 'kelar', completed_at: `${doneDate}T12:00:00Z`, completed_by: viewerId }, `Kelar: ${cur.task.title}`)} className="rounded-lg bg-accent px-4 py-2 text-[14px] font-semibold text-white">Simpan</button>
                </div>
              </div>
            ) : panel === 'pindah' ? (
              <div className="card mt-3 p-4">
                <p className="mb-2 text-[13px] text-ink-2">{pick ? 'Ketuk minggu terakhir' : 'Ketuk minggu mulai'}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {weeks.map((w) => (
                    <button key={w.key} onClick={() => {
                      if (!pick) { setPick(w.key); return }
                      const a = weeks.find((x) => x.key === pick)!
                      const [s, e] = a.start <= w.start ? [a, w] : [w, a]
                      apply({ start_date: s.start, end_date: e.end, status: 'belum' }, `${cur.task.title}: ${s.label}${s.key !== e.key ? ` s/d ${e.label}` : ''}`)
                    }}
                      className={`rounded-md py-2 text-[12px] ${pick === w.key ? 'bg-accent font-semibold text-white' : 'bg-surface-2 text-ink-2'}`}>{w.label}</button>
                  ))}
                </div>
                <div className="mt-3 flex justify-between">
                  <span className="text-[12px] text-ink-3">{pick ? `Mulai ${weekOf(weeks.find((x) => x.key === pick)!.start).label}. Ketuk minggu yang sama untuk 1 minggu.` : ''}</span>
                  <button onClick={() => { setPanel(null); setPick(null) }} className="rounded-lg px-3 py-2 text-[14px] text-ink-2">Batal</button>
                </div>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Big label="Kelar" icon="check" tone="good" onClick={() => setPanel('kelar')} />
                <Big label="Masih jalan" icon="activity" onClick={() => { setPanel('pindah'); void updateTask(cur.task.id, { status: 'jalan' }) }} />
                <Big label="Pindah" icon="calendar" onClick={() => setPanel('pindah')} />
                <Big label="Batal" icon="alert" tone="muted" onClick={() => apply({ status: 'batal' }, `Batal: ${cur.task.title}`)} />
              </div>
            )}
            <button onClick={next} className="mt-4 w-full py-2 text-[13px] text-ink-3 hover:text-ink">Lewati</button>
          </div>
        )}
      </main>
    </div>,
    document.body,
  )
}

function Big({ label, icon, onClick, tone }: { label: string; icon: string; onClick: () => void; tone?: 'good' | 'muted' }) {
  return (
    <button onClick={onClick} className={`card flex min-h-20 flex-col items-center justify-center gap-1.5 text-[15px] font-semibold hover:shadow-[0_0_0_1.5px_var(--accent)] ${tone === 'muted' ? 'text-ink-2' : ''}`}>
      <Icon name={icon} size={20} className={tone === 'good' ? 'text-good-ink' : 'text-ink-2'} />{label}
    </button>
  )
}

export const triageCount = (items: Item[], today: string, viewer: Person) =>
  items.filter((i) => isOpen(i.task) && needsTriage(i, today) && (i.task.pic === viewer || i.task.pic === 'berdua')).length
