import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Pic } from '../lib/types'
import type { Health } from '../lib/calc/dashboard'
import { personName } from '../lib/format'
import { Icon } from './Icon'

/** A card with a sentence-case title and an optional link to its source page. */
export function Card({ title, icon, href, linkLabel = 'Buka', tone, children, className = '' }: {
  title: string; icon?: string; href?: string; linkLabel?: string; tone?: 'critical'; children: ReactNode; className?: string
}) {
  return (
    <section className={`card p-4 sm:p-5 ${tone === 'critical' ? 'bg-critical-wash' : ''} ${className}`}>
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
          {icon && <Icon name={icon} size={16} className={tone === 'critical' ? 'text-critical-ink' : 'text-ink-3'} />}
          {title}
        </h2>
        {href && (
          <Link to={href} className="-my-2 flex items-center gap-0.5 rounded-md px-1 py-2 text-[13px] text-ink-3 hover:text-ink">
            {linkLabel}<Icon name="chevron" size={14} />
          </Link>
        )}
      </header>
      {children}
    </section>
  )
}

/** Owner identity: a coloured dot beside the name. The text never wears the colour. */
export function OwnerChip({ pic, note, size = 'sm' }: { pic: Pic; note?: string | null; size?: 'sm' | 'xs' }) {
  const dot = pic === 'berdua'
    ? <span className="inline-flex"><span className="h-2 w-2 rounded-full" style={{ background: 'var(--gazza)' }} /><span className="-ml-0.5 h-2 w-2 rounded-full ring-1 ring-[var(--surface-1)]" style={{ background: 'var(--puteri)' }} /></span>
    : <span className="h-2 w-2 rounded-full" style={{ background: `var(--${pic})` }} />
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap ${size === 'xs' ? 'text-[11px]' : 'text-[12px]'} text-ink-2`}>
      {dot}{pic === 'lainnya' && note ? note : personName[pic]}
    </span>
  )
}

/** Status always comes with an icon and a word, never colour alone. */
export function StatusBadge({ health, label }: { health: Health; label: string }) {
  const style = {
    good: { icon: 'check', cls: 'text-good-ink', dot: 'var(--good)' },
    warning: { icon: 'alert', cls: 'text-warning-ink', dot: 'var(--warning)' },
    critical: { icon: 'alert', cls: 'text-critical-ink', dot: 'var(--critical)' },
    unknown: { icon: 'question', cls: 'text-ink-3', dot: 'var(--ink-3)' },
  }[health]
  return (
    <span className={`inline-flex items-center gap-1 text-[12px] font-medium ${style.cls}`}>
      <Icon name={style.icon} size={14} strokeWidth={2} />{label}
    </span>
  )
}

/**
 * Meter: a single ratio against a limit. The track is a lighter step of the
 * fill's own ramp. Severity only changes the fill when the meter means a limit.
 */
export function Meter({ value, tone = 'accent', height = 8, label }: { value: number; tone?: 'accent' | Health; height?: number; label: string }) {
  const fill = { accent: 'var(--accent)', good: 'var(--good)', warning: 'var(--warning)', critical: 'var(--critical)', unknown: 'var(--ink-3)' }[tone]
  const w = Math.max(0, Math.min(1, value))
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}
      className="w-full overflow-hidden rounded-full" style={{ height, background: tone === 'accent' ? 'var(--accent-track)' : 'var(--surface-2)' }}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${w * 100}%`, background: fill, minWidth: w > 0 ? height : 0 }} />
    </div>
  )
}

/** Thin segmented bar: one whole split into ordered parts, no text on it (the figures sit beside it). */
export function SegmentedBar({ parts, label }: { parts: { value: number; color: string; name: string }[]; label: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1
  return (
    <div className="flex h-2 w-full gap-[2px]" role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.value}`).join(', ')}`}>
      {parts.filter((p) => p.value > 0).map((p) => (
        <div key={p.name} title={`${p.name}: ${p.value}`} className="h-full rounded-full" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
      ))}
    </div>
  )
}

export function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-[13px] text-ink-3">{children}</p>
}
