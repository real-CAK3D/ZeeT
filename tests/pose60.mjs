// Form coach rules on made-up bodies: standing with bent arms is NOT a push-up position; a flat plank is.
import { createServer } from 'vite'
const server = await createServer({ root: 'G:/ZeeT', logLevel: 'error', server: { middlewareMode: true } })
const { byId } = await server.ssrLoadModule('/src/call/poseLib.ts')
let fails = 0
const ok = (n, p, x = '') => { if (!p) fails++; console.log((p ? 'PASS ' : 'FAIL ') + n + (x ? ' - ' + x : '')) }
// 33 points; set the ones the moves use (picture y grows downward)
function body(pts) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99 }))
  for (const [i, x, y] of pts) lm[i] = { x, y, z: 0, visibility: 0.99 }
  const w = lm.map((p) => ({ x: p.x, y: p.y, z: 0, visibility: 0.99 }))
  const sx = (lm[11].x + lm[12].x) / 2, sy = (lm[11].y + lm[12].y) / 2, hx = (lm[23].x + lm[24].x) / 2, hy = (lm[23].y + lm[24].y) / 2
  return { lm, w, side: 0, ax: 1, torso: Math.hypot(sx - hx, sy - hy) }
}
// standing, elbows bent (like holding a phone)
const standBent = body([[0, .5, .1], [11, .5, .25], [12, .5, .25], [13, .45, .4], [14, .45, .4], [15, .55, .32], [16, .55, .32], [23, .5, .55], [24, .5, .55], [25, .5, .75], [26, .5, .75], [27, .5, .95], [28, .5, .95]])
// plank at the bottom of a push-up: flat body, hands on the floor under the shoulders
const plankLow = body([[0, .2, .62], [11, .3, .65], [12, .3, .65], [13, .38, .72], [14, .38, .72], [15, .3, .8], [16, .3, .8], [23, .55, .66], [24, .55, .66], [25, .7, .68], [26, .7, .68], [27, .85, .7], [28, .85, .7]])
const pu = byId('pushup')
ok('standing with bent arms is not a push-up position', !pu.pos(standBent))
ok('a plank with hands down is', pu.pos(plankLow))
ok('bent arms alone would have looked like the bottom of a rep', pu.go(standBent), 'elbow ' + Math.round(pu.measure(standBent)))
const sq = byId('squat')
ok('lying flat is not a squat position', !sq.pos(plankLow))
ok('standing is', sq.pos(standBent))
await server.close()
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0)
