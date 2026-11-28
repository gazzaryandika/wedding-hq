// Rupiah: full "Rp13.200.000", short "Rp13,2jt" (Overview §7).
const full = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

export function rp(n: number): string {
  return `${n < 0 ? '−' : ''}Rp${full.format(Math.abs(Math.round(n)))}`
}

export function rpShort(n: number): string {
  const a = Math.abs(n)
  const sign = n < 0 ? '−' : ''
  if (a >= 1_000_000_000) return `${sign}Rp${trim(a / 1_000_000_000)}M`
  if (a >= 1_000_000) return `${sign}Rp${trim(a / 1_000_000)}jt`
  if (a >= 1_000) return `${sign}Rp${trim(a / 1_000)}rb`
  return `${sign}Rp${a}`
}

function trim(x: number): string {
  return (Math.round(x * 10) / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 })
}

export const pct = (x: number) => `${Math.round(x * 100)}%`

export const personName = { gazza: 'Gazza', puteri: 'Puteri', berdua: 'Berdua', lainnya: 'Lainnya' } as const
