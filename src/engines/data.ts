import { Opts, Result, Signal, baseName, checkAbort, ext } from './types'

export async function convertData(file: File, o: Opts, s: Signal): Promise<Result> {
  const Papa = (await import('papaparse')).default
  const raw = (await file.text()).replace(/^\uFEFF/, '')
  checkAbort(s)
  let rows: string[][]
  if (ext(file.name) === 'json') {
    const j = JSON.parse(raw)
    if (!Array.isArray(j)) throw new Error('JSON должен быть массивом объектов или массивом массивов.')
    if (j.length && !Array.isArray(j[0])) {
      const cols = [...new Set(j.flatMap((r: object) => Object.keys(r)))]
      rows = [cols, ...j.map((r: any) => cols.map(c => (r[c] == null ? '' : typeof r[c] === 'object' ? JSON.stringify(r[c]) : String(r[c]))))]
    } else rows = j.map((r: unknown[]) => r.map(v => (v == null ? '' : String(v))))
  } else {
    const p = Papa.parse<string[]>(raw, { delimiter: ext(file.name) === 'tsv' ? '\t' : '', skipEmptyLines: false })
    rows = p.data
  }
  const before = `${rows.length} строк × ${Math.max(0, ...rows.map(r => r.length))} колонок`
  if (o.dropEmpty) {
    rows = rows.filter(r => r.some(c => String(c ?? '').trim() !== ''))
    const w = Math.max(0, ...rows.map(r => r.length))
    const keep = Array.from({ length: w }, (_, i) => rows.some(r => String(r[i] ?? '').trim() !== ''))
    rows = rows.map(r => r.filter((_, i) => keep[i]))
  }
  checkAbort(s)
  const t = o.target.data
  let out: string
  if (t === 'json') {
    const [h, ...body] = rows
    out = JSON.stringify(body.map(r => Object.fromEntries((h ?? []).map((k, i) => [k, r[i] ?? '']))), null, 2)
  } else out = Papa.unparse(rows, { delimiter: t === 'tsv' ? '\t' : ',', newline: '\n' })
  return {
    blob: new Blob([out], { type: 'text/plain;charset=utf-8' }), name: `${baseName(file.name)}.${t}`,
    beforeMeta: before, afterMeta: `${rows.length} строк × ${Math.max(0, ...rows.map(r => r.length))} колонок`,
    text: out.slice(0, 3000), beforeText: raw.slice(0, 3000),
  }
}
