import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import './styles/index.css'
import { StoreProvider, useStore } from './lib/data/store'
import { Shell } from './app/Shell'
import { Login } from './pages/Login'
import { Beranda } from './pages/beranda/Beranda'
import { More, Placeholder } from './pages/Placeholder'
import { Undangan } from './pages/undangan/Undangan'
import { Tabungan } from './pages/tabungan/Tabungan'
import { Timeline } from './pages/timeline/Timeline'
import { VendorList } from './pages/vendor/VendorList'
import { VendorPage } from './pages/vendor/VendorPage'
import { EditorProvider } from './app/editor'
import { Toasts } from './components/overlays'
import { UNREACHABLE_HELP } from './lib/data/messages'
import { isUnreachable } from './lib/data/source'

function App() {
  const { mode, viewer, error, snapshot } = useStore()
  if (mode === 'unconfigured') {
    return <Notice title="Belum terhubung" body="Database belum diatur untuk build ini." />
  }
  if (!viewer) return <Login />
  if (error && !snapshot) {
    return <Notice title="Gagal memuat data" body={error === 'no_snapshot' ? 'Snapshot lokal belum ada. Jalankan npm run snapshot.' : isUnreachable(error) ? UNREACHABLE_HELP : error} />
  }
  return (
    <EditorProvider>
    <Shell>
      <Routes>
        <Route path="/" element={<Beranda />} />
        <Route path="/timeline" element={<Timeline />} />
        <Route path="/vendor" element={<VendorList />} />
        <Route path="/vendor/:id" element={<VendorPage />} />
        <Route path="/lainnya" element={<More />} />
        <Route path="/undangan" element={<Undangan />} />
        <Route path="/tabungan" element={<Tabungan />} />
        {['/budget', '/kontak', '/pengingat', '/pengaturan'].map((p) => (
          <Route key={p} path={p} element={<Placeholder path={p} />} />
        ))}
      </Routes>
    </Shell>
    <Toasts />
    </EditorProvider>
  )
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid min-h-full place-items-center px-6">
      <div className="card max-w-sm p-6 text-center">
        <h1 className="text-[17px] font-semibold">{title}</h1>
        <p className="mt-2 text-[14px] text-ink-2">{body}</p>
      </div>
    </div>
  )
}

// Reuse the root if this module re-runs during development hot reload.
const host = window as unknown as { __hqRoot?: ReturnType<typeof createRoot> }
host.__hqRoot ??= createRoot(document.getElementById('root')!)
host.__hqRoot.render(
  <StrictMode>
    <HashRouter>
      <StoreProvider>
        <App />
      </StoreProvider>
    </HashRouter>
  </StrictMode>,
)
