import { Opts, Result, Signal, baseName, checkAbort, ext } from './types'

/** UTF-8, а если байты невалидны — windows-1251 (частый случай для старых файлов). */
async function decode(file: File): Promise<{ text: string; enc: string }> {
  const buf = await file.arrayBuffer()
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), enc: 'UTF-8' } }
  catch { return { text: new TextDecoder('windows-1251').decode(buf), enc: 'windows-1251→UTF-8' } }
}
export const clean = (t: string) =>
  t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim() + '\n'

export async function convertText(file: File, o: Opts, s: Signal): Promise<Result> {
  const { text, enc } = await decode(file)
  checkAbort(s)
  const from = ext(file.name), to = o.target.text
  let out = text
  if (/^(md|markdown|txt)$/.test(from) && to === 'html') {
    const [{ marked }, DOMPurify] = await Promise.all([import('marked'), import('dompurify').then(m => m.default)])
    out = DOMPurify.sanitize(await marked.parse(text))
  } else if (/^html?$/.test(from) && to === 'md') {
    const T = (await import('turndown')).default
    const clean = (await import('dompurify')).default.sanitize(text)
    out = new T({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(clean)
  } else if (/^html?$/.test(from) && to === 'txt') {
    out = new DOMParser().parseFromString(text, 'text/html').body.textContent ?? ''
  }
  if (o.cleanText) out = clean(out)
  checkAbort(s)
  const lines = (t: string) => `${t.split('\n').length} строк`
  return {
    blob: new Blob([out], { type: 'text/plain;charset=utf-8' }), name: `${baseName(file.name)}.${to}`,
    beforeMeta: `${lines(text)}, ${enc}`, afterMeta: `${lines(out)}, UTF-8`,
    text: out.slice(0, 3000), beforeText: text.slice(0, 3000),
  }
}
