import { t } from '../i18n'

/**
 * Редактор метаданных JPEG без перекодирования: меняются только служебные сегменты, пиксели остаются как есть.
 *
 * Как не сломать файл: исходный TIFF-блок EXIF НЕ пересобирается. Значения правятся на месте, а всё, что
 * выросло или появилось, дописывается в конец блока. Поэтому смещения внутри MakerNote (Canon, Nikon, Apple…)
 * остаются верными. XMP правится байт-в-байт с добиванием пробелами, длина сегмента не меняется.
 */

export type Edit = {
  author?: string | null       // undefined — не трогать, '' / null — удалить значение
  description?: string | null
  date?: string | null         // 'YYYY:MM:DD HH:MM:SS'
  noGps?: boolean              // убрать геолокацию (EXIF GPS IFD + exif:GPS* в XMP)
}
export type Info = { author: string; description: string; date: string; gps: boolean; lat?: number; lon?: number; hasExif: boolean }

const bad = () => new Error(t('m_unsup'))
const ascii = (b: Uint8Array, a: number, z: number) => { let s = ''; for (let i = a; i < z && i < b.length; i++) s += String.fromCharCode(b[i]); return s }
const TS = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]   // размер типа TIFF в байтах
const TAG = { desc: 0x010e, artist: 0x013b, dateMod: 0x0132, exif: 0x8769, gps: 0x8825, dateOrig: 0x9003, dateDig: 0x9004, xpAuthor: 0x9c9d, xpComment: 0x9c9c }

type Ent = { tag: number; type: number; count: number; val: Uint8Array } // val — сырые 4 байта поля значения/смещения

class Tiff {
  u8!: Uint8Array
  dv!: DataView
  constructor(u8: Uint8Array, public le: boolean) { this.use(u8) }
  static blank() { const u = new Uint8Array(14); u[0] = u[1] = 0x4d; const t = new Tiff(u, false); t.w16(2, 42); t.w32(4, 8); return t }
  private use(u: Uint8Array) { this.u8 = u; this.dv = new DataView(u.buffer, u.byteOffset, u.byteLength) }
  r16 = (o: number) => this.dv.getUint16(o, this.le)
  r32 = (o: number) => this.dv.getUint32(o, this.le)
  w16 = (o: number, v: number) => this.dv.setUint16(o, v, this.le)
  w32 = (o: number, v: number) => this.dv.setUint32(o, v, this.le)
  alloc(n: number) { // дописать n байт в конец (с выравниванием по 2)
    let at = this.u8.length; if (at & 1) at++
    const nb = new Uint8Array(at + n); nb.set(this.u8); this.use(nb); return at
  }
  zero(a: number, n: number) { if (a >= 0 && n > 0) this.u8.fill(0, a, Math.min(this.u8.length, a + n)) }
  size = (e: Ent) => (TS[e.type] ?? 1) * e.count
  ptr = (e: Ent) => new DataView(e.val.buffer, e.val.byteOffset, 4).getUint32(0, this.le)
  setPtr(e: Ent, v: number) { e.val = new Uint8Array(4); new DataView(e.val.buffer).setUint32(0, v, this.le) }
  ifd(o: number): { ents: Ent[]; n: number } {
    if (o < 8 || o + 2 > this.u8.length) throw bad()
    const n = this.r16(o)
    if (o + 2 + n * 12 + 4 > this.u8.length) throw bad()
    const ents: Ent[] = []
    for (let k = 0; k < n; k++) { const p = o + 2 + k * 12; ents.push({ tag: this.r16(p), type: this.r16(p + 2), count: this.r32(p + 4), val: this.u8.slice(p + 8, p + 12) }) }
    return { ents, n }
  }
  bytes(e: Ent) { const s = this.size(e); if (s <= 4) return e.val.slice(0, s); const o = this.ptr(e); return this.u8.slice(o, o + s) }
  free(e: Ent) { const s = this.size(e); if (s > 4) this.zero(this.ptr(e), s) }
  /** Записать IFD: на старом месте, если влезает, иначе в конец блока (значения не двигаются). o < 0 — новый IFD. */
  put(o: number, oldN: number, ents: Ent[]): number {
    ents.sort((a, b) => a.tag - b.tag)
    const next = o >= 0 ? this.r32(o + 2 + oldN * 12) : 0
    let at = o
    if (o >= 0) this.zero(o, 2 + oldN * 12 + 4)
    if (o < 0 || ents.length > oldN) at = this.alloc(2 + ents.length * 12 + 4)
    this.w16(at, ents.length)
    ents.forEach((e, k) => { const p = at + 2 + k * 12; this.w16(p, e.tag); this.w16(p + 2, e.type); this.w32(p + 4, e.count); this.u8.set(e.val, p + 8) })
    this.w32(at + 2 + ents.length * 12, next)
    return at
  }
  /** Поставить значение поля: на старое место, если влезает, иначе в конец блока. */
  setVal(e: Ent, type: number, count: number, data: Uint8Array) {
    const old = this.size(e), oldAt = old > 4 ? this.ptr(e) : -1
    e.type = type; e.count = count
    if (oldAt >= 0) this.zero(oldAt, old)
    if (data.length <= 4) { e.val = new Uint8Array(4); e.val.set(data); return }
    const at = oldAt >= 0 && old >= data.length ? oldAt : this.alloc(data.length)
    this.u8.set(data, at); this.setPtr(e, at)
  }
}

// ── кодирование значений ────────────────────────────────────────────────────────
/** EXIF ASCII формально 7-bit, но кириллицу все современные программы читают как UTF-8. */
const enc = (s: string) => { const b = new TextEncoder().encode(s); const o = new Uint8Array(b.length + 1); o.set(b); return o }
const utf16 = (s: string) => { const o = new Uint8Array(s.length * 2 + 2); for (let i = 0; i < s.length; i++) { o[i * 2] = s.charCodeAt(i) & 255; o[i * 2 + 1] = s.charCodeAt(i) >> 8 } return o }
const dec = (b: Uint8Array) => {
  const z = b.indexOf(0), s = z >= 0 ? b.subarray(0, z) : b
  try { return new TextDecoder('utf-8', { fatal: true }).decode(s).trim() } catch { try { return new TextDecoder('windows-1251').decode(s).trim() } catch { return '' } }
}

function upsert(t: Tiff, ents: Ent[], tag: number, type: number, count: number, data: Uint8Array) {
  let e = ents.find(x => x.tag === tag)
  if (!e) { e = { tag, type, count: 0, val: new Uint8Array(4) }; ents.push(e) } // count 0: старого значения нет, освобождать нечего
  t.setVal(e, type, count, data)
}
function remove(t: Tiff, ents: Ent[], tag: number) {
  const k = ents.findIndex(x => x.tag === tag); if (k < 0) return
  t.free(ents[k]); ents.splice(k, 1)
}
function text(t: Tiff, ents: Ent[], tag: number, v: string | null | undefined) {
  if (v === undefined) return
  if (!v) return remove(t, ents, tag)
  const d = enc(v); upsert(t, ents, tag, 2, d.length, d)
}

function editTiff(t: Tiff, e: Edit) {
  const h0 = t.r32(4), { ents: i0, n: n0 } = t.ifd(h0)
  text(t, i0, TAG.artist, e.author)
  text(t, i0, TAG.desc, e.description)
  // Windows Explorer читает автора/комментарий из XP-полей (UTF-16), иначе кириллица там превращается в «кракозябры»
  if (e.author !== undefined) { if (e.author) { const d = utf16(e.author); upsert(t, i0, TAG.xpAuthor, 1, d.length, d) } else remove(t, i0, TAG.xpAuthor) }
  if (e.description !== undefined) { if (e.description) { const d = utf16(e.description); upsert(t, i0, TAG.xpComment, 1, d.length, d) } else remove(t, i0, TAG.xpComment) }

  if (e.date !== undefined) {
    let p = i0.find(x => x.tag === TAG.exif), sub: Ent[] = [], sn = 0, so = -1
    if (p) { so = t.ptr(p); ({ ents: sub, n: sn } = t.ifd(so)) }
    if (e.date) {
      const d = enc(e.date)
      upsert(t, sub, TAG.dateOrig, 2, d.length, d); upsert(t, sub, TAG.dateDig, 2, d.length, d); upsert(t, i0, TAG.dateMod, 2, d.length, d)
      const no = t.put(so, sn, sub)
      if (!p) { p = { tag: TAG.exif, type: 4, count: 1, val: new Uint8Array(4) }; i0.push(p) }
      t.setPtr(p, no)
    } else {
      remove(t, sub, TAG.dateOrig); remove(t, sub, TAG.dateDig); remove(t, i0, TAG.dateMod)
      if (p) t.setPtr(p, t.put(so, sn, sub))
    }
  }

  if (e.noGps) {
    const g = i0.find(x => x.tag === TAG.gps)
    if (g) {
      try { const go = t.ptr(g), { ents, n } = t.ifd(go); ents.forEach(x => t.free(x)); t.zero(go, 2 + n * 12 + 4) } catch { /* битый GPS IFD — всё равно убираем указатель */ }
      i0.splice(i0.indexOf(g), 1)
    }
  }
  t.w32(4, t.put(h0, n0, i0))
}

// ── контейнер JPEG ─────────────────────────────────────────────────────────────
type Seg = { m: number; start: number; end: number }
function scan(b: Uint8Array): { segs: Seg[]; sos: number } {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw bad()
  const segs: Seg[] = []
  for (let i = 2; i + 4 <= b.length;) {
    if (b[i] !== 0xff) throw bad()
    const m = b[i + 1]
    if (m === 0xff) { i++; continue }
    if (m === 0xda) return { segs, sos: i }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue }
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3])
    if (end > b.length) throw bad()
    segs.push({ m, start: i, end }); i = end
  }
  throw bad()
}
const XMP = 'http://ns.adobe.com/xap/1.0/\0', XMPX = 'http://ns.adobe.com/xmp/extension/\0'
const isExif = (b: Uint8Array, s: Seg) => s.m === 0xe1 && ascii(b, s.start + 4, s.start + 10) === 'Exif\0\0'
const isXmp = (b: Uint8Array, s: Seg) => s.m === 0xe1 && ascii(b, s.start + 4, s.start + 4 + XMP.length) === XMP
const isXmpX = (b: Uint8Array, s: Seg) => s.m === 0xe1 && ascii(b, s.start + 4, s.start + 4 + XMPX.length) === XMPX
const isMpf = (b: Uint8Array, s: Seg) => s.m === 0xe2 && ascii(b, s.start + 4, s.start + 8) === 'MPF\0'
const openTiff = (b: Uint8Array, s: Seg) => {
  const raw = b.slice(s.start + 10, s.end), le = raw[0] === 0x49
  if (!((raw[0] === 0x49 && raw[1] === 0x49) || (raw[0] === 0x4d && raw[1] === 0x4d))) throw bad()
  return new Tiff(raw, le)
}

/** XMP — это XML; правим как «байтовую строку», чтобы длина осталась ровно прежней (вырезанное заменяется пробелами). */
function patchXmp(seg: Uint8Array, e: Edit): Uint8Array {
  const names: string[] = []
  if (e.noGps) names.push('exif:GPS\\w+')
  if (e.author !== undefined) names.push('dc:creator', 'tiff:Artist')
  if (e.description !== undefined) names.push('dc:description', 'tiff:ImageDescription')
  if (e.date !== undefined) names.push('exif:DateTimeOriginal', 'exif:DateTimeDigitized', 'xmp:CreateDate', 'xmp:ModifyDate', 'photoshop:DateCreated', 'tiff:DateTime')
  if (!names.length) return seg
  let s = ''; for (let i = 0; i < seg.length; i++) s += String.fromCharCode(seg[i])
  const blank = (m: string) => ' '.repeat(m.length)
  for (const n of names) {
    s = s.replace(new RegExp(`<(${n})(?:\\s[^>]*)?(?:/>|>[\\s\\S]*?</\\1>)`, 'g'), blank)
    s = s.replace(new RegExp(`\\s(?:${n})\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'g'), blank)
  }
  const out = new Uint8Array(seg.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

/** MPF (iPhone/Pixel/Samsung): в первой записи лежит размер основного снимка — он изменился вместе с EXIF. */
function patchMpf(seg: Uint8Array, delta: number): Uint8Array {
  const o = seg.slice()
  try {
    const le = o[8] === 0x49, dv = new DataView(o.buffer), g16 = (a: number) => dv.getUint16(a, le), g32 = (a: number) => dv.getUint32(a, le)
    const i0 = 8 + g32(12), n = g16(i0)
    for (let k = 0; k < n; k++) {
      const e = i0 + 2 + k * 12
      if (g16(e) === 0xb002) { const a = 8 + g32(e + 8) + 4; dv.setUint32(a, g32(a) + delta, le) }
    }
  } catch { /* нестандартный MPF — оставляем как есть */ }
  return o
}

export function editJpeg(b: Uint8Array, e: Edit): Uint8Array {
  const { segs, sos } = scan(b)
  const ex = segs.find(s => isExif(b, s))
  const tiff = ex ? openTiff(b, ex) : Tiff.blank()
  editTiff(tiff, e)
  const tb = tiff.u8
  if (tb.length > 65527) throw new Error(t('m_big'))
  const app1 = new Uint8Array(10 + tb.length)
  app1.set([0xff, 0xe1, (tb.length + 8) >> 8, (tb.length + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]); app1.set(tb, 10)

  const parts: Uint8Array[] = [b.subarray(0, 2)]
  let placed = !!ex || tiff.r16(tiff.r32(4)) === 0 // нет EXIF и записывать нечего — пустой блок не добавляем
  const put = () => { parts.push(app1); placed = true }
  segs.forEach((s, k) => {
    if (s === ex) return put()
    if (isXmp(b, s)) parts.push(patchXmp(b.subarray(s.start, s.end), e))
    else if (isXmpX(b, s) && e.noGps && /GPS/.test(ascii(b, s.start, s.end))) { /* расширенный XMP с GPS — выбрасываем целиком */ }
    else parts.push(b.subarray(s.start, s.end))
    if (!placed && k === 0 && s.m === 0xe0) put() // новый EXIF — после JFIF
  })
  if (!placed) parts.splice(1, 0, app1)

  const head = parts.reduce((a, p) => a + p.length, 0), delta = head - sos
  if (delta) segs.forEach((s, k) => { if (isMpf(b, s)) { const i = parts.findIndex(p => p.buffer === b.buffer && p.byteOffset === s.start + b.byteOffset); if (i >= 0) parts[i] = patchMpf(parts[i], delta) } })
  parts.push(b.subarray(sos))
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

// ── чтение для формы редактирования ───────────────────────────────────────────
const coord = (t: Tiff, ents: Ent[], ref: number, val: number) => {
  const r = ents.find(x => x.tag === ref), v = ents.find(x => x.tag === val)
  if (!r || !v || v.count < 3) return undefined
  const o = t.ptr(v), p = (i: number) => { const d = t.r32(o + i * 8 + 4); return d ? t.r32(o + i * 8) / d : 0 }
  const x = p(0) + p(1) / 60 + p(2) / 3600, sign = /^[SW]/i.test(String.fromCharCode(r.val[0])) ? -1 : 1
  return Number.isFinite(x) ? sign * x : undefined
}
const toLocal = (s: string) => { const m = /^(\d{4}):(\d\d):(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(s); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : '' }

export function readInfo(b: Uint8Array): Info {
  const { segs } = scan(b)
  const info: Info = { author: '', description: '', date: '', gps: false, hasExif: false }
  const ex = segs.find(s => isExif(b, s))
  if (ex) {
    try {
      const t = openTiff(b, ex), { ents: i0 } = t.ifd(t.r32(4)); info.hasExif = true
      const get = (ents: Ent[], tag: number) => { const e = ents.find(x => x.tag === tag); return e ? dec(t.bytes(e)) : '' }
      info.author = get(i0, TAG.artist); info.description = get(i0, TAG.desc)
      const p = i0.find(x => x.tag === TAG.exif)
      const sub = p ? t.ifd(t.ptr(p)).ents : []
      info.date = toLocal(get(sub, TAG.dateOrig) || get(sub, TAG.dateDig) || get(i0, TAG.dateMod))
      const g = i0.find(x => x.tag === TAG.gps)
      if (g) {
        const ge = t.ifd(t.ptr(g)).ents
        if (ge.length) {
          info.gps = true
          const lat = coord(t, ge, 1, 2), lon = coord(t, ge, 3, 4)
          if (lat !== undefined && lon !== undefined && (lat || lon)) { info.lat = lat; info.lon = lon }
        }
      }
    } catch { /* битый EXIF — показываем пустую форму */ }
  }
  if (!info.gps && segs.some(s => (isXmp(b, s) || isXmpX(b, s)) && /exif:GPS/.test(ascii(b, s.start, s.end)))) info.gps = true
  return info
}
