import { fitUnder, isCut, kindOfPhoto, newName, readHidden, showSize } from '../src/core.mjs'
const $ = id => document.getElementById(id)
const el = (tag, words, cls) => { const e = document.createElement(tag); if (words) e.textContent = words; if (cls) e.className = cls; return e }

const done = [], used = new Set()
let busy = false
const size = () => document.querySelector('[name=limit]:checked').value
const limit = () => {
  if (size() !== 'own') return Number(size())
  const kb = Math.round(Number($('own').value))
  if (!(kb >= 10 && kb <= 50_000)) throw new Error('The limit has to be between 10 and 50,000 KB')
  return kb * 1000
}
const save = (file, name) => { const a = document.createElement('a'), url = URL.createObjectURL(file); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000) }

/** The browser turns the picture the right way up while it opens it. */
async function openPhoto(file) {
  const url = URL.createObjectURL(file), img = new Image()
  img.src = url
  try { await img.decode(); if (!img.naturalWidth) throw new Error('empty'); return { img, width: img.naturalWidth, height: img.naturalHeight, free: () => URL.revokeObjectURL(url) } } catch (e) { URL.revokeObjectURL(url); throw e }
}

/** Most browsers can't open iPhone photos. Our own site has a reader for them, the one Free PDF uses. It comes here only when it is needed, and it runs on this device. */
let reader
function readIphone(bytes) {
  return new Promise((good, bad) => {
    const stop = why => { reader?.terminate(); reader = null; bad(new Error(why)) }
    try { reader ??= new Worker('/pdf/heic.mjs', { type: 'module' }) } catch { return stop('no reader') } // a saved copy of this page has none
    const late = setTimeout(() => stop('too slow'), 90_000)
    reader.onerror = e => { e.preventDefault(); clearTimeout(late); stop('no reader') }
    reader.onmessage = ({ data }) => {
      clearTimeout(late)
      if (data.error) return stop('broken')
      try {
        const img = document.createElement('canvas'); img.width = data.w; img.height = data.h
        img.getContext('2d').putImageData(new ImageData(data.pixels, data.w, data.h, { colorSpace: data.colors ?? 'srgb' }), 0, 0)
        good({ img, width: data.w, height: data.h, free: () => { img.width = img.height = 1 } })
      } catch { stop('too big') }
    }
    reader.postMessage({ id: 1, bytes })
  })
}
const WHY = {
  'no reader': 'This browser can’t open iPhone photos by itself, and the reader for them could not be loaded. Open alithm.dev/small-photo with internet, or use Safari.',
  'too slow': 'Opening this iPhone photo took too long. Try it on a computer, or in Safari.',
  'too big': 'This photo is too big for this browser. Try it on a computer.',
  broken: 'This iPhone photo could not be opened. It may be damaged or only half copied.',
}

async function one(file, most, box) {
  const bytes = new Uint8Array(await file.arrayBuffer()), hidden = readHidden(bytes)
  let photo
  try { photo = await openPhoto(file) } catch {
    if (kindOfPhoto(bytes) !== 'heic') { box.append(el('p', bytes.length ? 'This file could not be opened as a photo.' : 'This file is empty.', 'error')); return }
    const wait = el('p', 'Opening the iPhone photo. The first one takes a moment.'); box.append(wait)
    try { photo = await readIphone(bytes) } catch (e) { box.append(el('p', WHY[e.message] ?? WHY.broken, 'error')); return } finally { wait.remove() }
  }
  try {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')
    const make = (w, h, q) => new Promise((good, bad) => {
      if (canvas.width !== w || canvas.height !== h || !make.ready) {
        canvas.width = w; canvas.height = h; make.ready = true
        pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); pen.imageSmoothingQuality = 'high'; pen.drawImage(photo.img, 0, 0, w, h)
      }
      canvas.toBlob(b => b ? good(b) : bad(new Error('This photo is too big for this browser')), 'image/jpeg', q)
    })
    const size = { width: photo.width, height: photo.height }
    let r = await fitUnder(make, { ...size, most })
    // A photo that already fits shouldn't come back bigger, unless it would have to lose pixels for it.
    if (r.file.size > file.size) { const t = await fitUnder(make, { ...size, most: file.size, worst: 0.6 }); if (!t.tooBig && t.width === r.width) r = t }
    const left = readHidden(new Uint8Array(await r.file.arrayBuffer())), name = newName(file.name, used)
    if (left.place || left.camera) throw new Error('The hidden details could not be taken out')
    done.push({ file: r.file, name })
    box.append(el('p', `${file.size <= most && r.file.size >= file.size * 0.97 ? `It already fit. The copy is ${showSize(r.file.size)}` : `${showSize(file.size)} became ${showSize(r.file.size)}`}, ${r.width} × ${r.height} pixels.`))
    if (isCut(bytes)) box.append(el('p', 'A part of this photo is missing, as if it was only half copied. Look at the copy before you send it.', 'yellow'))
    if (kindOfPhoto(bytes) === 'gif') box.append(el('p', 'If this one moves, the copy doesn’t. It only keeps the first picture.', 'yellow'))
    if (r.tooBig) box.append(el('p', 'It can’t get under your limit and still be a picture. This is the smallest one.', 'yellow'))
    box.append(el('p', hidden.place ? `The exact place was in it (${hidden.place.lat.toFixed(4)}, ${hidden.place.lon.toFixed(4)}). It’s gone from the copy.` : 'No place was hidden in it.', hidden.place ? 'yellow' : ''))
    const more = [hidden.taken && `the day (${hidden.taken})`, hidden.camera && `the camera (${hidden.camera})`].filter(Boolean)
    if (more.length) box.append(el('p', `Also left out: ${more.join(' and ')}.`))
    const row = el('div', '', 'row'), b = el('button', 'Save the small copy', 'main'); b.type = 'button'
    b.addEventListener('click', () => save(r.file, name)); row.append(b)
    const share = new File([r.file], name, { type: 'image/jpeg' })
    if (navigator.canShare?.({ files: [share] }) && matchMedia('(pointer: coarse)').matches) { const s = el('button', 'Send it'); s.type = 'button'; s.addEventListener('click', () => navigator.share({ files: [share] }).catch(() => {})); row.append(s) }
    box.append(row)
    canvas.width = canvas.height = 1
  } catch (e) { box.append(el('p', e.message, 'error')) } finally { photo.free() }
}

async function work(files) {
  files = [...files]
  if (busy || !files.length) return
  let most
  try { most = limit() } catch (e) { $('out').replaceChildren(el('p', e.message, 'error sum')); return }
  busy = true; $('pick').disabled = true; done.length = 0; used.clear(); $('allrow').hidden = true
  const out = $('out'); out.replaceChildren(el('p', '', 'sum'))
  // One after another, because a phone runs out of memory with many big photos at once.
  for (const [i, f] of files.entries()) {
    out.firstChild.textContent = files.length > 1 ? `Photo ${i + 1} of ${files.length}…` : 'Making it smaller…'
    const box = el('div', '', 'hit'); box.append(el('h3', f.name)); out.append(box)
    await one(f, most, box)
  }
  out.firstChild.textContent = done.length === files.length ? 'Done' : `Done, ${files.length - done.length} could not be made`
  $('allrow').hidden = done.length < 2; busy = false; $('pick').disabled = false
}

$('pick').addEventListener('click', () => $('file').click())
$('file').addEventListener('change', async e => { await work(e.target.files); e.target.value = '' })
for (const r of document.querySelectorAll('[name=limit]')) r.addEventListener('change', () => { $('ownbox').hidden = size() !== 'own' })
$('all').addEventListener('click', async () => { for (const d of done) { save(d.file, d.name); await new Promise(r => setTimeout(r, 350)) } })
document.addEventListener('dragover', e => e.preventDefault())
document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) work(e.dataTransfer.files) })
