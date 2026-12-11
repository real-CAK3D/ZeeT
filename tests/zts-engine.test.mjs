// Unit tests for the ZeeTScript engine. Run: node tests/zts-engine.test.mjs
import { TEMPLATES } from '../src/lib/zts/templates.ts'
import { run, parseMeta, checkFile, calc, triggered, describe } from '../src/lib/zts/engine.ts'

let fails = 0
const eq = (name, got, want) => { const pass = typeof want === 'function' ? want(got) : got === want; if (!pass) fails++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : `\n   got: ${JSON.stringify(got)}\n  want: ${typeof want === 'function' ? want.toString() : JSON.stringify(want)}`)) }
const me = { id: 'u1', name: 'Kid', handle: 'kid' }
const pal = { id: 'u2', name: 'Pal', handle: 'pal' }
function go(body, opts = {}) {
  const files = [{ path: opts.path || 'commands/t.zts', body }, ...(opts.files || [])]
  return run({ me, bot: { name: 'Bee Bot', ownerId: opts.owner || 'u9' }, room: { id: 'r1', name: 'Den' }, roomRank: opts.rank ?? 1, files, args: opts.args || '', people: [me, pal], memory: opts.memory || new Map(), now: opts.now || 1_800_000_000_000, rng: opts.rng || (() => 0), extra: opts.extra }, opts.path || 'commands/t.zts')
}
const text = (b, o) => go(b, o).card.text

eq('plain text', text('hello'), 'hello')
eq('{me}', text('hi {me}'), 'hi Kid')
eq('{room} {bot}', text('{room}/{bot}'), 'Den/Bee Bot')
eq('unknown block stays', text('{nope:x}'), '{nope:x}')
eq('escaped brace', text('\\{me}'), '{me}')
eq('args + numbers', text('{1}-{2+}', { args: 'a b c' }), 'a-b c')
eq('variables', text('{=(x):5}{x}{x}'), '55')
eq('if true', text('{if(3>2):yes|no}'), 'yes')
eq('if false', text('{if(a=b):yes|no}'), 'no')
eq('if lazy (no side effects in the other branch)', (() => { const m = new Map(); go('{if(1=2):{count+:x}|ok}', { memory: m }); return m.has('b:x') })(), false)
eq('nested', text('{if({math:2+2}=4):{upper:yes}|no}'), 'YES')
eq('any/all', text('{any(1=2|2=2):y|n}{all(1=1|2=3):y|n}'), 'yn')
eq('switch', text('{switch(b):a=one|b=two|other}'), 'two')
eq('switch else', text('{switch(z):a=one|other}'), 'other')
eq('random picks first with rng 0', text('{random:a|b|c}'), 'a')
eq('weighted random', text('{random:1*a|9*b}', { rng: () => 0.5 }), 'b')
eq('random from a saved list', text('{=(l):x|y|z}{random:{l}}', { rng: () => 0.99 }), 'z')
eq('items of a saved list', text('{save(names):a|b}{items:{load:names}}'), '2')
eq('num', text('{num:5-5}'), '5')
eq('chance', text('{chance(50):y|n}', { rng: () => 0.9 }), 'n')
eq('dice', text('{dice:3d1}'), '3')
eq('math', text('{math:2*(3+4)^2}'), '98')
eq('math bad', text('{math:alert(1)}'), 'NaN')
eq('calc fn', calc('max(3, round(2.6))'), 3)
eq('commas', text('{commas:1234567}'), '1,234,567')
eq('ordinal', text('{ordinal:22}'), '22nd')
eq('text blocks', text('{lower:AB}{title:hi you}{len:abc}{reverse:ab}'), 'abHi You3ba')
eq('replace', text('{replace(a,o):banana}'), 'bonono')
eq('substr', text('{substr(2,3):hello}'), 'el')
eq('repeat with i', text('{repeat(3):{i}}'), '123')
eq('repeat cap', text('{repeat(999):x}').length, 25)
eq('list', text('{list(2):a|b|c}{list(last):a|b|c}'), 'bc')
eq('items/in/join/sort', text('{items:a|b}{in(b):a|b}{join(-):a|b}{sort:c|a}'), '2truea-ba, c')
eq('comment', text('a{//:secret}b'), 'ab')
eq('memory counters', (() => { const m = new Map(); go('{count+:c}{count+(4):c}', { memory: m }); return go('{count:c}', { memory: m }).card.text })(), '5')
eq('per-person memory', (() => { const m = new Map(); go('{count+(3):me.coins}', { memory: m }); return [...m.keys()].includes('u:u1:coins') && m.get('n:u1') === 'Kid' })(), true)
eq('save/load/forget', (() => { const m = new Map(); go('{save(fav):pizza}', { memory: m }); const a = go('{load:fav}', { memory: m }).card.text; go('{forget:fav}', { memory: m }); return a + '/' + go('{load:fav}', { memory: m }).card.text })(), 'pizza/')
eq('leaderboard', (() => { const m = new Map([['u:u1:coins', '5'], ['u:u2:coins', '9'], ['n:u1', 'Kid'], ['n:u2', 'Pal']]); return go('{top(coins):2}|{rank:coins}', { memory: m }).card.text })(), '1. Pal: 9\n2. Kid: 5|#2')
eq('uses counts up', (() => { const m = new Map(); go('x', { memory: m }); return go('{uses}', { memory: m }).card.text })(), '2')
eq('cooldown blocks the 2nd run', (() => { const m = new Map(); go('{cooldown:30s}ok', { memory: m }); const o = go('{cooldown:30s}ok', { memory: m }); return o.only && /30s/.test(o.card.text) })(), true)
eq('cooldown custom message', (() => { const m = new Map(); go('{cooldown:1m|wait {wait}}ok', { memory: m }); return go('{cooldown:1m|wait {wait}}ok', { memory: m }).card.text })(), 'wait 1m')
eq('header cooldown', (() => { const m = new Map(); const b = '---\ncooldown: 1h\n---\nok'; go(b, { memory: m }); return go(b, { memory: m }).card.text })(), 'Slow down! Try /t again in 1h')
eq('require mods fails for a member', go('{require(mods):nope}hi').card.text, 'nope')
eq('require passes for bot owner', go('{require(owner)}hi', { owner: 'u1' }).card.text, 'hi')
eq('header who', go('---\nwho: admins\n---\nhi').card.text, 'Only admins can use /t')
eq('blacklist', go('{blacklist(@kid):go away}hi').card.text, 'go away')
eq('stop keeps earlier text', text('a {stop} b'), 'a')
eq('stop with message', text('a {stop:done} b'), 'done')
eq('only-me + silent', (() => { const o = go('{only-me}x'); return o.only })(), true)
eq('silent when empty', go('{count+:a}').silent, true)
eq('card blocks', (() => { const o = go('{cardtitle:Hey}{icon:trophy}{color:pink}{theme:neon}{field(Score):10}{footer:tiny}t'); return [o.card.title, o.card.icon, o.card.color, o.card.theme, o.card.fields[0].value, o.card.footer].join(',') })(), 'Hey,trophy,#ec4899,neon,10,tiny')
eq('buttons', (() => { const o = go('{button(Eat|green|cookie):eat}{button(No|red):no}'); return o.buttons.map((b) => b.label + b.style + b.file + b.data).join(';') })(), 'Eatgreeneatcookie;Noredno')
eq('menu/ask/poll', (() => { const o = go('{menu(Pick|pick):a|b}{ask(Name?|Go):hi}{poll:Pizza?|Yes|No}'); return [o.menu.file, o.menu.options.length, o.ask.file, o.poll.options.length].join(',') })(), 'pick,2,hi,2')
eq('react + dm', (() => { const o = go('{react:🔥}{dm:psst}'); return o.react[0] + o.dm[0] })(), '🔥psst')
eq('use lib', text('{use:greet}!', { files: [{ path: 'lib/greet.zts', body: 'hey {me}' }] }), 'hey Kid!')
eq('use loops are capped', go('{use:a}', { files: [{ path: 'lib/a.zts', body: '{use:a}' }] }).error, (e) => /deep/.test(e || ''))
eq('picked/input/data', go('{picked}{input}{data}', { path: 'buttons/b.zts', extra: { picked: 'x', input: 'y', data: 'z' } }).card.text, 'xyz')
// options
const OPT = '---\nabout: Give a cookie\noptions:\n  - who: person, required\n  - flavor: choice(choc, sugar)\n  - note: text\n---\n{me} gave {who} a {flavor} cookie. {note} ({who.handle})'
eq('options parse', text(OPT, { args: '@pal sugar have a nice day' }), 'Kid gave Pal a sugar cookie. have a nice day (pal)')
eq('target from person option', text(OPT.replace(/\{me\} gave.*$/m, '{target}'), { args: '@pal' }), 'Pal')
eq('missing required option', go(OPT, { args: '' }).card.text, (t) => /Missing "who"/.test(t))
eq('bad choice', go(OPT, { args: '@pal mint' }).card.text, (t) => /choc, sugar/.test(t))
eq('unknown person', go(OPT, { args: '@nobody' }).card.text, (t) => /Can't find/.test(t))
eq('@mention is the target', text('{target}', { args: 'hi @pal' }), 'Pal')
// header + checks
eq('meta parse', (() => { const { meta } = parseMeta('---\nabout: hi\nreply: only me\ntheme: neon\naliases: a, b\ntriggers: gm, good morning\nmatch: start\n---\nx'); return [meta.about, meta.reply, meta.theme, meta.aliases.join('+'), meta.triggers.join('+'), meta.match].join(',') })(), 'hi,only-me,neon,a+b,gm+good morning,start')
eq('checkFile ok', checkFile('commands/hi.zts', '---\nabout: hi\n---\nhey {me} {random:a|b}'), (e) => e.length === 0)
eq('checkFile bad path', checkFile('commands/Hi There.zts', 'x').length > 0, true)
eq('checkFile braces', checkFile('commands/a.zts', '{me').some((x) => /without/.test(x)), true)
eq('checkFile unknown block', checkFile('commands/a.zts', '{wobble}').some((x) => /wobble/.test(x)), true)
eq('checkFile knows variables', checkFile('commands/a.zts', '{=(x):1}{x}'), (e) => e.length === 0)
eq('checkFile text option last', checkFile('commands/a.zts', '---\noptions:\n  - a: text\n  - b: word\n---\nx').some((x) => /last option/.test(x)), true)
eq('checkFile bad words', checkFile('commands/a.zts', 'shit').some((x) => /aren't allowed/.test(x)), true)
eq('output is filtered', text('{1}', { args: 'fuck' }), 'f***')
eq('step limit', go('{repeat(25):{repeat(25):{repeat(25):{repeat(25):x}}}}').error, (e) => /too much|too long/.test(e || ''))
eq('triggers word match', triggered('well GM all', { words: ['gm'], match: 'word' }) && !triggered('gmail', { words: ['gm'], match: 'word' }), true)
eq('describe', (() => { const d = describe([{ path: 'commands/hi.zts', body: '---\naliases: hey\n---\nx' }, { path: 'events/join.zts', body: 'x' }, { path: 'events/message.zts', body: '---\ntriggers: gm\n---\nx' }]); return d.commands[0].aliases[0] + d.join + d.triggers.words[0] })(), 'heytruegm')

import { readFileSync } from 'node:fs'
eq('stop inside if keeps text before it', text('a {if(1=1):b {stop} c|} d'), 'a b')
eq('unset option is empty', text('---\noptions:\n  - who: person\n---\n[{who}]'), '[]')
eq('push/pull', (() => { const m = new Map(); go('{push(room.l):a}{push(room.l):b}{pull(room.l):a}', { memory: m }); return m.get('r:r1:l') })(), 'b')
eq('pipe is not a split', text('{if(1=1):x{pipe}y|no}'), 'x|y')
// every template checks clean and runs
for (const t of TEMPLATES) for (const f of t.files) {
  eq('template ' + t.id + ' ' + f.path + ' checks', checkFile(f.path, f.body), (e) => e.length === 0)
  const kind = f.path.split('/')[0]
  if (kind === 'lib') continue
  const o = run({ me, bot: { name: 'Bee', ownerId: 'u1' }, room: { id: 'r1', name: 'Den' }, roomRank: 4, files: t.files, args: '', people: [me, pal], memory: new Map(), now: 1.8e12, extra: { data: 'x', picked: 'Cookie', input: 'cool idea', message: 'gm all' } }, f.path)
  eq('template ' + t.id + ' ' + f.path + ' runs', o.error, (e) => !e)
}
eq('edge copy of the engine matches', readFileSync(new URL('../supabase/functions/zt-bot/engine.ts', import.meta.url), 'utf8') === readFileSync(new URL('../src/lib/zts/engine.ts', import.meta.url), 'utf8'), true)
eq('reserved names', checkFile('commands/roll.zts', 'x').some((x) => /own commands/.test(x)), true)
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
