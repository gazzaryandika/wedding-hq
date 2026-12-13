import { useLayoutEffect, useRef, useState } from 'react'
import type { MonthPoint } from '../../lib/calc/savings'
import { monthYear } from '../../lib/calc/dates'
import { rp, rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const mLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]}${m.slice(5, 7) === '01' ? ` ${m.slice(2, 4)}` : ''}`

/** Round axis steps in rupiah: 10, 20, 25, 50 juta... */
function niceMax(v: number): { max: number; step: number } {
  const raw = Math.max(v, 1) / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)!
  return { max: Math.ceil(v / step) * step, step }
}

/**
 * P15 §6.1 projection: money collected against money owed, month by month to the wedding.
 * One rupiah axis (never two). Solid = what happened, dashed = the plan from this month on.
 * Colours are the validated categorical slots 1 and 2; text stays in ink, never series colour.
 */
export function Projection({ points, nowMonth }: { points: MonthPoint[]; nowMonth: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(640)
  const [hover, setHover] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!box.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.floor(e.contentRect.width))))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  if (points.length < 2) return null

  const narrow = w < 520
  const H = narrow ? 220 : 250
  const pad = { l: narrow ? 46 : 56, r: narrow ? 12 : 128, t: 12, b: 26 }
  const iw = w - pad.l - pad.r
  const ih = H - pad.t - pad.b
  const { max, step } = niceMax(Math.max(...points.map((p) => Math.max(p.collected, p.owed))))
  const x = (i: number) => pad.l + (iw * i) / (points.length - 1)
  const y = (v: number) => pad.t + ih - (ih * Math.max(0, v)) / max
  const nowIdx = Math.max(0, points.findIndex((p) => p.month >= nowMonth))
  // The solid part runs to the last real month; the dashed part starts there, so the two join.
  const lastActual = Math.max(0, nowIdx - 1)
  const path = (key: 'collected' | 'owed', from: number, to: number) =>
    points.slice(from, to + 1).map((p, k) => `${k ? 'L' : 'M'}${x(from + k).toFixed(1)},${y(p[key]).toFixed(1)}`).join('')
  const last = points[points.length - 1]
  const gap = last.collected - last.owed
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step)
  const every = narrow ? Math.ceil(points.length / 6) : Math.ceil(points.length / 12)

  // End labels: keep them apart when the two lines finish close together.
  let ly1 = y(last.collected), ly2 = y(last.owed)
  if (Math.abs(ly1 - ly2) < 28) { const mid = (ly1 + ly2) / 2; const up = ly1 <= ly2 ? -1 : 1; ly1 = mid + up * 14; ly2 = mid - up * 14 }

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * w
    setHover(Math.max(0, Math.min(points.length - 1, Math.round(((px - pad.l) / iw) * (points.length - 1)))))
  }
  const hp = hover != null ? points[hover] : null

  return (
    <div ref={box} className="relative">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5"><span className="inline-block h-[2px] w-4 rounded" style={{ background: 'var(--series-1)' }} />Terkumpul</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-[2px] w-4 rounded" style={{ background: 'var(--series-2)' }} />Harus dibayar dari tabungan</span>
        <span className="flex items-center gap-1.5"><svg width="16" height="4"><line x1="0" y1="2" x2="16" y2="2" stroke="var(--ink-3)" strokeWidth="2" strokeDasharray="3 3" /></svg>rencana</span>
        {points.some((p) => p.short) && <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full bg-critical" />bulan kurang</span>}
      </div>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" className="block touch-none select-none"
        aria-label={`Proyeksi tabungan sampai ${monthYear(last.month)}: terkumpul ${rp(last.collected)}, harus dibayar ${rp(last.owed)}, ${gap >= 0 ? 'lebih' : 'kurang'} ${rp(Math.abs(gap))}`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} stroke="var(--hairline)" strokeWidth="1" />
            <text x={pad.l - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--ink-3)">{t ? rpShort(t) : '0'}</text>
          </g>
        ))}
        {points.map((p, i) => (i % every === 0 || i === points.length - 1) && (
          <text key={p.month} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill={i === nowIdx ? 'var(--ink-1)' : 'var(--ink-3)'} fontWeight={i === nowIdx ? 600 : 400}>{mLabel(p.month)}</text>
        ))}
        {/* Today */}
        <line x1={x(nowIdx)} x2={x(nowIdx)} y1={pad.t} y2={pad.t + ih} stroke="var(--ink-3)" strokeWidth="1" />
        <text x={x(nowIdx) + 4} y={pad.t + 10} fontSize="10" fill="var(--ink-3)">sekarang</text>

        {(['owed', 'collected'] as const).map((k) => {
          const color = k === 'collected' ? 'var(--series-1)' : 'var(--series-2)'
          return (
            <g key={k}>
              {nowIdx > 0 && <path d={path(k, 0, lastActual)} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
              <path d={path(k, lastActual, points.length - 1)} fill="none" stroke={color} strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          )
        })}
        {points.map((p, i) => p.short && <circle key={p.month} cx={x(i)} cy={y(p.collected)} r="4" fill="var(--critical)" stroke="var(--surface-1)" strokeWidth="2" />)}

        {/* End labels, in ink; a short colour tick carries the identity. */}
        {!narrow && (
          <g fontSize="11">
            <line x1={x(points.length - 1) + 6} x2={x(points.length - 1) + 14} y1={ly1} y2={ly1} stroke="var(--series-1)" strokeWidth="2" />
            <text x={x(points.length - 1) + 18} y={ly1} dy="0.32em" fill="var(--ink-1)" fontWeight="600">{rpShort(last.collected)}</text>
            <line x1={x(points.length - 1) + 6} x2={x(points.length - 1) + 14} y1={ly2} y2={ly2} stroke="var(--series-2)" strokeWidth="2" />
            <text x={x(points.length - 1) + 18} y={ly2} dy="0.32em" fill="var(--ink-1)" fontWeight="600">{rpShort(last.owed)}</text>
          </g>
        )}

        {hp && hover != null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--ink-2)" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(hp.collected)} r="4.5" fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth="2" />
            <circle cx={x(hover)} cy={y(hp.owed)} r="4.5" fill="var(--series-2)" stroke="var(--surface-1)" strokeWidth="2" />
          </g>
        )}
      </svg>

      {hp && hover != null && (
        <div className="pointer-events-none absolute z-10 w-[220px] rounded-lg whitespace-nowrap bg-surface p-2.5 text-[12px] shadow-lg ring-1 ring-[var(--ring)]"
          style={{ top: 30, left: Math.max(0, Math.min(w - 224, x(hover) + 236 > w ? x(hover) - 232 : x(hover) + 12)) }}>
          <p className="font-semibold">{monthYear(hp.month)}{hp.projected ? <span className="font-normal text-ink-3"> · rencana</span> : null}</p>
          <p className="mt-1 flex justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: 'var(--series-1)' }} />Terkumpul</span><span className="tnum font-medium">{rp(hp.collected)}</span></p>
          <p className="flex justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: 'var(--series-2)' }} />Harus dibayar</span><span className="tnum font-medium">{rp(hp.owed)}</span></p>
          <p className={`mt-1 flex items-center gap-1 border-t border-[var(--hairline)] pt-1 ${hp.short ? 'text-critical-ink' : 'text-good-ink'}`}>
            <Icon name={hp.short ? 'alert' : 'check'} size={12} />{hp.short ? 'Kurang' : 'Cukup'} {rp(Math.abs(hp.collected - hp.owed))}
          </p>
        </div>
      )}

      {/* The same numbers as a table, for screen readers (dataviz: a table view always exists). */}
      <table className="sr-only">
        <caption>Proyeksi tabungan per bulan</caption>
        <thead><tr><th>Bulan</th><th>Terkumpul</th><th>Harus dibayar</th><th>Status</th></tr></thead>
        <tbody>{points.map((p) => <tr key={p.month}><td>{monthYear(p.month)}{p.projected ? ' (rencana)' : ''}</td><td>{rp(p.collected)}</td><td>{rp(p.owed)}</td><td>{p.short ? 'kurang' : 'cukup'}</td></tr>)}</tbody>
      </table>
    </div>
  )
}
