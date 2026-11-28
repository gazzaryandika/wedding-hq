import { useRef, useState } from 'react'
import { useStore } from '../../lib/data/store'
import type { Guest, GuestSide, GuestStage, Likelihood } from '../../lib/types'
import { dayDate, milestoneDate, todayIn } from '../../lib/calc/dates'
import { Confirm } from '../../components/overlays'
import { LIKES, LIKE_LABEL, STAGES, STAGE_LABEL } from './model'

const PAST_APPROVAL: GuestStage[] = ['disetujui_ortu', 'diundang', 'hadir', 'tidak_hadir']
/** Timeline tasks that a side's parental approval finishes (P12 §10). CPP is the groom's side, CPW the bride's. */
const APPROVAL_TASK: Partial<Record<GuestSide, RegExp>> = { gazza: /konfirmasi ortu cpp/i, puteri: /konfirmasi ortu cpw/i }

export function newGuest(p: Partial<Guest> & { name: string; side: GuestSide }): Guest {
  return {
    id: crypto.randomUUID(), relation: 'teman', group_id: null, likelihood: 'mungkin', stage: 'draft', pax: 1, is_child: false,
    partner_of: null, vendor_id: null, phone: null, invite_type: null, address: null, rsvp_at: null, notes: null, source_ref: null, ...p,
  }
}

/**
 * Every write on the guest list goes through here, so the lock (P12 R12.15), bulk undo and the
 * Timeline offer behave the same from the list, the drawer and the selection bar.
 */
export function useGuestActions() {
  const { snapshot, current, viewer, insert, update, remove, toast } = useStore()
  const tz = snapshot?.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const today = todayIn(tz)
  const lockMs = snapshot?.milestones.find((m) => /fiksasi tamu/i.test(m.title))
  const lockDate = lockMs && snapshot ? milestoneDate(lockMs, snapshot.settings) : null
  const locked = !!lockDate && today >= lockDate

  // After the lock, the first edit of the session asks once.
  const allowed = useRef(false)
  const [pending, setPending] = useState<(() => void) | null>(null)
  const guard = (run: () => void) => {
    if (!locked || allowed.current) { run(); return }
    setPending(() => run)
  }

  function offerTaskDone(changed: Guest[]) {
    const s = current()!
    for (const side of ['gazza', 'puteri'] as const) {
      if (!changed.some((g) => g.side === side)) continue
      const mine = s.guests.filter((g) => g.side === side)
      if (!mine.length || !mine.every((g) => PAST_APPROVAL.includes(g.stage))) continue
      const task = s.tasks.find((t) => APPROVAL_TASK[side]!.test(t.title) && t.status !== 'kelar' && t.status !== 'batal')
      if (!task) continue
      toast(`Semua tamu sisi ${side === 'gazza' ? 'Gazza' : 'Puteri'} sudah disetujui ortu`, {
        label: 'Kelarkan tugas', run: () => void update('tasks', task.id, { status: 'kelar', completed_at: new Date().toISOString() }, `Kelar: ${task.title}`),
      }, 12_000)
    }
  }

  function add(g: Guest, label = `Ditambah: ${g.name}`) {
    guard(() => void insert('guests', g as unknown as { id: string }, label))
  }

  /** Bulk paste: many rows, one toast, one Undo. */
  function addMany(list: Guest[]) {
    guard(() => {
      for (const g of list) void insert('guests', g as unknown as { id: string })
      toast(`${list.length} tamu ditambah`, { label: 'Undo', run: () => { for (const g of list) void remove('guests', g.id) } }, 10_000)
    })
  }

  function patch(g: Guest, p: Partial<Guest>, label?: string) {
    guard(() => {
      void update('guests', g.id, p as Record<string, unknown>, label)
      if (p.stage && PAST_APPROVAL.includes(p.stage)) offerTaskDone([{ ...g, ...p }])
    })
  }

  const cycleLikelihood = (g: Guest) => {
    const next: Likelihood = LIKES[(LIKES.indexOf(g.likelihood) + 1) % LIKES.length]
    patch(g, { likelihood: next }, `${g.name}: ${LIKE_LABEL[next]}`)
  }

  const setStage = (g: Guest, stage: GuestStage) => {
    const rsvp = stage === 'hadir' || stage === 'tidak_hadir'
    patch(g, { stage, rsvp_at: rsvp ? new Date().toISOString() : null }, `${g.name}: ${STAGE_LABEL[stage]}`)
  }

  /** One change on many guests, one toast, one Undo for all of them. */
  function bulk(ids: string[], p: Partial<Guest>, label: string) {
    guard(() => {
      const s = current()!
      const before = s.guests.filter((g) => ids.includes(g.id)).map((g) => ({ id: g.id, prev: Object.fromEntries(Object.keys(p).map((k) => [k, g[k as keyof Guest] ?? null])) }))
      for (const b of before) void update('guests', b.id, p as Record<string, unknown>)
      toast(label, { label: 'Undo', run: () => { for (const b of before) void update('guests', b.id, b.prev) } }, 10_000)
      if (p.stage && PAST_APPROVAL.includes(p.stage)) offerTaskDone(before.map((b) => ({ ...s.guests.find((g) => g.id === b.id)!, ...p })))
    })
  }

  /** Delete guests; their partners go too, or stay unlinked. Undo puts everything back (10 seconds). */
  function removeGuests(ids: string[], withPartners: boolean) {
    guard(() => {
      const s = current()!
      const gone = new Set(ids)
      if (withPartners) for (const g of s.guests) if (g.partner_of && gone.has(g.partner_of)) gone.add(g.id)
      const rows = s.guests.filter((g) => gone.has(g.id))
      const orphans = s.guests.filter((g) => g.partner_of && gone.has(g.partner_of) && !gone.has(g.id))
      for (const o of orphans) void update('guests', o.id, { partner_of: null })
      for (const r of rows) void remove('guests', r.id)
      toast(rows.length === 1 ? `Dihapus: ${rows[0].name}` : `${rows.length} tamu dihapus`, { label: 'Undo', run: () => {
        void (async () => {
          for (const r of rows) await insert('guests', r as unknown as { id: string })
          for (const o of orphans) await update('guests', o.id, { partner_of: o.partner_of })
        })()
      } }, 10_000)
    })
  }

  const dialog = (
    <Confirm open={!!pending} title="Daftar tamu sudah dikunci" body={lockDate ? `Fiksasi tamu ${dayDate(lockDate)}. Angka sudah dikirim ke venue. Tetap ubah?` : undefined}
      yes="Tetap ubah" no="Batal" onNo={() => setPending(null)}
      onYes={() => { allowed.current = true; const run = pending; setPending(null); run?.() }} />
  )

  return { add, addMany, patch, cycleLikelihood, setStage, bulk, removeGuests, locked, lockDate, today, dialog, STAGES }
}
