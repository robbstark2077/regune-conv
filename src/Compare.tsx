import { useEffect, useState } from 'react'
import type { Kind, Result } from './engines/types'
import { fmtBytes } from './limits'

export function Compare({ file, kind, res }: { file: File; kind: Kind; res: Result }) {
  const [urls, setUrls] = useState<[string, string] | null>(null)
  useEffect(() => {
    if (kind !== 'image') return
    const a = URL.createObjectURL(file), b = URL.createObjectURL(res.blob)
    setUrls([a, b]); return () => { URL.revokeObjectURL(a); URL.revokeObjectURL(b) }
  }, [file, res, kind])
  const delta = Math.round((1 - res.blob.size / file.size) * 100)
  const col = (title: string, size: number, meta: string, body: React.ReactNode) => (
    <section className="cmp-col"><h4>{title}</h4><p className="meta">{fmtBytes(size)} · {meta}</p>{body}</section>)
  return (
    <div className="cmp" aria-label="Сравнение до и после">
      {col('До', file.size, res.beforeMeta, kind === 'image' ? urls && <img src={urls[0]} alt="Оригинал" /> : <pre>{res.beforeText ?? '—'}</pre>)}
      {col('После', res.blob.size, res.afterMeta, kind === 'image' ? urls && <img src={urls[1]} alt="Результат" /> : kind === 'pdf' ? <p>Предпросмотр PDF не строится — размер и число страниц указаны выше.</p> : <pre>{res.text}</pre>)}
      <p className={'delta ' + (delta >= 0 ? 'ok' : 'bad')}>{delta >= 0 ? `−${delta}%` : `+${-delta}%`} к размеру</p>
    </div>)
}
