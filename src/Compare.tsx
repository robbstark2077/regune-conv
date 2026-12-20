import { useEffect, useState } from 'react'
import type { Kind, Result } from './engines/types'
import { fmtBytes } from './limits'
import { t } from './i18n'

export function Compare({ file, kind, res }: { file: File; kind: Kind; res: Result }) {
  const [urls, setUrls] = useState<[string, string] | null>(null)
  const img = kind === 'image'
  useEffect(() => {
    if (!img) return
    const a = URL.createObjectURL(file), b = URL.createObjectURL(res.blob)
    setUrls([a, b]); return () => { URL.revokeObjectURL(a); URL.revokeObjectURL(b) }
  }, [file, res, img])
  const d = Math.round((1 - res.blob.size / file.size) * 100)
  const col = (title: string, size: number, meta: string, body: React.ReactNode) => (
    <section className="cmp-col"><h4>{title}</h4><p className="meta">{fmtBytes(size)} · {meta}</p>{body}</section>)
  const after = img && res.blob.type.startsWith('image/') ? urls && <img src={urls[1]} alt={t('after')} /> : res.blob.type === 'application/pdf' ? <p>{t('nopdf')}</p> : <pre>{res.text}</pre>
  return (
    <div className="cmp" aria-label={t('cmp')}>
      {col(t('before'), file.size, res.beforeMeta, img ? urls && <img src={urls[0]} alt={t('before')} /> : <pre>{res.beforeText ?? '—'}</pre>)}
      {col(t('after'), res.blob.size, res.afterMeta, after)}
      <p className={'delta ' + (d >= 0 ? 'ok' : 'bad')}>{t('delta', { d: d >= 0 ? `−${d}%` : `+${-d}%` })}</p>
    </div>)
}
