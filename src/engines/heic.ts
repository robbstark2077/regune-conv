import { LIMITS } from '../limits'
import { t } from '../i18n'
import { ext } from './types'

export const isHeic = (f: File) => /^(heic|heif|heics|heifs|hif)$/.test(ext(f.name)) || /^image\/hei[cf]/i.test(f.type)

/**
 * HEIC/HEIF → ImageBitmap.
 * 1) Сначала родной декодер браузера (Safari, часть Chromium): быстро и без лишнего кода.
 * 2) Если не вышло — libheif (чистый JS, без WebAssembly, поэтому строгий CSP не нужно ослаблять).
 *    Библиотека грузится только для HEIC. libheif сам применяет поворот/отражение из файла.
 */
export async function decodeHeic(file: File): Promise<ImageBitmap> {
  try { return await createImageBitmap(file) } catch { /* нет родной поддержки */ }
  const mod: any = await import('libheif-js')
  const lib: any = mod.default ?? mod
  const bytes = new Uint8Array(await file.arrayBuffer())
  let imgs: any[]
  try { imgs = new lib.HeifDecoder().decode(bytes) } catch { throw new Error(t('e_heic')) }
  const im = imgs?.[0]
  if (!im) throw new Error(t('e_heic'))
  try {
    const w = im.get_width(), h = im.get_height()
    if (w * h > LIMITS.maxPixels) throw new Error(t('px', { m: ((w * h) / 1e6).toFixed(1), l: LIMITS.maxPixels / 1e6 }))
    const px = new ImageData(w, h)
    await new Promise<void>((ok, bad) => im.display(px, (r: unknown) => (r ? ok() : bad(new Error(t('e_heic'))))))
    return await createImageBitmap(px)
  } finally { imgs.forEach(i => { try { i.free?.() } catch { /* уже освобождено */ } }) }
}
