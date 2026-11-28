// Undangan view model: labels, filters, grouping and export (P12 §5, §6.2, §11).
import type { CountMode, Guest, GuestGroup, GuestRelation, GuestSide, GuestStage, Likelihood } from '../../lib/types'

export const SIDES: GuestSide[] = ['gazza', 'bersama', 'puteri']
export const SIDE_LABEL: Record<GuestSide, string> = { gazza: 'Gazza', bersama: 'Bersama', puteri: 'Puteri' }
export const LIKES: Likelihood[] = ['pasti', 'mungkin', 'kayaknya_enggak']
export const LIKE_LABEL: Record<Likelihood, string> = { pasti: 'Pasti', mungkin: 'Mungkin', kayaknya_enggak: 'Kayaknya enggak' }
export const STAGES: GuestStage[] = ['draft', 'disetujui_ortu', 'diundang', 'hadir', 'tidak_hadir']
export const STAGE_LABEL: Record<GuestStage, string> = { draft: 'Draft', disetujui_ortu: 'Disetujui ortu', diundang: 'Diundang', hadir: 'Hadir', tidak_hadir: 'Tidak hadir' }
export const RELATIONS: GuestRelation[] = ['keluarga_dekat', 'keluarga_sedang', 'teman', 'kolega', 'lainnya']
export const RELATION_LABEL: Record<GuestRelation, string> = { keluarga_dekat: 'Keluarga dekat', keluarga_sedang: 'Keluarga sedang', teman: 'Teman', kolega: 'Kolega', lainnya: 'Lainnya' }
export const MODES: CountMode[] = ['pasti', 'pasti_mungkin', 'tertimbang', 'semua']
export const MODE_LABEL: Record<CountMode, string> = { pasti: 'Pasti saja', pasti_mungkin: 'Pasti + Mungkin', tertimbang: 'Tertimbang', semua: 'Semua' }
export const INVITE_LABEL = { fisik: 'Fisik', digital: 'Digital', keduanya: 'Keduanya' } as const

/** The group the importer gives partners it could not link yet (P12 §13). */
export const PARTNER_GROUP = 'Pasangan'

export interface GuestFilters {
  q: string
  side: GuestSide | 'all'
  likelihood: Likelihood | 'all'
  stage: GuestStage | 'all'
  group: string | 'all'
  onlyChild: boolean
  onlyUnlinked: boolean
}
export const NO_FILTERS: GuestFilters = { q: '', side: 'all', likelihood: 'all', stage: 'all', group: 'all', onlyChild: false, onlyUnlinked: false }
export const activeFilterCount = (f: GuestFilters) =>
  [f.side !== 'all', f.likelihood !== 'all', f.stage !== 'all', f.group !== 'all', f.onlyChild, f.onlyUnlinked].filter(Boolean).length

export type GroupBy = 'grup' | 'sisi' | 'az'

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

/** A partner the importer could not link: still sitting in the Pasangan group with no partner_of. */
export function isUnlinked(g: Guest, groups: Map<string, GuestGroup>): boolean {
  return !g.partner_of && !!g.group_id && groups.get(g.group_id)?.name === PARTNER_GROUP
}

export function applyGuestFilters(guests: Guest[], f: GuestFilters, groups: Map<string, GuestGroup>): Guest[] {
  const q = norm(f.q)
  return guests.filter((g) => {
    if (f.side !== 'all' && g.side !== f.side) return false
    if (f.likelihood !== 'all' && g.likelihood !== f.likelihood) return false
    if (f.stage !== 'all' && g.stage !== f.stage) return false
    if (f.group !== 'all' && (g.group_id ?? 'none') !== f.group) return false
    if (f.onlyChild && !g.is_child) return false
    if (f.onlyUnlinked && !isUnlinked(g, groups)) return false
    if (q && !norm(`${g.name} ${groups.get(g.group_id ?? '')?.name ?? ''} ${g.notes ?? ''}`).includes(q)) return false
    return true
  })
}

/** Same name already on the list (P12 R12.11). Warn only: two different people can share a name. */
export function findDuplicate(name: string, guests: Guest[], exceptId?: string): Guest | undefined {
  const n = norm(name)
  return n ? guests.find((g) => g.id !== exceptId && norm(g.name) === n) : undefined
}

export interface Row { g: Guest; partners: Guest[] }

/** Partners sit under the guest they belong to, when that guest is in the same list. */
export function nest(list: Guest[]): Row[] {
  const ids = new Set(list.map((g) => g.id))
  const under = new Map<string, Guest[]>()
  for (const g of list) if (g.partner_of && ids.has(g.partner_of)) under.set(g.partner_of, [...(under.get(g.partner_of) ?? []), g])
  return list.filter((g) => !(g.partner_of && ids.has(g.partner_of))).map((g) => ({ g, partners: under.get(g.id) ?? [] }))
}

export interface ListGroup { key: string; title: string; side: GuestSide | null; guests: Guest[]; order: number }

export function groupGuests(list: Guest[], by: GroupBy, groups: GuestGroup[]): ListGroup[] {
  const byName = (a: Guest, b: Guest) => a.name.localeCompare(b.name, 'id')
  if (by === 'az') return [{ key: 'az', title: 'A sampai Z', side: null, guests: [...list].sort(byName), order: 0 }]
  if (by === 'sisi') {
    return SIDES.map((s, i) => ({ key: s, title: `Sisi ${SIDE_LABEL[s]}`, side: s, guests: list.filter((g) => g.side === s).sort(byName), order: i })).filter((x) => x.guests.length)
  }
  const out = new Map<string, ListGroup>()
  for (const g of list) {
    const grp = groups.find((x) => x.id === g.group_id)
    const key = grp?.id ?? 'none'
    const e = out.get(key) ?? { key, title: grp?.name ?? 'Tanpa grup', side: grp?.side ?? null, guests: [], order: grp?.sort_order ?? 9999 }
    e.guests.push(g)
    out.set(key, e)
  }
  // A partner sorts right after the guest they belong to.
  const sortKey = (g: Guest, all: Guest[]) => {
    const main = g.partner_of ? all.find((x) => x.id === g.partner_of) : undefined
    return `${(main ?? g).name.toLowerCase()}\u0000${main ? 1 : 0}${g.name.toLowerCase()}`
  }
  return [...out.values()].map((e) => ({ ...e, guests: [...e.guests].sort((a, b) => sortKey(a, e.guests).localeCompare(sortKey(b, e.guests), 'id')) })).sort((a, b) => a.order - b.order)
}

/** CSV with every field, one row per guest (P12 R12.14). Built in the browser, never uploaded. */
export function guestsCsv(guests: Guest[], groups: GuestGroup[]): string {
  const name = new Map(guests.map((g) => [g.id, g.name]))
  const grp = new Map(groups.map((g) => [g.id, g.name]))
  const cols = ['Nama', 'Sisi', 'Relasi', 'Grup', 'Kemungkinan', 'Tahap', 'Pax', 'Anak', 'Pasangan dari', 'Undangan', 'Telepon', 'Alamat', 'Catatan']
  const esc = (v: unknown) => {
    const t = v == null ? '' : String(v)
    return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  const rows = guests.map((g) => [
    g.name, SIDE_LABEL[g.side], RELATION_LABEL[g.relation as GuestRelation] ?? g.relation, grp.get(g.group_id ?? '') ?? '', LIKE_LABEL[g.likelihood], STAGE_LABEL[g.stage],
    g.pax, g.is_child ? 'ya' : '', g.partner_of ? name.get(g.partner_of) ?? '' : '', g.invite_type ? INVITE_LABEL[g.invite_type] : '', g.phone ?? '', g.address ?? '', g.notes ?? '',
  ].map(esc).join(','))
  return '﻿' + [cols.join(','), ...rows].join('\n')
}
