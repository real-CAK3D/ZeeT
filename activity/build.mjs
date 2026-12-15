// node activity/build.mjs → public/activity/index.html (one self-contained page)
import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const key = /sb_publishable_[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+/.exec(readFileSync('src/lib/supabase.ts', 'utf8'))?.[0]
if (!key) throw new Error('no publishable key found')
const r = await build({ entryPoints: ['activity/game.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none' })
const js = r.outputFiles[0].text.replace('__SB_KEY__', () => key).replace(/<\/script/gi, '<\\/script')
mkdirSync('public/activity', { recursive: true })
writeFileSync('public/activity/index.html', readFileSync('activity/index.src.html', 'utf8').replace('/*GAME*/', () => js))
console.log('activity', Math.round(js.length / 1024) + ' KB')
