import { useState } from 'react'
import { useStore } from '../../lib/data/store'
import type { VendorStatus } from '../../lib/types'
import { STATUS_LABEL, type VendorView } from '../../lib/calc/vendors'
import { Confirm } from '../../components/overlays'
import { Booking } from './Booking'
import { TextPrompt } from './parts'

/**
 * Status changes with their rules (P13 §11): booked opens the booking flow, ditolak asks
 * for a reason, leaving booked cancels the scheduled payments after a confirm.
 */
export function useVendorActions(all: VendorView[]) {
  const { update } = useStore()
  const [booking, setBooking] = useState<VendorView | null>(null)
  const [rejecting, setRejecting] = useState<VendorView | null>(null)
  const [unbook, setUnbook] = useState<{ vw: VendorView; to: VendorStatus } | null>(null)

  function changeStatus(vw: VendorView, to: VendorStatus) {
    if (vw.v.status === to) return
    if (to === 'booked') { setBooking(vw); return }
    if (vw.v.status === 'booked') { setUnbook({ vw, to }); return }
    if (to === 'ditolak') { setRejecting(vw); return }
    void update('vendors', vw.v.id, { status: to, rejected_reason: null }, `${vw.v.name}: ${STATUS_LABEL[to]}`)
  }

  const dialogs = (
    <>
      {booking && <Booking vw={booking} all={all} onClose={() => setBooking(null)} />}
      {rejecting && (
        <TextPrompt title={`Tolak ${rejecting.v.name}?`} label="Alasannya, supaya tidak dicek ulang nanti" placeholder="Misalnya: terlalu mahal, tanggal penuh" confirm="Tolak"
          note={rejecting.line ? `${rejecting.v.name} masih dipakai di rencana budget ${rejecting.cat.name}. Barisnya tetap ada sampai kamu ganti vendornya di Budget.` : undefined}
          onCancel={() => setRejecting(null)}
          onDone={(reason) => { void update('vendors', rejecting.v.id, { status: 'ditolak', rejected_reason: reason }, `${rejecting.v.name} ditolak`); setRejecting(null) }} />
      )}
      <Confirm open={!!unbook} title={`Batalkan booking ${unbook?.vw.v.name ?? ''}?`}
        body={unbook ? `Pembayaran yang sudah lunas tetap tercatat. ${unbook.vw.payments.filter((p) => p.status === 'terjadwal').length} pembayaran terjadwal dibatalkan.` : undefined}
        yes="Batalkan booking" no="Tetap booked"
        onNo={() => setUnbook(null)}
        onYes={() => {
          const u = unbook!
          setUnbook(null)
          for (const p of u.vw.payments.filter((x) => x.status === 'terjadwal')) void update('vendor_payments', p.id, { status: 'batal' })
          if (u.to === 'ditolak') setRejecting(u.vw)
          else void update('vendors', u.vw.v.id, { status: u.to, decided_on: null }, `${u.vw.v.name}: ${STATUS_LABEL[u.to]}`)
        }} />
    </>
  )

  return { changeStatus, dialogs, openBooking: setBooking }
}
