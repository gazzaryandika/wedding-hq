import { Link } from 'react-router-dom'
import { PAGES } from '../app/Shell'
import { Icon } from '../components/Icon'

const NEXT: Record<string, { phase: number; what: string }> = {
  '/timeline': { phase: 2, what: 'Daftar, Per orang, Papan dan Gantt. Edit periode, deadline dan pengingat per tugas.' },
  '/undangan': { phase: 3, what: 'Daftar tamu, hitungan per sisi dan per kemungkinan, kapasitas paket.' },
  '/vendor': { phase: 4, what: 'Semua vendor per kategori, paket, yang tidak termasuk, pendapat kalian berdua.' },
  '/budget': { phase: 4, what: 'Rencana per kategori, skenario, jadwal pembayaran, pertanyaan terbuka.' },
  '/tabungan': { phase: 5, what: 'Setoran per bulan, pengeluaran, tujuan, proyeksi.' },
  '/kontak': { phase: 6, what: 'Kontak vendor dan keluarga, peran hari H.' },
  '/pengingat': { phase: 6, what: 'Push ke HP, kotak masuk, aturan otomatis, feed kalender.' },
  '/pengaturan': { phase: 1, what: 'Tanggal, plafon, kurs, daftar, ekspor data.' },
}

export function Placeholder({ path }: { path: string }) {
  const page = PAGES.find((p) => p.to === path)
  const next = NEXT[path]
  return (
    <section className="card mx-auto mt-6 max-w-lg p-6 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-surface-2 text-ink-2"><Icon name={page?.icon ?? 'layers'} size={22} /></span>
      <h1 className="mt-4 text-[20px] font-semibold">{page?.label}</h1>
      <p className="mt-2 text-[14px] text-ink-2">{next?.what}</p>
      <p className="mt-4 text-[12px] text-ink-3">Dibangun di fase {next?.phase}. Angkanya sudah dipakai di Beranda.</p>
      <Link to="/" className="mt-5 inline-flex items-center gap-1 text-[13px] text-accent-ink">Kembali ke Beranda<Icon name="arrowRight" size={14} /></Link>
    </section>
  )
}

export function More() {
  return (
    <ul className="card mx-auto mt-2 max-w-lg divide-y divide-[var(--hairline)]">
      {PAGES.filter((p) => !p.tab).map((p) => (
        <li key={p.to}>
          <Link to={p.to} className="flex items-center gap-3 px-4 py-3.5 text-[15px]">
            <Icon name={p.icon} size={19} className="text-ink-2" />{p.label}<Icon name="chevron" size={16} className="ml-auto text-ink-3" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
