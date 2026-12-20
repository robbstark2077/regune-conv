import { t } from '../i18n'
import { Opts, Result, Signal, baseName, checkAbort, ext } from './types'

const cell = (v: unknown) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))
export async function convertData(file: File, o: Opts, s: Signal): Promise<Result> {
  const Papa = (await import('papaparse')).default
  const raw = (await file.text()).replace(/^\uFEFF/, '')
  checkAbort(s)
  const e = ext(file.name)
  let rows: string[][]
  if (e === 'json' || e === 'jsonl' || e === 'ndjson') {
    const j = e === 'json' ? JSON.parse(raw) : raw.split('\n').filter(l => l.trim()).map(l => JSON.parse(l))
    if (!Array.isArray(j)) throw new Error(t('jarr'))
    if (j.length && !Array.isArray(j[0])) {
      const cols = [...new Set(j.flatMap((r: object) => Object.keys(r)))]
      rows = [cols, ...j.map((r: any) => cols.map(c => cell(r[c])))]
    } else rows = j.map((r: unknown[]) => r.map(cell))
  } else rows = Papa.parse<string[]>(raw, { delimiter: e === 'tsv' ? '\t' : '', skipEmptyLines: false }).data
  const dim = (r: string[][]) => t('rows', { r: r.length, c: Math.max(0, ...r.map(x => x.length)) })
  const before = dim(rows)
  if (o.dropEmpty) {
    rows = rows.filter(r => r.some(c => String(c ?? '').trim() !== ''))
    const w = Math.max(0, ...rows.map(r => r.length))
    const keep = Array.from({ length: w }, (_, i) => rows.some(r => String(r[i] ?? '').trim() !== ''))
    rows = rows.map(r => r.filter((_, i) => keep[i]))
  }
  checkAbort(s)
  const to = o.target.data, [h = [], ...body] = rows
  const objs = () => body.map(r => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])))
  const esc = (x: string) => String(x ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
  const out = to === 'json' ? JSON.stringify(objs(), null, 2)
    : to === 'jsonl' ? objs().map(x => JSON.stringify(x)).join('\n')
    : to === 'md' ? [h, h.map(() => '---'), ...body].map(r => `| ${r.map(esc).join(' | ')} |`).join('\n')
    : Papa.unparse(rows, { delimiter: to === 'tsv' ? '\t' : ',', newline: '\n', escapeFormulae: o.safeCsv })
  return { blob: new Blob([out], { type: 'text/plain;charset=utf-8' }), name: `${baseName(file.name)}.${to}`,
    beforeMeta: before, afterMeta: dim(rows), text: out.slice(0, 3000), beforeText: raw.slice(0, 3000) }
}
