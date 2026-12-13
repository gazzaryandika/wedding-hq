import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useStore } from '../../lib/data/store'
import type { Expense, Person, SavingsDeposit, SavingsGoal } from '../../lib/types'
import { budgetSummary } from '../../lib/calc/budget'
import { depositGrid, goalViews, ledgerCsv, savingsLedger, savingsSummary, savingsTimeline, type CellState, type LedgerEntry } from '../../lib/calc/savings'
import { dayDate, diffDays, firstOfMonth, monthYear, todayIn, weddingDay } from '../../lib/calc/dates'
import { rp, rpShort, pct } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { Meter, OwnerChip, StatusBadge } from '../../components/ui'
import { Projection } from './Projection'
import { DepositEditor, EXPENSE_KIND, ExpenseEditor, GoalEditor } from './editors'

type Tab = 'ringkasan' | 'bukukas' | 'setoran' | 'pengeluaran' | 'tujuan'
const TABS: [Tab, string][] = [['ringkasan', 'Ringkasan'], ['bukukas', 'Buku kas'], ['setoran', 'Setoran'], ['pengeluaran', 'Pengeluaran'], ['tujuan', 'Tujuan']]
const NAME: Record<Person, string> = { gazza: 'Gazza', puteri: 'Puteri' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const mShort = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`
const fmtOriginal = (d: SavingsDeposit) =>
  d.currency === 'EUR' ? `€${d.amount_original.toLocaleString('id-ID')}` : d.currency === 'EMAS' ? `${d.amount_original.toLocaleString('id-ID')} g` : rpShort(d.amount_original)

export function Tabungan() {
  const { snapshot, viewer } = useStore()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>('ringkasan')
  const [dep, setDep] = useState<{ d: SavingsDeposit | null; person: Person; month: string } | null>(null)
  const [exp, setExp] = useState<Expense | 'new' | null>(null)
  const [goal, setGoal] = useState<SavingsGoal | 'new' | null>(null)
  const s = snapshot
  const today = s ? todayIn(s.profiles.find((p) => p.person === viewer)?.timezone ?? 'Asia/Jakarta') : ''
  const nowMonth = today ? firstOfMonth(today) : ''

  // The floating + on this page opens a deposit: /tabungan?setor=1
  useEffect(() => {
    if (!params.get('setor') || !viewer) return
    setParams({}, { replace: true })
    setDep({ d: null, person: viewer, month: nowMonth })
  }, [params, setParams, viewer, nowMonth])

  const data = useMemo(() => {
    if (!s) return null
    const b = budgetSummary(s)
    const sv = savingsSummary(s, b.savingsShare, b.paidFromSavings, today)
    const proofIds = new Set(s.attachments.filter((a) => a.entity_type === 'savings_deposits').map((a) => a.entity_id))
    return {
      b, sv,
      points: savingsTimeline(s, b.savingsShare, today),
      grid: depositGrid(s, today, proofIds),
      goals: goalViews(s, sv.balance, today),
      ledger: savingsLedger(s),
      tbd: b.lines.some((l) => l.line.payer === 'tbd' && l.amount > 0),
    }
  }, [s, today])
  if (!s || !data || !viewer) return null
  const { sv, points, grid, goals, tbd, ledger } = data
  const wed = weddingDay(s.settings)
  const wedLabel = monthYear(firstOfMonth(wed.date))
  const health = sv.gap >= 0 ? 'good' : sv.available >= sv.stillToPay * 0.9 ? 'warning' : 'critical'
  const auto = !!s.settings.rates_updated_at
  // Updated daily when automatic; ECB skips weekends and holidays, so allow a few days before warning.
  const staleAfter = auto ? 5 : 30
  const rateAge = diffDays(today, s.settings.eur_rate_date)
  const goldAge = diffDays(today, s.settings.gold_price_date)
  const openDeposit = (person: Person, month: string, d: SavingsDeposit | null = null) => setDep({ d, person, month })
  const expenses = [...s.expenses].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold">Tabungan</h1>
          <p className="text-[13px] text-ink-2">{s.savings_deposits.length} setoran · {s.expenses.length} pengeluaran</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setExp('new')} className="flex items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink-2 hover:text-ink"><Icon name="plus" size={15} />Pengeluaran</button>
          <button onClick={() => openDeposit(viewer, nowMonth)} className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-[13px] font-semibold text-white"><Icon name="plus" size={15} strokeWidth={2.25} />Setor</button>
        </div>
      </div>

      <div role="tablist" className="-mx-3 flex max-w-[calc(100%+1.5rem)] overflow-x-auto px-3 sm:mx-0 sm:max-w-full sm:px-0">
        <div className="flex w-fit shrink-0 rounded-xl bg-surface-2 p-1">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] ${tab === k ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{l}</button>
        ))}
        </div>
      </div>

      {tab === 'ringkasan' && (
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            {/* Q1, Q2: balance, holdings, market value */}
            <section className="card p-4 sm:p-5">
              <p className="text-[12px] text-ink-3">Saldo tabungan (nilai buku)</p>
              <p className="mt-0.5 text-[30px] font-semibold leading-tight tnum">{rp(sv.balance)}</p>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
                <div><dt className="text-ink-3">Rupiah</dt><dd className="text-[14px] font-semibold tnum">{rpShort(sv.rupiahHeld)}</dd></div>
                <div><dt className="text-ink-3">Euro</dt><dd className="text-[14px] font-semibold tnum">€{sv.eurHeld.toLocaleString('id-ID')}</dd></div>
                <div><dt className="text-ink-3">Emas</dt><dd className="text-[14px] font-semibold tnum">{sv.gramHeld.toLocaleString('id-ID')} g</dd></div>
              </dl>
              <div className="mt-3 border-t border-[var(--hairline)] pt-3 text-[13px]">
                <p className="flex items-baseline justify-between gap-2"><span className="text-ink-2">Nilai pasar hari ini</span><span className="font-semibold tnum">{rp(sv.marketValue)}</span></p>
                <p className={`mt-1 flex items-center gap-1 text-[12px] ${rateAge > staleAfter || goldAge > staleAfter ? 'text-warning-ink' : 'text-ink-3'}`}>
                  {(rateAge > staleAfter || goldAge > staleAfter) && <Icon name="alert" size={12} />}
                  Kurs €1 = {rp(s.settings.eur_idr_rate)} ({dayDate(s.settings.eur_rate_date)}) · emas {rpShort(s.settings.gold_price_per_gram)}/g ({dayDate(s.settings.gold_price_date)})
                </p>
                <p className="mt-0.5 text-[11px] text-ink-3">
                  {auto ? 'Diperbarui otomatis tiap hari: kurs Bank Sentral Eropa, harga emas dunia (biasanya sedikit di bawah harga Antam).' : 'Kurs diisi manual.'}
                </p>
              </div>
            </section>

            {/* Q5: will it be enough */}
            <section className="card p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[12px] text-ink-3">Sampai {wedLabel}{wed.estimate ? ' (perkiraan)' : ''}</p>
                <StatusBadge health={health} label={sv.gap >= 0 ? 'Cukup' : `Kurang ${rpShort(-sv.gap)}`} />
              </div>
              <dl className="mt-2 space-y-1.5 text-[13px]">
                <div className="flex justify-between gap-2"><dt className="text-ink-2">Tersedia</dt><dd className="font-semibold tnum">{rp(sv.available)}</dd></div>
                <div className="flex justify-between gap-2 text-[12px] text-ink-3"><dt>saldo + rencana setoran {sv.plannedMonths} bulan</dt><dd className="tnum">+{rpShort(sv.plannedDeposits)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink-2">Masih harus dibayar</dt><dd className="font-semibold tnum">{rp(sv.stillToPay)}</dd></div>
                <div className={`flex justify-between gap-2 border-t border-[var(--hairline)] pt-1.5 font-semibold ${sv.gap >= 0 ? 'text-good-ink' : 'text-critical-ink'}`}>
                  <dt>{sv.gap >= 0 ? 'Lebih' : 'Kurang'}</dt><dd className="tnum">{rp(Math.abs(sv.gap))}</dd>
                </div>
              </dl>
              {tbd && <p className="mt-2 flex items-start gap-1.5 text-[12px] text-warning-ink"><Icon name="alert" size={12} className="mt-0.5 shrink-0" />Pembayar beberapa baris budget belum ditentukan, jadi dihitung dari tabungan. <Link to="/budget" className="underline">Atur di Budget</Link></p>}
            </section>

            {/* Q3, Q7: this month and money owed back */}
            <section className="card p-4 sm:p-5">
              <p className="text-[12px] text-ink-3">Setoran {monthYear(nowMonth)}</p>
              <ul className="mt-2 space-y-2">
                {(['gazza', 'puteri'] as Person[]).map((p) => {
                  const st = sv.thisMonth.status[p]
                  return (
                    <li key={p} className="flex items-center justify-between gap-2">
                      <OwnerChip pic={p} />
                      {st === 'masuk'
                        ? <span className="flex items-center gap-1 text-[13px] text-good-ink"><Icon name="check" size={13} />Sudah masuk</span>
                        : <button onClick={() => openDeposit(p, nowMonth)} className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[13px] font-semibold ${st === 'terlambat' ? 'bg-critical-wash text-critical-ink' : 'bg-accent-wash text-accent-ink'}`}>
                            {st === 'terlambat' && <Icon name="alert" size={13} />}{st === 'terlambat' ? 'Terlambat · Setor' : 'Setor'}
                          </button>}
                    </li>
                  )
                })}
              </ul>
              <p className="mt-2 text-[12px] text-ink-3">Target {rpShort(s.settings.monthly_deposit_target.gazza ?? 0)} per orang, paling lambat tanggal {s.settings.deposit_day}.</p>
              {sv.owed.length > 0 && (
                <div className="mt-3 border-t border-[var(--hairline)] pt-3">
                  <p className="text-[12px] text-ink-3">Piutang ke tabungan</p>
                  {sv.owed.map((o) => {
                    const loan = s.expenses.find((e) => e.kind === 'pinjaman' && !e.repaid_at && e.owed_by === o.person)
                    return (
                      <p key={o.person} className="mt-1 flex items-center justify-between gap-2 text-[13px]">
                        <span>{NAME[o.person]} <span className="font-semibold tnum">{rp(o.amount)}</span></span>
                        {loan && <button onClick={() => setExp(loan)} className="text-[12px] font-semibold text-accent-ink">Tandai kembali</button>}
                      </p>
                    )
                  })}
                </div>
              )}
            </section>
          </div>

          <section className="card p-4 sm:p-5">
            <header className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Proyeksi sampai {wedLabel}</h2>
              <p className="text-[12px] text-ink-3">Ketuk atau arahkan ke grafik untuk angka per bulan</p>
            </header>
            <Projection points={points} nowMonth={nowMonth} />
            <p className="mt-2 text-[12px] text-ink-3">Terkumpul = semua setoran (rencana {rpShort(s.settings.monthly_deposit_target.gazza ?? 0)} per orang per bulan). Harus dibayar = yang sudah dibayar dari tabungan, jadwal bayar vendor, lalu sisa rencana di bulan pernikahan.</p>
          </section>
        </>
      )}

      {tab === 'bukukas' && <Ledger entries={ledger} today={today} onOpen={(e) => e.deposit ? openDeposit(e.deposit.contributor, firstOfMonth(e.deposit.period_month), e.deposit) : e.expense && setExp(e.expense)} />}

      {tab === 'setoran' && (
        <section className="card overflow-hidden">
          <table className="w-full text-[13px]">
            <thead className="border-b border-[var(--hairline)] text-[12px] text-ink-3">
              <tr><th className="px-3 py-2.5 text-left font-medium sm:px-4">Bulan</th><th className="px-2 py-2.5 text-left font-medium"><OwnerChip pic="gazza" size="xs" /></th><th className="px-2 py-2.5 text-left font-medium"><OwnerChip pic="puteri" size="xs" /></th><th className="px-3 py-2.5 text-right font-medium sm:px-4">Total</th></tr>
            </thead>
            <tbody>
              {grid.map((row) => (
                <tr key={row.month} className={`border-b border-[var(--hairline)] last:border-0 ${row.month === nowMonth ? 'bg-accent-wash/50' : ''}`}>
                  <td className="whitespace-nowrap px-3 py-2 sm:px-4"><span className="sm:hidden">{mShort(row.month)}</span><span className="hidden sm:inline">{monthYear(row.month)}</span>
                    {row.month === firstOfMonth(wed.date) && <span className="ml-1.5 text-[11px] text-ink-3">bulan nikah</span>}</td>
                  {(['gazza', 'puteri'] as Person[]).map((p) => <td key={p} className="px-1 py-1"><Cell c={row.cells[p]} onOpen={(d) => openDeposit(p, row.month, d)} target={s.settings.monthly_deposit_target[p] ?? 0} wedding={row.month === firstOfMonth(wed.date)} /></td>)}
                  <td className="px-3 py-2 text-right tnum sm:px-4">{row.total ? rpShort(row.total) : <span className="text-ink-3">-</span>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-[var(--baseline)] text-[13px] font-semibold">
              <tr><td className="px-3 py-2.5 sm:px-4">Total</td>
                {(['gazza', 'puteri'] as Person[]).map((p) => <td key={p} className="px-3 py-2.5 tnum">{rpShort(s.savings_deposits.filter((d) => d.contributor === p).reduce((a, d) => a + d.amount_idr, 0))}</td>)}
                <td className="px-3 py-2.5 text-right tnum sm:px-4">{rpShort(sv.deposits)}</td></tr>
            </tfoot>
          </table>
          <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--hairline)] px-4 py-2.5 text-[12px] text-ink-3">
            <span className="flex items-center gap-1"><Icon name="check" size={12} className="text-good-ink" />ada bukti</span>
            <span className="flex items-center gap-1"><Icon name="alert" size={12} className="text-warning-ink" />tanpa bukti</span>
            <span className="flex items-center gap-1"><Icon name="alert" size={12} className="text-critical-ink" />terlambat</span>
            <span>Ketuk sel untuk setor atau mengubah. Dua setoran di bulan yang sama dijumlahkan.</span>
          </p>
        </section>
      )}

      {tab === 'pengeluaran' && (
        <section className="card px-4 pt-2 sm:px-5">
          {expenses.length ? (
            <ul className="divide-y divide-[var(--hairline)]">
              {expenses.map((e) => {
                const loanOpen = e.kind === 'pinjaman' && !e.repaid_at
                return (
                  <li key={e.id}>
                    <button onClick={() => setExp(e)} className="flex w-full items-start justify-between gap-3 py-3 text-left">
                      <span className="min-w-0">
                        <span className="block text-[14px] font-medium">{e.purpose}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3">
                          <span>{dayDate(e.date)}</span><span>{EXPENSE_KIND[e.kind]}</span>
                          {e.currency_used && e.currency_used !== 'IDR' && e.amount_original != null && <span>dari {e.currency_used === 'EUR' ? `€${e.amount_original.toLocaleString('id-ID')}` : `${e.amount_original.toLocaleString('id-ID')} g emas`}</span>}
                          {e.vendor_payment_id && <span className="flex items-center gap-1"><Icon name="vendor" size={11} />pembayaran vendor</span>}
                          {loanOpen && <span className="flex items-center gap-1 text-warning-ink"><Icon name="alert" size={11} />belum kembali</span>}
                          {e.kind === 'pinjaman' && e.repaid_at && <span className="flex items-center gap-1 text-good-ink"><Icon name="check" size={11} />sudah kembali</span>}
                        </span>
                      </span>
                      <span className="shrink-0 text-[14px] font-semibold tnum">−{rpShort(e.amount_idr)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : <p className="py-6 text-center text-[14px] text-ink-3">Belum ada pengeluaran.</p>}
          <p className="border-t border-[var(--hairline)] py-2.5 text-[12px] text-ink-3">Pembayaran vendor yang ditandai lunas dari tabungan bersama masuk ke sini sendiri.</p>
        </section>
      )}

      {tab === 'tujuan' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {goals.map((g) => (
            <button key={g.goal.id} onClick={() => setGoal(g.goal)} className="card p-4 text-left sm:p-5">
              <p className="flex items-center justify-between gap-2"><span className="text-[15px] font-semibold">{g.goal.name}</span><span className="text-[12px] text-ink-3">{pct(g.pct)}</span></p>
              <p className="mt-1 text-[13px] text-ink-2"><span className="font-semibold text-ink tnum">{rp(g.allocated)}</span> dari {rp(g.goal.target_amount)}</p>
              <div className="mt-2"><Meter value={g.pct} tone={g.pct >= 1 ? 'good' : 'accent'} label={`${g.goal.name}: ${pct(g.pct)}`} /></div>
              <p className="mt-2 text-[12px] text-ink-3">
                {g.pct >= 1 ? 'Sudah penuh.' : g.perMonth != null ? `Perlu ${rpShort(g.perMonth)} per bulan selama ${g.monthsLeft} bulan.` : 'Belum ada target tanggal.'}
                {g.goal.target_date ? ` Target ${monthYear(g.goal.target_date)}.` : g.goal.priority === 1 ? ` Target ${wedLabel}.` : ''}
              </p>
            </button>
          ))}
          <button onClick={() => setGoal('new')} className="card grid place-items-center p-5 text-[14px] text-ink-2 hover:text-ink"><span className="flex items-center gap-1.5"><Icon name="plus" size={15} />Tujuan</span></button>
          <p className="text-[12px] text-ink-3 sm:col-span-2">Saldo mengisi tujuan sesuai urutan: {goals.map((g) => g.goal.name).join(', lalu ')}.</p>
        </div>
      )}

      {dep && <DepositEditor deposit={dep.d} person={dep.person} month={dep.month} onClose={() => setDep(null)} />}
      {exp && <ExpenseEditor expense={exp === 'new' ? null : exp} onClose={() => setExp(null)} />}
      {goal && <GoalEditor goal={goal === 'new' ? null : goal} onClose={() => setGoal(null)} />}
    </div>
  )
}

/** One person's month: words and an icon for the state, never colour alone. */
function Cell({ c, onOpen, target, wedding }: { c: { deposits: SavingsDeposit[]; total: number; state: CellState }; onOpen: (d: SavingsDeposit | null) => void; target: number; wedding: boolean }) {
  if (c.deposits.length) {
    const d = c.deposits[0]
    return (
      <button onClick={() => onOpen(d)} className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left hover:bg-surface-2">
        <Icon name={c.state === 'masuk' ? 'check' : 'alert'} size={13} className={`shrink-0 ${c.state === 'masuk' ? 'text-good-ink' : 'text-warning-ink'}`} />
        <span className="min-w-0">
          <span className="block truncate tnum">{c.deposits.length > 1 ? `${c.deposits.length} setoran` : fmtOriginal(d)}</span>
          {(d.currency !== 'IDR' || c.deposits.length > 1) && <span className="block truncate text-[11px] text-ink-3 tnum">{rpShort(c.total)}</span>}
        </span>
      </button>
    )
  }
  // The projection plans no deposit in the wedding month itself, so the grid does not either.
  if (c.state === 'rencana') return <span className="block px-1.5 py-1 text-[12px] text-ink-3">{wedding ? '-' : `rencana ${rpShort(target)}`}</span>
  return (
    <button onClick={() => onOpen(null)} className={`flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-semibold ${c.state === 'terlambat' ? 'text-critical-ink' : 'text-accent-ink'}`}>
      {c.state === 'terlambat' ? <Icon name="alert" size={12} /> : <Icon name="plus" size={12} />}{c.state === 'terlambat' ? 'Terlambat' : 'Setor'}
    </button>
  )
}

/* ---------- Buku kas (ledger) ---------- */

function Ledger({ entries, today, onOpen }: { entries: LedgerEntry[]; today: string; onOpen: (e: LedgerEntry) => void }) {
  const [dir, setDir] = useState<'semua' | 'masuk' | 'keluar'>('semua')
  const [who, setWho] = useState<'semua' | Person>('semua')
  const [noProof, setNoProof] = useState(false)
  const shown = entries.filter((e) => (dir === 'semua' || (dir === 'masuk' ? e.amountIn > 0 : e.amountOut > 0)) && (who === 'semua' || e.person === who) && (!noProof || e.proof.count === 0))
  const missing = entries.filter((e) => e.proof.count === 0).length
  const totalIn = shown.reduce((a, e) => a + e.amountIn, 0)
  const totalOut = shown.reduce((a, e) => a + e.amountOut, 0)
  const when = (e: LedgerEntry) => (e.dateKnown ? dayDate(e.date) : `${monthYear(e.date)}`)
  const recorded = (e: LedgerEntry) => e.imported ? 'Diimpor dari Sheet' : e.recordedAt
    ? `${dayDate(e.recordedAt.slice(0, 10))}, ${new Date(e.recordedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}${e.recordedBy ? ` · ${NAME[e.recordedBy]}` : ''}` : '-'
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([ledgerCsv(entries)], { type: 'text/csv;charset=utf-8' }))
    Object.assign(document.createElement('a'), { href: url, download: `Buku kas tabungan ${today}.csv` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const chip = (on: boolean) => `rounded-md px-2 py-1 ${on ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`
  const Proof = ({ e }: { e: LedgerEntry }) => e.proof.count
    ? <span className="flex items-center gap-1 text-good-ink"><Icon name="file" size={13} />{e.proof.count} file</span>
    : <span className="flex items-center gap-1 text-warning-ink"><Icon name="alert" size={13} />tanpa bukti</span>

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--hairline)] p-2.5 text-[12px]">
        {(['semua', 'masuk', 'keluar'] as const).map((d) => <button key={d} onClick={() => setDir(d)} aria-pressed={dir === d} className={chip(dir === d)}>{d === 'semua' ? 'Semua' : d === 'masuk' ? 'Masuk' : 'Keluar'}</button>)}
        <span className="mx-0.5 h-4 w-px bg-[var(--hairline)]" />
        {(['semua', 'gazza', 'puteri'] as const).map((p) => <button key={p} onClick={() => setWho(p)} aria-pressed={who === p} className={chip(who === p)}>{p === 'semua' ? 'Berdua' : NAME[p]}</button>)}
        {missing > 0 && <button onClick={() => setNoProof((x) => !x)} aria-pressed={noProof} className={noProof ? chip(true) : 'rounded-md bg-warning-wash px-2 py-1 text-warning-ink'}>Tanpa bukti · {missing}</button>}
        <button onClick={exportCsv} className="ml-auto flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-ink-2 hover:text-ink"><Icon name="file" size={13} />CSV</button>
      </div>

      {/* Laptop: a real ledger table */}
      <table className="hidden w-full text-[13px] lg:table">
        <thead className="border-b border-[var(--hairline)] text-[12px] text-ink-3">
          <tr>
            <th className="px-4 py-2 text-left font-medium">Tanggal transfer</th><th className="px-2 py-2 text-left font-medium">Keterangan</th>
            <th className="px-2 py-2 text-right font-medium">Masuk</th><th className="px-2 py-2 text-right font-medium">Keluar</th><th className="px-2 py-2 text-right font-medium">Saldo</th>
            <th className="px-3 py-2 text-left font-medium">Bukti</th><th className="px-4 py-2 text-left font-medium">Dicatat</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((e) => (
            <tr key={e.key} onClick={() => onOpen(e)} className="cursor-pointer border-b border-[var(--hairline)] last:border-0 hover:bg-surface-2/60">
              <td className="whitespace-nowrap px-4 py-2.5">{when(e)}{!e.dateKnown && <span className="block text-[11px] text-ink-3">tanggal tidak dicatat</span>}</td>
              <td className="px-2 py-2.5"><span className="flex items-center gap-1.5">{e.person && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `var(--${e.person})` }} />}{e.title}</span><span className="block text-[12px] text-ink-3">{e.detail}</span></td>
              <td className="px-2 py-2.5 text-right tnum">{e.amountIn ? <span className="text-good-ink">+{rp(e.amountIn)}</span> : ''}</td>
              <td className="px-2 py-2.5 text-right tnum">{e.amountOut ? `−${rp(e.amountOut)}` : ''}</td>
              <td className="px-2 py-2.5 text-right font-semibold tnum">{rp(e.balance)}</td>
              <td className="whitespace-nowrap px-3 py-2.5 text-[12px]"><Proof e={e} /></td>
              <td className="whitespace-nowrap px-4 py-2.5 text-[12px] text-ink-3">{recorded(e)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-[var(--baseline)] font-semibold">
          <tr><td className="px-4 py-2.5" colSpan={2}>{shown.length} baris</td><td className="px-2 py-2.5 text-right text-good-ink tnum">+{rp(totalIn)}</td><td className="px-2 py-2.5 text-right tnum">−{rp(totalOut)}</td><td colSpan={3} /></tr>
        </tfoot>
      </table>

      {/* Phone: one line per movement */}
      <ul className="divide-y divide-[var(--hairline)] lg:hidden">
        {shown.map((e) => (
          <li key={e.key}>
            <button onClick={() => onOpen(e)} className="flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[14px]">{e.person && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `var(--${e.person})` }} />}<span className="truncate">{e.title}</span></span>
                <span className="mt-0.5 block text-[12px] text-ink-3">{when(e)} · {e.detail}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3"><Proof e={e} /><span>{recorded(e)}</span></span>
              </span>
              <span className="shrink-0 text-right">
                <span className={`block text-[14px] font-semibold tnum ${e.amountIn ? 'text-good-ink' : ''}`}>{e.amountIn ? `+${rpShort(e.amountIn)}` : `−${rpShort(e.amountOut)}`}</span>
                <span className="block text-[11px] text-ink-3 tnum">saldo {rpShort(e.balance)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="p-6 text-center text-[14px] text-ink-3">Tidak ada baris yang cocok.</p>}
      <p className="border-t border-[var(--hairline)] px-4 py-2.5 text-[12px] text-ink-3">Ketuk baris untuk melihat atau menambah bukti transfer. Saldo dihitung dari baris paling lama.</p>
    </section>
  )
}
