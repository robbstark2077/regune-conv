import { useMemo, useRef, useState, useEffect, KeyboardEvent } from 'react'
import { LIMITS, fmtBytes, friendlyError, IS_LOW_MEM, store } from './limits'
import { TaskQueue } from './queue'
import { TARGETS, kindOf, convert, mergePdfs } from './engines'
import type { Kind, Opts, Result } from './engines/types'
import { avifSupported } from './engines/image'
import { makeZip, download } from './zip'
import { Compare } from './Compare'
import { MetaTab } from './MetaTab'
import { t, setLang, LANGS, Lang } from './i18n'

type Job = { id: string; file: File; kind: Kind; status: 'idle' | 'queued' | 'running' | 'done' | 'error'; res?: Result; error?: string }
const DEF: Opts = { target: { image: 'webp', data: 'json', text: 'html', pdf: 'pdf' }, quality: 82, maxSide: 0, rotate: 0,
  crop: { l: 0, t: 0, r: 0, b: 0 }, dropEmpty: true, safeCsv: false, meta: 'strip', keepGps: false, keepIcc: true, cleanText: true, pdfRotate: 0, pdfDelete: '' }
const loadOpts = (): Opts => {
  try {
    const s = JSON.parse(store.get('opts') ?? '{}'), o: Opts = { ...DEF, ...s, target: { ...DEF.target, ...s.target }, crop: { ...DEF.crop, ...s.crop } }
    ;(Object.keys(TARGETS) as Kind[]).forEach(k => { if (!TARGETS[k].includes(o.target[k])) o.target[k] = DEF.target[k] })
    return o
  } catch { return DEF }
}
const LABEL: Record<Lang, string> = { uk: 'Українська', ru: 'Русский', en: 'English' }
let seq = 0

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [o, setO] = useState<Opts>(loadOpts)
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [avif, setAvif] = useState(true)
  const [adv, setAdv] = useState(false)
  const [tab, setTab] = useState<'conv' | 'meta'>('conv')
  const [over, setOver] = useState(false)
  const [theme, setTheme] = useState(() => store.get('theme') ?? 'auto')
  const [lang, setLg] = useState<Lang>(() => { const l = store.get('lang') as Lang; return LANGS.includes(l) ? l : 'uk' })
  setLang(lang)
  const queue = useMemo(() => new TaskQueue(LIMITS.concurrency), [])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { avifSupported().then(setAvif) }, [])
  useEffect(() => { document.documentElement.dataset.theme = theme; store.set('theme', theme) }, [theme])
  useEffect(() => { document.documentElement.lang = lang; store.set('lang', lang) }, [lang])
  useEffect(() => { store.set('opts', JSON.stringify(o)) }, [o])
  useEffect(() => {
    const h = (e: ClipboardEvent) => { if (tab === 'conv' && e.clipboardData?.files.length) add(e.clipboardData.files) }
    window.addEventListener('paste', h); return () => window.removeEventListener('paste', h)
  })
  const patch = (id: string, p: Partial<Job>) => setJobs(js => js.map(j => (j.id === id ? { ...j, ...p } : j)))
  const kinds = new Set(jobs.map(j => j.kind))

  function add(list: FileList | File[]) {
    const errs: string[] = []; const next: Job[] = []
    let count = jobs.length, total = jobs.reduce((a, j) => a + j.file.size, 0)
    for (const f of Array.from(list)) {
      const kind = kindOf(f), v = { f: f.name }
      if (!kind) errs.push(t('e_unsup', v))
      else if (f.size > LIMITS.maxFileBytes) errs.push(t('e_big', { ...v, s: fmtBytes(LIMITS.maxFileBytes) }))
      else if (count >= LIMITS.maxFiles) errs.push(t('e_many', { ...v, n: LIMITS.maxFiles }))
      else if (total + f.size > LIMITS.maxTotalBytes) errs.push(t('e_total', { ...v, s: fmtBytes(LIMITS.maxTotalBytes) }))
      else { count++; total += f.size; next.push({ id: String(++seq), file: f, kind, status: 'idle' }) }
    }
    setJobs(js => [...js, ...next]); setMsg(errs.join('\n'))
  }
  function run(j: Job) {
    patch(j.id, { status: 'queued', error: undefined, res: undefined })
    queue.push({ id: j.id, run: async s => {
      patch(j.id, { status: 'running' })
      try { patch(j.id, { status: 'done', res: await convert(j.file, j.kind, o, s) }) }
      catch (e) { patch(j.id, { status: 'error', error: friendlyError(e) }) }
    } })
  }
  const cancel = (id: string) => { queue.cancel(id); patch(id, { status: 'error', error: t('abort') }) }
  const remove = (id: string) => { queue.cancel(id); setJobs(js => js.filter(j => j.id !== id)) }
  const done = jobs.filter(j => j.res)
  const guard = async (fn: () => Promise<void>) => { try { await fn() } catch (e) { setMsg(friendlyError(e)) } }
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click() } }
  const pct = (v: string) => Math.max(0, Math.min(90, Number(v) || 0))
  const deg = (v: Opts['rotate'], on: (d: Opts['rotate']) => void) => <select value={v} onChange={e => on(+e.target.value as Opts['rotate'])}>{[0, 90, 180, 270].map(d => <option key={d} value={d}>{d}°</option>)}</select>

  return (<>
    <header className="top">
      <h1 className="brand"><svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="currentColor"/><path d="M9 21V11h7a3 3 0 010 6h-7m6 0l4 4" stroke="var(--accink)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>regune<span>.org</span></h1><p>{t('sub')}</p>
      <label className="theme">{t('lang')} <select value={lang} onChange={e => setLg(e.target.value as Lang)}>{LANGS.map(l => <option key={l} value={l}>{LABEL[l]}</option>)}</select></label>
      <label className="theme">{t('theme')} <select value={theme} onChange={e => setTheme(e.target.value)}>
        {['auto', 'light', 'dark'].map(x => <option key={x} value={x}>{t(x)}</option>)}</select></label>
    </header>
    <nav className="tabs" role="tablist">{(['conv', 'meta'] as const).map(k => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t('tab_' + k)}</button>)}</nav>
    <main>
      {tab === 'meta' ? <MetaTab /> : <>
      <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0} aria-label={t('drop1')} onKeyDown={onKey}
        onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}>
        <strong>{t('drop1')}</strong><span>{t('drop2')}</span>
        <small>{t('hint', { n: LIMITS.maxFiles, s: fmtBytes(LIMITS.maxFileBytes) })}</small>
        <input ref={input} type="file" multiple hidden onChange={e => { if (e.target.files) add(e.target.files); e.target.value = '' }} />
      </div>
      {msg && <pre className="err" role="alert">{msg}</pre>}

      {jobs.length > 0 && <section className="opts" aria-label={t('more')}>
        {[...kinds].map(k => <fieldset key={k}><legend>{t('k_' + k)}</legend>
          {k !== 'pdf' && <label>{t('fmt')} <select value={o.target[k]} onChange={e => setO({ ...o, target: { ...o.target, [k]: e.target.value } })}>
            {TARGETS[k].filter(x => avif || x !== 'avif').map(x => <option key={x}>{x}</option>)}</select></label>}
          {adv && <>
            {k === 'image' && <>
              <label>{t('q', { v: o.quality })}<input type="range" min={30} max={100} value={o.quality} onChange={e => setO({ ...o, quality: +e.target.value })} /></label>
              <label>{t('side')}<input type="number" min={0} value={o.maxSide} onChange={e => setO({ ...o, maxSide: Math.max(0, +e.target.value || 0) })} /></label>
              <label>{t('rot')}{deg(o.rotate, d => setO({ ...o, rotate: d }))}</label>
              <div className="crop"><span className="cap">{t('crop')}</span>{(['l', 't', 'r', 'b'] as const).map(s => <label key={s}>{t({ l: 'l', t: 'tp', r: 'r', b: 'bt' }[s])}
                <input type="number" min={0} max={90} value={o.crop[s]} onChange={e => setO({ ...o, crop: { ...o.crop, [s]: pct(e.target.value) } })} /></label>)}</div></>}
            {k === 'data' && <>
              <label className="chk"><input type="checkbox" checked={o.dropEmpty} onChange={e => setO({ ...o, dropEmpty: e.target.checked })} />{t('empty')}</label>
              <label className="chk"><input type="checkbox" checked={o.safeCsv} onChange={e => setO({ ...o, safeCsv: e.target.checked })} />{t('safe')}</label></>}
            {k === 'text' && <label className="chk"><input type="checkbox" checked={o.cleanText} onChange={e => setO({ ...o, cleanText: e.target.checked })} />{t('clean')}</label>}
            {k === 'pdf' && <>
              <label>{t('prot')}{deg(o.pdfRotate, d => setO({ ...o, pdfRotate: d }))}</label>
              <label>{t('pdel')}<input value={o.pdfDelete} onChange={e => setO({ ...o, pdfDelete: e.target.value })} /></label></>}
          </>}
        </fieldset>)}
        {adv && (kinds.has('image') || kinds.has('pdf')) && <fieldset><legend>{t('mh')}</legend>
          <select aria-label={t('mh')} value={o.meta} onChange={e => setO({ ...o, meta: e.target.value as Opts['meta'] })}>
            <option value="strip">{t('m_strip')}</option><option value="keep">{t('m_keep')}</option></select>
          {o.meta === 'keep' && <>
            <label className="chk"><input type="checkbox" checked={o.keepGps} onChange={e => setO({ ...o, keepGps: e.target.checked })} />{t('m_gps')}</label>
            <label className="chk"><input type="checkbox" checked={o.keepIcc} onChange={e => setO({ ...o, keepIcc: e.target.checked })} />{t('m_icc')}</label></>}
          <p className="note">{t('m_hint')}</p></fieldset>}
        <div className="optbar">
          <button aria-expanded={adv} onClick={() => setAdv(!adv)}>{adv ? t('less') : t('more')}</button>
          {adv && <button onClick={() => setO(DEF)}>{t('reset')}</button>}
          {!avif && kinds.has('image') && <span className="note">{t('noavif')}</span>}
          {IS_LOW_MEM && <span className="note">{t('mobile')}</span>}
        </div>
      </section>}

      {jobs.length > 0 && <div className="bar">
        <button className="primary" onClick={() => jobs.filter(j => j.status !== 'running' && j.status !== 'queued').forEach(run)}>{t('go')}</button>
        {jobs.filter(j => j.kind === 'pdf').length > 1 && <button onClick={() => guard(async () => {
          const r = await mergePdfs(jobs.filter(j => j.kind === 'pdf').map(j => j.file), new AbortController().signal); download(r.blob, r.name) })}>{t('merge')}</button>}
        <button disabled={!done.length} onClick={() => guard(async () => download(await makeZip(done.map(j => ({ name: j.res!.name, blob: j.res!.blob }))), 'regune-results.zip'))}>{t('zip', { n: done.length })}</button>
        <button onClick={() => { queue.cancelAll(); setJobs([]) }}>{t('clear')}</button>
      </div>}

      <ul className="jobs">{jobs.map(j => <li key={j.id}>
        <div className="row"><b>{j.file.name}</b><span className="meta">{fmtBytes(j.file.size)}</span>
          <span className={'st ' + j.status} role="status">{j.status === 'error' ? j.error ?? t('error') : t(j.status)}</span>
          {(j.status === 'queued' || j.status === 'running') && <button onClick={() => cancel(j.id)}>{t('cancel')}</button>}
          {j.res && <><button onClick={() => setOpen(open === j.id ? null : j.id)} aria-expanded={open === j.id}>{t('cmp')}</button>
            <button onClick={() => download(j.res!.blob, j.res!.name)}>{t('dl')}</button></>}
          <button aria-label={t('rm', { f: j.file.name })} onClick={() => remove(j.id)}>✕</button></div>
        {open === j.id && j.res && <Compare file={j.file} kind={j.kind} res={j.res} />}
      </li>)}</ul>

      </>}
      <section className="about"><h2>{t('ab_h')}</h2>
        <ul><li>{t('ab1')}</li>
          <li>{t('ab2', { n: LIMITS.maxFiles, s: fmtBytes(LIMITS.maxFileBytes), t: fmtBytes(LIMITS.maxTotalBytes), p: LIMITS.maxPixels / 1e6 })}</li>
          <li>{t('ab3')}</li><li>{t('ab4')}</li><li>{t('ab5')}</li>
          <li><a href="https://github.com/robbstark2077/regune-conv" rel="noopener noreferrer">{t('src')}</a></li></ul></section>
    </main></>)
}
