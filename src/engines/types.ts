export type Kind = 'image' | 'data' | 'text' | 'pdf'
export interface Opts {
  target: Record<Kind, string>
  quality: number            // 1..100
  maxSide: number            // 0 = без ресайза
  rotate: 0 | 90 | 180 | 270
  crop: { l: number; t: number; r: number; b: number } // отступы в %
  dropEmpty: boolean
  meta: 'strip' | 'keep'     // метаданные при конвертации
  keepGps: boolean
  keepIcc: boolean
  safeCsv: boolean           // экранировать =,+,-,@ в CSV
  cleanText: boolean         // text: нормализовать переносы/BOM/пробелы
  pdfRotate: 0 | 90 | 180 | 270
  pdfDelete: string          // "2,4-6"
}
export interface Result {
  blob: Blob; name: string
  beforeMeta: string; afterMeta: string
  text?: string       // превью для текстовых форматов
  beforeText?: string
}
export type Signal = AbortSignal
export const checkAbort = (s: Signal) => { if (s.aborted) throw new DOMException('Aborted', 'AbortError') }
export const baseName = (n: string) => n.replace(/\.[^.]+$/, '')
export const ext = (n: string) => (n.split('.').pop() ?? '').toLowerCase()

export const isJpeg = (f: { name: string; type?: string }) => /^(jpe?g|jpe|jfif)$/.test(ext(f.name)) || f.type === 'image/jpeg'
