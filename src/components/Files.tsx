import { useRef, useState } from 'react'
import { useStore } from '../lib/data/store'
import { FILE_BUCKET, MAX_FILE_BYTES, source } from '../lib/data/source'
import type { Attachment } from '../lib/types'
import { dayDate } from '../lib/calc/dates'
import { Icon } from './Icon'
import { Confirm } from './overlays'

export const PURPOSE_LABEL: Record<NonNullable<Attachment['purpose']>, string> = {
  price_list: 'Price list', kontrak: 'Kontrak', bukti_bayar: 'Bukti bayar', lainnya: 'Lainnya',
}
const ACCEPT = '.pdf,image/*,.doc,.docx,.xls,.xlsx'

const sizeText = (n: number | null) => (n == null ? '' : n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1000))} KB`)
const iconOf = (a: Attachment) => (a.kind === 'link' ? 'link' : a.mime?.startsWith('image/') ? 'image' : 'file')

/**
 * Files and links on one row (P13 §6.2 File dan link, P14 proof of payment). Files go to the
 * private Storage bucket in production and to IndexedDB in local mode; the row only holds the path.
 */
/** Uploads files for one row: Storage (or IndexedDB locally) first, then the attachments row. */
export function useUploader() {
  const { insert, toast, viewerId } = useStore()
  async function upload(entityType: Attachment['entity_type'], entityId: string, files: FileList | File[], purpose: NonNullable<Attachment['purpose']>, onDone?: () => void) {
    if (!source) return
    for (const f of Array.from(files)) {
      try {
        if (f.size > MAX_FILE_BYTES) { toast(`${f.name} lebih dari 20 MB`, undefined, 5000, 'warning'); continue }
        const id = crypto.randomUUID()
        const path = `${entityType}/${entityId}/${id}-${f.name.replace(/[^\w.-]+/g, '_').slice(-80)}`
        await source.putFile(path, f)
        await insert('attachments', {
          id, entity_type: entityType, entity_id: entityId, kind: 'file', url: null, bucket: FILE_BUCKET, path,
          filename: f.name, mime: f.type || null, size_bytes: f.size, label: null, purpose,
          created_at: new Date().toISOString(), created_by: viewerId,
        })
        toast(`Tersimpan: ${f.name}`)
      } catch {
        toast(`Gagal upload ${f.name}`, undefined, 5000, 'warning')
      } finally {
        onDone?.()
      }
    }
  }
  return { upload }
}

/**
 * File picker for a form that is not saved yet: holds the chosen files until the row exists,
 * then the form calls useUploader().upload with the new row's id.
 */
export function PendingFiles({ files, onChange, label = 'Pilih bukti' }: { files: File[]; onChange: (f: File[]) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div>
      {files.length > 0 && (
        <ul className="mb-2 divide-y divide-[var(--hairline)] rounded-lg border border-[var(--hairline)]">
          {files.map((f, i) => (
            <li key={`${f.name}${i}`} className="flex items-center gap-2 px-2.5 py-1.5 text-[13px]">
              <Icon name={f.type.startsWith('image/') ? 'image' : 'file'} size={15} className="shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="shrink-0 text-[11px] text-ink-3">{sizeText(f.size)}</span>
              <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))} aria-label={`Buang ${f.name}`} className="grid h-7 w-7 place-items-center rounded-md text-ink-3 hover:text-critical-ink"><Icon name="trash" size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => input.current?.click()} className="flex items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-2 text-[13px] font-semibold text-ink"><Icon name="upload" size={15} />{files.length ? 'Tambah lagi' : label}</button>
      <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) onChange([...files, ...Array.from(e.target.files)]); e.target.value = '' }} />
      <p className="mt-1 text-[11px] text-ink-3">Terunggah saat disimpan. Screenshot atau PDF, maksimal 20 MB.</p>
    </div>
  )
}

export function Files({ entityType, entityId, defaultPurpose = 'lainnya', emptyText }: {
  entityType: Attachment['entity_type']; entityId: string; defaultPurpose?: NonNullable<Attachment['purpose']>; emptyText?: string
}) {
  const { snapshot, mode, insert, update, remove, toast, viewerId } = useStore()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(0)
  const [over, setOver] = useState(false)
  const [linkForm, setLinkForm] = useState<{ url: string; label: string } | null>(null)
  const [del, setDel] = useState<Attachment | null>(null)

  const list = (snapshot?.attachments ?? [])
    .filter((a) => a.entity_type === entityType && a.entity_id === entityId)
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))

  const uploader = useUploader()
  async function upload(files: FileList | File[]) {
    setBusy((b) => b + files.length)
    await uploader.upload(entityType, entityId, files, defaultPurpose, () => setBusy((b) => b - 1))
  }

  async function open(a: Attachment) {
    if (a.kind === 'link') { window.open(a.url!, '_blank', 'noopener,noreferrer'); return }
    // Open the tab inside the click, then point it at the file, so popup blockers let it through.
    const w = window.open('', '_blank')
    try {
      const url = await source!.fileUrl(a.path!)
      if (w) { w.opener = null; w.location.href = url }
      // Popup blocked: never navigate the app away; a tap on the toast is a fresh click that may open it.
      else toast(a.filename ?? 'File siap', { label: 'Buka', run: () => { window.open(url, '_blank', 'noopener') } }, 10_000)
    } catch {
      w?.close()
      toast(mode === 'local' ? 'File tidak ada di browser ini' : 'File tidak bisa dibuka', undefined, 5000, 'warning')
    }
  }

  function addLink() {
    if (!linkForm) return
    let url = linkForm.url.trim()
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`
    void insert('attachments', {
      id: crypto.randomUUID(), entity_type: entityType, entity_id: entityId, kind: 'link', url, bucket: null, path: null,
      filename: null, mime: null, size_bytes: null, label: linkForm.label.trim() || url.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 60),
      purpose: defaultPurpose, created_at: new Date().toISOString(), created_by: viewerId,
    }, 'Link ditambah')
    setLinkForm(null)
  }

  async function confirmDelete() {
    const a = del!
    setDel(null)
    await remove('attachments', a.id)
    if (a.kind === 'file' && a.path) { try { await source!.dropFile(a.path) } catch { /* row is gone; an orphan file is harmless */ } }
    toast(`Dihapus: ${a.label ?? a.filename}`)
  }

  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); void upload(e.dataTransfer.files) }}
      className={`rounded-xl transition-shadow ${over ? 'shadow-[0_0_0_2px_var(--accent)]' : ''}`}>
      {list.length > 0 ? (
        <ul className="divide-y divide-[var(--hairline)]">
          {list.map((a) => (
            <li key={a.id} className="flex items-center gap-2.5 py-2">
              <button onClick={() => void open(a)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2"><Icon name={iconOf(a)} size={17} /></span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium hover:underline">{a.label ?? a.filename}</span>
                  <span className="block truncate text-[11px] text-ink-3">{[a.kind === 'link' ? 'Link' : sizeText(a.size_bytes), a.created_at ? dayDate(a.created_at.slice(0, 10)) : null].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
              <select value={a.purpose ?? 'lainnya'} onChange={(e) => void update('attachments', a.id, { purpose: e.target.value })} aria-label="Jenis file"
                className="shrink-0 rounded-md border border-[var(--hairline)] bg-surface px-1.5 py-1 text-[11px] text-ink-2">
                {Object.entries(PURPOSE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <button onClick={() => setDel(a)} aria-label={`Hapus ${a.label ?? a.filename}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-critical-ink"><Icon name="trash" size={15} /></button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-ink-3">{emptyText ?? 'Belum ada file.'}<span className="hidden lg:inline"> Tarik file ke sini atau upload.</span></p>
      )}

      {busy > 0 && <p className="mt-2 text-[12px] text-ink-2">Mengupload {busy} file…</p>}

      {linkForm ? (
        <form onSubmit={(e) => { e.preventDefault(); if (linkForm.url.trim()) addLink() }} className="mt-2 grid gap-2 rounded-lg bg-surface-2 p-2.5 sm:grid-cols-[1fr_1fr_auto]">
          <input autoFocus value={linkForm.url} onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })} placeholder="https://…" inputMode="url" aria-label="Alamat link"
            className="rounded-md border border-[var(--baseline)] bg-surface px-2 py-1.5 text-[13px]" />
          <input value={linkForm.label} onChange={(e) => setLinkForm({ ...linkForm, label: e.target.value })} placeholder="Nama (boleh kosong)" aria-label="Nama link"
            className="rounded-md border border-[var(--baseline)] bg-surface px-2 py-1.5 text-[13px]" />
          <span className="flex gap-1.5">
            <button type="button" onClick={() => setLinkForm(null)} className="rounded-md px-2.5 py-1.5 text-[13px] text-ink-2">Batal</button>
            <button disabled={!linkForm.url.trim()} className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-40">Simpan</button>
          </span>
        </form>
      ) : (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button onClick={() => input.current?.click()} className="flex items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-2 text-[13px] font-semibold text-ink"><Icon name="upload" size={15} />Upload file</button>
          <button onClick={() => setLinkForm({ url: '', label: '' })} className="flex items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink-2"><Icon name="link" size={15} />Link</button>
        </div>
      )}
      <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = '' }} />
      {mode === 'local' && list.some((a) => a.kind === 'file') && <p className="mt-2 text-[11px] text-ink-3">Mode lokal: file hanya tersimpan di browser ini sampai Supabase aktif.</p>}

      <Confirm open={!!del} title={`Hapus ${del?.label ?? del?.filename ?? ''}?`} body={del?.kind === 'file' ? 'File dihapus dari penyimpanan dan tidak bisa dikembalikan.' : undefined}
        yes="Hapus" no="Batal" onYes={() => void confirmDelete()} onNo={() => setDel(null)} />
    </div>
  )
}
