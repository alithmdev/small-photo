import assert from 'node:assert/strict'
import test from 'node:test'
import { fitInside, fitUnder, kindOfPhoto, newName, readHidden, showSize, isCut } from '../src/core.mjs'

/** Builds the hidden block a phone writes, so no real photo has to be in here. */
function exif({ little = false, south = false, west = true, gps = true } = {}) {
  const b = new Uint8Array(400), v = new DataView(b.buffer), w16 = (o, n) => v.setUint16(o, n, little), w32 = (o, n) => v.setUint32(o, n, little)
  const text = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i) }
  const entry = (o, tag, type, count, value) => { w16(o, tag); w16(o + 2, type); w32(o + 4, count); if (typeof value === 'string') text(o + 8, value); else w32(o + 8, value) }
  text(0, little ? 'II' : 'MM'); w16(2, 42); w32(4, 8)
  w16(8, gps ? 4 : 3)
  entry(10, 0x010f, 2, 6, 200); text(200, 'Apple'); entry(22, 0x0110, 2, 10, 210); text(210, 'iPhone 17')
  entry(34, 0x0132, 2, 20, 230); text(230, '2026:12:24 18:30:00')
  if (gps) entry(46, 0x8825, 4, 1, 100)
  w16(100, 4)
  entry(102, 1, 2, 2, south ? 'S' : 'N'); entry(114, 2, 5, 3, 300); entry(126, 3, 2, 2, west ? 'W' : 'E'); entry(138, 4, 5, 3, 330)
  ;[[300, 32, 1], [308, 45, 1], [316, 1800, 100], [330, 97, 1], [338, 19, 1], [346, 5100, 100]].forEach(([o, a, c]) => { w32(o, a); w32(o + 4, c) })
  return b
}
const jpeg = block => { const size = block.length + 8; return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xe1, size >> 8, size & 255, ...Buffer.from('Exif\0\0'), ...block, 0xff, 0xda, 0, 0]) }
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.0001, `${a} is not ${b}`)

for (const little of [false, true]) test(`finds the place in a JPEG, ${little ? 'little' : 'big'} end first`, () => {
  const r = readHidden(jpeg(exif({ little })))
  near(r.place.lat, 32.755); near(r.place.lon, -97.330833)
  assert.deepEqual([r.kind, r.taken, r.camera], ['jpeg', '2026-12-24', 'Apple iPhone 17'])
})
test('south and east', () => { const { place } = readHidden(jpeg(exif({ south: true, west: false }))); near(place.lat, -32.755); near(place.lon, 97.330833) })
test('a photo without a place', () => { const r = readHidden(jpeg(exif({ gps: false }))); assert.equal(r.place, null); assert.equal(r.camera, 'Apple iPhone 17') })
test('PNG, WebP and HEIC', () => {
  const e = exif(), len = n => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255]
  near(readHidden(new Uint8Array([0x89, ...Buffer.from('PNG\r\n\x1a\n'), ...len(e.length), ...Buffer.from('eXIf'), ...e, 0, 0, 0, 0])).place.lat, 32.755)
  near(readHidden(new Uint8Array([...Buffer.from('RIFF\0\0\0\0WEBPEXIF'), ...len(e.length).reverse(), ...e])).place.lat, 32.755)
  const h = readHidden(new Uint8Array([0, 0, 0, 24, ...Buffer.from('ftypheic\0\0\0\0mif1heic'), ...Buffer.from('Exif\0\0'), ...e]))
  near(h.place.lat, 32.755); assert.equal(h.kind, 'heic')
})
test('damaged files never throw and never hang', { timeout: 5000 }, () => {
  const whole = jpeg(exif())
  for (let i = 0; i < whole.length; i++) readHidden(whole.slice(0, i))
  for (let i = 0; i < 3000; i++) { const b = whole.slice(); for (let k = 0; k < 6; k++) b[(i * 7919 + k * 104729) % b.length] = (i * 31 + k * 17) & 255; readHidden(b) }
  assert.equal(kindOfPhoto(new Uint8Array()), 'other')
})
test('never makes a photo bigger', () => {
  assert.deepEqual(fitInside(4032, 3024, 2048), { width: 2048, height: 1536 })
  assert.deepEqual(fitInside(300, 200, 2048), { width: 300, height: 200 })
  assert.deepEqual(fitInside(10000, 1, 100), { width: 100, height: 1 })
})
const camera = (weight = 1) => async (w, h, q) => ({ size: Math.round(w * h * q * q * 0.5 * weight) + 600 })
test('fits under every size, and uses most of the room', async () => {
  for (const most of [50_000, 200_000, 500_000, 1_000_000, 2_000_000]) {
    const r = await fitUnder(camera(), { width: 4032, height: 3024, most })
    assert.ok(!r.tooBig && r.file.size <= most, `${most}`)
    assert.ok(r.file.size > most * 0.6, `${most}: only ${r.file.size}`)
  }
})
test('leaves a small photo at its own size', async () => {
  const r = await fitUnder(camera(), { width: 800, height: 600, most: 5_000_000 })
  assert.deepEqual([r.width, r.height, r.quality], [800, 600, 0.88])
})
test('says so when it can’t fit', async () => assert.equal((await fitUnder(camera(), { width: 4032, height: 3024, most: 500 })).tooBig, true))
test('names and sizes', () => {
  const used = new Set()
  assert.deepEqual([newName('IMG_1.HEIC', used), newName('IMG_1.jpg', used), newName('a/b:c', used), newName('', used)], ['IMG_1-small.jpg', 'IMG_1-small-2.jpg', 'a-b-c-small.jpg', 'photo-small.jpg'])
  assert.deepEqual([showSize(900), showSize(345_678), showSize(999_700), showSize(12_400_000)], ['900 bytes', '346 KB', '1.0 MB', '12 MB'])
})
test('a long screenshot keeps its width', async () => {
  const r = await fitUnder(camera(), { width: 1080, height: 15000, most: 50_000_000 })
  assert.deepEqual([r.width, r.height], [1080, 15000])
  const big = await fitUnder(camera(), { width: 16320, height: 12240, most: 50_000_000 })
  assert.ok(big.width * big.height <= 4096 * 4096 && big.width > 4096)
})

test('a photo that was only half copied is noticed, a whole one never', () => {
  const by = (...p) => Uint8Array.from(p.flatMap(x => typeof x === 'string' ? [...x].map(c => c.charCodeAt(0)) : x)), size = (n, little) => { const l = [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255]; return little ? l.reverse() : l }
  // The small picture inside a photo has its own end. It must not count as the end of the photo.
  const jpg = by([255, 216, 255, 225, 0, 10], 'Exif', [255, 216, 255, 217], [255, 218, 0, 4, 1, 1], [9, 9, 9, 255, 217])
  const png = by([137], 'PNG', [13, 10, 26, 10], size(2), 'IDAT', [1, 2], size(0), size(0), 'IEND', size(0)), webp = by('RIFF', size(12, true), 'WEBP', 'VP8 ', size(0, true))
  const heic = by(size(16), 'ftypheic', size(0), size(12), 'mdat', [1, 2, 3, 4]), toEnd = by(size(16), 'ftypheic', size(0), size(0), 'mdat', [1, 2]), big = by(size(16), 'ftypheic', size(0), size(1), 'mdat', size(0), size(20), [1, 2, 3, 4])
  for (const [name, b] of Object.entries({ jpg, png, webp, heic, big })) { assert.equal(isCut(b), false, name); assert.equal(isCut(by([...b], [0, 0, 0, 0, 0, 0, 0, 0, 0])), false, name + ' with something after it'); assert.equal(isCut(b.slice(0, -3)), true, name + ' cut') }
  assert.equal(isCut(toEnd), false); assert.equal(isCut(new Uint8Array()), false); assert.equal(isCut(by('GIF89a')), false)
})
