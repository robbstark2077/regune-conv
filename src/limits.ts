import { t } from './i18n'
const mem = (navigator as any).deviceMemory as number | undefined
export const IS_LOW_MEM = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (mem !== undefined && mem <= 4)
const MB = 1024 * 1024
export const LIMITS = {
  maxFiles: IS_LOW_MEM ? 15 : 40,
  maxFileBytes: (IS_LOW_MEM ? 40 : 120) * MB,
  maxTotalBytes: (IS_LOW_MEM ? 120 : 400) * MB,
  maxPixels: (IS_LOW_MEM ? 16 : 64) * 1e6,
  maxZipBytes: (IS_LOW_MEM ? 150 : 500) * MB,
  concurrency: IS_LOW_MEM ? 1 : 2,
}
export const fmtBytes = (n: number) =>
  n < 1024 ? `${n} ${t('b')}` : n < MB ? `${(n / 1024).toFixed(1)} ${t('kb')}` : `${(n / MB).toFixed(2)} ${t('mb')}`
export function friendlyError(e: unknown): string {
  const err = e as Error
  if (err?.name === 'AbortError') return t('abort')
  if (err instanceof RangeError || /memory|allocation|too large|quota/i.test(err?.message ?? '')) return t('oom')
  return err?.message || t('unk')
}
export const store = {
  get: (k: string) => { try { return localStorage.getItem('regune.' + k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem('regune.' + k, v) } catch { /* private mode */ } },
}
