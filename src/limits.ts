const mem = (navigator as any).deviceMemory as number | undefined
export const IS_LOW_MEM = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (mem !== undefined && mem <= 4)
const MB = 1024 * 1024
export const LIMITS = {
  maxFiles: IS_LOW_MEM ? 15 : 40,
  maxFileBytes: (IS_LOW_MEM ? 40 : 120) * MB,
  maxTotalBytes: (IS_LOW_MEM ? 120 : 400) * MB,
  maxPixels: (IS_LOW_MEM ? 16 : 64) * 1e6, // iOS Safari режет canvas примерно на 16 МП
  maxZipBytes: (IS_LOW_MEM ? 150 : 500) * MB,
  concurrency: IS_LOW_MEM ? 1 : 2,
}
export const fmtBytes = (n: number) =>
  n < 1024 ? `${n} Б` : n < MB ? `${(n / 1024).toFixed(1)} КБ` : `${(n / MB).toFixed(2)} МБ`

export function friendlyError(e: unknown): string {
  const err = e as Error
  if (err?.name === 'AbortError') return 'Отменено'
  if (err instanceof RangeError || /memory|allocation|too large|quota/i.test(err?.message ?? ''))
    return 'Не хватило памяти вкладки. Закройте другие вкладки, уменьшите размер/разрешение или обработайте файлы по одному.'
  return err?.message || 'Неизвестная ошибка'
}
