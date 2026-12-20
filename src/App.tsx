import { useMemo, useRef, useState, useEffect, KeyboardEvent } from 'react'
import { LIMITS, fmtBytes, friendlyError, IS_LOW_MEM } from './limits'
import { TaskQueue } from './queue'
import { TARGETS, kindOf, convert, mergePdfs } from './engines'
import type { Kind, Opts, Result } from './engines/types'
import { avifSupported } from './engines/image'
import { makeZip, download } from './zip'
import { Compare } from './Compare'

type Job = { id: string; file: File; kind: Kind; status: 'idle' | 'queued' | 'running' | 'done' | 'error'; res?: Result; error?: string }
const DEF: Opts = { target: { image: 'webp', data: 'json', text: 'html', pdf: 'pdf' }, quality: 82, maxSide: 0, rotate: 0,
  crop: { l: 0, t: 0, r: 0, b: 0 }, dropEmpty: true, cleanText: true, pdfRotate: 0, pdfDelete: '' }
let seq = 0

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [o, setO] = useState<Opts>(DEF)
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [avif, setAvif] = useState(true)
  const [theme, setTheme] = useState<string>(() => localStorage.getItem('theme') ?? 'auto')
  const queue = useMemo(() => new TaskQueue(LIMITS.concurrency), [])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { avifSupported().then(setAvif) }, [])
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('theme', theme) }, [theme])
  const patch = (id: string, p: Partial<Job>) => setJobs(js => js.map(j => (j.id === id ? { ...j, ...p } : j)))
  const kinds = new Set(jobs.map(j => j.kind))

  function add(list: FileList | File[]) {
    const errs: string[] = []; const next: Job[] = []
    let count = jobs.length, total = jobs.reduce((a, j) => a + j.file.size, 0)
    for (const f of Array.from(list)) {
      const kind = kindOf(f)
      if (!kind) errs.push(`${f.name}: формат не поддерживается`)
      else if (f.size > LIMITS.maxFileBytes) errs.push(`${f.name}: больше ${fmtBytes(LIMITS.maxFileBytes)}`)
      else if (count >= LIMITS.maxFiles) errs.push(`${f.name}: достигнут лимит ${LIMITS.maxFiles} файлов`)
      else if (total + f.size > LIMITS.maxTotalBytes) errs.push(`${f.name}: превышен общий лимит ${fmtBytes(LIMITS.maxTotalBytes)}`)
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
  const cancel = (id: string) => { queue.cancel(id); patch(id, { status: 'error', error: 'Отменено' }) }
  const remove = (id: string) => { queue.cancel(id); setJobs(js => js.filter(j => j.id !== id)) }
  const done = jobs.filter(j => j.res)
  const guard = async (fn: () => Promise<void>) => { try { await fn() } catch (e) { setMsg(friendlyError(e)) } }
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click() } }
  const num = (v: string) => Math.max(0, Math.min(90, Number(v) || 0))

  return (<>
    <header className="top">
      <h1>regune<span>.org</span></h1><p>Конвертер и редактор файлов. Всё считается в вашем браузере.</p>
      <label className="theme">Тема <select value={theme} onChange={e => setTheme(e.target.value)}>
        <option value="auto">Авто</option><option value="light">Светлая</option><option value="dark">Тёмная</option></select></label>
    </header>
    <main>
      <div className="drop" role="button" tabIndex={0} aria-label="Выбрать файлы или перетащить сюда" onKeyDown={onKey}
        onClick={() => input.current?.click()} onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); add(e.dataTransfer.files) }}>
        <strong>Перетащите файлы сюда</strong> или нажмите, чтобы выбрать
        <small>PNG, JPG, WebP, AVIF · CSV, TSV, JSON · MD, HTML, TXT · PDF. До {LIMITS.maxFiles} файлов, {fmtBytes(LIMITS.maxFileBytes)} каждый.</small>
        <input ref={input} type="file" multiple hidden onChange={e => { if (e.target.files) add(e.target.files); e.target.value = '' }} />
      </div>
      {msg && <pre className="err" role="alert">{msg}</pre>}

      {jobs.length > 0 && <section className="opts" aria-label="Настройки">
        {[...kinds].map(k => <fieldset key={k}><legend>{{ image: 'Изображения', data: 'Таблицы и данные', text: 'Текст и разметка', pdf: 'PDF' }[k]}</legend>
          {k !== 'pdf' && <label>В формат <select value={o.target[k]} onChange={e => setO({ ...o, target: { ...o.target, [k]: e.target.value } })}>
            {TARGETS[k].filter(t => avif || t !== 'avif').map(t => <option key={t}>{t}</option>)}</select></label>}
          {k === 'image' && <>
            <label>Качество {o.quality}<input type="range" min={30} max={100} value={o.quality} onChange={e => setO({ ...o, quality: +e.target.value })} /></label>
            <label>Макс. сторона, px (0 — без ресайза)<input type="number" min={0} value={o.maxSide} onChange={e => setO({ ...o, maxSide: Math.max(0, +e.target.value || 0) })} /></label>
            <label>Поворот <select value={o.rotate} onChange={e => setO({ ...o, rotate: +e.target.value as Opts['rotate'] })}>{[0, 90, 180, 270].map(d => <option key={d} value={d}>{d}°</option>)}</select></label>
            <div className="crop">Обрезка, % <br />{(['l', 't', 'r', 'b'] as const).map(s => <label key={s}>{{ l: 'слева', t: 'сверху', r: 'справа', b: 'снизу' }[s]}
              <input type="number" min={0} max={90} value={o.crop[s]} onChange={e => setO({ ...o, crop: { ...o.crop, [s]: num(e.target.value) } })} /></label>)}</div></>}
          {k === 'data' && <label className="chk"><input type="checkbox" checked={o.dropEmpty} onChange={e => setO({ ...o, dropEmpty: e.target.checked })} />Убрать пустые строки и колонки</label>}
          {k === 'text' && <label className="chk"><input type="checkbox" checked={o.cleanText} onChange={e => setO({ ...o, cleanText: e.target.checked })} />Нормализовать переносы, BOM и пробелы</label>}
          {k === 'pdf' && <>
            <label>Повернуть все страницы <select value={o.pdfRotate} onChange={e => setO({ ...o, pdfRotate: +e.target.value as Opts['pdfRotate'] })}>{[0, 90, 180, 270].map(d => <option key={d} value={d}>{d}°</option>)}</select></label>
            <label>Удалить страницы (например 2,4-6)<input value={o.pdfDelete} onChange={e => setO({ ...o, pdfDelete: e.target.value })} /></label></>}
        </fieldset>)}
        {!avif && kinds.has('image') && <p className="note">Этот браузер не сохраняет AVIF — пункт скрыт.</p>}
        {IS_LOW_MEM && <p className="note">Мобильный режим: лимиты ниже, файлы обрабатываются по одному.</p>}
      </section>}

      {jobs.length > 0 && <div className="bar">
        <button className="primary" onClick={() => jobs.filter(j => j.status !== 'running' && j.status !== 'queued').forEach(run)}>Конвертировать</button>
        {jobs.filter(j => j.kind === 'pdf').length > 1 && <button onClick={() => guard(async () => {
          const r = await mergePdfs(jobs.filter(j => j.kind === 'pdf').map(j => j.file), new AbortController().signal); download(r.blob, r.name) })}>Склеить PDF</button>}
        <button disabled={!done.length} onClick={() => guard(async () => download(await makeZip(done.map(j => ({ name: j.res!.name, blob: j.res!.blob }))), 'regune-results.zip'))}>Скачать всё в ZIP ({done.length})</button>
        <button onClick={() => { queue.cancelAll(); setJobs([]) }}>Очистить</button>
      </div>}

      <ul className="jobs">{jobs.map(j => <li key={j.id}>
        <div className="row"><b>{j.file.name}</b><span className="meta">{fmtBytes(j.file.size)}</span>
          <span className={'st ' + j.status} role="status">{{ idle: 'Готов', queued: 'В очереди', running: 'Идёт…', done: 'Готово', error: j.error ?? 'Ошибка' }[j.status]}</span>
          {(j.status === 'queued' || j.status === 'running') && <button onClick={() => cancel(j.id)}>Отмена</button>}
          {j.res && <><button onClick={() => setOpen(open === j.id ? null : j.id)} aria-expanded={open === j.id}>До / после</button>
            <button onClick={() => download(j.res!.blob, j.res!.name)}>Скачать</button></>}
          <button aria-label={`Убрать ${j.file.name}`} onClick={() => remove(j.id)}>✕</button></div>
        {open === j.id && j.res && <Compare file={j.file} kind={j.kind} res={j.res} />}
      </li>)}</ul>

      <section className="about"><h2>Ограничения и стек</h2>
        <ul>
          <li>Файлы не загружаются на сервер: обработка идёт в вашей вкладке. На сайте нет аналитики, трекеров и рекламы.</li>
          <li>Лимиты защищают память вкладки: до {LIMITS.maxFiles} файлов, {fmtBytes(LIMITS.maxFileBytes)} на файл, {fmtBytes(LIMITS.maxTotalBytes)} суммарно, изображения до {LIMITS.maxPixels / 1e6} МП.</li>
          <li>DOCX и видео не поддерживаются: им нужны тяжёлые движки (LibreOffice, ffmpeg.wasm — десятки МБ и гигабайты RAM), что ненадёжно на телефонах и бесплатном статическом хостинге.</li>
          <li>AVIF зависит от браузера. PDF: только склейка, поворот и удаление страниц; зашифрованные файлы не открываются.</li>
          <li>Стек: Vite, React, TypeScript, Canvas API, PapaParse, marked, Turndown, DOMPurify, pdf-lib, fflate. Библиотеки грузятся по требованию.</li>
          <li><a href="https://github.com/regune/regune.org" rel="noopener">Исходный код</a> (замените ссылку на свой репозиторий).</li>
        </ul></section>
    </main></>)
}
