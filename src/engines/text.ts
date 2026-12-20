import { t } from '../i18n'
import { Opts, Result, Signal, baseName, checkAbort, ext } from './types'

async function decode(file: File) { // UTF-8, иначе windows-1251
  const buf = await file.arrayBuffer()
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), enc: 'UTF-8' } }
  catch { return { text: new TextDecoder('windows-1251').decode(buf), enc: 'windows-1251→UTF-8' } }
}
export const clean = (x: string) => x.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim() + '\n'

export async function convertText(file: File, o: Opts, s: Signal): Promise<Result> {
  const { text, enc } = await decode(file)
  checkAbort(s)
  const from = ext(file.name), to = o.target.text
  let out = text
  const purify = async () => (await import('dompurify')).default
  if (/^(md|markdown|txt)$/.test(from) && (to === 'html' || to === 'txt')) {
    const { marked } = await import('marked')
    const html = (await purify()).sanitize(await marked.parse(text))
    out = to === 'html' ? html : new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
  } else if (/^html?$/.test(from) && to === 'md') {
    const T = (await import('turndown')).default
    out = new T({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown((await purify()).sanitize(text))
  } else if (/^html?$/.test(from) && to === 'txt') {
    out = new DOMParser().parseFromString(text, 'text/html').body.textContent ?? ''
  }
  if (o.cleanText) out = clean(out)
  checkAbort(s)
  const ln = (x: string) => t('lines', { n: x.split('\n').length })
  return { blob: new Blob([out], { type: 'text/plain;charset=utf-8' }), name: `${baseName(file.name)}.${to}`,
    beforeMeta: `${ln(text)}, ${enc}`, afterMeta: `${ln(out)}, UTF-8`, text: out.slice(0, 3000), beforeText: text.slice(0, 3000) }
}
