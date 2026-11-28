import { useState } from 'react'
import { useStore } from '../../lib/data/store'
import { useEditor } from '../../app/editor'
import type { Pic, Task } from '../../lib/types'
import { addDays, dayDate } from '../../lib/calc/dates'
import { personName } from '../../lib/format'
import type { MenuItem } from '../../components/overlays'
import { Icon } from '../../components/Icon'

/** Shared task actions for the list, board, per-person view and the Gantt quick menu (P11 §6.6.2). */
export function useTaskActions() {
  const { updateTask, insert, remove, toggleDone, snapshot } = useStore()
  const editor = useEditor()
  const [prompt, setPrompt] = useState<{ task: Task; patch: Partial<Task>; deadline: string } | null>(null)

  /** Move dates; if the bar now runs past a hard deadline, ask before moving the deadline too (P11 §6.6.4). */
  function moveDates(task: Task, start: string | null, end: string | null, eff: string | null, label: string) {
    const patch: Partial<Task> = { start_date: start, end_date: end }
    const plainDeadlineAtEnd = task.deadline && !task.deadline_follows_milestone && !task.deadline_rule && task.deadline === task.end_date
    if (plainDeadlineAtEnd) patch.deadline = end
    void updateTask(task.id, patch, label)
    // Only a hard deadline (own date, milestone or H-n rule) can be overrun; otherwise the deadline IS the bar's end.
    const hard = !!task.deadline || (task.deadline_follows_milestone && !!task.milestone_id) || !!task.deadline_rule
    if (hard && !plainDeadlineAtEnd && eff && end && end > eff && !(task.end_date && task.end_date > eff)) {
      setPrompt({ task: { ...task, ...patch }, patch, deadline: eff })
    }
  }

  const shift = (task: Task, days: number, eff: string | null) => {
    if (!task.start_date && !task.end_date) { editor.openTask(task.id, 'waktu'); return }
    moveDates(task, task.start_date && addDays(task.start_date, days), task.end_date && addDays(task.end_date, days), eff,
      `${task.title} digeser ${days > 0 ? 'maju' : 'mundur'} ${Math.abs(days / 7)} minggu`)
  }

  const setOwner = (task: Task, pic: Pic) => {
    if (task.pic === pic) return
    void updateTask(task.id, { pic }, `${task.title} → ${personName[pic]}`)
  }

  const duplicate = (task: Task) => {
    const copy = { ...task, id: crypto.randomUUID(), title: `${task.title} (salinan)`, status: 'belum' as const, completed_at: null, completed_by: null }
    void insert('tasks', copy as unknown as { id: string }, `Diduplikat: ${task.title}`)
  }

  const del = (task: Task) => { void remove('tasks', task.id, `Dihapus: ${task.title}`) }

  const menu = (task: Task, eff: string | null): MenuItem[] => [
    { label: task.status === 'kelar' ? 'Belum kelar' : 'Kelar', icon: 'check', onSelect: () => void toggleDone(task) },
    { label: 'Ganti PIC', icon: 'user', onSelect: () => {}, sub: (['gazza', 'puteri', 'berdua'] as Pic[]).map((p) => ({ label: personName[p], onSelect: () => setOwner(task, p) })) },
    { label: 'Geser 1 minggu', icon: 'calendar', onSelect: () => {}, sub: [
      { label: '◀ Mundur', onSelect: () => shift(task, -7, eff) },
      { label: 'Maju ▶', onSelect: () => shift(task, 7, eff) },
    ] },
    { label: 'Set deadline', icon: 'flag', onSelect: () => editor.openTask(task.id, 'waktu') },
    { label: 'Tambah pengingat', icon: 'bell', onSelect: () => editor.openTask(task.id, 'pengingat') },
    { label: 'Duplikat', icon: 'layers', onSelect: () => duplicate(task) },
    { label: 'Hapus', icon: 'alert', danger: true, onSelect: () => del(task) },
  ]

  const deadlinePrompt = prompt && (
    <DeadlinePrompt
      title={`Melewati deadline ${dayDate(prompt.deadline)}`}
      body={`"${prompt.task.title}" sekarang selesai ${dayDate(prompt.patch.end_date!)}. Geser deadline juga?`}
      onYes={() => {
        const p = prompt
        setPrompt(null)
        void updateTask(p.task.id, { deadline: p.patch.end_date ?? null, deadline_rule: null, deadline_follows_milestone: false }, `Deadline ${p.task.title} digeser`)
      }}
      onNo={() => setPrompt(null)}
    />
  )

  return { moveDates, shift, setOwner, duplicate, del, menu, deadlinePrompt, snapshot, editor, toggleDone, updateTask }
}

function DeadlinePrompt({ title, body, onYes, onNo }: { title: string; body: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="fixed inset-x-3 bottom-[148px] z-[65] mx-auto max-w-md rounded-xl bg-surface p-4 shadow-xl ring-1 ring-[var(--ring)] lg:bottom-24" role="alertdialog">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-critical-ink"><Icon name="alert" size={16} />{title}</p>
      <p className="mt-1 text-[13px] text-ink-2">{body}</p>
      <div className="mt-3 flex justify-end gap-2">
        <button onClick={onNo} className="rounded-lg px-3 py-2 text-[13px] text-ink-2 hover:bg-surface-2">Biarkan</button>
        <button onClick={onYes} className="rounded-lg bg-accent px-3 py-2 text-[13px] font-semibold text-white">Ya, geser deadline</button>
      </div>
    </div>
  )
}
