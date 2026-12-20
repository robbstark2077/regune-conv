import { LIMITS, fmtBytes } from './limits'

/** Потоковый ZIP без сжатия (PNG/JPG/WebP/PDF уже сжаты) — без двойного копирования всего архива в памяти. */
export async function makeZip(items: { name: string; blob: Blob }[]): Promise<Blob> {
  const total = items.reduce((a, i) => a + i.blob.size, 0)
  if (total > LIMITS.maxZipBytes)
    throw new Error(`Архив получится ${fmtBytes(total)} — больше лимита ${fmtBytes(LIMITS.maxZipBytes)}. Скачайте файлы по одному или частями.`)
  const { Zip, ZipPassThrough } = await import('fflate')
  const chunks: Uint8Array[] = []
  const zip = new Zip((err, chunk) => { if (err) throw err; chunks.push(chunk) })
  const used = new Set<string>()
  for (const it of items) {
    let name = it.name, i = 1
    while (used.has(name)) name = it.name.replace(/(\.[^.]*)?$/, ` (${i++})$1`)
    used.add(name)
    const f = new ZipPassThrough(name); zip.add(f)
    f.push(new Uint8Array(await it.blob.arrayBuffer()), true)
  }
  zip.end()
  return new Blob(chunks as BlobPart[], { type: 'application/zip' })
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
