import { LIMITS, fmtBytes } from './limits'
import { t } from './i18n'
const safe = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '_').slice(0, 200) || 'file'

/** Потоковый ZIP без сжатия; имена очищаются от путей (защита от path traversal при распаковке). */
export async function makeZip(items: { name: string; blob: Blob }[]): Promise<Blob> {
  const total = items.reduce((a, i) => a + i.blob.size, 0)
  if (total > LIMITS.maxZipBytes) throw new Error(t('zipbig', { a: fmtBytes(total), b: fmtBytes(LIMITS.maxZipBytes) }))
  const { Zip, ZipPassThrough } = await import('fflate')
  const chunks: Uint8Array[] = []
  const zip = new Zip((err, chunk) => { if (err) throw err; chunks.push(chunk) })
  const used = new Set<string>()
  for (const it of items) {
    let name = safe(it.name), i = 1
    const base = name
    while (used.has(name)) name = base.replace(/(\.[^.]*)?$/, ` (${i++})$1`)
    used.add(name)
    const f = new ZipPassThrough(name); zip.add(f)
    f.push(new Uint8Array(await it.blob.arrayBuffer()), true)
  }
  zip.end()
  return new Blob(chunks as BlobPart[], { type: 'application/zip' })
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = safe(name); a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
