import { t } from '../i18n'
import { fmtBytes } from '../limits'
import { Opts, Result, baseName, ext } from './types'

export type Row = { k: string; v: string; warn?: boolean }
const SENS = /^(GPS|.*Serial|Artist|.*Owner|Software|Make|Model|DateTimeOriginal|CreateDate|Author|Creator|Producer|HostComputer)/i
const fv = (v: any): string => v instanceof Date ? v.toISOString() : ArrayBuffer.isView(v) || v instanceof ArrayBuffer ? `[binary ${(v as ArrayBuffer).byteLength} B]`
  : Array.isArray(v) ? v.slice(0, 8).map(fv).join(', ') + (v.length > 8 ? '…' : '') : v && typeof v === 'object' ? JSON.stringify(v).slice(0, 200) : String(v).slice(0, 200)
const ascii = (b: Uint8Array, a: number, z: number) => String.fromCharCode(...b.subarray(a, z))
const bad = () => new Error(t('m_unsup'))

function* jpegSegs(b: Uint8Array) { // сегменты до SOS
  if (b[0] !== 0xff || b[1] !== 0xd8) throw bad()
  let i = 2
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1]
    if (m === 0xda) return
    if (m === 0xff) { i++; continue }
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3])
    yield { m, d: b.subarray(i, end), end }
    i = end
  }
}
const isExif = (d: Uint8Array) => ascii(d, 4, 8) === 'Exif'
const isIcc = (d: Uint8Array) => ascii(d, 4, 15) === 'ICC_PROFILE'

/** Orientation→1 (пиксели уже повёрнуты), опционально вырезает GPS (с обнулением данных), убирает миниатюру (IFD1). */
function patchExif(s: Uint8Array, rmGps: boolean): boolean {
  try {
    const dv = new DataView(s.buffer, s.byteOffset, s.byteLength), T = 10, le = dv.getUint16(T) === 0x4949
    const u16 = (o: number) => dv.getUint16(o, le), u32 = (o: number) => dv.getUint32(o, le)
    const i0 = T + u32(T + 4), n = u16(i0)
    for (let k = 0; k < n; k++) {
      const e = i0 + 2 + k * 12, tag = u16(e)
      if (tag === 0x0112) dv.setUint16(e + 8, 1, le)
      if (tag === 0x8825 && rmGps) {
        const g = T + u32(e + 8), gn = u16(g)
        for (let j = 0; j < gn; j++) {
          const q = g + 2 + j * 12, sz = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8][u16(q + 2)] * u32(q + 4)
          if (sz > 4) s.fill(0, T + u32(q + 8), T + u32(q + 8) + sz)
        }
        s.fill(0, g, g + 2 + gn * 12 + 4)
      }
    }
    dv.setUint32(i0 + 2 + n * 12, 0, le)
    return true
  } catch { return !rmGps } // не смогли разобрать — при запрете GPS EXIF не копируем вовсе
}
/** Переносит EXIF (и ICC) из исходного JPEG в перекодированный. */
export async function injectMeta(src: File, out: Blob, o: Opts): Promise<Blob> {
  if (!/^jpe?g$/.test(ext(src.name))) return out
  const segs: Uint8Array[] = []
  for (const s of jpegSegs(new Uint8Array(await src.arrayBuffer()))) {
    if (s.m === 0xe1 && isExif(s.d)) { const c = s.d.slice(); if (patchExif(c, !o.keepGps)) segs.push(c) }
    if (s.m === 0xe2 && o.keepIcc && isIcc(s.d)) segs.push(s.d)
  }
  if (!segs.length) return out
  const n = new Uint8Array(await out.arrayBuffer())
  const at = n[2] === 0xff && n[3] === 0xe0 ? 4 + ((n[4] << 8) | n[5]) : 2
  return new Blob([n.subarray(0, at), ...segs, n.subarray(at)] as BlobPart[], { type: 'image/jpeg' })
}
function stripJpeg(b: Uint8Array, icc: boolean) {
  const parts: Uint8Array[] = [b.subarray(0, 2)]; let pos = 2
  for (const s of jpegSegs(b)) {
    pos = s.end
    if (s.m === 0xe0 || s.m === 0xee || (s.m === 0xe2 && icc && isIcc(s.d)) || (s.m >= 0xc0 && s.m <= 0xdf) || s.m === 0xdb) parts.push(s.d) // JFIF, Adobe, ICC, таблицы
  }
  return [...parts, b.subarray(pos)]
}
function* pngChunks(b: Uint8Array) {
  if (ascii(b, 1, 4) !== 'PNG') throw bad()
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  for (let i = 8; i + 12 <= b.length;) { const len = dv.getUint32(i); yield { type: ascii(b, i + 4, i + 8), d: b.subarray(i + 8, i + 8 + len), c: b.subarray(i, i + len + 12) }; i += len + 12 }
}
function stripPng(b: Uint8Array, icc: boolean) {
  const drop = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME', ...(icc ? [] : ['iCCP'])])
  return [b.subarray(0, 8), ...[...pngChunks(b)].filter(c => !drop.has(c.type)).map(c => c.c)]
}
function stripWebp(b: Uint8Array, icc: boolean) {
  if (ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 12) !== 'WEBP') throw bad()
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), parts: Uint8Array[] = []; let total = 4
  for (let i = 12; i + 8 <= b.length;) {
    const id = ascii(b, i, i + 4), sz = dv.getUint32(i + 4, true), end = i + 8 + sz + (sz & 1)
    i = end
    if (id === 'EXIF' || id === 'XMP ' || (id === 'ICCP' && !icc)) continue
    const c = b.slice(end - 8 - sz - (sz & 1), Math.min(end, b.length))
    if (id === 'VP8X') c[8] &= ~(0x08 | 0x04 | (icc ? 0 : 0x20))
    parts.push(c); total += c.length
  }
  const head = b.slice(0, 12); new DataView(head.buffer).setUint32(4, total, true)
  return [head, ...parts]
}
export function wipePdf(doc: any, PDFName: any) {
  const i = doc.getInfoDict(); i.keys().forEach((k: any) => i.delete(k)); doc.catalog.delete(PDFName.of('Metadata'))
}
/** Очистка без перекодирования: пиксели и страницы не трогаются. */
export async function stripFile(file: File, icc: boolean): Promise<Result> {
  const e = ext(file.name), b = new Uint8Array(await file.arrayBuffer()); let blob: Blob
  if (/^jpe?g$/.test(e)) blob = new Blob(stripJpeg(b, icc) as BlobPart[], { type: 'image/jpeg' })
  else if (e === 'png') blob = new Blob(stripPng(b, icc) as BlobPart[], { type: 'image/png' })
  else if (e === 'webp') blob = new Blob(stripWebp(b, icc) as BlobPart[], { type: 'image/webp' })
  else if (e === 'pdf') {
    const { PDFDocument, PDFName } = await import('pdf-lib')
    const doc = await PDFDocument.load(b, { updateMetadata: false }); wipePdf(doc, PDFName)
    blob = new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' })
  } else throw bad()
  return { blob, name: `${baseName(file.name)}-clean.${e}`, beforeMeta: '', afterMeta: '' }
}
export async function readMeta(file: File): Promise<Row[]> {
  const e = ext(file.name), rows: Row[] = [{ k: 'File', v: file.name }, { k: 'Type', v: file.type || e }, { k: 'Size', v: fmtBytes(file.size) },
    { k: 'Modified', v: new Date(file.lastModified).toISOString() }]
  const put = (k: string, v: unknown) => { if (v != null && v !== '') rows.push({ k, v: fv(v), warn: SENS.test(k) }) }
  if (e === 'pdf') {
    const { PDFDocument, PDFName } = await import('pdf-lib')
    const d = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
    put('Title', d.getTitle()); put('Author', d.getAuthor()); put('Subject', d.getSubject()); put('Keywords', d.getKeywords()); put('Creator', d.getCreator())
    put('Producer', d.getProducer()); put('CreationDate', d.getCreationDate()); put('ModDate', d.getModificationDate()); put('Pages', d.getPageCount())
    if (d.catalog.has(PDFName.of('Metadata'))) put('XMP', '✓')
    return rows
  }
  if (e === 'png') for (const c of pngChunks(new Uint8Array(await file.arrayBuffer()))) if (/^[tzi]TXt$/.test(c.type)) put(`${c.type}:${ascii(c.d, 0, Math.max(0, c.d.indexOf(0)))}`, ascii(c.d, c.d.indexOf(0) + 1, c.d.length).slice(0, 200))
  try {
    const ex: any = (await import('exifr')).default
    const m = await ex.parse(file, { xmp: true, iptc: true, gps: true, mergeOutput: true } as any)
    if (m) Object.entries(m).forEach(([k, v]) => put(k, v))
  } catch { /* формат без EXIF */ }
  return rows
}
