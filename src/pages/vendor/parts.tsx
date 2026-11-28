import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Review, Snapshot, VendorStatus } from '../../lib/types'
import { STATUS_LABEL, fillTemplate, waLink, type VendorView } from '../../lib/calc/vendors'
import { rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'

const STATUS_STYLE: Record<VendorStatus, string> = {
  lead: 'bg-surface-2 text-ink-2',
  dihubungi: 'bg-surface-2 text-ink-2',
  quoted: 'bg-accent-wash text-accent-ink',
  shortlist: 'bg-accent-wash text-accent-ink',
  booked: 'bg-[color-mix(in_srgb,var(--good)_14%,transparent)] text-good-ink',
  ditolak: 'bg-surface-2 text-ink-3 line-through',
}

export function StatusChip({ s }: { s: VendorStatus }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[s]}`}>
      {s === 'booked' && <Icon name="check" size={11} strokeWidth={3} />}{STATUS_LABEL[s]}
    </span>
  )
}

/** Ordered tier: three steps of one ramp plus the word, never colour alone. */
export function TierBadge({ tier }: { tier: VendorView['tier'] }) {
  if (!tier) return null
  const n = tier === 'low' ? 1 : tier === 'mid' ? 2 : 3
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-ink-2" title={`Tier ${tier} terhadap Budget Notes`}>
      <span className="flex gap-[2px]">{[1, 2, 3].map((i) => <span key={i} className="h-2.5 w-1 rounded-full" style={{ background: i <= n ? 'var(--ord-1)' : 'var(--hairline)' }} />)}</span>
      {tier}
    </span>
  )
}

const REVIEW_LABEL: Record<Review, string> = { ya: 'Ya', mungkin: 'Mungkin', tidak: 'Tidak' }
export const reviewLabel = (r: Review | null) => (r ? REVIEW_LABEL[r] : 'belum')

export function Verdicts({ vw }: { vw: VendorView }) {
  return (
    <span className="inline-flex items-center gap-2 text-[11px] text-ink-2">
      <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--gazza)' }} />G: {reviewLabel(vw.v.review_gazza)}</span>
      <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--puteri)' }} />P: {reviewLabel(vw.v.review_puteri)}</span>
      {vw.disagree && <span className="rounded bg-critical-wash px-1.5 py-0.5 font-semibold text-critical-ink">Beda pendapat</span>}
    </span>
  )
}

/** Rupiah, or "Gratis" for a free package or a free booking. */
export const money = (n: number) => (n === 0 ? 'Gratis' : rpShort(n))

export function priceText(vw: VendorView): string {
  if (vw.v.status === 'booked' && vw.v.price_final != null) return vw.v.price_final === 0 ? 'Gratis' : `${rpShort(vw.v.price_final)} final`
  if (vw.low == null) return 'Harga belum ada'
  const range = vw.high != null && vw.high !== vw.low ? `${money(vw.low)} s/d ${money(vw.high)}` : money(vw.low)
  return vw.packages.length > 1 ? `${range} · ${vw.packages.length} paket` : range
}

export function VendorCard({ vw, onOpen, selectable, selected, onSelect }: { vw: VendorView; onOpen: () => void; selectable?: boolean; selected?: boolean; onSelect?: () => void }) {
  return (
    <article className={`card relative p-3.5 transition-shadow ${selected ? 'shadow-[0_0_0_2px_var(--accent)]' : 'hover:shadow-[0_0_0_1px_var(--baseline)]'} ${vw.v.status === 'ditolak' ? 'opacity-60' : ''}`}>
      {selectable && (
        <button onClick={onSelect} aria-pressed={selected} aria-label={`Pilih ${vw.v.name} untuk dibandingkan`}
          className={`absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-md border-[1.5px] ${selected ? 'border-accent bg-accent text-white' : 'border-[var(--baseline)] bg-surface'}`}>
          {selected && <Icon name="check" size={13} strokeWidth={3} />}
        </button>
      )}
      <button onClick={onOpen} className="block w-full text-left">
        <div className={`flex items-start gap-2 ${selectable ? 'pr-8' : ''}`}>
          <h3 className="min-w-0 flex-1 text-[15px] font-semibold leading-snug">{vw.v.name}</h3>
          <StatusChip s={vw.v.status} />
        </div>
        <p className="mt-1 text-[13px] text-ink-2">{priceText(vw)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <TierBadge tier={vw.tier} />
          <Verdicts vw={vw} />
          {vw.unknown > 0 && vw.v.status !== 'ditolak' && <span className="flex items-center gap-1 text-[11px] text-warning-ink"><Icon name="alert" size={11} />{vw.unknown} belum tahu</span>}
          {vw.v.labels.map((l) => <span key={l} className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-ink-2">{l}</span>)}
        </div>
      </button>
    </article>
  )
}

/** WhatsApp buttons: open wa.me with the text filled in. Nothing is ever sent by the app. */
export function WaButtons({ phone, s, sender, guests }: { phone: string | null; s: Snapshot; sender: string; guests: number }) {
  const tpl = s.settings.wa_templates ?? {}
  if (!phone) return <p className="text-[12px] text-ink-3">Tambah nomor kontak untuk tombol WhatsApp.</p>
  return (
    <div className="flex flex-wrap gap-1.5">
      {Object.entries(tpl).map(([k, t]) => {
        const href = waLink(phone, fillTemplate(t.text, s, sender, guests))
        return href ? (
          <a key={k} href={href} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[color-mix(in_srgb,var(--good)_12%,transparent)] px-3 py-2 text-[13px] font-semibold text-good-ink hover:brightness-95">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-3.3-.8-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.3.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.2z" /></svg>
            {t.label}
          </a>
        ) : null
      })}
    </div>
  )
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <header className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[13px] font-semibold text-ink-2">{title}</h2>{right}</header>
      {children}
    </section>
  )
}

/** A small prompt that asks for one line of text (reason for rejecting). */
export function TextPrompt({ title, label, placeholder, confirm, note, onDone, onCancel }: { title: string; label: string; placeholder?: string; confirm: string; note?: string; onDone: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState('')
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/30 px-6">
      <form role="dialog" aria-modal="true" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onDone(v.trim()) }} className="card w-full max-w-sm p-5">
        <h2 className="text-[16px] font-semibold">{title}</h2>
        {note && <p className="mt-2 flex gap-1.5 text-[13px] text-warning-ink"><Icon name="alert" size={14} className="mt-0.5 shrink-0" />{note}</p>}
        <label className="mt-3 block text-[12px] text-ink-3">{label}
          <input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className="mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px] text-ink" />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded-lg px-3.5 py-2 text-[14px] text-ink-2 hover:bg-surface-2">Batal</button>
          <button disabled={!v.trim()} className="rounded-lg bg-accent px-3.5 py-2 text-[14px] font-semibold text-white disabled:opacity-40">{confirm}</button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
