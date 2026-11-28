import { useState } from 'react'
import type { CountMode, Guest, GuestGroup, GuestSide, GuestStage, Likelihood, Settings } from '../../lib/types'
import { bySide, extraPax, guestCount } from '../../lib/calc/guests'
import { dayDate, diffDays } from '../../lib/calc/dates'
import { rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { Meter } from '../../components/ui'
import { LIKES, LIKE_LABEL, MODES, MODE_LABEL, SIDES, SIDE_LABEL, STAGES, STAGE_LABEL, type GuestFilters } from './model'

type Tab = 'sisi' | 'grup' | 'tahap'

/**
 * P12 §6.1. The headline is pax in the chosen counting mode; the tables count people on the
 * list, so a friend-vendor marked "tidak dihitung" still shows up in them.
 */
export function Summary({ guests, groups, settings, venue, mode, setMode, onFilter, today, lockDate }: {
  guests: Guest[]; groups: GuestGroup[]; settings: Settings; venue: { pax: number; extraPrice: number; vendorName: string | null; fallback: boolean }
  mode: CountMode; setMode: (m: CountMode) => void; onFilter: (f: Partial<GuestFilters>) => void; today: string; lockDate: string | null
}) {
  const [tab, setTab] = useState<Tab>('sisi')
  const w = settings.attendance_weights
  const count = guestCount(guests, mode, w)
  const ex = extraPax(count, venue.pax, venue.extraPrice)
  const over = count > venue.pax
  const sides = bySide(guests, mode, w)
  const children = guests.filter((g) => g.is_child).length
  const notCounted = guests.filter((g) => g.pax === 0).length
  const cell = (side: GuestSide | null, lk: Likelihood | null) => guests.filter((g) => (!side || g.side === side) && (!lk || g.likelihood === lk)).length

  return (
    <section className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <label className="text-[12px] text-ink-3">
            <span className="sr-only">Cara hitung</span>
            <select value={mode} onChange={(e) => setMode(e.target.value as CountMode)} className="-ml-1 rounded-md bg-transparent px-1 py-0.5 text-[12px] text-ink-2 hover:bg-surface-2">
              {MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
            </select>
          </label>
          <p className="text-[34px] font-semibold leading-none tnum">{count} <span className="text-[16px] font-normal text-ink-2">orang</span></p>
          <p className="mt-1.5 text-[12px] text-ink-3">
            dari {guests.length} di daftar{children ? ` · termasuk ${children} anak` : ''}{notCounted ? ` · ${notCounted} tidak dihitung` : ''}
          </p>
        </div>
        <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${over ? 'bg-warning-wash text-warning-ink' : 'bg-[color-mix(in_srgb,var(--good)_14%,transparent)] text-good-ink'}`}>
          <Icon name={over ? 'alert' : 'check'} size={13} />{over ? `${ex.over} di atas paket` : 'Muat di paket'}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between text-[12px] text-ink-2">
        <span>Paket {venue.vendorName ?? 'venue'}{venue.fallback ? ' (angka sementara)' : ''}</span>
        <span className="tnum">{count} / {venue.pax} pax</span>
      </div>
      <div className="mt-1.5"><Meter value={count / venue.pax} tone={over ? 'warning' : 'good'} label={`${count} dari ${venue.pax} pax`} /></div>
      <p className="mt-2 text-[12px] text-ink-2">
        {over ? <>+{ex.over} pax × {rpShort(venue.extraPrice)} = <span className="font-semibold text-ink">{rpShort(ex.cost)}</span> tambahan. </> : <>Sisa {venue.pax - count} pax di paket. </>}
        <span className="text-ink-3">Budget pakai {MODE_LABEL[settings.guest_count_mode]}{mode !== settings.guest_count_mode ? ', bukan pilihan di atas' : ''}.</span>
      </p>
      {lockDate && (
        <p className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-3"><Icon name="flag" size={12} />
          {today >= lockDate ? `Dikunci sejak ${dayDate(lockDate)}` : `Fiksasi tamu ${dayDate(lockDate)} · ${diffDays(lockDate, today)} hari lagi`}
        </p>
      )}

      <div role="tablist" className="mt-4 flex w-fit rounded-lg bg-surface-2 p-0.5 text-[12px]">
        {(['sisi', 'grup', 'tahap'] as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`rounded-md px-3 py-1 ${tab === t ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{t === 'sisi' ? 'Per sisi' : t === 'grup' ? 'Per grup' : 'Tahap'}</button>
        ))}
      </div>

      {tab === 'sisi' && (
        <>
          <div className="-mx-1 mt-2 overflow-x-auto">
            <table className="w-full min-w-[300px] text-[13px] tnum">
              <thead><tr className="text-[11px] text-ink-3">
                <th className="px-1 py-1.5 text-left font-medium">Sisi</th>
                {LIKES.map((l) => <th key={l} className="px-1 py-1.5 text-right font-medium">{l === 'kayaknya_enggak' ? 'Enggak' : LIKE_LABEL[l]}</th>)}
                <th className="px-1 py-1.5 text-right font-medium">Total</th>
              </tr></thead>
              <tbody>
                {[...SIDES, null].map((side) => (
                  <tr key={side ?? 'total'} className={`border-t border-[var(--hairline)] ${side ? '' : 'font-semibold'}`}>
                    <td className="px-1 py-1.5">{side ? SIDE_LABEL[side] : 'Total'}</td>
                    {[...LIKES, null].map((lk) => (
                      <td key={lk ?? 'all'} className="px-0 py-0.5 text-right">
                        <button onClick={() => onFilter({ side: side ?? 'all', likelihood: lk ?? 'all' })} title="Tampilkan tamu ini di daftar"
                          className="w-full rounded-md px-1 py-1 text-right hover:bg-accent-wash hover:text-accent-ink">{cell(side, lk)}</button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[12px] text-ink-2">
            Sisi Gazza + Bersama <span className="font-semibold text-ink tnum">{sides.gazzaWithShared}</span> · Sisi Puteri + Bersama <span className="font-semibold text-ink tnum">{sides.puteriWithShared}</span>
            <span className="block text-ink-3">{MODE_LABEL[mode]}. Bersama masuk ke dua-duanya, jadi jumlahnya lebih dari total.</span>
          </p>
        </>
      )}

      {tab === 'grup' && (
        <div className="-mx-1 mt-2 max-h-[340px] overflow-auto">
          <table className="w-full text-[13px] tnum">
            <thead className="sticky top-0 bg-surface"><tr className="text-[11px] text-ink-3">
              <th className="px-1 py-1.5 text-left font-medium">Grup</th>
              {LIKES.map((l) => <th key={l} className="px-1 py-1.5 text-right font-medium">{l === 'kayaknya_enggak' ? 'Enggak' : LIKE_LABEL[l]}</th>)}
              <th className="px-1 py-1.5 text-right font-medium">Total</th>
            </tr></thead>
            <tbody>
              {[...groups].sort((a, b) => a.sort_order - b.sort_order).concat(guests.some((g) => !g.group_id) ? [{ id: 'none', name: 'Tanpa grup', side: null, sort_order: 9999 }] : []).map((gr) => {
                const mine = guests.filter((g) => (g.group_id ?? 'none') === gr.id)
                if (!mine.length) return null
                return (
                  <tr key={gr.id} className="border-t border-[var(--hairline)]">
                    <td className="px-1 py-0.5"><button onClick={() => onFilter({ group: gr.id })} className="w-full rounded-md px-1 py-1 text-left hover:bg-accent-wash hover:text-accent-ink">{gr.name}{gr.side && <span className="ml-1.5 text-[11px] text-ink-3">{SIDE_LABEL[gr.side]}</span>}</button></td>
                    {LIKES.map((l) => <td key={l} className="px-1 py-1.5 text-right">{mine.filter((g) => g.likelihood === l).length || <span className="text-ink-3">0</span>}</td>)}
                    <td className="px-1 py-1.5 text-right font-semibold">{mine.length}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'tahap' && <Stages guests={guests} onFilter={onFilter} />}
    </section>
  )
}

function Stages({ guests, onFilter }: { guests: Guest[]; onFilter: (f: Partial<GuestFilters>) => void }) {
  const n = guests.length || 1
  const atLeast = (s: GuestStage[]) => guests.filter((g) => s.includes(g.stage)).length
  const steps = [
    { label: 'Disetujui ortu', value: atLeast(['disetujui_ortu', 'diundang', 'hadir', 'tidak_hadir']) },
    { label: 'Sudah diundang', value: atLeast(['diundang', 'hadir', 'tidak_hadir']) },
    { label: 'Sudah jawab RSVP', value: atLeast(['hadir', 'tidak_hadir']) },
  ]
  return (
    <div className="mt-3 space-y-3">
      {steps.map((s) => (
        <div key={s.label}>
          <div className="flex justify-between text-[12px] text-ink-2"><span>{s.label}</span><span className="tnum">{s.value} / {guests.length}</span></div>
          <div className="mt-1"><Meter value={s.value / n} height={6} label={`${s.label}: ${s.value} dari ${guests.length}`} /></div>
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {STAGES.map((st) => (
          <button key={st} onClick={() => onFilter({ stage: st })} className="rounded-md bg-surface-2 px-2 py-1 text-[12px] text-ink-2 hover:text-ink">
            {STAGE_LABEL[st]} <span className="font-semibold text-ink tnum">{guests.filter((g) => g.stage === st).length}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
