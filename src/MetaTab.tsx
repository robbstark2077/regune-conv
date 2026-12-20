import { useRef, useState } from 'react'
import { LIMITS, fmtBytes, friendlyError } from './limits'
import { kindOf } from './engines'
import type { Row } from './engines/meta'
import type { Result } from './engines/types'
import { makeZip, download } from './zip'
import { t } from './i18n'

type It = { id: number; file: File; rows?: Row[]; res?: Result; err?: string; open?: boolean; busy?: boolean }
let n = 0
export function MetaTab() {
  const [items, setItems] = useState<It[]>([]), [icc, setIcc] = useState(true), [msg, setMsg] = useState(''), [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const upd = (id: number, p: Partial<It>) => setItems(a => a.map(i => (i.id === id ? { ...i, ...p } : i)))
  function add(fs: FileList) {
    const errs: string[] = [], next: It[] = []; let c = items.length
    for (const f of Array.from(fs)) {
      const k = kindOf(f), v = { f: f.name }
      if (k !== 'image' && k !== 'pdf') errs.push(t('e_unsup', v))
      else if (f.size > LIMITS.maxFileBytes) errs.push(t('e_big', { ...v, s: fmtBytes(LIMITS.maxFileBytes) }))
      else if (c >= LIMITS.maxFiles) errs.push(t('e_many', { ...v, n: LIMITS.maxFiles }))
      else { c++; next.push({ id: ++n, file: f }) }
    }
    setItems(a => [...a, ...next]); setMsg(errs.join('\n'))
  }
  async function show(i: It) {
    if (i.rows) return upd(i.id, { open: !i.open })
    upd(i.id, { busy: true })
    try { upd(i.id, { rows: await (await import('./engines/meta')).readMeta(i.file), open: true, busy: false, err: undefined }) }
    catch (e) { upd(i.id, { err: friendlyError(e), busy: false }) }
  }
  async function clean(i: It) {
    upd(i.id, { busy: true })
    try { upd(i.id, { res: await (await import('./engines/meta')).stripFile(i.file, icc), busy: false, err: undefined }) }
    catch (e) { upd(i.id, { err: friendlyError(e), busy: false }) }
  }
  const done = items.filter(i => i.res)
  return (<>
    <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0} onClick={() => input.current?.click()} aria-label={t('drop1')}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click() } }}
      onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}>
      <strong>{t('drop1')}</strong><span>{t('drop2')}</span><small>{t('mt_hint')}</small>
      <input ref={input} type="file" multiple hidden onChange={e => { if (e.target.files) add(e.target.files); e.target.value = '' }} />
    </div>
    {msg && <pre className="err" role="alert">{msg}</pre>}
    {items.length > 0 && <div className="bar">
      <label className="chk"><input type="checkbox" checked={icc} onChange={e => setIcc(e.target.checked)} />{t('m_icc')}</label>
      <button className="primary" onClick={() => items.filter(i => !i.res).forEach(clean)}>{t('m_all')}</button>
      <button disabled={!done.length} onClick={async () => { try { download(await makeZip(done.map(i => ({ name: i.res!.name, blob: i.res!.blob }))), 'regune-clean.zip') } catch (e) { setMsg(friendlyError(e)) } }}>{t('zip', { n: done.length })}</button>
      <button onClick={() => setItems([])}>{t('clear')}</button></div>}
    <ul className="jobs">{items.map(i => <li key={i.id}>
      <div className="row"><b>{i.file.name}</b><span className="meta">{fmtBytes(i.file.size)}</span>
        {i.err && <span className="st error" role="alert">{i.err}</span>}
        {i.res && <span className="st done">{t('m_done', { a: fmtBytes(i.file.size), b: fmtBytes(i.res.blob.size) })}</span>}
        <button disabled={i.busy} aria-expanded={!!i.open} onClick={() => show(i)}>{i.open ? t('m_hide') : t('m_show')}</button>
        <button disabled={i.busy} onClick={() => clean(i)}>{t('m_clean')}</button>
        {i.res && <button onClick={() => download(i.res!.blob, i.res!.name)}>{t('dl')}</button>}
        <button aria-label={t('rm', { f: i.file.name })} onClick={() => setItems(a => a.filter(x => x.id !== i.id))}>✕</button></div>
      {i.open && i.rows && <div className="mtw">{i.rows.length <= 4 && <p className="note">{t('m_none')}</p>}<table className="mt"><tbody>
        {i.rows.map((r, k) => <tr key={k} className={r.warn ? 'warn' : ''}><th scope="row">{r.k}</th><td>{r.v}{r.warn && <span title={t('m_warn')} aria-label={t('m_warn')}> ⚠</span>}</td></tr>)}</tbody></table></div>}
    </li>)}</ul></>)
}
