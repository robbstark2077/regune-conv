import { LIMITS } from '../limits'
import { t } from '../i18n'
import { injectMeta } from './meta'
import { isHeic, decodeHeic } from './heic'
import { Opts, Result, Signal, baseName, checkAbort } from './types'

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', pdf: 'image/jpeg' }

async function load(file: File) {
  if (/svg/i.test(file.type) || /\.svg$/i.test(file.name)) { // SVG как <img>: скрипты и внешние ресурсы не выполняются
    const u = URL.createObjectURL(file), img = new Image(); img.src = u
    try { await img.decode() } catch (e) { URL.revokeObjectURL(u); throw e }
    return { src: img as CanvasImageSource, w: img.naturalWidth || 1024, h: img.naturalHeight || 1024, close: () => URL.revokeObjectURL(u) }
  }
  const b = isHeic(file) ? await decodeHeic(file) : await createImageBitmap(file)
  return { src: b as CanvasImageSource, w: b.width, h: b.height, close: () => b.close() }
}
export async function convertImage(file: File, o: Opts, s: Signal): Promise<Result> {
  const target = o.target.image, mime = MIME[target]
  const im = await load(file)
  try {
    const px = im.w * im.h
    if (px > LIMITS.maxPixels) throw new Error(t('px', { m: (px / 1e6).toFixed(1), l: LIMITS.maxPixels / 1e6 }))
    checkAbort(s)
    const { l, t: tp, r, b } = o.crop
    const sx = Math.round(im.w * l / 100), sy = Math.round(im.h * tp / 100)
    const sw = Math.max(1, Math.round(im.w * (100 - l - r) / 100)), sh = Math.max(1, Math.round(im.h * (100 - tp - b) / 100))
    const k = o.maxSide ? Math.min(1, o.maxSide / Math.max(sw, sh)) : 1
    const dw = Math.max(1, Math.round(sw * k)), dh = Math.max(1, Math.round(sh * k))
    const swap = o.rotate === 90 || o.rotate === 270
    const cv = new OffscreenCanvas(swap ? dh : dw, swap ? dw : dh)
    const ctx = cv.getContext('2d')!
    if (mime === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height) }
    ctx.translate(cv.width / 2, cv.height / 2)
    ctx.rotate((o.rotate * Math.PI) / 180)
    ctx.drawImage(im.src, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh)
    let blob = await cv.convertToBlob({ type: mime, quality: o.quality / 100 })
    checkAbort(s)
    if (blob.type !== mime) throw new Error(t('nofmt', { f: target.toUpperCase() }))
    if (target === 'pdf') {
      const { PDFDocument } = await import('pdf-lib')
      const d = await PDFDocument.create()
      const pic = await d.embedJpg(new Uint8Array(await blob.arrayBuffer()))
      const p = d.addPage([cv.width * 0.75, cv.height * 0.75])
      p.drawImage(pic, { x: 0, y: 0, width: p.getWidth(), height: p.getHeight() })
      blob = new Blob([(await d.save()) as BlobPart], { type: 'application/pdf' })
    }
    if (target === 'jpg' && o.meta === 'keep') blob = await injectMeta(file, blob, o)
    return { blob, name: `${baseName(file.name)}.${target}`, beforeMeta: `${im.w}×${im.h}`, afterMeta: `${cv.width}×${cv.height}` }
  } finally { im.close() }
}
export const avifSupported = async () => {
  try { return (await new OffscreenCanvas(1, 1).convertToBlob({ type: 'image/avif' })).type === 'image/avif' } catch { return false }
}
