import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import { EXCLUSION_KEYS } from '../../lib/types'
import { EXCLUSION_LABEL, STATUS_LABEL, type VendorView } from '../../lib/calc/vendors'
import { rpShort } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { money, reviewLabel } from './parts'

const said = (r: Parameters<typeof reviewLabel>[0]) => (r ? reviewLabel(r) : 'Belum diisi')
const STATE = { termasuk: 'Termasuk', tidak_termasuk: 'Tidak termasuk', belum_tahu: 'Belum tahu' } as const

/** Side by side, 2 to 4 vendors in one category. Rows where they differ are highlighted (P13 §6.3). */
export function Compare({ views, onClose }: { views: VendorView[]; onClose: () => void }) {
  const rows: { label: string; cells: ReactNode[]; keys: string[] }[] = []
  const add = (label: string, f: (vw: VendorView) => { node: ReactNode; key: string }) => {
    const r = views.map(f)
    rows.push({ label, cells: r.map((x) => x.node), keys: r.map((x) => x.key) })
  }
  add('Status', (vw) => ({ node: STATUS_LABEL[vw.v.status], key: vw.v.status }))
  add('Harga', (vw) => {
    if (vw.v.status === 'booked' && vw.v.price_final != null) return { node: <span className="font-semibold">{vw.v.price_final === 0 ? 'Gratis' : `${rpShort(vw.v.price_final)} final`}</span>, key: `f${vw.v.price_final}` }
    return { node: vw.low != null ? (vw.low === 0 ? 'Gratis' : `mulai ${rpShort(vw.low)}`) : '-', key: String(vw.low) }
  })
  add('Tier', (vw) => ({ node: vw.tier ?? '-', key: String(vw.tier) }))
  add('Paket', (vw) => ({ node: vw.packages.length ? <ul className="space-y-0.5">{vw.packages.map((p) => <li key={p.id}>{p.name}: <span className="font-semibold">{money(p.price)}</span></li>)}</ul> : '-', key: vw.packages.map((p) => p.price).join() }))
  add('Termasuk', (vw) => ({ node: vw.v.inclusions || '-', key: vw.v.inclusions ?? '' }))
  for (const k of EXCLUSION_KEYS) {
    add(EXCLUSION_LABEL[k], (vw) => {
      const st = vw.v.exclusions_check?.[k] ?? 'belum_tahu'
      const icon = st === 'termasuk' ? <Icon name="check" size={13} className="text-good-ink" /> : st === 'tidak_termasuk' ? <span className="text-critical-ink">✕</span> : <Icon name="question" size={13} className="text-warning-ink" />
      return { node: <span className="flex items-center gap-1.5">{icon}{STATE[st]}</span>, key: st }
    })
  }
  add('Syarat', (vw) => ({ node: vw.v.terms || '-', key: vw.v.terms ?? '' }))
  add('Lokasi', (vw) => ({ node: vw.v.location || '-', key: vw.v.location ?? '' }))
  add('Pendapat Gazza', (vw) => ({ node: `${said(vw.v.review_gazza)}${vw.v.review_gazza_note ? `: ${vw.v.review_gazza_note}` : ''}`, key: String(vw.v.review_gazza) }))
  add('Pendapat Puteri', (vw) => ({ node: `${said(vw.v.review_puteri)}${vw.v.review_puteri_note ? `: ${vw.v.review_puteri_note}` : ''}`, key: String(vw.v.review_puteri) }))

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-page">
      <header className="flex items-center justify-between border-b border-[var(--hairline)] px-4 py-3">
        <div><p className="text-[12px] text-ink-3">Bandingkan · {views[0]?.cat.name}</p><p className="text-[16px] font-semibold">{views.length} vendor</p></div>
        <button onClick={onClose} className="rounded-lg px-3 py-2 text-[14px] font-semibold text-accent-ink hover:bg-surface-2">Tutup</button>
      </header>
      <div className="flex-1 overflow-auto p-3 sm:p-5">
        <table className="card w-full  border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-28 rounded-tl-2xl bg-surface shadow-[1px_0_0_var(--hairline)] px-3 py-3 sm:w-40 sm:px-4" />
              {views.map((vw) => <th key={vw.v.id} className="min-w-[170px] border-l border-[var(--hairline)] px-3 py-3 text-left text-[15px] font-semibold sm:px-4">{vw.v.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const differ = new Set(r.keys).size > 1
              return (
                <tr key={r.label} className={differ ? 'bg-accent-wash' : ''}>
                  <th scope="row" className="sticky left-0 z-10 border-t border-[var(--hairline)] bg-surface px-3 py-2.5 shadow-[1px_0_0_var(--hairline)] text-left font-medium text-ink-2 sm:px-4"
                    style={differ ? { backgroundImage: 'linear-gradient(var(--accent-wash), var(--accent-wash))' } : undefined}>
                    <span className="flex flex-wrap items-center gap-x-1.5">{r.label}{differ && <span className="text-[10px] font-normal text-accent-ink">beda</span>}</span>
                  </th>
                  {r.cells.map((c, i) => <td key={i} className="border-l border-t border-[var(--hairline)] px-3 py-2.5 align-top sm:px-4">{c}</td>)}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>,
    document.body,
  )
}
