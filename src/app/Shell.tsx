import type { ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../lib/data/store'
import { todayIn, dayDate } from '../lib/calc/dates'
import { Icon } from '../components/Icon'
import { useEditor } from './editor'

export const PAGES = [
  { to: '/', label: 'Beranda', icon: 'home', tab: true },
  { to: '/timeline', label: 'Timeline', icon: 'timeline', tab: true },
  { to: '/undangan', label: 'Undangan', icon: 'guests', tab: true },
  { to: '/vendor', label: 'Vendor', icon: 'vendor', tab: true },
  { to: '/budget', label: 'Budget', icon: 'budget', tab: false },
  { to: '/tabungan', label: 'Tabungan', icon: 'wallet', tab: false },
  { to: '/kontak', label: 'Kontak', icon: 'contact', tab: false },
  { to: '/pengingat', label: 'Pengingat', icon: 'bell', tab: false },
  { to: '/pengaturan', label: 'Pengaturan', icon: 'settings', tab: false },
] as const

export function Shell({ children }: { children: ReactNode }) {
  const { viewer, snapshot, mode, signOut } = useStore()
  const editor = useEditor()
  const navigate = useNavigate()
  const loc = useLocation()
  const onVendor = loc.pathname.startsWith('/vendor')
  const onGuests = loc.pathname.startsWith('/undangan')
  const onSavings = loc.pathname.startsWith('/tabungan')
  const fabLabel = onVendor ? 'Tambah vendor' : onGuests ? 'Tambah tamu' : onSavings ? 'Tambah setoran' : 'Tambah tugas'
  const tz = snapshot?.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta'
  const name = viewer === 'gazza' ? 'Gazza' : 'Puteri'
  const moreActive = PAGES.some((p) => !p.tab && p.to === loc.pathname) || loc.pathname === '/lainnya'

  return (
    <div className="min-h-full lg:flex">
      {/* Laptop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-[var(--hairline)] bg-surface px-3 py-5 lg:flex">
        <div className="mb-6 flex items-center gap-2 px-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-[12px] font-bold text-white">HQ</span>
          <span className="text-[15px] font-semibold">Wedding HQ</span>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5">
          {PAGES.map((p) => (
            <NavLink key={p.to} to={p.to} end className={({ isActive }) => `flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] ${isActive ? 'bg-accent-wash font-semibold text-accent-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'}`}>
              <Icon name={p.icon} size={18} />{p.label}
            </NavLink>
          ))}
        </nav>
        <button onClick={signOut} className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] text-ink-3 hover:bg-surface-2 hover:text-ink">
          <Icon name="logout" size={17} />Keluar ({name})
        </button>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-[var(--hairline)] bg-[color-mix(in_srgb,var(--page)_88%,transparent)] px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-[11px] font-bold text-white">HQ</span>
          </div>
          <p className="text-[13px] text-ink-2">Halo, <span className="font-semibold text-ink">{name}</span> · {dayDate(todayIn(tz))}</p>
          <div className="flex items-center gap-1">
            {mode === 'local' && <span className="rounded-full bg-warning-wash px-2 py-0.5 text-[11px] font-medium text-warning-ink">Mode lokal</span>}
            <NavLink to="/pengingat" aria-label="Pengingat" className="grid h-10 w-10 place-items-center rounded-lg text-ink-2 hover:bg-surface-2"><Icon name="bell" size={19} /></NavLink>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] px-3 pb-28 pt-3 sm:px-6 sm:pt-5 lg:pb-10">{children}</main>
      </div>

      {/* Phone tab bar: five slots (P00 §4) */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[var(--hairline)] bg-surface pt-1.5 lg:hidden" aria-label="Navigasi">
        {PAGES.filter((p) => p.tab).map((p) => (
          <NavLink key={p.to} to={p.to} end className={({ isActive }) => `flex flex-col items-center gap-0.5 py-1 text-[11px] ${isActive ? 'font-semibold text-accent-ink' : 'text-ink-3'}`}>
            <Icon name={p.icon} size={21} />{p.label}
          </NavLink>
        ))}
        <NavLink to="/lainnya" className={`flex flex-col items-center gap-0.5 py-1 text-[11px] ${moreActive ? 'font-semibold text-accent-ink' : 'text-ink-3'}`}>
          <Icon name="more" size={21} strokeWidth={3} />Lainnya
        </NavLink>
      </nav>

      {/* Quick Add (+). The forms arrive with their pages. */}
      <button onClick={() => (onVendor ? navigate('/vendor?new=1') : onGuests ? navigate('/undangan?add=1') : onSavings ? navigate('/tabungan?setor=1') : editor.newTask())} aria-label={fabLabel} title={fabLabel} className="fixed bottom-[84px] right-4 z-30 grid h-12 w-12 place-items-center rounded-2xl bg-accent text-white shadow-lg shadow-[rgba(42,120,214,0.3)] hover:brightness-110 lg:bottom-6 lg:right-6">
        <Icon name="plus" size={24} strokeWidth={2.25} />
      </button>
    </div>
  )
}
