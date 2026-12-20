import { useState } from 'react'
import { LIMITS, fmtBytes, friendlyError } from './limits'
import { kindOf } from './engines'
import { isJpeg, baseName, ext } from './engines/types'
import type { Row } from './engines/meta'
import type { Info, Edit } from './engines/jpegmeta'
import type { Result } from './engines/types'
import { makeZip, download } from './zip'
import { DropZone, Icon, Veil, useDrop } from './ui'
import { t } from './i18n'

type Form = { author: string; description: string; date: string; noGps: boolean }
type It = { id: number; file: File; rows?: Row[]; res?: Result; err?: string; open?: boolean; busy?: boolean; info?: Info; form?: Form; init?: Form; edit?: boolean; note?: string }
let n = 0

const cur = (i: It): Blob => i.res?.blob ?? i.file
const asFile = (i: It) => (i.res ? new File([i.res.blob], i.res.name, { type: i.res.blob.type }) : i.file)
const toExifDate = (v: string) => v.replace(/^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d)(?::(\d\d))?$/, (_, y, m, d, hm, s) => `${y}:${m}:${d} ${hm}:${s ?? '00'}`)
const eng = () => import('./engines/jpegmeta')
const formOf = (f: Info): Form => ({ author: f.author, description: f.description, date: f.date, noGps: false })

/** Заголовки JPEG (EXIF/XMP) лежат в начале файла — для списка хватает первых 2 МБ, не читая весь снимок. */
async function loadInfo(b: Blob): Promise<Info> {
  const { readInfo } = await eng()
  try { return readInfo(new Uint8Array(await b.slice(0, 2 << 20).arrayBuffer())) }
  catch { return readInfo(new Uint8Array(await b.arrayBuffer())) }
}

export function MetaTab() {
  const [items, setItems] = useState<It[]>([]), [icc, setIcc] = useState(true), [msg, setMsg] = useState('')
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
    // сразу показываем, в каких JPEG есть геолокация
    ;(async () => { for (const it of next) if (isJpeg(it.file)) { try { upd(it.id, { info: await loadInfo(it.file) }) } catch { /* не JPEG по содержимому */ } } })()
  }
  const over = useDrop(add)

  async function show(i: It) {
    if (i.rows) return upd(i.id, { open: !i.open })
    upd(i.id, { busy: true })
    try { upd(i.id, { rows: await (await import('./engines/meta')).readMeta(asFile(i)), open: true, busy: false, err: undefined }) }
    catch (e) { upd(i.id, { err: friendlyError(e), busy: false }) }
  }
  async function clean(i: It) {
    upd(i.id, { busy: true })
    try { upd(i.id, { res: await (await import('./engines/meta')).stripFile(i.file, icc), busy: false, err: undefined, rows: undefined, open: false, info: undefined, edit: false, note: undefined }) }
    catch (e) { upd(i.id, { err: friendlyError(e), busy: false }) }
  }
  /** Применить правку к актуальной версии файла (с учётом предыдущих правок). */
  async function apply(i: It, edit: Edit, suffix: string, note: string) {
    upd(i.id, { busy: true, note: undefined })
    try {
      const { editJpeg } = await eng()
      const blob = new Blob([editJpeg(new Uint8Array(await cur(i).arrayBuffer()), edit) as BlobPart], { type: 'image/jpeg' })
      const info = await loadInfo(blob)
      const e = ext(i.file.name) === 'jfif' ? 'jfif' : 'jpg'
      const next: Partial<It> = { res: { blob, name: `${baseName(i.file.name)}${i.res ? '-edited' : suffix}.${e}`, beforeMeta: '', afterMeta: '' }, info, rows: undefined, open: false, busy: false, err: undefined, note }
      if (i.edit) { next.form = formOf(info); next.init = formOf(info) }
      upd(i.id, next)
    } catch (e) { upd(i.id, { err: friendlyError(e), busy: false }) }
  }
  async function openEdit(i: It) {
    if (i.edit) return upd(i.id, { edit: false })
    upd(i.id, { busy: true })
    try {
      const info = i.info ?? await loadInfo(cur(i))
      upd(i.id, { info, form: formOf(info), init: formOf(info), edit: true, busy: false, err: undefined, note: undefined })
    } catch (e) { upd(i.id, { err: friendlyError(e), busy: false }) }
  }
  function save(i: It) {
    const f = i.form!, o = i.init!
    apply(i, {
      author: f.author !== o.author ? f.author.trim() : undefined,
      description: f.description !== o.description ? f.description.trim() : undefined,
      date: f.date !== o.date ? toExifDate(f.date) : undefined,
      noGps: f.noGps && !!i.info?.gps,
    }, '-edited', t('m_saved'))
  }
  const setForm = (i: It, p: Partial<Form>) => upd(i.id, { form: { ...i.form!, ...p } })

  const done = items.filter(i => i.res)
  const groups = [{ label: t('k_image'), items: ['JPG', 'PNG', 'WebP'] }, { label: 'PDF', items: ['PDF'] }]
  return (<>
    <Veil on={over} />
    <DropZone onFiles={add} over={over} compact={items.length > 0} groups={groups} note={t('mt_hint')} />
    {msg && <pre className="err" role="alert">{msg}</pre>}
    {items.length > 0 && <div className="bar">
      <label className="chk"><input type="checkbox" checked={icc} onChange={e => setIcc(e.target.checked)} />{t('m_icc')}</label>
      <button className="primary" onClick={() => items.filter(i => !i.res).forEach(clean)}>{t('m_all')}</button>
      <button disabled={!done.length} onClick={async () => { try { download(await makeZip(done.map(i => ({ name: i.res!.name, blob: i.res!.blob }))), 'regune-clean.zip') } catch (e) { setMsg(friendlyError(e)) } }}>{t('zip', { n: done.length })}</button>
      <button onClick={() => setItems([])}>{t('clear')}</button></div>}
    <ul className="jobs">{items.map(i => {
      const jpg = isJpeg(i.file)
      return <li key={i.id}>
        <div className="row"><span className="ftype" aria-hidden="true">{(ext(i.file.name) || '?').slice(0, 4)}</span>
          <div className="fname"><b>{i.file.name}</b><span className="meta">{fmtBytes(i.res ? i.res.blob.size : i.file.size)}</span></div>
          {i.info?.gps && <span className="st gps" title={t('m_gps_has')}>{Icon.pin}GPS</span>}
          {i.err && <span className="st error" role="alert">{i.err}</span>}
          {i.note && <span className="st done" role="status">{i.note}</span>}
          {i.res && !i.note && <span className="st done">{t('m_done', { a: fmtBytes(i.file.size), b: fmtBytes(i.res.blob.size) })}</span>}
          <div className="acts">
            {jpg && <button disabled={i.busy} aria-expanded={!!i.edit} onClick={() => openEdit(i)}>{t('m_edit')}</button>}
            {jpg && i.info?.gps && <button disabled={i.busy} onClick={() => apply(i, { noGps: true }, '-nogps', t('m_gps_gone'))}>{t('m_gps_only')}</button>}
            <button disabled={i.busy} aria-expanded={!!i.open} onClick={() => show(i)}>{i.open ? t('m_hide') : t('m_show')}</button>
            <button disabled={i.busy} onClick={() => clean(i)}>{t('m_clean')}</button>
            {i.res && <button className="primary" onClick={() => download(i.res!.blob, i.res!.name)}>{t('dl')}</button>}
            <button className="x" aria-label={t('rm', { f: i.file.name })} onClick={() => setItems(a => a.filter(x => x.id !== i.id))}>{Icon.close}</button></div></div>

        {i.edit && i.form && i.info && <div className="editor">
          <div className="fields">
            <label>{t('m_author')}<input value={i.form.author} onChange={e => setForm(i, { author: e.target.value })} autoComplete="off" /></label>
            <label>{t('m_date')}<input type="datetime-local" step={1} value={i.form.date} onChange={e => setForm(i, { date: e.target.value })} /></label>
            <label className="wide">{t('m_desc')}<textarea rows={3} value={i.form.description} onChange={e => setForm(i, { description: e.target.value })} /></label>
          </div>
          <div className="gpsbox">
            <div className={'gpsline' + (i.info.gps ? ' has' : '')}>{Icon.pin}<span>{i.info.gps ? t('m_gps_has') : t('m_gps_no')}</span></div>
            {i.info.gps && i.info.lat !== undefined && <code>{i.info.lat.toFixed(5)}, {i.info.lon!.toFixed(5)}</code>}
            {i.info.gps && <label className="chk"><input type="checkbox" checked={i.form.noGps} onChange={e => setForm(i, { noGps: e.target.checked })} />{t('m_gps_rm')}</label>}
            <p className="note">{t('m_edit_hint')}</p>
            <div className="row"><button className="primary" disabled={i.busy} onClick={() => save(i)}>{i.busy ? t('m_busy') : t('m_save')}</button>
              <button onClick={() => upd(i.id, { edit: false })}>{t('m_hide')}</button></div>
          </div>
        </div>}

        {i.open && i.rows && <div className="mtw">{i.rows.length <= 4 && <p className="note">{t('m_none')}</p>}<table className="mt"><tbody>
          {i.rows.map((r, k) => <tr key={k} className={r.warn ? 'warn' : ''}><th scope="row">{r.k}</th><td>{r.v}{r.warn && <span title={t('m_warn')} aria-label={t('m_warn')}> ⚠</span>}</td></tr>)}</tbody></table></div>}
      </li>
    })}</ul></>)
}
