import { LIMITS, fmtBytes } from '../limits'
import { Opts, Result, Signal, baseName, checkAbort } from './types'

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif' }

export async function convertImage(file: File, o: Opts, s: Signal): Promise<Result> {
  const target = o.target.image, mime = MIME[target]
  const bmp = await createImageBitmap(file)
  try {
    const px = bmp.width * bmp.height
    if (px > LIMITS.maxPixels)
      throw new Error(`Слишком большое изображение: ${(px / 1e6).toFixed(1)} МП (лимит ${LIMITS.maxPixels / 1e6} МП на этом устройстве).`)
    checkAbort(s)
    const { l, t, r, b } = o.crop
    const sx = Math.round(bmp.width * l / 100), sy = Math.round(bmp.height * t / 100)
    const sw = Math.max(1, Math.round(bmp.width * (100 - l - r) / 100)), sh = Math.max(1, Math.round(bmp.height * (100 - t - b) / 100))
    const k = o.maxSide ? Math.min(1, o.maxSide / Math.max(sw, sh)) : 1
    const dw = Math.max(1, Math.round(sw * k)), dh = Math.max(1, Math.round(sh * k))
    const swap = o.rotate === 90 || o.rotate === 270
    const cv = new OffscreenCanvas(swap ? dh : dw, swap ? dw : dh)
    const ctx = cv.getContext('2d')!
    if (mime === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height) }
    ctx.translate(cv.width / 2, cv.height / 2)
    ctx.rotate((o.rotate * Math.PI) / 180)
    ctx.drawImage(bmp, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh)
    const blob = await cv.convertToBlob({ type: mime, quality: o.quality / 100 })
    checkAbort(s)
    if (blob.type !== mime) throw new Error(`Этот браузер не умеет сохранять в ${target.toUpperCase()}. Выберите WebP, JPG или PNG.`)
    return {
      blob, name: `${baseName(file.name)}.${target}`,
      beforeMeta: `${bmp.width}×${bmp.height}`, afterMeta: `${cv.width}×${cv.height}`,
    }
  } finally { bmp.close() }
}
export const avifSupported = async () => {
  try { return (await new OffscreenCanvas(1, 1).convertToBlob({ type: 'image/avif' })).type === 'image/avif' } catch { return false }
}
void fmtBytes
