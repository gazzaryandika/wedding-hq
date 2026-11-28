import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../lib/data/store'
import { Icon } from './Icon'

/** Side panel on a laptop, bottom sheet on a phone (P11 §6.4). The page behind stays visible. */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    // Toasts read this to move to the top on a phone, so they never cover the sheet's fields.
    const n = Number(document.body.dataset.sheets ?? 0) + 1
    document.body.dataset.sheets = String(n)
    return () => {
      window.removeEventListener('keydown', onKey)
      const left = Number(document.body.dataset.sheets ?? 1) - 1
      if (left > 0) document.body.dataset.sheets = String(left)
      else delete document.body.dataset.sheets
    }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50">
      <button aria-label="Tutup" onClick={onClose} className="absolute inset-0 bg-black/25 lg:bg-black/10" />
      <aside role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Editor'}
        className="absolute inset-x-0 bottom-0 flex max-h-[88vh] flex-col rounded-t-2xl bg-surface shadow-2xl lg:inset-y-0 lg:left-auto lg:right-0 lg:max-h-none lg:w-[440px] lg:rounded-none lg:rounded-l-2xl">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-[var(--hairline)] lg:hidden" />
        <header className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] px-5 py-3.5">
          <div className="min-w-0 flex-1">{title}</div>
          <button onClick={onClose} aria-label="Tutup" className="-mr-2 grid h-9 w-9 place-items-center rounded-lg text-ink-2 hover:bg-surface-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="safe-bottom border-t border-[var(--hairline)] px-5 py-3">{footer}</footer>}
      </aside>
    </div>,
    document.body,
  )
}

/** Toasts with an optional action (Undo). One stack for the whole app. */
export function Toasts() {
  const { toasts, dismissToast } = useStore()
  if (!toasts.length) return null
  return (
    <div className="hq-toasts pointer-events-none fixed inset-x-3 bottom-[148px] z-[60] mx-auto flex max-w-md flex-col gap-2 lg:bottom-24" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-[14px] shadow-lg ${t.tone === 'warning' ? 'bg-critical text-white' : 'bg-[var(--ink-1)] text-[var(--surface-1)]'}`}>
          <span className="min-w-0">{t.text}</span>
          <span className="flex shrink-0 items-center gap-1">
            {t.action && <button onClick={() => { t.action!.run(); dismissToast(t.id) }} className="rounded-md px-2 py-1 font-semibold text-[var(--accent-track)] hover:underline">{t.action.label}</button>}
          </span>
        </div>
      ))}
    </div>
  )
}

export interface MenuItem { label: string; icon?: string; onSelect: () => void; danger?: boolean; sub?: MenuItem[] }

/** Context menu at a point: right-click on a laptop, long-press on a phone. */
export function ContextMenu({ at, items, onClose, title }: { at: { x: number; y: number } | null; items: MenuItem[]; onClose: () => void; title?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!at) return
    const off = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('pointerdown', off, true)
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('pointerdown', off, true); window.removeEventListener('keydown', esc) }
  }, [at, onClose])
  if (!at) return null
  const x = Math.min(at.x, window.innerWidth - 232)
  const y = Math.min(at.y, window.innerHeight - 40 - items.reduce((a, i) => a + 40 + (i.sub ? 34 : 0), 0))
  return createPortal(
    <div ref={ref} role="menu" className="card fixed z-[70] w-56 py-1.5 shadow-xl" style={{ left: Math.max(8, x), top: Math.max(8, y) }}>
      {title && <p className="truncate px-3 pb-1.5 pt-1 text-[12px] font-semibold text-ink-3">{title}</p>}
      {items.map((it) => (
        <div key={it.label}>
          {it.sub ? (
            <div className="px-3 py-1.5">
              <p className="mb-1 flex items-center gap-2 text-[13px] text-ink-2">{it.icon && <Icon name={it.icon} size={15} />}{it.label}</p>
              <div className="flex gap-1">
                {it.sub.map((s) => (
                  <button key={s.label} role="menuitem" onClick={() => { s.onSelect(); onClose() }} className="flex-1 rounded-md bg-surface-2 px-1.5 py-1.5 text-[12px] hover:bg-[var(--hairline)]">{s.label}</button>
                ))}
              </div>
            </div>
          ) : (
            <button role="menuitem" onClick={() => { it.onSelect(); onClose() }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-surface-2 ${it.danger ? 'text-critical-ink' : ''}`}>
              {it.icon && <Icon name={it.icon} size={16} className={it.danger ? '' : 'text-ink-3'} />}{it.label}
            </button>
          )}
        </div>
      ))}
    </div>,
    document.body,
  )
}

/** Small yes/no prompt (e.g. "Geser deadline juga?"). */
export function Confirm({ open, title, body, yes, no, onYes, onNo }: { open: boolean; title: string; body?: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/30 px-6">
      <div role="alertdialog" aria-modal="true" className="card w-full max-w-sm p-5">
        <h2 className="text-[16px] font-semibold">{title}</h2>
        {body && <p className="mt-1.5 text-[14px] text-ink-2">{body}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onNo} className="rounded-lg px-3.5 py-2 text-[14px] text-ink-2 hover:bg-surface-2">{no}</button>
          <button onClick={onYes} className="rounded-lg bg-accent px-3.5 py-2 text-[14px] font-semibold text-white">{yes}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
