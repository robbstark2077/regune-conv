import { useEffect, useRef, useState, SelectHTMLAttributes, ReactNode } from 'react'
import { t } from './i18n'

/** Знак сайта: «R» со штрихом-стрелкой. Цвета берутся из темы. */
export const Logo = ({ size = 28 }: { size?: number }) => (
  <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="currentColor" />
    <path d="M10.5 24V8.5h6.6a4.9 4.9 0 010 9.8h-6.6M17.4 18.3L22 24" stroke="var(--acc-ink)" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const I = (d: string) => <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
export const Icon = {
  upload: I('M12 15V4m0 0L8 8m4-4l4 4M4 15v3.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V15'),
  close: I('M6 6l12 12M18 6L6 18'),
  sun: <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>,
  moon: I('M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z'),
  auto: <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 010 16z" fill="currentColor" stroke="none" /></svg>,
  pin: I('M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1113 0c0 5.4-6.5 11-6.5 11zM12 12.3a2.3 2.3 0 100-4.6 2.3 2.3 0 000 4.6z'),
}

/** Select с собственной стрелкой (data:-картинки запрещены CSP, поэтому стрелка рисуется бордерами). */
export const Sel = (p: SelectHTMLAttributes<HTMLSelectElement>) => <span className="sel"><select {...p} /></span>

export function Seg<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; label: string; items: { v: T; text: ReactNode; title: string }[] }) {
  return <div className="seg" role="group" aria-label={label}>
    {items.map(i => <button key={i.v} type="button" aria-pressed={value === i.v} title={i.title} aria-label={i.title} onClick={() => onChange(i.v)}>{i.text}</button>)}
  </div>
}

/** Файлы можно бросить в любое место окна, а не только в рамку. */
export function useDrop(onFiles: (f: FileList) => void, enabled = true) {
  const [over, setOver] = useState(false)
  const cb = useRef(onFiles); cb.current = onFiles
  useEffect(() => {
    if (!enabled) { setOver(false); return }
    let depth = 0
    const has = (e: DragEvent) => !!e.dataTransfer?.types?.includes('Files')
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setOver(true) } }
    const leave = (e: DragEvent) => { if (has(e)) { depth = Math.max(0, depth - 1); if (!depth) setOver(false) } }
    const hover = (e: DragEvent) => { if (has(e)) e.preventDefault() }
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth = 0; setOver(false); if (e.dataTransfer?.files.length) cb.current(e.dataTransfer.files) }
    window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave); window.addEventListener('dragover', hover); window.addEventListener('drop', drop)
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', hover); window.removeEventListener('drop', drop); setOver(false) }
  }, [enabled])
  return over
}

export type Group = { label: string; items: string[] }
export function DropZone({ onFiles, over, compact, groups, note }: { onFiles: (f: FileList) => void; over: boolean; compact?: boolean; groups: Group[]; note: string }) {
  const input = useRef<HTMLInputElement>(null)
  const pick = () => input.current?.click()
  return (
    <div className={'drop brackets' + (compact ? ' compact' : '') + (over ? ' over' : '')} role="button" tabIndex={0} aria-label={t('drop1')} onClick={pick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() } }}>
      <span className="drop-ico">{Icon.upload}</span>
      <div className="drop-txt"><strong>{t('drop1')}</strong><span>{t('drop2')}</span></div>
      {!compact && <>
        <div className="chips">{groups.map(g => <div key={g.label} className="chipgrp"><span className="chiplbl">{g.label}</span>{g.items.map(x => <span key={x} className="chip">{x}</span>)}</div>)}</div>
        <small>{note}</small></>}
      <input ref={input} type="file" multiple hidden onChange={e => { if (e.target.files) onFiles(e.target.files); e.target.value = '' }} />
    </div>)
}
export const Veil = ({ on }: { on: boolean }) => <div className={'veil' + (on ? ' on' : '')} aria-hidden="true"><div className="veil-box brackets"><span className="drop-ico">{Icon.upload}</span><strong>{t('veil')}</strong></div></div>
