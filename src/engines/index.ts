import { Kind, Opts, Result, Signal, ext } from './types'

export const TARGETS: Record<Kind, string[]> = {
  image: ['png', 'jpg', 'webp', 'avif', 'pdf'], data: ['csv', 'tsv', 'json', 'jsonl', 'md'], text: ['html', 'md', 'txt'], pdf: ['pdf'],
}
export const kindOf = (f: File): Kind | null => {
  const e = ext(f.name)
  if (/^(png|jpe?g|jpe|jfif|webp|avif|gif|bmp|svg|heic|heif|heics|heifs|hif)$/.test(e) || /^image\/hei[cf]/i.test(f.type)) return 'image'
  if (/^(csv|tsv|json|jsonl|ndjson)$/.test(e)) return 'data'
  if (/^(md|markdown|html?|txt)$/.test(e)) return 'text'
  if (e === 'pdf') return 'pdf'
  return null
}
/** Каждый движок грузится динамически только когда реально нужен. */
export async function convert(file: File, kind: Kind, o: Opts, s: Signal): Promise<Result> {
  switch (kind) {
    case 'image': return (await import('./image')).convertImage(file, o, s)
    case 'data': return (await import('./data')).convertData(file, o, s)
    case 'text': return (await import('./text')).convertText(file, o, s)
    case 'pdf': return (await import('./pdf')).editPdf(file, o, s)
  }
}
export const mergePdfs = async (files: File[], s: Signal) => (await import('./pdf')).mergePdfs(files, s)
