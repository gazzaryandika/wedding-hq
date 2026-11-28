import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../lib/data/store'
import type { Guest, GuestGroup, GuestRelation, GuestSide, Likelihood } from '../../lib/types'
import { Icon } from '../../components/Icon'
import { Confirm, Sheet } from '../../components/overlays'
import { INVITE_LABEL, LIKES, LIKE_LABEL, PARTNER_GROUP, RELATIONS, RELATION_LABEL, SIDES, SIDE_LABEL, STAGES, STAGE_LABEL, findDuplicate } from './model'
import { newGuest, type useGuestActions } from './actions'

type Actions = ReturnType<typeof useGuestActions>
const field = 'mt-1 w-full rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px] text-ink'

function Seg<T extends string>({ value, options, onChange, label, small }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; small?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit rounded-lg bg-surface-2 p-0.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`rounded-md ${small ? 'px-2 py-1 text-[12px]' : 'px-2.5 py-1.5 text-[13px]'} ${value === v ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--ring)]' : 'text-ink-2'}`}>{l}</button>
      ))}
    </div>
  )
}

const sideOpts = SIDES.map((s) => [s, SIDE_LABEL[s]] as [GuestSide, string])
const likeOpts = LIKES.map((l) => [l, l === 'kayaknya_enggak' ? 'Enggak' : LIKE_LABEL[l]] as [Likelihood, string])
const relationFor = (group?: GuestGroup): GuestRelation => (group && /keluarga/i.test(group.name) ? 'keluarga_sedang' : 'teman')

function GroupSelect({ value, groups, onChange, className = '' }: { value: string | null; groups: GuestGroup[]; onChange: (id: string | null) => void; className?: string }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} aria-label="Grup" className={`rounded-lg border border-[var(--baseline)] bg-surface px-2 py-2 text-[13px] ${className}`}>
      <option value="">Tanpa grup</option>
      {[...groups].sort((a, b) => a.sort_order - b.sort_order).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
    </select>
  )
}

/* ---------- Quick add (P12 §6.4) ---------- */

/**
 * One line: name, side, group, likelihood. Enter adds and keeps the form open. A same-name guest
 * warns once; Enter again adds anyway. "Tambah pasangan" links the next name to the last guest.
 */
export function QuickAdd({ a, guests, groups, preset, layout }: {
  a: Actions; guests: Guest[]; groups: GuestGroup[]; preset?: { groupId: string | null; n: number }; layout: 'row' | 'stack'
}) {
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [side, setSide] = useState<GuestSide>('gazza')
  const [groupId, setGroupId] = useState<string | null>(null)
  const [like, setLike] = useState<Likelihood>('mungkin')
  const [partnerOf, setPartnerOf] = useState<Guest | null>(null)
  const [dup, setDup] = useState<Guest | null>(null)
  const [last, setLast] = useState<Guest | null>(null)
  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])

  const pickGroup = (id: string | null) => {
    setGroupId(id)
    const side0 = id ? groupMap.get(id)?.side : null
    if (side0) setSide(side0)
  }
  useEffect(() => { if (preset) { pickGroup(preset.groupId); input.current?.focus() } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.n])

  function submit() {
    const n = name.trim()
    if (!n) return
    const d = findDuplicate(n, guests)
    if (d && dup?.id !== d.id) { setDup(d); return }
    const g = newGuest({ name: n, side, group_id: groupId, likelihood: like, partner_of: partnerOf?.id ?? null, relation: relationFor(groupMap.get(groupId ?? '')) })
    a.add(g)
    setLast(g); setName(''); setDup(null); setPartnerOf(null)
    input.current?.focus()
  }

  const startPartner = () => {
    if (!last) return
    setPartnerOf(last); setSide(last.side); setGroupId(last.group_id); setLike(last.likelihood)
    input.current?.focus()
  }

  const status = dup
    ? <span className="flex items-center gap-1 text-warning-ink"><Icon name="alert" size={12} />Sudah ada {dup.name}{dup.group_id ? ` (${groupMap.get(dup.group_id)?.name})` : ''}. Enter lagi untuk tetap tambah.</span>
    : partnerOf ? <span className="flex items-center gap-1.5 text-accent-ink"><Icon name="user" size={12} />Pasangan untuk {partnerOf.name}<button type="button" onClick={() => setPartnerOf(null)} className="text-ink-3 underline">batal</button></span>
    : last ? <span className="flex flex-wrap items-center gap-x-2 text-ink-2"><span className="flex items-center gap-1"><Icon name="check" size={12} className="text-good-ink" />{last.name} ditambah</span><button type="button" onClick={startPartner} className="font-semibold text-accent-ink">Tambah pasangan</button></span>
    : <span className="text-ink-3">Enter untuk tambah, form tetap terbuka untuk nama berikutnya.</span>

  const nameInput = (
    <input ref={input} autoFocus={layout === 'stack'} value={name} onChange={(e) => { setName(e.target.value); if (dup) setDup(null) }} autoComplete="off"
      placeholder={partnerOf ? `Nama pasangan ${partnerOf.name}` : 'Nama tamu'} aria-label="Nama tamu"
      className="min-w-0 rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[15px]" />
  )
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit() }}>
      {layout === 'row' ? (
        <div className="space-y-2">
          <div className="flex gap-2">
            <div className="min-w-0 flex-1 [&>input]:w-full">{nameInput}</div>
            <button disabled={!name.trim()} className="rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-40">Tambah</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Seg value={side} options={sideOpts} onChange={setSide} label="Sisi" small />
            <GroupSelect value={groupId} groups={groups} onChange={pickGroup} className="max-w-[170px] py-1.5" />
            <Seg value={like} options={likeOpts} onChange={setLike} label="Kemungkinan" small />
          </div>
        </div>
      ) : (
        <div className="space-y-3 [&>input]:w-full">
          {nameInput}
          <div><p className="mb-1 text-[12px] text-ink-3">Sisi</p><Seg value={side} options={sideOpts} onChange={setSide} label="Sisi" /></div>
          <div><p className="mb-1 text-[12px] text-ink-3">Grup</p><GroupSelect value={groupId} groups={groups} onChange={pickGroup} className="w-full" /></div>
          <div><p className="mb-1 text-[12px] text-ink-3">Kemungkinan datang</p><Seg value={like} options={likeOpts} onChange={setLike} label="Kemungkinan" /></div>
          <button disabled={!name.trim()} className="w-full rounded-lg bg-accent py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Tambah</button>
        </div>
      )}
      <p className="mt-2 text-[12px]">{status}</p>
    </form>
  )
}

/* ---------- Guest drawer (P12 §6.3) ---------- */

export function GuestDrawer({ id, a, onClose }: { id: string; a: Actions; onClose: () => void }) {
  const { snapshot, insert } = useStore()
  const s = snapshot!
  const g = s.guests.find((x) => x.id === id)
  const [partnerQ, setPartnerQ] = useState('')
  const [newPartner, setNewPartner] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  useEffect(() => { if (!g) onClose() }, [g, onClose])
  if (!g) return null

  const groups = s.guest_groups
  const set = (p: Partial<Guest>, label?: string) => a.patch(g, p, label)
  const main = g.partner_of ? s.guests.find((x) => x.id === g.partner_of) : undefined
  const partners = s.guests.filter((x) => x.partner_of === g.id)
  const contact = s.contacts.find((c) => c.guest_id === g.id)
  const vendor = g.vendor_id ? s.vendors.find((v) => v.id === g.vendor_id) : undefined
  const pq = partnerQ.trim().toLowerCase()
  const matches = pq ? s.guests.filter((x) => x.id !== g.id && !x.partner_of && x.name.toLowerCase().includes(pq)).slice(0, 6) : []
  const inPartnerGroup = groups.find((x) => x.id === g.group_id)?.name === PARTNER_GROUP

  const link = (m: Guest) => {
    // The importer's "Pasangan" group was a stand-in: a linked partner joins the partner's circle.
    set({ partner_of: m.id, ...(inPartnerGroup ? { group_id: m.group_id, side: m.side } : {}) }, `${g.name}: pasangan ${m.name}`)
    setPartnerQ('')
  }

  return (
    <Sheet open onClose={onClose} title={<div><p className="text-[12px] text-ink-3">Tamu · {SIDE_LABEL[g.side]}</p>
      <input key={g.id + g.name} defaultValue={g.name} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== g.name) set({ name: n }, 'Nama diubah') }}
        aria-label="Nama" className="w-full bg-transparent text-[18px] font-semibold outline-none" /></div>}
      footer={deleting ? (
        <div className="space-y-2">
          <p className="text-[13px]">Hapus {g.name}? Pasangannya: {partners.map((p) => p.name).join(', ')}.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button onClick={() => setDeleting(false)} className="rounded-lg px-3 py-2 text-[13px] text-ink-2">Batal</button>
            <button onClick={() => { a.removeGuests([g.id], false); onClose() }} className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] font-semibold">Hapus {g.name} saja</button>
            <button onClick={() => { a.removeGuests([g.id], true); onClose() }} className="rounded-lg bg-critical px-3 py-2 text-[13px] font-semibold text-white">{partners.length > 1 ? 'Hapus semua' : 'Hapus berdua'}</button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <button onClick={() => { if (partners.length) setDeleting(true); else { a.removeGuests([g.id], false); onClose() } }} className="rounded-lg px-3 py-2 text-[13px] text-critical-ink hover:bg-critical-wash">Hapus tamu</button>
          <button onClick={onClose} className="rounded-lg bg-accent px-4 py-2 text-[14px] font-semibold text-white">Selesai</button>
        </div>
      )}>
      <div className="space-y-4">
        <Row label="Sisi"><Seg value={g.side} options={sideOpts} onChange={(v) => set({ side: v }, `${g.name}: sisi ${SIDE_LABEL[v]}`)} label="Sisi" /></Row>
        <Row label="Kemungkinan datang"><Seg value={g.likelihood} options={LIKES.map((l) => [l, LIKE_LABEL[l]] as [Likelihood, string])} onChange={(v) => set({ likelihood: v }, `${g.name}: ${LIKE_LABEL[v]}`)} label="Kemungkinan" /></Row>
        <Row label="Tahap">
          <div className="flex flex-wrap gap-1.5">
            {STAGES.map((st) => (
              <button key={st} onClick={() => a.setStage(g, st)} aria-pressed={g.stage === st}
                className={`rounded-lg px-2.5 py-1.5 text-[13px] ${g.stage === st ? 'bg-accent-wash font-semibold text-accent-ink shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface-2 text-ink-2'}`}>{STAGE_LABEL[st]}</button>
            ))}
          </div>
        </Row>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-[12px] text-ink-3">Grup<GroupSelect value={g.group_id} groups={groups} onChange={(v) => set({ group_id: v }, 'Grup diubah')} className="mt-1 block w-full" /></label>
          <label className="block text-[12px] text-ink-3">Relasi
            <select value={g.relation} onChange={(e) => set({ relation: e.target.value }, 'Relasi diubah')} className="mt-1 block w-full rounded-lg border border-[var(--baseline)] bg-surface px-2 py-2 text-[13px] text-ink">
              {RELATIONS.map((r) => <option key={r} value={r}>{RELATION_LABEL[r]}</option>)}
            </select>
          </label>
        </div>

        <Row label="Pasangan">
          {main ? (
            <p className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[14px]">
              <span>Pasangan dari <span className="font-semibold">{main.name}</span></span>
              <button onClick={() => set({ partner_of: null }, 'Pasangan dilepas')} className="text-[12px] text-ink-3 hover:text-critical-ink">Lepas</button>
            </p>
          ) : (
            <>
              {partners.length > 0 && <p className="rounded-lg bg-surface-2 px-3 py-2 text-[14px]">Pasangannya: <span className="font-semibold">{partners.map((p) => p.name).join(', ')}</span></p>}
              {inPartnerGroup && <p className="mb-2 flex items-center gap-1.5 text-[12px] text-warning-ink"><Icon name="question" size={12} />Dari grup "Pasangan" di Sheet. Pasangan siapa?</p>}
              {partners.length === 0 && <input value={partnerQ} onChange={(e) => setPartnerQ(e.target.value)} placeholder="Hubungkan ke tamu lain: ketik nama" aria-label="Cari pasangan" className={field} />}
              {matches.length > 0 && (
                <ul className="mt-1 rounded-lg border border-[var(--hairline)]">
                  {matches.map((m) => <li key={m.id}><button onClick={() => link(m)} className="flex w-full justify-between px-3 py-2 text-left text-[14px] hover:bg-surface-2"><span>{m.name}</span><span className="text-[12px] text-ink-3">{groups.find((x) => x.id === m.group_id)?.name}</span></button></li>)}
                </ul>
              )}
              {partners.length > 0 ? null : newPartner == null
                ? <button onClick={() => setNewPartner('')} className="mt-2 flex items-center gap-1 text-[13px] font-semibold text-accent-ink"><Icon name="plus" size={14} />Tambah pasangan baru</button>
                : (
                  <form className="mt-2 flex gap-2" onSubmit={(e) => {
                    e.preventDefault()
                    if (!newPartner.trim()) return
                    a.add(newGuest({ name: newPartner.trim(), side: g.side, group_id: g.group_id, likelihood: g.likelihood, relation: g.relation, partner_of: g.id }), `Pasangan ditambah: ${newPartner.trim()}`)
                    setNewPartner(null)
                  }}>
                    <input autoFocus value={newPartner} onChange={(e) => setNewPartner(e.target.value)} placeholder={`Nama pasangan ${g.name}`} className="min-w-0 flex-1 rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[14px]" />
                    <button className="rounded-lg bg-accent px-3 text-[13px] font-semibold text-white">Tambah</button>
                  </form>
                )}
            </>
          )}
        </Row>

        <div className="space-y-2 rounded-lg bg-surface-2 p-3 text-[14px]">
          <Toggle on={g.pax > 0} onChange={(v) => set({ pax: v ? 1 : 0 }, v ? `${g.name} dihitung` : `${g.name} tidak dihitung`)}>Dihitung sebagai tamu (makan, pax)</Toggle>
          <Toggle on={g.is_child} onChange={(v) => set({ is_child: v }, v ? `${g.name}: anak` : `${g.name}: dewasa`)}>Anak</Toggle>
        </div>

        <Row label="Undangan">
          <Seg value={(g.invite_type ?? 'none') as 'none' | 'fisik' | 'digital' | 'keduanya'} label="Jenis undangan"
            options={[['none', 'Belum'], ['fisik', INVITE_LABEL.fisik], ['digital', INVITE_LABEL.digital], ['keduanya', INVITE_LABEL.keduanya]]}
            onChange={(v) => set({ invite_type: v === 'none' ? null : v }, 'Jenis undangan diubah')} />
        </Row>
        <label className="block text-[12px] text-ink-3">Nomor WA
          <input key={`p${g.id}${g.phone}`} defaultValue={g.phone ?? ''} inputMode="tel" onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== g.phone) set({ phone: v }) }} className={field} />
        </label>
        {(g.invite_type === 'fisik' || g.invite_type === 'keduanya' || g.address) && (
          <label className="block text-[12px] text-ink-3">Alamat kirim
            <textarea key={`a${g.id}${g.address}`} defaultValue={g.address ?? ''} rows={2} onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (g.address ?? null)) set({ address: v }) }} className={field} />
          </label>
        )}
        <label className="block text-[12px] text-ink-3">Catatan
          <textarea key={`n${g.id}${g.notes}`} defaultValue={g.notes ?? ''} rows={2} onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== (g.notes ?? null)) set({ notes: v }) }} className={field} />
        </label>

        <div className="grid gap-3 border-t border-[var(--hairline)] pt-3 sm:grid-cols-2">
          <label className="block text-[12px] text-ink-3">Juga vendor?
            <select value={g.vendor_id ?? ''} onChange={(e) => set({ vendor_id: e.target.value || null }, 'Link vendor diubah')} className="mt-1 block w-full rounded-lg border border-[var(--baseline)] bg-surface px-2 py-2 text-[13px] text-ink">
              <option value="">Bukan vendor</option>
              {s.vendors.filter((v) => v.status !== 'ditolak').map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            {vendor && <Link to={`/vendor/${vendor.id}`} className="mt-1 inline-block text-[12px] text-accent-ink">Buka {vendor.name}</Link>}
          </label>
          <div className="text-[12px] text-ink-3">Kontak
            {contact
              ? <p className="mt-1.5 flex items-center gap-1 text-[13px] text-good-ink"><Icon name="check" size={13} />Sudah di Kontak</p>
              : <button onClick={() => void insert('contacts', { id: crypto.randomUUID(), name: g.name, organization: null, role_tags: [g.relation.startsWith('keluarga') ? 'keluarga' : 'teman'], phone: null, email: null, instagram: null, vendor_id: null, guest_id: g.id, side: g.side, is_day_of: false, notes: null }, `${g.name} jadi kontak`)}
                  className="mt-1 block rounded-lg bg-surface-2 px-3 py-2 text-[13px] font-semibold text-ink">Jadikan kontak</button>}
            <p className="mt-1">Nomornya tetap dari tamu ini, tidak disalin.</p>
          </div>
        </div>
      </div>
    </Sheet>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div><p className="mb-1.5 text-[12px] text-ink-3">{label}</p>{children}</div>
}

function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <label className="flex cursor-pointer items-center gap-2.5"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />{children}</label>
}

/* ---------- Bulk paste (P12 §6.5) ---------- */

export function BulkAdd({ a, guests, groups, onClose }: { a: Actions; guests: Guest[]; groups: GuestGroup[]; onClose: () => void }) {
  const [text, setText] = useState('')
  const [side, setSide] = useState<GuestSide>('gazza')
  const [groupId, setGroupId] = useState<string | null>(null)
  const [like, setLike] = useState<Likelihood>('mungkin')
  const [skipDup, setSkipDup] = useState(true)
  const names = [...new Set(text.split('\n').map((l) => l.replace(/^\s*[-*•\d.)]+\s*/, '').trim()).filter(Boolean))]
  const dups = names.filter((n) => findDuplicate(n, guests))
  const toAdd = skipDup ? names.filter((n) => !dups.includes(n)) : names
  const group = groups.find((x) => x.id === groupId)
  return (
    <Sheet open onClose={onClose} title={<p className="text-[16px] font-semibold">Tempel daftar nama</p>}
      footer={<div className="flex items-center justify-between gap-2"><span className="text-[13px] text-ink-2">{toAdd.length} nama siap</span>
        <span className="flex gap-2"><button onClick={onClose} className="rounded-lg px-3.5 py-2.5 text-[14px] text-ink-2">Batal</button>
          <button disabled={!toAdd.length} onClick={() => {
            a.addMany(toAdd.map((n) => newGuest({ name: n, side, group_id: groupId, likelihood: like, relation: relationFor(group) })))
            onClose()
          }} className="rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">Tambah {toAdd.length || ''}</button></span></div>}>
      <div className="space-y-4">
        <label className="block text-[12px] text-ink-3">Satu nama per baris. Nomor dan tanda strip di depan dibuang.
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder={'Nama satu\nNama dua\nNama tiga'} className={field} />
        </label>
        <div><p className="mb-1 text-[12px] text-ink-3">Sisi untuk semua</p><Seg value={side} options={sideOpts} onChange={setSide} label="Sisi" /></div>
        <div><p className="mb-1 text-[12px] text-ink-3">Grup untuk semua</p><GroupSelect value={groupId} groups={groups} onChange={(id) => { setGroupId(id); const sd = groups.find((x) => x.id === id)?.side; if (sd) setSide(sd) }} className="w-full" /></div>
        <div><p className="mb-1 text-[12px] text-ink-3">Kemungkinan untuk semua</p><Seg value={like} options={likeOpts} onChange={setLike} label="Kemungkinan" /></div>
        {dups.length > 0 && (
          <div className="rounded-lg bg-warning-wash px-3 py-2 text-[13px] text-warning-ink">
            <p className="flex items-center gap-1.5"><Icon name="alert" size={13} />{dups.length} sudah ada di daftar: {dups.slice(0, 5).join(', ')}{dups.length > 5 ? '…' : ''}</p>
            <label className="mt-1 flex items-center gap-2 text-ink-2"><input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} className="accent-[var(--accent)]" />Lewati yang sudah ada</label>
          </div>
        )}
        {names.length > 0 && (
          <div>
            <p className="mb-1 text-[12px] text-ink-3">Pratinjau</p>
            <ul className="max-h-48 overflow-auto rounded-lg border border-[var(--hairline)] text-[13px]">
              {names.map((n) => <li key={n} className={`flex justify-between border-b border-[var(--hairline)] px-3 py-1.5 last:border-0 ${skipDup && dups.includes(n) ? 'text-ink-3 line-through' : ''}`}><span>{n}</span>{dups.includes(n) && <span className="text-[11px]">sudah ada</span>}</li>)}
            </ul>
          </div>
        )}
      </div>
    </Sheet>
  )
}

/* ---------- Groups (P12 R12.10) ---------- */

export function Groups({ onClose }: { onClose: () => void }) {
  const { snapshot, insert, update, remove, toast } = useStore()
  const s = snapshot!
  const list = [...s.guest_groups].sort((a, b) => a.sort_order - b.sort_order)
  const [name, setName] = useState('')
  const [merge, setMerge] = useState<{ from: GuestGroup; to: GuestGroup } | null>(null)
  const count = (id: string) => s.guests.filter((g) => g.group_id === id).length
  const taken = (n: string, except?: string) => s.guest_groups.some((g) => g.id !== except && g.name.trim().toLowerCase() === n.trim().toLowerCase())

  const move = (i: number, d: -1 | 1) => {
    const a = list[i], b = list[i + d]
    if (!a || !b) return
    void update('guest_groups', a.id, { sort_order: b.sort_order })
    void update('guest_groups', b.id, { sort_order: a.sort_order === b.sort_order ? a.sort_order + d : a.sort_order })
  }

  return (
    <Sheet open onClose={onClose} title={<p className="text-[16px] font-semibold">Grup tamu</p>}
      footer={<form className="flex gap-2" onSubmit={(e) => {
        e.preventDefault()
        const n = name.trim()
        if (!n) return
        if (taken(n)) { toast(`Grup ${n} sudah ada`, undefined, 4000, 'warning'); return }
        void insert('guest_groups', { id: crypto.randomUUID(), name: n, side: null, sort_order: (list.at(-1)?.sort_order ?? 0) + 1 }, `Grup ditambah: ${n}`)
        setName('')
      }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Grup baru, misalnya Kantor Puteri" className="min-w-0 flex-1 rounded-lg border border-[var(--baseline)] bg-surface px-3 py-2 text-[14px]" />
        <button disabled={!name.trim()} className="rounded-lg bg-accent px-3.5 text-[14px] font-semibold text-white disabled:opacity-40">Tambah</button>
      </form>}>
      <ul className="divide-y divide-[var(--hairline)]">
        {list.map((gr, i) => {
          const n = count(gr.id)
          return (
            <li key={gr.id} className="py-2">
              <div className="flex items-center gap-2">
                <span className="flex flex-col">
                  <button onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Naikkan ${gr.name}`} className="h-4 text-ink-3 disabled:opacity-20"><span className="inline-block -rotate-90"><Icon name="chevron" size={12} /></span></button>
                  <button onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`Turunkan ${gr.name}`} className="h-4 text-ink-3 disabled:opacity-20"><span className="inline-block rotate-90"><Icon name="chevron" size={12} /></span></button>
                </span>
                <input key={gr.id + gr.name} defaultValue={gr.name} aria-label="Nama grup" onBlur={(e) => {
                  const v = e.target.value.trim()
                  if (!v || v === gr.name) return
                  if (taken(v, gr.id)) { toast(`Grup ${v} sudah ada. Pakai Gabung untuk menyatukan`, undefined, 5000, 'warning'); e.target.value = gr.name; return }
                  void update('guest_groups', gr.id, { name: v }, `Grup diganti: ${v}`)
                }} className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-[14px] font-medium hover:bg-surface-2 focus:bg-surface-2" />
                <span className="shrink-0 text-[12px] text-ink-3 tnum">{n} orang</span>
                {n === 0 && <button onClick={() => void remove('guest_groups', gr.id, `Grup dihapus: ${gr.name}`)} aria-label={`Hapus ${gr.name}`} className="grid h-7 w-7 place-items-center rounded-md text-ink-3 hover:text-critical-ink"><Icon name="trash" size={14} /></button>}
              </div>
              <div className="mt-1 flex flex-wrap gap-2 pl-6">
                <select value={gr.side ?? ''} onChange={(e) => void update('guest_groups', gr.id, { side: e.target.value || null }, 'Sisi grup diubah')} aria-label={`Sisi ${gr.name}`}
                  className="rounded-md border border-[var(--hairline)] bg-surface px-1.5 py-1 text-[12px] text-ink-2">
                  <option value="">Sisi campur</option>
                  {SIDES.map((sd) => <option key={sd} value={sd}>{SIDE_LABEL[sd]}</option>)}
                </select>
                <select value="" onChange={(e) => { const to = s.guest_groups.find((x) => x.id === e.target.value); if (to) setMerge({ from: gr, to }) }} aria-label={`Gabung ${gr.name}`}
                  className="rounded-md border border-[var(--hairline)] bg-surface px-1.5 py-1 text-[12px] text-ink-2">
                  <option value="">Gabung ke…</option>
                  {list.filter((x) => x.id !== gr.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-[12px] text-ink-3">Sisi grup jadi bawaan saat menambah tamu ke grup itu. Grup hanya bisa dihapus kalau kosong; gabungkan dulu.</p>
      <Confirm open={!!merge} title={`Gabung ${merge?.from.name} ke ${merge?.to.name}?`} body={merge ? `${count(merge.from.id)} tamu pindah ke ${merge.to.name}, lalu grup ${merge.from.name} dihapus.` : undefined}
        yes="Gabung" no="Batal" onNo={() => setMerge(null)} onYes={() => {
          const m = merge!
          setMerge(null)
          const moved = s.guests.filter((g) => g.group_id === m.from.id)
          for (const g of moved) void update('guests', g.id, { group_id: m.to.id })
          void remove('guest_groups', m.from.id)
          toast(`${m.from.name} digabung ke ${m.to.name}`, { label: 'Undo', run: () => {
            void (async () => { await insert('guest_groups', m.from as unknown as { id: string }); for (const g of moved) await update('guests', g.id, { group_id: m.from.id }) })()
          } }, 10_000)
        }} />
    </Sheet>
  )
}
