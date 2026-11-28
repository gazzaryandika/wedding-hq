import { useState } from 'react'
import type { Guest, GuestGroup, GuestStage, Likelihood } from '../../lib/types'
import { Icon } from '../../components/Icon'
import { LIKE_LABEL, SIDE_LABEL, STAGES, STAGE_LABEL, isUnlinked, nest, type GroupBy, type ListGroup } from './model'
import type { useGuestActions } from './actions'

type Actions = ReturnType<typeof useGuestActions>
const LIKE_DOT: Record<Likelihood, string> = { pasti: 'var(--ord-1)', mungkin: 'var(--ord-2)', kayaknya_enggak: 'var(--ord-3)' }

export function GuestList({ list, groupBy, groups, all, a, selecting, selected, onSelect, onOpen, onAddTo }: {
  list: ListGroup[]; groupBy: GroupBy; groups: Map<string, GuestGroup>; all: Guest[]; a: Actions
  selecting: boolean; selected: Set<string>; onSelect: (ids: string[], on: boolean) => void
  onOpen: (g: Guest) => void; onAddTo: (groupId: string | null) => void
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const byId = new Map(all.map((g) => [g.id, g]))
  if (!list.length) return <p className="card p-6 text-center text-[14px] text-ink-3">Tidak ada tamu yang cocok.</p>
  return (
    <div className="space-y-3">
      {list.map((grp) => {
        const rows = nest(grp.guests)
        const isClosed = closed.has(grp.key)
        const allOn = grp.guests.every((g) => selected.has(g.id))
        const likely = grp.guests.filter((g) => g.likelihood !== 'kayaknya_enggak').length
        return (
          <section key={grp.key} className="card px-3 pt-2.5 sm:px-4">
            <header className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] pb-2">
              <div className="flex min-w-0 items-center gap-2">
                {selecting && <Box on={allOn} label={`Pilih semua di ${grp.title}`} onClick={() => onSelect(grp.guests.map((g) => g.id), !allOn)} />}
                <button onClick={() => setClosed((s) => { const n = new Set(s); n.has(grp.key) ? n.delete(grp.key) : n.add(grp.key); return n })} className="flex min-w-0 items-center gap-2 text-left">
                  <span className={`text-ink-3 transition-transform ${isClosed ? '' : 'rotate-90'}`}><Icon name="chevron" size={14} /></span>
                  <span className="truncate text-[14px] font-semibold">{grp.title}</span>
                  {groupBy === 'grup' && grp.side && <span className="shrink-0 text-[11px] text-ink-3">{SIDE_LABEL[grp.side]}</span>}
                </button>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-[12px] text-ink-3 tnum">{grp.guests.length} orang · {likely} pasti/mungkin</span>
                {groupBy === 'grup' && <button onClick={() => onAddTo(grp.key === 'none' ? null : grp.key)} aria-label={`Tambah tamu ke ${grp.title}`} className="grid h-7 w-7 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink"><Icon name="plus" size={14} /></button>}
              </div>
            </header>
            {!isClosed && (
              <ul className="divide-y divide-[var(--hairline)]">
                {rows.map((r) => (
                  <li key={r.g.id}>
                    <GuestRow g={r.g} groupBy={groupBy} groups={groups} byId={byId} a={a} selecting={selecting} selected={selected} onSelect={onSelect} onOpen={onOpen} />
                    {r.partners.map((p) => (
                      <GuestRow key={p.id} g={p} partner groupBy={groupBy} groups={groups} byId={byId} a={a} selecting={selecting} selected={selected} onSelect={onSelect} onOpen={onOpen} />
                    ))}
                  </li>
                ))}
              </ul>
            )}
            {isClosed && <div className="h-2" />}
          </section>
        )
      })}
    </div>
  )
}

function GuestRow({ g, partner, groupBy, groups, byId, a, selecting, selected, onSelect, onOpen }: {
  g: Guest; partner?: boolean; groupBy: GroupBy; groups: Map<string, GuestGroup>; byId: Map<string, Guest>; a: Actions
  selecting: boolean; selected: Set<string>; onSelect: (ids: string[], on: boolean) => void; onOpen: (g: Guest) => void
}) {
  const group = groups.get(g.group_id ?? '')
  const main = g.partner_of ? byId.get(g.partner_of) : undefined
  const meta = [
    groupBy !== 'grup' ? group?.name ?? 'Tanpa grup' : null,
    groupBy !== 'sisi' ? SIDE_LABEL[g.side] : null,
    !partner && main ? `pasangan ${main.name}` : null,
  ].filter(Boolean).join(' · ')
  const unlinked = isUnlinked(g, groups)
  const on = selected.has(g.id)
  return (
    <div className={`flex items-center gap-2.5 py-2 ${partner ? 'pl-5 sm:pl-7' : ''} ${on ? 'bg-accent-wash/60' : ''}`}>
      {selecting && <Box on={on} label={`Pilih ${g.name}`} onClick={() => onSelect([g.id], !on)} />}
      {partner && <span className="-ml-3 text-ink-3" aria-hidden>└</span>}
      <button onClick={() => (selecting ? onSelect([g.id], !on) : onOpen(g))} className="min-w-0 flex-1 text-left">
        <span className={`block truncate text-[14px] ${g.stage === 'tidak_hadir' ? 'text-ink-3 line-through' : ''}`}>
          {g.name}
          {g.is_child && <span className="ml-1.5 rounded bg-surface-2 px-1 py-0.5 text-[10px] text-ink-2">anak</span>}
          {g.vendor_id && <span className="ml-1.5 rounded bg-surface-2 px-1 py-0.5 text-[10px] text-ink-2">vendor</span>}
          {g.pax === 0 && <span className="ml-1.5 text-[10px] text-ink-3">tidak dihitung</span>}
        </span>
        {(meta || unlinked) && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3">
            {meta && <span className="truncate">{meta}</span>}
            {unlinked && <span className="flex items-center gap-1 text-warning-ink"><Icon name="question" size={11} />hubungkan pasangan</span>}
          </span>
        )}
      </button>
      <button onClick={() => a.cycleLikelihood(g)} title="Ketuk untuk ganti" aria-label={`Kemungkinan ${g.name}: ${LIKE_LABEL[g.likelihood]}. Ketuk untuk ganti`}
        className="flex shrink-0 items-center gap-1.5 rounded-md bg-surface-2 px-2 py-1 text-[12px] text-ink hover:shadow-[0_0_0_1px_var(--ring)]">
        <span className="h-2 w-2 rounded-full" style={{ background: LIKE_DOT[g.likelihood] }} />
        <span className="hidden sm:inline">{LIKE_LABEL[g.likelihood]}</span><span className="sm:hidden">{g.likelihood === 'kayaknya_enggak' ? 'Enggak' : LIKE_LABEL[g.likelihood]}</span>
      </button>
      <select value={g.stage} onChange={(e) => a.setStage(g, e.target.value as GuestStage)} aria-label={`Tahap ${g.name}`}
        className="hidden w-[118px] shrink-0 rounded-md border border-[var(--hairline)] bg-surface px-1.5 py-1 text-[12px] text-ink-2 sm:block">
        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
      </select>
    </div>
  )
}

function Box({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={on} aria-label={label} className="-m-1.5 grid h-8 w-8 shrink-0 place-items-center">
      <span className={`grid h-[18px] w-[18px] place-items-center rounded-[5px] border-[1.5px] ${on ? 'border-accent bg-accent text-white' : 'border-[var(--baseline)] bg-surface'}`}>
        {on && <Icon name="check" size={12} strokeWidth={3} />}
      </span>
    </button>
  )
}

export { LIKE_DOT }
