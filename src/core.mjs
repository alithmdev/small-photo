// Reads what is hidden inside a photo, and finds the best quality that still fits under a size.
// Pure functions: no network, no dependencies. The page does the drawing, this does the deciding.

const at = (b, o, s) => { for (let i = 0; i < s.length; i++) if (b[o + i] !== s.charCodeAt(i)) return false; return true }

export function kindOfPhoto(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg'
  if (at(b, 1, 'PNG')) return 'png'
  if (at(b, 0, 'RIFF') && at(b, 8, 'WEBP')) return 'webp'
  if (at(b, 0, 'GIF8')) return 'gif'
  if (at(b, 4, 'ftyp')) return /hei[cxfm]|hev[cx]|mif1|msf1/.test(String.fromCharCode(...b.slice(8, 40))) ? 'heic' : at(b, 8, 'avif') ? 'avif' : 'other'
  return 'other'
}

/** Is the end of the photo missing, as if it was only half copied? Browsers draw such a photo without a word. */
export function isCut(b) {
  const kind = kindOfPhoto(b), v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length
  if (kind === 'jpeg') {
    let o = 2
    while (o + 4 <= n && b[o] === 0xff && b[o + 1] !== 0xda) o += b[o + 1] === 0xff ? 1 : 2 + v.getUint16(o + 2)
    for (; o + 1 < n; o++) if (b[o] === 0xff && b[o + 1] === 0xd9) return false
    return true
  }
  if (kind === 'png') { for (let o = 8; o + 12 <= n; o += 12 + v.getUint32(o)) if (at(b, o + 4, 'IEND')) return false; return true }
  if (kind === 'webp') return v.getUint32(4, true) + 8 > n
  if (kind === 'heic' || kind === 'avif') for (let o = 0; o + 8 <= n;) {
    let size = v.getUint32(o); if (!size) return false // this part goes to the end
    if (!/^[\w ]{4}$/.test(String.fromCharCode(...b.subarray(o + 4, o + 8)))) return false // something else after the photo
    if (size === 1) { if (o + 16 > n) return true; size = Number(v.getBigUint64(o + 8)) }
    if (size < 8) return false
    if ((o += size) > n) return true
  }
  return false
}

/** Finds the hidden block of a photo. Same block in all file types, another place in each. */
function findExif(b, kind) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (kind === 'jpeg') {
    let o = 2
    while (o + 4 <= b.length && b[o] === 0xff) {
      const mark = b[o + 1]
      if (mark === 0xff) { o++; continue }
      if (mark === 0xda || mark === 0xd9) return -1
      const size = v.getUint16(o + 2)
      if (mark === 0xe1 && at(b, o + 4, 'Exif\0\0')) return o + 10
      if (size < 2) return -1
      o += 2 + size
    }
  } else if (kind === 'png') {
    for (let o = 8; o + 12 <= b.length;) { const size = v.getUint32(o); if (at(b, o + 4, 'eXIf')) return o + 8; o += 12 + size }
  } else if (kind === 'webp') {
    for (let o = 12; o + 8 <= b.length;) { const size = v.getUint32(o + 4, true); if (at(b, o, 'EXIF')) return at(b, o + 8, 'Exif\0\0') ? o + 14 : o + 8; o += 8 + size + (size & 1) }
  } else if (kind === 'heic' || kind === 'avif') {
    for (let o = 0; o + 10 < b.length; o++) if (b[o] === 0x45 && at(b, o, 'Exif\0\0') && (at(b, o + 6, 'MM\0*') || at(b, o + 6, 'II*\0'))) return o + 6
  }
  return -1
}

/**
 * @param {Uint8Array} bytes
 * @returns {{kind:string, place:null|{lat:number,lon:number}, taken:string, camera:string}}
 */
export function readHidden(bytes) {
  const kind = kindOfPhoto(bytes), out = { kind, place: null, taken: '', camera: '' }
  try {
    const start = findExif(bytes, kind)
    if (start < 0) return out
    const v = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.byteLength - start), little = v.getUint16(0) === 0x4949
    if (v.getUint16(2, little) !== 42) return out
    const table = o => {
      const found = new Map(), n = v.getUint16(o, little)
      for (let i = 0; i < Math.min(n, 500); i++) { const e = o + 2 + i * 12; found.set(v.getUint16(e, little), e) }
      return found
    }
    const words = e => {
      if (e === undefined) return ''
      const n = Math.min(v.getUint32(e + 4, little), 200), o = n > 4 ? v.getUint32(e + 8, little) : e + 8
      let s = ''; for (let i = 0; i < n; i++) { const c = v.getUint8(o + i); if (!c) break; s += String.fromCharCode(c) }
      return s.trim()
    }
    const degrees = e => {
      if (e === undefined || v.getUint32(e + 4, little) < 3) return NaN
      const o = v.getUint32(e + 8, little), part = i => { const low = v.getUint32(o + i * 8 + 4, little); return low ? v.getUint32(o + i * 8, little) / low : i ? 0 : NaN }
      return part(0) + part(1) / 60 + part(2) / 3600
    }
    const main = table(v.getUint32(4, little)), more = main.has(0x8769) ? table(v.getUint32(main.get(0x8769) + 8, little)) : new Map()
    const make = words(main.get(0x010f)), model = words(main.get(0x0110))
    out.camera = (model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`).trim()
    out.taken = words(more.get(0x9003) ?? main.get(0x0132)).replace(/^(\d{4}):(\d\d):(\d\d).*/, '$1-$2-$3')
    if (main.has(0x8825)) {
      const gps = table(v.getUint32(main.get(0x8825) + 8, little)), lat = degrees(gps.get(2)), lon = degrees(gps.get(4))
      if (Number.isFinite(lat) && Number.isFinite(lon) && lat <= 90 && lon <= 180 && (lat || lon)) out.place = { lat: words(gps.get(1)) === 'S' ? -lat : lat, lon: words(gps.get(3)) === 'W' ? -lon : lon }
    }
  } catch { /* A damaged block is the same as none. Drawing the photo again leaves it behind either way. */ }
  return out
}

/** Width and height that fit in a square of `most` pixels. Never makes a photo bigger. */
export function fitInside(width, height, most) {
  const scale = Math.min(1, most / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/**
 * Looks for the best looking version that fits under `most` bytes: first less quality, then fewer pixels.
 * @param {(width:number, height:number, quality:number) => Promise<{size:number}>} make draws one version
 */
export async function fitUnder(make, { width, height, most, dots = 4096 * 4096, longest = 16000, best = 0.88, worst = 0.5 }) {
  // Counts all dots, not only the longest side: a long screenshot keeps its width and stays readable.
  let side = Math.min(longest, Math.floor(Math.max(width, height) * Math.min(1, Math.sqrt(dots / (width * height))))), small
  for (let round = 0; round < 12; round++) {
    const s = fitInside(width, height, side), top = await make(s.width, s.height, best)
    if (top.size <= most) return { ...s, quality: best, file: top }
    const low = await make(s.width, s.height, worst)
    small = { ...s, quality: worst, file: low }
    if (low.size <= most) {
      let good = small, a = worst, b = best
      for (let i = 0; i < 5; i++) {
        const q = (a + b) / 2, f = await make(s.width, s.height, q)
        if (f.size <= most) { good = { ...s, quality: q, file: f }; a = q } else b = q
      }
      return good
    }
    if (side <= 64) break
    side = Math.max(64, Math.floor(side * Math.min(0.85, Math.max(0.35, Math.sqrt(most / low.size) * 0.97))))
  }
  return { ...small, tooBig: true }
}

export const showSize = n => n < 1000 ? `${n} bytes` : n < 999_500 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(n < 9.95e6 ? 1 : 0)} MB`
export const newName = (name, used = new Set()) => {
  const base = (String(name).replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').slice(0, 80) || 'photo') + '-small'
  let n = base; for (let i = 2; used.has(n); i++) n = `${base}-${i}`
  used.add(n)
  return `${n}.jpg`
}
