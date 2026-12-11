import { reply, musing, profileFacts, searchKnowledge } from '../src/lib/brain/brain.ts'
let fails = 0
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const ctx: any = { who: 'mine', bot: { name: 'Bloop', vibe: 'hype' }, me: { name: 'Sam' }, facts: profileFacts({ display_name: 'Sam', handle: 'sam', pronouns: 'they/them', status_text: 'grinding', points: 2200, active_streak: 4, best_streak: 9, game: { name: 'Minecraft' }, birthday: '2012-12-14' }, 5, new Date(2026, 11, 10)), memory: [], rng: () => 0 }
let r = reply('my favorite color is blue', ctx); ok(r.learn?.k === 'favorite color' && r.learn?.v === 'blue', 'learn fact: ' + r.text)
ctx.memory.push({ id: 1, kind: 'fact', k: 'favorite color', v: 'blue', source: 'chat' })
r = reply("what's my favorite color?", ctx); ok(/blue/.test(r.text), 'recall: ' + r.text)
r = reply('remember that I have a math test friday', ctx); ok(r.learn?.kind === 'note' && /math test friday/.test(r.learn.v), 'note: ' + r.learn?.v)
r = reply('my phone is 555 123 4567', ctx); ok(r.intent === 'private' && !r.learn, 'private phone refused')
r = reply('remember my email is a@b.com', ctx); ok(r.intent === 'private', 'private email refused')
r = reply('forget my favorite color', ctx); ok(r.forget?.[0] === 1, 'forget')
r = reply('i want to die', ctx); ok(r.intent === 'safety' && /988/.test(r.text), 'safety line')
r = reply('what do you know about me', ctx); ok(/Minecraft/.test(r.text) && /blue/.test(r.text), 'recall all')
r = reply('when is my birthday', ctx); ok(/December 14.*in 4 days/.test(r.text), 'birthday: ' + r.text)
r = reply('what is 12 * (3 + 4)', ctx); ok(/= 84/.test(r.text), 'math: ' + r.text)
r = reply('i love pizza', ctx); ok(r.learn?.k === 'things you like' && r.learn.v === 'pizza', 'likes')
r = reply('hi', ctx); ok(r.intent === 'hi' && /Sam/.test(r.text), 'hi: ' + r.text)
r = reply('call me Sammy', ctx); ok(r.learn?.v === 'Sammy', 'nick')
r = reply('i am tired', ctx); ok(r.intent === 'eliza' && /you/.test(r.text) && !/\bi\b/i.test(r.text.replace(/^Why do /, '')), 'eliza: ' + r.text)
const kb = [{ title: 'Making a room', words: ['make room', 'create room'], text: 'Go to Rooms…' }, { title: 'Aura', words: ['aura', 'points'], text: 'Aura is…' }]
ok(searchKnowledge('how do i make a room', kb)?.title === 'Making a room', 'kb room')
r = reply('how do i earn aura', { ...ctx, who: 'zeet', knowledge: kb }); ok(r.intent === 'app' && /Aura/.test(r.text), 'zeet app answer: ' + r.text)
ok(typeof musing(ctx) === 'string', 'musing: ' + musing({ ...ctx, rng: () => 0 }))
console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
const r2 = reply('My favorite game is Minecraft', { ...ctx, memory: [] })
if (r2.learn?.v !== 'Minecraft') { console.log('FAIL keeps capitals: ' + r2.learn?.v); process.exit(1) } else console.log('PASS keeps capitals')
