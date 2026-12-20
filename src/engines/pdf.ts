import { t } from '../i18n'
import { Opts, Result, Signal, baseName, checkAbort } from './types'

const parseRange = (spec: string, max: number) => {
  const set = new Set<number>()
  for (const part of spec.split(',').map(p => p.trim()).filter(Boolean)) {
    const [a, b = a] = part.split('-').map(Number)
    if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Error(t('range', { p: part }))
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= max) set.add(i - 1)
  }
  return set
}
export async function editPdf(file: File, o: Opts, s: Signal): Promise<Result> {
  const { PDFDocument, PDFName, degrees } = await import('pdf-lib')
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
  const n = doc.getPageCount()
  if (o.meta === 'strip') (await import('./meta')).wipePdf(doc, PDFName)
  checkAbort(s)
  const del = [...parseRange(o.pdfDelete, n)].sort((a, b) => b - a)
  if (del.length >= n) throw new Error(t('delall'))
  del.forEach(i => doc.removePage(i))
  if (o.pdfRotate) doc.getPages().forEach(p => p.setRotation(degrees((p.getRotation().angle + o.pdfRotate) % 360)))
  const bytes = await doc.save()
  return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), name: `${baseName(file.name)}-edited.pdf`,
    beforeMeta: t('pages', { n }), afterMeta: t('pages', { n: doc.getPageCount() }) }
}
export async function mergePdfs(files: File[], s: Signal): Promise<Result> {
  const { PDFDocument } = await import('pdf-lib')
  const out = await PDFDocument.create()
  let total = 0
  for (const f of files) {
    const src = await PDFDocument.load(await f.arrayBuffer())
    ;(await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p))
    total += src.getPageCount(); checkAbort(s)
  }
  return { blob: new Blob([(await out.save()) as BlobPart], { type: 'application/pdf' }), name: 'merged.pdf',
    beforeMeta: t('files', { f: files.length, p: total }), afterMeta: t('pages', { n: out.getPageCount() }) }
}
