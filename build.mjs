// Puts the page, its styles and its code into one file: index.html. That file also works offline.
import { readFileSync, writeFileSync } from 'node:fs'
const read = f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const page = read('./web/page.html'), app = read('./web/app.mjs')
const needsCore = /from '\.\.\/src\/core\.mjs'/.test(app)
const code = (needsCore ? read('./src/core.mjs').replace(/^export /gm, '') : '') + app.replace(/^import .*\n/gm, '')
if (/<\/?script/i.test(code)) throw new Error('A script tag inside the code would break the page')
writeFileSync(new URL('./index.html', import.meta.url), page.replace('/*styles*/', () => read('./web/style.css').trim()).replace('/*code*/', () => code.trim()))
