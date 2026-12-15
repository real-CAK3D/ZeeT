// node activity/build.mjs → public/activity/index.html (page + game.js. Discord's proxy blocks inline scripts, so the script must be its own file)
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const key = /sb_publishable_[\w-]+|eyJ[\w-]+\.[\w-]+\.[\w-]+/.exec(readFileSync('src/lib/supabase.ts', 'utf8'))?.[0]
if (!key) throw new Error('no publishable key found')
const r = await build({ entryPoints: ['activity/game.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none' })
const js = r.outputFiles[0].text.replace('__SB_KEY__', () => key)
mkdirSync('public/activity', { recursive: true })
const v = createHash('sha256').update(js).digest('hex').slice(0, 10)
writeFileSync('public/activity/game.js', js)
writeFileSync('public/activity/index.html', readFileSync('activity/index.src.html', 'utf8').replace('game.js', 'game.js?v=' + v))
console.log('activity', Math.round(js.length / 1024) + ' KB')
